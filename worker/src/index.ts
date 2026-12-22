/**
 * UQ Play relay — Worker entrypoint.
 *
 * Routes:
 *   POST /api/rooms           host registers a room → {code, hostToken, expiresAt}
 *   GET  /api/rooms/:code     public room info for the join interstitial
 *   GET  /ws/host?code=X      host WebSocket (auth via first `hello` message)
 *   GET  /ws/phone?code=X     phone WebSocket
 *   everything else           static controller app (Workers Static Assets)
 */
import { CODE_API_RE, CODE_PATH_RE, CODE_RE, makeCode } from '@uq-play/protocol';
import { Room, type Env } from './room';
import { signHostToken } from './auth';
import { APP_COMMIT, APP_VERSION } from './version';

export { Room };

const ROOM_TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
const DEFAULT_MAX_PHONES = 32;
/** per-isolate IP buckets — approximate; see docs/SECURITY.md */
const rl = new Map<string, number[]>();
const RL_ROOM_CREATE = { max: 10, windowMs: 60 * 60 * 1000 };
const RL_ROOM_INFO = { max: 60, windowMs: 60 * 1000 };
const RL_WS_HOST = { max: 30, windowMs: 60 * 1000 };
const RL_WS_PHONE = { max: 120, windowMs: 60 * 1000 };
const RL_BAD_CODE = { max: 15, windowMs: 10 * 60 * 1000, banMs: 10 * 60 * 1000 };
const bannedUntil = new Map<string, number>();

function ipOf(req: Request): string {
  return req.headers.get('cf-connecting-ip') ?? 'unknown';
}

/** sliding-window counter per key; true = allowed */
function rateOk(map: Map<string, number[]>, key: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const hits = (map.get(key) ?? []).filter(t => now - t < windowMs);
  if (hits.length >= max) { map.set(key, hits); return false; }
  hits.push(now);
  map.set(key, hits);
  if (map.size > 5000) {
    for (const [k, v] of map) if (!v.filter(t => now - t < windowMs).length) map.delete(k);
  }
  return true;
}

function banned(ip: string): boolean {
  const until = bannedUntil.get(ip) ?? 0;
  return Date.now() < until;
}

/** Outside dev the worker refuses to run without a configured signing secret —
 *  the 'dev-insecure-secret' fallback would let anyone forge host tokens. */
function secretAvailable(env: Env): boolean {
  return !!(env.HOST_TOKEN_SECRET || env.HOST_SECRET) || env.ENVIRONMENT === 'dev';
}

const JSON_HDRS = { 'content-type': 'application/json; charset=utf-8' };

const SEC_HDRS: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'no-referrer',
  'permissions-policy': 'camera=(), geolocation=(), payment=()',
};

/** Asset responses: SEC_HDRS minus DENY (frame-ancestors in the CSP covers it),
 *  plus a strict CSP. React relies on `style=` attributes → style-src needs
 *  'unsafe-inline'; wss is for the relay socket; data:/blob: cover generated
 *  avatars, cover art and recorded avatar videos. */
const CSP = [
  "default-src 'self'",
  // hash covers the theme-boot inline <script> in index.html (data-theme
  // before first paint) — the only inline script we ship
  "script-src 'self' 'sha256-xM17RnER+AnEjP5fOh5pxWOxyrAe0wDLioXSRDgXLdE='",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  "font-src 'self' data:",
  "connect-src 'self' wss:",
  "manifest-src 'self'",
  "worker-src 'self' blob:",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "object-src 'none'",
].join('; ');

const ASSET_HDRS: Record<string, string> = {
  ...SEC_HDRS,
  'content-security-policy': CSP,
};

function json(data: unknown, status = 200, extra?: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HDRS, ...SEC_HDRS, ...(extra ?? {}) },
  });
}

/** Strict CORS: only our own configured origins may call /api. */
function corsHeaders(req: Request, env: Env): Record<string, string> {
  const allowed = (env.ALLOWED_ORIGINS ?? '').split(',').map(s => s.trim()).filter(Boolean);
  const origin = req.headers.get('origin') ?? '';
  if (!origin || !allowed.includes(origin)) return {};
  return {
    'access-control-allow-origin': origin,
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    'access-control-allow-headers': 'content-type',
    'access-control-max-age': '86400',
    vary: 'origin',
  };
}

