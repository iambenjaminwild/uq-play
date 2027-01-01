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
const RL_CARD_UPLOAD = { max: 20, windowMs: 60 * 60 * 1000 };
const RL_FEEDBACK = { max: 5, windowMs: 60 * 60 * 1000 };
const FEEDBACK_MAX_BYTES = 8 * 1024;
const CARD_MAX_BYTES = 2 * 1024 * 1024;
// the night-recap card is always rendered at this exact size — anything else
// is someone else uploading, not our card
const CARD_W = 1080;
const CARD_H = 1920;
// new objects per day, fleet-wide — keeps the free R2 write allowance safe.
// Counted in CARD_COUNT KV; the 1k/day KV write limit is itself a hard ceiling.
const CARD_DAILY_CAP = 800;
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

    /* ---------- share cards ----------
     * POST /api/cards stores a night-recap PNG and hands back a short link.
     * The id is a content hash — the same card always maps to the same URL,
     * so re-sharing is idempotent and there's no write amplification.
     * GET /c/<id> serves a tiny page whose OG image points at the PNG so the
     * link unfurls properly in chats. */
    if (path === '/api/cards' && req.method === 'POST') {
      if (!env.CARDS) return json({ error: 'unavailable', message: 'card storage not configured' }, 503, corsHeaders(req, env));
      if (!rateOk(rl, `card:${ip}`, RL_CARD_UPLOAD.max, RL_CARD_UPLOAD.windowMs)) {
        return json({ error: 'rate-limited', message: 'too many cards uploaded from this network' }, 429, corsHeaders(req, env));
      }
      const buf = new Uint8Array(await req.arrayBuffer());
      // PNG signature + IHDR: only our exact card geometry gets stored —
      // keeps this endpoint from becoming public image hosting
      const isPng = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47
        && buf[12] === 0x49 && buf[13] === 0x48 && buf[14] === 0x44 && buf[15] === 0x52;
      const w = (buf[16]! << 24) | (buf[17]! << 16) | (buf[18]! << 8) | buf[19]!;
      const h = (buf[20]! << 24) | (buf[21]! << 16) | (buf[22]! << 8) | buf[23]!;
      if (buf.length < 100 || buf.length > CARD_MAX_BYTES || !isPng || w !== CARD_W || h !== CARD_H) {
        return json({ error: 'bad-image', message: 'expected the UQ STAGE recap card PNG' }, 400, corsHeaders(req, env));
      }
      const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', buf)))
        .map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 10);
      const key = `cards/${hash}.png`;
      if (!(await env.CARDS.head(key))) {
        // global daily cap — a burst of uploads shouldn't eat the month's
        // free R2 writes in a day. Counter lives in KV (self-expiring key).
        if (env.CARD_COUNT) {
          const day = new Date().toISOString().slice(0, 10);
          const ckey = `cards/day/${day}`;
          const used = parseInt((await env.CARD_COUNT.get(ckey)) ?? '0', 10);
          if (used >= CARD_DAILY_CAP) {
            return json({ error: 'cap-reached', message: 'daily card limit reached — share or save the image instead' }, 503, corsHeaders(req, env));
          }
          await env.CARD_COUNT.put(ckey, String(used + 1), { expirationTtl: 48 * 60 * 60 });
        }
        await env.CARDS.put(key, buf, { httpMetadata: { contentType: 'image/png' } });
      }
      return json({ id: hash, url: `${url.origin}/c/${hash}` }, 200, corsHeaders(req, env));
    }

    const cardImgMatch = /^\/api\/cards\/([a-f0-9]{10})\.png$/.exec(path);
    if (cardImgMatch && (req.method === 'GET' || req.method === 'HEAD')) {
      const obj = env.CARDS ? await env.CARDS.get(`cards/${cardImgMatch[1]}.png`) : null;
      if (!obj) return new Response('not found', { status: 404, headers: SEC_HDRS });
      return new Response(obj.body, {
        headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=31536000, immutable', ...SEC_HDRS },
      });
    }

    const cardPageMatch = /^\/c\/([a-f0-9]{10})$/.exec(path);
    if (cardPageMatch && (req.method === 'GET' || req.method === 'HEAD')) {
      const id = cardPageMatch[1]!;
      const exists = !!env.CARDS && (await env.CARDS.head(`cards/${id}.png`)) !== null;
      return new Response(cardPage(id, url.origin, exists), {
        status: exists ? 200 : 404,
        headers: { 'content-type': 'text/html; charset=utf-8', ...ASSET_HDRS, 'cache-control': 'public, max-age=3600' },
      });
    }

    /* ---------- feedback → Resend → bugs@ ----------
     * POST /api/feedback { description, diagnostics? } — the phone's "Send
     * report" path that doesn't need GitHub. Rate-limited per IP, body
     * size-capped; forwarded as plain text email. No user content is
     * accepted beyond the description + the diagnostics blob the client
     * already shows in-app. */
    if (path === '/api/feedback' && req.method === 'POST') {
      if (!env.RESEND_API_KEY) {
        return json({ error: 'unavailable', message: 'report sending is not configured — use the email fallback' }, 503, corsHeaders(req, env));
      }
      if (!rateOk(rl, `feedback:${ip}`, RL_FEEDBACK.max, RL_FEEDBACK.windowMs)) {
        return json({ error: 'rate-limited', message: 'too many reports from this network — try the email fallback' }, 429, corsHeaders(req, env));
      }
      const raw = await req.text();
      if (!raw || raw.length > FEEDBACK_MAX_BYTES) {
        return json({ error: 'too-large', message: 'report too large' }, 413, corsHeaders(req, env));
      }
      const body = JSON.parse(raw) as { description?: string; diagnostics?: unknown };
      const desc = (body.description ?? '').trim();
      if (desc.length < 10 || desc.length > 2000) {
        return json({ error: 'bad-report', message: 'description must be 10–2000 characters' }, 400, corsHeaders(req, env));
      }
      const diag = body.diagnostics ? JSON.stringify(body.diagnostics).slice(0, 4000) : '';
      const text = [
        `UQ PLAY report (${new Date().toISOString()})`,
        `ip=${ip} version=${APP_VERSION} commit=${APP_COMMIT}`,
        '',
        desc,
        diag ? `\n--- diagnostics ---\n${diag}` : '',
      ].join('\n');
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${env.RESEND_API_KEY}` },
        body: JSON.stringify({
          from: env.FEEDBACK_FROM ?? 'UQ Play <feedback@benjaminwild.co.uk>',
          to: [env.FEEDBACK_TO ?? 'bugs@benjaminwild.co.uk'],
          subject: `UQ Play report: ${desc.slice(0, 60)}${desc.length > 60 ? '…' : ''}`,
          text,
        }),
      });
      if (!r.ok) {
        return json({ error: 'send-failed', message: 'could not send right now — try the email fallback' }, 502, corsHeaders(req, env));
      }
      return json({ ok: true }, 200, corsHeaders(req, env));
    }

    /* ---------- landing-page feedback → GitHub issue + Resend ----------
     * POST /api/site-feedback { type, title, description, email?, page?, captcha }
     * — the ultraqueue.benjaminwild.co.uk support/roadmap popup for visitors
     * without a GitHub account. reCAPTCHA-verified, rate-limited, size-capped.
     * Files a public issue (no IPs/emails in the public body — reporter email
     * only if they explicitly share it) and emails a copy. */
    if (path === '/api/site-feedback' && req.method === 'POST') {
      const cors = corsHeaders(req, env);
      if (!env.RECAPTCHA_SECRET || (!env.GITHUB_TOKEN && !env.RESEND_API_KEY)) {
        return json({ error: 'unavailable', message: 'submissions are not configured right now' }, 503, cors);
      }
      if (!rateOk(rl, `sitefb:${ip}`, RL_FEEDBACK.max, RL_FEEDBACK.windowMs)) {
        return json({ error: 'rate-limited', message: 'too many submissions from this network — try again later' }, 429, cors);
      }
      const raw = await req.text();
      if (!raw || raw.length > FEEDBACK_MAX_BYTES * 2) {
        return json({ error: 'too-large', message: 'submission too large' }, 413, cors);
      }
      const body = JSON.parse(raw) as {
        type?: string; title?: string; description?: string;
        email?: string; page?: string; captcha?: string;
      };
      const type = body.type === 'bug' ? 'bug' : 'feature';
      const title = (body.title ?? '').trim();
      const desc = (body.description ?? '').trim();
      const email = (body.email ?? '').trim().slice(0, 120);
      const page = (body.page ?? '').trim().slice(0, 200);
      if (title.length < 4 || title.length > 140) {
        return json({ error: 'bad-title', message: 'title must be 4–140 characters' }, 400, cors);
      }
      if (desc.length < 10 || desc.length > 4000) {
        return json({ error: 'bad-report', message: 'description must be 10–4000 characters' }, 400, cors);
      }
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return json({ error: 'bad-email', message: 'email address does not look valid' }, 400, cors);
      }
      if (!body.captcha) {
        return json({ error: 'bad-captcha', message: 'missing captcha token' }, 400, cors);
      }
      const capRes = await fetch('https://www.google.com/recaptcha/api/siteverify', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: `secret=${encodeURIComponent(env.RECAPTCHA_SECRET)}&response=${encodeURIComponent(body.captcha)}`,
      });
      const cap = await capRes.json().catch(() => null) as {
        success?: boolean; score?: number; action?: string; 'error-codes'?: string[];
      } | null;
      if (!cap?.success) {
        return json({ error: 'bad-captcha', message: 'captcha verification failed — please retry' }, 403, cors);
      }
      if (cap.action && cap.action !== 'site_feedback') {
        return json({ error: 'bad-captcha', message: 'captcha action mismatch' }, 403, cors);
      }
      if (typeof cap.score === 'number' && cap.score < 0.5) {
        return json({ error: 'bad-captcha', message: 'captcha score too low — if you are human, please retry' }, 403, cors);
      }

      const kindLabel = type === 'bug' ? 'Bug report' : 'Feature request';
      const channels: string[] = [];

      // public issue — never include the reporter's IP; email only when shared
      const ghBody = [
        desc,
        '',
        '---',
        `*Submitted from ${page || 'the website'} via the ${type === 'bug' ? 'bug report' : 'feature request'} form.*`,
        email ? `
**Reporter contact (shared with consent):** ${email}` : '',
      ].filter(Boolean).join('\n');
      let ghOk = false;
      if (env.GITHUB_TOKEN) {
        const repo = env.GITHUB_REPO ?? 'iambenjaminwild/uq';
        const gh = await fetch(`https://api.github.com/repos/${repo}/issues`, {
          method: 'POST',
          headers: {
            authorization: `Bearer ${env.GITHUB_TOKEN}`,
            accept: 'application/vnd.github+json',
            'content-type': 'application/json',
            'user-agent': 'uq-play-site-feedback',
          },
          body: JSON.stringify({
            title: title.slice(0, 140),
            body: ghBody,
            labels: [type === 'bug' ? 'bug' : 'enhancement', 'from-website', 'needs-triage'],
          }),
        });
        ghOk = gh.ok;
        if (ghOk) channels.push('github');
      }

      if (env.RESEND_API_KEY) {
        const text = [
          `UQ site ${kindLabel.toLowerCase()} (${new Date().toISOString()})`,
          `ip=${ip} page=${page || 'unknown'} email=${email || 'not given'}`,
          '',
          title,
          '',
          desc,
        ].join('\n');
        const r = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${env.RESEND_API_KEY}` },
          body: JSON.stringify({
            from: env.FEEDBACK_FROM ?? 'UQ Play <feedback@benjaminwild.co.uk>',
            to: [env.FEEDBACK_TO ?? 'bugs@benjaminwild.co.uk'],
            subject: `[site] ${kindLabel}: ${title.slice(0, 70)}${title.length > 70 ? '…' : ''}`,
            text,
          }),
        });
        if (r.ok) channels.push('email');
      }

      if (!channels.length) {
        return json({ error: 'send-failed', message: 'could not submit right now — please try again later' }, 502, cors);
      }
      return json({ ok: true, channels, github: ghOk }, 200, cors);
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

/** Share-card landing page — unfurls the PNG via OG/Twitter meta and shows
 *  it big with a join CTA. Served for /c/<id>; id is a hex content hash. */
function cardPage(id: string, origin: string, exists: boolean): string {
  const img = `${origin}/api/cards/${id}.png`;
  const title = exists ? 'UQ STAGE — night recap' : 'UQ STAGE — card not found';
  const desc = exists
    ? 'Karaoke night scores, awards and highlights from a UQ STAGE room.'
    : 'This share card has expired or never existed.';
  const body = exists
    ? `<img class="card" src="/api/cards/${id}.png" alt="UQ STAGE night recap card" width="512">
       <a class="cta" href="/">Join a stage yourself — play.benjaminwild.co.uk</a>`
    : `<h1>Card not found</h1>
       <p class="muted">This share card has expired — cards are kept for 30 days.</p>
       <a class="cta" href="/">UQ STAGE</a>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escAttr(title)}</title>