function roomStub(env: Env, code: string): DurableObjectStub<Room> {
  return env.ROOM.get(env.ROOM.idFromName(code));
}

export default {
  async fetch(req: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;
    const ip = ipOf(req);

    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: { ...SEC_HDRS, ...corsHeaders(req, env) } });
    }

    /* ---------- room registration ---------- */
    if (path === '/api/rooms' && req.method === 'POST') {
      if (!secretAvailable(env)) {
        return json({ error: 'unavailable', message: 'server is not configured' }, 503, corsHeaders(req, env));
      }
      if (!rateOk(rl, `create:${ip}`, RL_ROOM_CREATE.max, RL_ROOM_CREATE.windowMs)) {
        return json({ error: 'rate-limited', message: 'too many rooms created from this network' }, 429, corsHeaders(req, env));
      }
      const body = await req.json<{ hostName?: string; appVersion?: string; maxPhones?: number }>().catch(() => null);
      const hostName = String(body?.hostName ?? 'Host').slice(0, 40) || 'Host';
      const maxPhones = Math.max(2, Math.min(64, Number(body?.maxPhones ?? env.MAX_PHONES_PER_ROOM ?? DEFAULT_MAX_PHONES) || DEFAULT_MAX_PHONES));

      // reserve a code: DO register() rejects collisions, retry a few times
      for (let attempt = 0; attempt < 8; attempt++) {
        const code = makeCode();
        const roomId = crypto.randomUUID();
        const stub = roomStub(env, code);
        const r = await stub.fetch('https://do.internal/internal/register', {
          method: 'POST',
          body: JSON.stringify({ code, hostName, createdAt: Date.now(), maxPhones, roomId }),
        });
        if (r.status === 409) continue;
        if (!r.ok) return json({ error: 'internal' }, 502, corsHeaders(req, env));
        const expiresAt = Date.now() + ROOM_TOKEN_TTL_MS;
        const hostToken = await signHostToken(env.HOST_TOKEN_SECRET || env.HOST_SECRET || 'dev-insecure-secret', code, roomId, expiresAt);
        return json({ code, hostToken, expiresAt }, 201, corsHeaders(req, env));
      }
      return json({ error: 'internal', message: 'could not allocate a room code' }, 500, corsHeaders(req, env));
    }

    /* ---------- public room info (join screen live preview) ---------- */
    const roomMatch = CODE_API_RE.exec(path);
    if (roomMatch && req.method === 'GET') {
      if (banned(ip) || !rateOk(rl, `info:${ip}`, RL_ROOM_INFO.max, RL_ROOM_INFO.windowMs)) {
        return json({ error: 'rate-limited' }, 429, corsHeaders(req, env));
      }
      const code = roomMatch[1]!.toUpperCase();
      if (!CODE_RE.test(code)) return json({ error: 'bad-code' }, 400, corsHeaders(req, env));
      const stub = roomStub(env, code);
      const r = await stub.fetch('https://do.internal/internal/info');
      const body = await r.json().catch(() => ({ error: 'internal' }));
      if (r.status === 404) {
        // repeated bad-code probing → temporary IP ban
        if (!rateOk(rl, `badcode:${ip}`, RL_BAD_CODE.max, RL_BAD_CODE.windowMs)) {
          bannedUntil.set(ip, Date.now() + RL_BAD_CODE.banMs);
        }
      }
      return json(body, r.status, corsHeaders(req, env));
    }

    /* ---------- observability (bearer-gated) ----------
     * Aggregate counters reported by every room DO to the '__stats__' stub:
     * rooms created/expired (+causes), phones seated/left, join failures
     * by reason. Disabled unless STATS_TOKEN is configured — same
     * fail-closed posture as the host secret. */
    if (path === '/api/stats' && req.method === 'GET') {
      if (!env.STATS_TOKEN) {
        return json({ error: 'unavailable', message: 'stats not configured' }, 503, corsHeaders(req, env));
      }
      if (req.headers.get('authorization') !== `Bearer ${env.STATS_TOKEN}`) {
        return json({ error: 'unauthorized' }, 401, corsHeaders(req, env));
      }
      const stub = env.ROOM.get(env.ROOM.idFromName('__stats__'));
      const r = await stub.fetch('https://do.internal/internal/stats');
      return json(await r.json().catch(() => ({ error: 'internal' })), r.status, corsHeaders(req, env));
    }

    /* ---------- websockets ---------- */
    if ((path === '/ws/host' || path === '/ws/phone') && req.method === 'GET') {
      if (path === '/ws/host') {
        // the host authenticates with a signed token — a bad-code ban must
        // never lock the host out of its own party, so no banned() check here
        if (!secretAvailable(env)) return json({ error: 'unavailable' }, 503);
        if (!rateOk(rl, `wshost:${ip}`, RL_WS_HOST.max, RL_WS_HOST.windowMs)) {
          return json({ error: 'rate-limited' }, 429);
        }
      } else if (banned(ip) || !rateOk(rl, `wsphone:${ip}`, RL_WS_PHONE.max, RL_WS_PHONE.windowMs)) {
        return json({ error: 'rate-limited' }, 429);
      }
      const code = (url.searchParams.get('code') ?? '').toUpperCase();
      if (!CODE_RE.test(code)) {
        if (!rateOk(rl, `badcode:${ip}`, RL_BAD_CODE.max, RL_BAD_CODE.windowMs)) {
          bannedUntil.set(ip, Date.now() + RL_BAD_CODE.banMs);
        }
        return json({ error: 'bad-code' }, 400);
      }
      // pass through — the DO decides (404 phones on dead rooms, 101 for valid)
      return roomStub(env, code).fetch(req);
    }

    /* ---------- health ---------- */
    if (path === '/api/health') {
      return json({ ok: true, service: 'uq-play', version: APP_VERSION, commit: APP_COMMIT, ts: Date.now() });
    }

    /* ---------- join deep-link head rewrite (/<CODE>) ----------
     * WhatsApp/iMessage unfurl the invite URL before anyone loads the app —
     * a generic "UQ STAGE" card tells them nothing. Serve the SPA index with
     * room-specific <title>/OG tags: "Join Ben's Stage". Rooms that 404 fall
     * through to the generic card. */
    const joinMatch = CODE_PATH_RE.exec(path);
    if (joinMatch && req.method === 'GET') {
      const code = joinMatch[1]!;
      let hostName: string | null = null;
      const r = await roomStub(env, code).fetch('https://do.internal/internal/info');
      if (r.ok) hostName = ((await r.json().catch(() => ({}))) as { hostName?: string }).hostName ?? null;
      const assetRes = await env.ASSETS.fetch(req);
      const res = new Response(assetRes.body, assetRes);
      for (const [k, v] of Object.entries(ASSET_HDRS)) res.headers.set(k, v);
      return rewriteJoinHead(res, code, hostName, url.origin);
    }

    // static assets handle everything else — they get the security headers
    // too, plus a CSP sized to what the controller actually loads (self +
    // data/blob images, blob media, wss)
    const assetRes = await env.ASSETS.fetch(req);
    const res = new Response(assetRes.body, assetRes);
    for (const [k, v] of Object.entries(ASSET_HDRS)) res.headers.set(k, v);
    return res;
  },
} satisfies ExportedHandler<Env>;

function escAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Swap the generic join-page head for room-specific title + OG/Twitter meta. */
function rewriteJoinHead(res: Response, code: string, hostName: string | null, origin: string): Response {
  const title = hostName ? `Join ${hostName}’s Stage` : 'Join the Stage — UQ STAGE';
  const desc = hostName
    ? `${hostName} is hosting karaoke — grab the mic from your phone, no app needed. Room code ${code}.`
    : 'Join a UQ STAGE karaoke room from your phone — no app, no install.';
  const meta =
    `<meta property="og:type" content="website">` +
    `<meta property="og:title" content="${escAttr(title)}">` +
    `<meta property="og:description" content="${escAttr(desc)}">` +
    `<meta property="og:url" content="${escAttr(`${origin}/${code}`)}">` +
    `<meta name="twitter:card" content="summary">` +
    `<meta name="twitter:title" content="${escAttr(title)}">` +
    `<meta name="twitter:description" content="${escAttr(desc)}">`;
  return new HTMLRewriter()
    .on('title', {
      element(e) { e.setInnerContent(title); },
    })
    .on('head', {
      element(e) { e.append(meta, { html: true }); },
    })
    .transform(res);
}