<meta property="og:type" content="website">
<meta property="og:title" content="${escAttr(title)}">
<meta property="og:description" content="${escAttr(desc)}">
<meta property="og:url" content="${escAttr(`${origin}/c/${id}`)}">
${exists ? `<meta property="og:image" content="${escAttr(img)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:image" content="${escAttr(img)}">` : ''}
<meta name="theme-color" content="#7c3aed">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<style>
  * { box-sizing: border-box; margin: 0; }
  body {
    min-height: 100svh; display: flex; flex-direction: column;
    align-items: center; justify-content: center; gap: 22px;
    padding: 24px; text-align: center;
    font-family: system-ui, -apple-system, 'Segoe UI', sans-serif;
    background:
      radial-gradient(circle at 10% 0%, rgba(237,41,181,.10), transparent 40%),
      radial-gradient(circle at 95% 8%, rgba(121,0,232,.10), transparent 44%),
      #150b2c;
    color: #f3eeff;
  }
  .card { max-width: min(512px, 92vw); height: auto; border-radius: 18px; box-shadow: 0 24px 70px rgba(0,0,0,.55); }
  .cta {
    display: inline-block; padding: 13px 22px; border-radius: 12px;
    background: linear-gradient(135deg, #ec4899, #8b5cf6); color: #fff;
    font-weight: 700; text-decoration: none;
  }
  .muted { color: #b9a8d8; }
  h1 { font-size: 1.4rem; }
</style>
</head>
<body>${body}</body>
</html>`;
}
