/**
 * Room — one SQLite-backed Durable Object per room code.
 *
 * Responsibilities (deliberately dumb — no game logic):
 * - host WebSocket: first message must be `hello` with a valid HMAC hostToken
 * - phone WebSockets: `join` assigns a playerId; reconnects may reclaim a seat
 *   with playerId + playerToken
 * - forwards: phone → host (stamping playerId), host → phone(s)
 * - heartbeat: host must send any valid message ≥ every 20s; room expires
 *   5min after the last host message and 12h after creation (DO alarm)
 * - rate/size limits per connection; per-IP seat cap
 *
 * Uses WebSocket hibernation: socket state lives in `serializeAttachment`,
 * room state in ctx.storage, so idle rooms hibernate for free.
 */
import { DurableObject } from 'cloudflare:workers';
import {
  CODE_RE,
  MAX_INBOUND_MESSAGE_BYTES,
  MAX_MESSAGE_BYTES,
  errorEnvelope,
  envelope,
  parseMessage,
  sendJson,
  type Envelope,
  type Message,
} from '@uq-play/protocol';
import { signPlayerToken, verifyHostToken, verifyPlayerToken } from './auth';

export interface Env {
  ROOM: DurableObjectNamespace<Room>;
  ASSETS: Fetcher;
  CARDS?: R2Bucket;
  CARD_COUNT?: KVNamespace;
  HOST_TOKEN_SECRET: string;
  /** previous secret, accepted for token verification only while rotating.
   *  Remove ~12h after setting (max token lifetime). */
  HOST_TOKEN_SECRET_PREV?: string;
  /** comma-separated origins allowed to call /api (strict CORS) */
  ALLOWED_ORIGINS?: string;
  /** optional overrides */
  MAX_PHONES_PER_ROOM?: string;
  ROOM_TTL_SECONDS?: string;
  HOST_SECRET?: string; // dev fallback when HOST_TOKEN_SECRET unset
  /** 'dev' enables the insecure secret fallback; anything else fails closed */
  ENVIRONMENT?: string;
  /** bearer token for GET /api/stats — unset = endpoint disabled */
  STATS_TOKEN?: string;
  /** Resend API key — unset disables POST /api/feedback (client falls back to mailto) */
  RESEND_API_KEY?: string;
  /** feedback sender/recipient overrides */
  FEEDBACK_FROM?: string;
  FEEDBACK_TO?: string;
  /** legacy reCAPTCHA secret — unset disables POST /api/site-feedback */
  RECAPTCHA_SECRET?: string;
  /** token used to file landing-page submissions as GitHub issues */
  GITHUB_TOKEN?: string;
  /** owner/repo override for issue filing (default iambenjaminwild/uq) */
  GITHUB_REPO?: string;
}

interface SocketMeta {
  role: 'host' | 'phone';
  authed: boolean;
  playerId?: string;
  name?: string;
  ip?: string;
  /** token bucket */
  tokens: number;
  tokensAt: number;
  strikes: number;
  lastPitchAt: number;
}

interface RoomInfo {
  code: string;
  hostName: string;
  createdAt: number;
  maxPhones: number;
  /** per-registration nonce — tokens bind to this room instance, so
   *  credentials die when a code expires and is re-registered. */
  roomId?: string;
  /** host-set admission policy — see the `settings` message */
  locked?: boolean;
  /** legacy plaintext PIN — migrated to pinHash on first read */
  pin?: string;
  /** SHA-256(`${code}:${pin}`) hex — never the raw PIN */
  pinHash?: string;
}

interface SeatInfo {
  playerId: string;
  name: string;
  joinedAt: number;
  lastSeen: number;
}

/** Two guests may pick the same display name — suffix the newcomer
 *  ("Ben" → "Ben 2") so the host's roster and scoring stay unambiguous.
 *  Case-insensitive comparison against live seats only. */
function dedupeName(name: string, seats: Map<string, SeatInfo>): string {
  const taken = new Set([...seats.values()].map(s => s.name.trim().toLowerCase()));
  if (!taken.has(name.trim().toLowerCase())) return name;
  for (let i = 2; ; i++) {
    const candidate = `${name} ${i}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

/** host-outage grace: phones see host-status online:false and seats stay,
 *  the room only dies if the host stays silent this long */
const HOST_GRACE_MS = 5 * 60_000;
/** a DO that never received a room registration gets reaped fast */
const EMPTY_ROOM_EXPIRY_MS = 60_000;
const ROOM_MAX_AGE_MS = 12 * 60 * 60 * 1000;
const HOST_AUTH_DEADLINE_MS = 10_000;
const ALARM_GRAIN_MS = 15_000;
/** per-connection token bucket: N messages per 10s window */
const BUCKET = { size: 240, refillMs: 10_000 };
/** authenticated hosts legitimately emit high-rate traffic — state broadcasts,
 *  ~10Hz stage:live telemetry, and per-phone pitch re-fanout (~70Hz × seats) —
 *  a phone-sized bucket would strike the host mid-song */
const HOST_BUCKET = { size: 10_000, refillMs: 10_000 };
/** Hosts are authenticated and legitimately emit fat payloads — a `state`
 *  broadcast carrying photo avatars, or a `res` proxying a big REST response,
 *  easily passes the 64 KiB phone cap. Killing the host socket for it took
 *  the whole night down (every phone saw "stage offline"), so hosts get a
 *  much bigger budget that only guards DO memory. */
const HOST_MAX_MESSAGE_BYTES = MAX_INBOUND_MESSAGE_BYTES;
const MAX_STRIKES = 5;
const PITCH_MIN_INTERVAL_MS = 15; // ~66fps ceiling per phone
/** per-IP seat cap scales with the room — parties on one Wi-Fi are the norm —
 *  floor of 8, else half the room's maxPhones */
const MIN_SEATS_PER_IP = 8;

/* ---------- PIN admission hardening ---------- */

/** PINs are never stored or compared in plaintext — a wrong guess shouldn't
 *  hand the relay a copy of the real code. Salted with the room code so a
 *  precomputed digest is useless across rooms. */
async function pinDigest(code: string, pin: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${code}:${pin}`));
  return [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/** constant-time string compare — the early-exit of !== would leak how much
 *  of the digest matched */
function digestMatches(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

interface PinFailTrack { n: number; until: number }

/** escalating lockout — a 4-digit PIN has 10k values; without this the
 *  per-socket token bucket alone brute-forces one in ~7 minutes */
function pinLockMs(failures: number): number {
  if (failures >= 15) return 10 * 60_000;
  if (failures >= 10) return 2 * 60_000;
  if (failures >= 5) return 30_000;
  return 0;
}
const DEFAULT_MAX_PHONES = 32;
/** name of the one DO instance that aggregates /api/stats counters */
const STATS_DO_NAME = '__stats__';

/** aggregate counters kept by the stats DO — see /api/stats */
interface StatsCounters {
  roomsCreated: number;
  roomsExpired: number;
  phonesSeated: number;
  phonesLeft: number;
  joinFailures: Record<string, number>;
  expiries: Record<string, number>;
}
function emptyStats(): StatsCounters {
  return { roomsCreated: 0, roomsExpired: 0, phonesSeated: 0, phonesLeft: 0, joinFailures: {}, expiries: {} };
}
function bump(stats: StatsCounters, kind: string, reason?: string): void {
  switch (kind) {
    case 'room.created': stats.roomsCreated++; break;
    case 'room.expired':
      stats.roomsExpired++;
      stats.expiries[reason ?? 'unknown'] = (stats.expiries[reason ?? 'unknown'] ?? 0) + 1;
      break;
    case 'phone.seated': stats.phonesSeated++; break;
    case 'phone.left': stats.phonesLeft++; break;
    case 'join.failed':
      stats.joinFailures[reason ?? 'unknown'] = (stats.joinFailures[reason ?? 'unknown'] ?? 0) + 1;
      break;
  }
}

export class Room extends DurableObject<Env> {
  private hostAt = 0; // when the current (unauthed) host socket connected
  // memory-cached host activity timestamp — durable flush is throttled so
  // high-rate host traffic (state broadcasts, pitch forwards) doesn't turn
  // into a storage write per message
  private lastHostMsgAt = 0;
  /** serializes join handling — see the 'join' case in onPhoneMessage */
  private joinChain: Promise<unknown> = Promise.resolve();
  /** PIN brute-force counters — per source IP plus a room-wide total, both
   *  fed into escalating lockouts (see pinLockMs) */
  private pinFailsByIp = new Map<string, PinFailTrack>();
  private roomPinFails: PinFailTrack = { n: 0, until: 0 };
  private lastHostMsgFlushed = 0;

  /* ---------- storage helpers ---------- */

  /** best-effort event → the '__stats__' DO — never breaks a join over it */
  private report(kind: string, reason?: string): void {
    const stub = this.env.ROOM.get(this.env.ROOM.idFromName(STATS_DO_NAME));
    this.ctx.waitUntil(
      stub.fetch('https://do.internal/internal/stats-event', {
        method: 'POST',
        body: JSON.stringify({ kind, reason }),
      }).then(() => undefined).catch(() => undefined),
    );
  }

  private async info(): Promise<RoomInfo | null> {
    const info = (await this.ctx.storage.get<RoomInfo>('info')) ?? null;
    // migrate legacy plaintext PINs — hash and persist once
    if (info?.pin !== undefined) {
      if (info.pin) info.pinHash = await pinDigest(info.code, info.pin);
      delete info.pin;
      await this.ctx.storage.put('info', info);
    }
    return info;
  }

  private async seats(): Promise<Map<string, SeatInfo>> {
    // per-seat keys — the old single 'seats' blob meant every join rewrote
    // the whole map; with seat:<id> keys a join is one small write, which
    // matters once audience mode pushes seat counts up
    const rows = await this.ctx.storage.list<SeatInfo>({ prefix: 'seat:' });
    const seats = new Map<string, SeatInfo>();
    for (const [k, v] of rows) seats.set(k.slice(5), v);
    const legacy = await this.ctx.storage.get<Map<string, SeatInfo>>('seats');
    if (legacy) {
      for (const s of legacy.values()) {
        seats.set(s.playerId, s);
        await this.ctx.storage.put(`seat:${s.playerId}`, s);
      }
      await this.ctx.storage.delete('seats');
    }
    return seats;
  }

  /** playerIds the host removed — persisted so a stored seat token can't
   *  silently rejoin a room it was kicked from */
  private async kicked(): Promise<string[]> {
    return (await this.ctx.storage.get<string[]>('kicked')) ?? [];
  }

  private async lastHostMsg(): Promise<number> {
    if (!this.lastHostMsgAt) {
      this.lastHostMsgAt = (await this.ctx.storage.get<number>('lastHostMsg')) ?? 0;
    }
    return this.lastHostMsgAt;
  }

  /** Mark host activity in memory; persist at most once per 10s. The room
   *  reaper only needs ~grain accuracy on the silence timeout. */
  private touchHostMsg(): void {
    const now = Date.now();
    this.lastHostMsgAt = now;
    if (now - this.lastHostMsgFlushed >= 10_000) {
      this.lastHostMsgFlushed = now;
      void this.ctx.storage.put('lastHostMsg', now);
    }
  }

  /** Fails closed outside dev: with no configured secret this returns '',
   *  which makes every host/player token fail verify rather than become
   *  forgeable under a known fallback value. */
  private secret(): string {
    return this.env.HOST_TOKEN_SECRET || this.env.HOST_SECRET ||
      (this.env.ENVIRONMENT === 'dev' ? 'dev-insecure-secret' : '');
  }

  /** Secrets accepted for verification — the current secret plus the
   *  previous one while a rotation is in flight (tokens live 12h; drop
   *  HOST_TOKEN_SECRET_PREV after that window). Signing always uses
   *  secret() (the current one) only. */
  private verifySecrets(): string[] {
    const cur = this.secret();
    const prev = this.env.HOST_TOKEN_SECRET_PREV;
    return prev && prev !== cur ? [cur, prev] : [cur];
  }

  /* ---------- HTTP entry (WS upgrade) ---------- */

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    // internal worker→DO calls (never reachable from clients — index.ts only
    // forwards /ws/* paths to this stub)
    if (url.pathname === '/internal/register' && req.method === 'POST') {
      const body = await req.json<RoomInfo>().catch(() => null);
      if (!body?.code || !body?.hostName) return Response.json({ error: 'bad-request' }, { status: 400 });
      try {
        await this.register(body);
        return Response.json({ ok: true });
      } catch {
        return Response.json({ error: 'code-in-use' }, { status: 409 });
      }
    }
    if (url.pathname === '/internal/info' && req.method === 'GET') {
      const info = await this.info();
      if (!info) return Response.json({ error: 'room-not-found' }, { status: 404 });
      const livePhones = this.ctx.getWebSockets().filter(s => (s.deserializeAttachment() as SocketMeta | null)?.role === 'phone').length;
      return Response.json({
        code: info.code,
        hostName: info.hostName,
        hostOnline: !!(await this.ctx.storage.get<boolean>('hostConnected')),
        phones: livePhones,
        maxPhones: info.maxPhones,
        locked: !!info.locked,
        requiresPin: !!info.pinHash,
      });
    }

    /* stats collector — a dedicated stub ('__stats__') aggregates events every
     * room DO reports. Served by this same class; index.ts only ever routes
     * these paths to the stats stub. */
    if (url.pathname === '/internal/stats-event' && req.method === 'POST') {
      const ev = await req.json<{ kind?: string; reason?: string }>().catch(() => null);
      if (!ev?.kind) return Response.json({ error: 'bad-request' }, { status: 400 });
      const stats = (await this.ctx.storage.get<StatsCounters>('stats')) ?? emptyStats();
      bump(stats, ev.kind, ev.reason);
      await this.ctx.storage.put('stats', stats);
      return Response.json({ ok: true });
    }
    if (url.pathname === '/internal/stats' && req.method === 'GET') {
      return Response.json({
        ts: Date.now(),
        ...((await this.ctx.storage.get<StatsCounters>('stats')) ?? emptyStats()),
      });
    }

    const code = (url.searchParams.get('code') ?? '').toUpperCase();
    if (!CODE_RE.test(code)) return Response.json({ error: 'bad-code' }, { status: 400 });
    if (req.headers.get('Upgrade') !== 'websocket') {
      return Response.json({ error: 'websocket required' }, { status: 426 });
    }
    const role = url.pathname.endsWith('/ws/host') ? 'host' : 'phone';
    const ip = req.headers.get('cf-connecting-ip') ?? 'unknown';

    if (role === 'phone' && !(await this.info())) {
      return Response.json({ error: 'room-not-found' }, { status: 404 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair) as [WebSocket, WebSocket];
    this.ctx.acceptWebSocket(server);
    const meta: SocketMeta = {
      role,
      authed: role === 'phone', // phones don't need a token; join gates them
      ip,
      tokens: BUCKET.size,
      tokensAt: Date.now(),
      strikes: 0,
      lastPitchAt: 0,
    };
    server.serializeAttachment(meta);
    if (role === 'host') this.hostAt = Date.now();
    await this.ensureAlarm();
    return new Response(null, { status: 101, webSocket: client });
  }

  /* ---------- websocket handlers ---------- */

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const meta = (ws.deserializeAttachment() ?? null) as SocketMeta | null;
    if (!meta) { ws.close(1011, 'no meta'); return; }

    const maxBytes = meta.role === 'host' ? HOST_MAX_MESSAGE_BYTES : MAX_MESSAGE_BYTES;
    if (typeof raw !== 'string' || raw.length > maxBytes) {
      // Oversize is dropped, never fatal — a legit payload shouldn't end the
      // night. Phones still burn a strike so a spammer dies at MAX_STRIKES.
      if (meta.role === 'host') {
        sendJson(ws, errorEnvelope('too-large', `max ${maxBytes} bytes`));
        return;
      }
      return this.strike(ws, meta, errorEnvelope('too-large', `max ${maxBytes} bytes`), false);
    }
    if (!this.bucketTake(meta)) {
      return this.strike(ws, meta, errorEnvelope('rate-limited', 'slow down'), false);
    }

    const parsed = parseMessage(raw, maxBytes);
    if (!parsed.ok) {
      // A malformed message from the authenticated host drops with an error
      // echo rather than closing the socket — a host bug shouldn't end the
      // night. Phone parse failures stay fatal (abuse guard).
      if (meta.role === 'host') {
        sendJson(ws, errorEnvelope(parsed.code, parsed.error));
        return;
      }
      return this.strike(ws, meta, errorEnvelope(parsed.code, parsed.error), true);
    }
    const msg = parsed.msg;

    if (meta.role === 'host') return this.onHostMessage(ws, meta, msg);
    return this.onPhoneMessage(ws, meta, msg);
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    const meta = (ws.deserializeAttachment() ?? null) as SocketMeta | null;
    try { ws.close(code || 1000, reason || 'bye'); } catch { /* already closed */ }
    if (!meta) return;
    if (meta.role === 'host') {
      const info = await this.info();
      // host went away — tell phones; the alarm only deletes the room after
      // HOST_GRACE_MS of host silence, so a blip doesn't end the night.
      // Only declare offline when no OTHER authed host socket survives: a
      // stale socket's close event can land after its replacement already
      // re-authed, and stomping hostConnected here would lie to phones.
      // (the closing socket still appears authed in getWebSockets — exclude it)
      const anotherHost = this.ctx.getWebSockets().some(s => {
        if (s === ws) return false;
        const m = s.deserializeAttachment() as SocketMeta | null;
        return m?.role === 'host' && m.authed;
      });
      if (info && !anotherHost) {
        const caps = (await this.ctx.storage.get<string[]>('hostCaps')) ?? [];
        this.broadcastPhones(envelope('host-status', { online: false, caps }));
        await this.ctx.storage.put('hostConnected', false);
      }
    } else if (meta.playerId) {
      // keep the seat — the player token allows a clean rejoin; the host
      // decides how long a ghost seat lingers (it has its own reaper)
      const seats = await this.seats();
      const seat = seats.get(meta.playerId);
      // skip the 'left' notice when another socket already holds the seat
      // (a reconnecting phone replaced this socket)
      const stillHeld = this.playerSockets(meta.playerId).some(s => s !== ws);
      if (seat && !stillHeld) {
        seat.lastSeen = Date.now();
        await this.ctx.storage.put(`seat:${seat.playerId}`, seat);
        const host = this.hostSocket();
        if (host) sendJson(host, envelope('left', { playerId: meta.playerId, name: meta.name ?? seat.name, reason: 'disconnect' }));
      }
    }
    await this.ensureAlarm();
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    try { ws.close(1011, 'error'); } catch { /* ignore */ }
  }

  /* ---------- host messages ---------- */

  private async onHostMessage(ws: WebSocket, meta: SocketMeta, msg: Message): Promise<void> {
    if (!meta.authed) {
      if (msg.type !== 'hello' || msg.payload.role !== 'host' || !msg.payload.token) {
        ws.close(4401, 'host auth required: send hello {token}');
        return;
      }
      const roomInfo = await this.info();
      let ok = false;
      for (const s of this.verifySecrets()) {
        if (await verifyHostToken(s, roomInfo?.code ?? '', roomInfo?.roomId ?? '', msg.payload.token)) { ok = true; break; }
      }
      if (!ok) {
        sendJson(ws, errorEnvelope('bad-auth', 'invalid or expired host token'));
        ws.close(4401, 'bad host token');
        return;
      }
      // kick any previous host socket
      for (const other of this.ctx.getWebSockets()) {
        if (other === ws) continue;
        const m = other.deserializeAttachment() as SocketMeta | null;
        if (m?.role === 'host') { try { other.close(4000, 'replaced by new host'); } catch { /* ignore */ } }
      }
      meta.authed = true;
      ws.serializeAttachment(meta);
      const info = await this.info();
      if (info) {
        const caps = Array.isArray(msg.payload.caps)
          ? msg.payload.caps.filter((c): c is string => typeof c === 'string').slice(0, 64)
          : [];
        await this.ctx.storage.put('hostConnected', true);
        await this.ctx.storage.put('hostCaps', caps);
        this.broadcastPhones(envelope('host-status', { online: true, caps }));
      }
      this.touchHostMsg();
      sendJson(ws, envelope('joined', {
        playerId: 'p_host0000',
        playerToken: '',
        hostOnline: true,
        room: { code: info?.code ?? 'XXXXX', hostName: info?.hostName ?? 'host', maxPlayers: info?.maxPhones ?? DEFAULT_MAX_PHONES },
      }));
      return;
    }

    this.touchHostMsg();

    switch (msg.type) {
      case 'ping':
        sendJson(ws, envelope('pong', undefined, { id: msg.id }));
        return;
      case 'state':
        this.broadcastPhones({ ...msg, playerId: undefined });
        return;
      case 'send': {
        const { to, action } = msg.payload;
        if (to === '*') {
          this.broadcastPhones(envelope('action', action, { playerId: msg.playerId }));
        } else {
          for (const sock of this.playerSockets(to)) {
            sendJson(sock, envelope('action', action, { playerId: msg.playerId }));
          }
        }
        return;
      }
      case 'res': {
        const { to } = msg.payload;
        for (const sock of this.playerSockets(to)) {
          sendJson(sock, envelope('res', msg.payload, { id: msg.id }));
        }
        return;
      }
      case 'kick': {
        const { playerId } = msg.payload;
        const seats = await this.seats();
        if (seats.delete(playerId)) {
          await this.ctx.storage.delete(`seat:${playerId}`);
          this.report('phone.left', 'kicked');
        }
        const kicked = await this.kicked();
        kicked.push(playerId);
        await this.ctx.storage.put('kicked', kicked);
        for (const sock of this.playerSockets(playerId)) {
          sendJson(sock, errorEnvelope('kicked', 'removed by host'));
          try { sock.close(4001, 'kicked'); } catch { /* ignore */ }
        }
        return;
      }
      case 'settings': {
        // host-side admission policy — lock the room to new guests and/or
        // require a PIN at join. Stored on info so it survives restarts.
        // Ack echoes a sanitised view — never the PIN itself.
        const info = await this.info();
        if (!info) return;
        if (msg.payload.locked !== undefined) info.locked = msg.payload.locked;
        if (msg.payload.pin !== undefined) {
          // store the digest, never the PIN — and reset failure counters so a
          // host rotating the PIN isn't trapped by an attacker's lockout
          info.pinHash = msg.payload.pin ? await pinDigest(info.code, msg.payload.pin) : undefined;
          this.pinFailsByIp.clear();
          this.roomPinFails = { n: 0, until: 0 };
        }
        await this.ctx.storage.put('info', info);
        sendJson(ws, envelope('settings', { locked: !!info.locked, pin: info.pinHash ? 'set' : null }));
        return;
      }
      default:
        // hosts shouldn't send phone-side types
        this.strike(ws, meta, errorEnvelope('bad-request', `unexpected type ${msg.type} from host`), true);
    }
  }

  /* ---------- phone messages ---------- */

  private async onPhoneMessage(ws: WebSocket, meta: SocketMeta, msg: Message): Promise<void> {
    const host = this.hostSocket();

    switch (msg.type) {
      case 'hello':
        // phones don't authenticate — hello is informational only
        return;
      case 'join': {
        // serialize joins — seats() reads + seat writes interleave across
        // concurrent sockets otherwise (races on newPlayerId/dedupeName and
        // storage contention), so each join runs to completion before the next
        const task = this.joinChain.then(() => this.handleJoin(ws, meta, msg, host));
        this.joinChain = task.catch(() => {});
        await task.catch(() => {
          try { sendJson(ws, errorEnvelope('internal', 'join failed — try again')); } catch { /* ignore */ }
        });
        return;
      }
      case 'leave': {
        if (meta.playerId) {
          const seats = await this.seats();
          seats.delete(meta.playerId);
          await this.ctx.storage.delete(`seat:${meta.playerId}`);
          this.report('phone.left', 'left');
          if (host) sendJson(host, envelope('left', { playerId: meta.playerId, name: meta.name, reason: 'left' }));
        }
        ws.close(1000, 'left');
        return;
      }

      case 'ping':
        sendJson(ws, envelope('pong', undefined, { id: msg.id }));
        return;
      case 'pong':
        return;
      case 'pitch': {
        if (!meta.playerId) return this.strike(ws, meta, errorEnvelope('not-joined', 'join first'), true);
        const now = Date.now();
        if (now - meta.lastPitchAt < PITCH_MIN_INTERVAL_MS) return; // silently drop — budget-friendly
        meta.lastPitchAt = now;
        ws.serializeAttachment(meta);
        if (host) sendJson(host, { ...msg, playerId: meta.playerId });
        return;
      }
      case 'action':
      case 'req': {
        if (!meta.playerId) return this.strike(ws, meta, errorEnvelope('not-joined', 'join first'), true);
        if (host) sendJson(host, { ...msg, playerId: meta.playerId });
        // transient host gap — NOT 'room-expired': phones treat that code as
        // fatal and would permanently die on every host socket blip.
        // echo msg.id so pending `req`s reject immediately instead of timing out
        else sendJson(ws, errorEnvelope('host-offline', 'host reconnecting — try again', msg.id));
        return;
      }
      default:
        this.strike(ws, meta, errorEnvelope('bad-request', `unexpected type ${msg.type} from phone`), true);
    }
  }

  /* ---------- routing helpers ---------- */

  private hostSocket(): WebSocket | null {
    for (const ws of this.ctx.getWebSockets()) {
      const m = ws.deserializeAttachment() as SocketMeta | null;
      if (m?.role === 'host' && m.authed) return ws;
    }
    return null;
  }

  /** The full join path — always entered via the joinChain mutex so seat
   *  reads/writes can't interleave across concurrent join messages. */
  private async handleJoin(ws: WebSocket, meta: SocketMeta, msg: Extract<Message, { type: 'join' }>, host: WebSocket | null): Promise<void> {
    const seats = await this.seats();
    const info = await this.info();
    if (!info) { ws.close(4404, 'room closed'); return; }
    if (meta.playerId) return; // already joined

    let playerId: string;
    let name = msg.payload.name.trim() || 'Guest';

    // a kicked seat is dead — a stored token must not resurrect it
    if (msg.payload.playerId && (await this.kicked()).includes(msg.payload.playerId)) {
      this.report('join.failed', 'kicked');
      sendJson(ws, errorEnvelope('kicked', 'removed by host'));
      ws.close(4001, 'kicked');
      return;
    }

    if (msg.payload.playerId && msg.payload.playerToken) {
      let ok = false;
      for (const s of this.verifySecrets()) {
        if (await verifyPlayerToken(s, info.code, info.roomId ?? '', msg.payload.playerId, msg.payload.playerToken)) { ok = true; break; }
      }
      const seat = seats.get(msg.payload.playerId);
      if (ok && seat) {
        // reclaim seat — close the old socket if somehow still attached
        for (const old of this.playerSockets(seat.playerId)) {
          if (old !== ws) { try { old.close(4000, 'reconnected elsewhere'); } catch { /* ignore */ } }
        }
        seat.lastSeen = Date.now();
        seat.name = name;
        await this.ctx.storage.put(`seat:${seat.playerId}`, seat);
        playerId = seat.playerId;
      } else {
        sendJson(ws, errorEnvelope('bad-auth', 'seat token invalid — joining as new player'));
        playerId = this.newPlayerId(seats);
        name = dedupeName(name, seats);
        await this.ctx.storage.put(`seat:${playerId}`, { playerId, name, joinedAt: Date.now(), lastSeen: Date.now() });
      }
    } else {
      // admission policy — applies to fresh joins only; a verified
      // seat-token rejoin is already a guest and the lock must not
      // evict them mid-party
      if (info.locked) {
        this.report('join.failed', 'locked');
        sendJson(ws, errorEnvelope('room-locked', 'the host locked this room'));
        ws.close(4403, 'room locked');
        return;
      }
      if (info.pinHash) {
        // brute-force brakes: per-IP + per-room failure counters with
        // escalating lockouts (5 misses → 30s, 10 → 2m, 15 → 10m). Without
        // this the ~24 msg/s bucket walks all 10k PINs in ~7 minutes.
        const now = Date.now();
        const ipTrack = this.pinFailsByIp.get(meta.ip ?? 'unknown') ?? { n: 0, until: 0 };
        if (now < ipTrack.until || now < this.roomPinFails.until) {
          this.report('join.failed', 'pin-lockout');
          sendJson(ws, errorEnvelope('rate-limited', 'too many PIN attempts — try again in a moment'));
          return;
        }
        const digest = await pinDigest(info.code, String(msg.payload.pin ?? ''));
        if (!digestMatches(digest, info.pinHash)) {
          this.report('join.failed', 'bad-pin');
          const ipNext = { n: ipTrack.n + 1, until: 0 };
          ipNext.until = now + pinLockMs(ipNext.n);
          this.pinFailsByIp.set(meta.ip ?? 'unknown', ipNext);
          this.roomPinFails.n += 1;
          const roomLock = pinLockMs(this.roomPinFails.n);
          if (roomLock) this.roomPinFails.until = now + roomLock;
          // no close — the phone may retry with the right PIN on this socket
          sendJson(ws, errorEnvelope('bad-pin', 'wrong room PIN'));
          return;
        }
        // right PIN — this guest is trusted again; the room counter stays
        // (a successful guess shouldn't unwind an ongoing attack)
        this.pinFailsByIp.delete(meta.ip ?? 'unknown');
      }
      // caps: room total + per-IP. Count SEATS, not connected sockets —
      // a full room of maxPhones phones must still be able to join;
      // un-joined sockets are already bounded by the ws upgrade rate
      // limits and the per-socket strike budget.
      if (seats.size >= info.maxPhones) {
        this.report('join.failed', 'room-full');
        sendJson(ws, errorEnvelope('room-full', 'this stage is full'));
        ws.close(4429, 'room full');
        return;
      }
      // exclude this socket — it's already an accepted phone socket and
      // would otherwise count toward its own cap
      const livePhones = this.ctx.getWebSockets().filter(s => (s.deserializeAttachment() as SocketMeta | null)?.role === 'phone');
      const ipSeats = livePhones.filter(s => s !== ws && (s.deserializeAttachment() as SocketMeta | null)?.ip === meta.ip).length;
      const ipCap = Math.max(MIN_SEATS_PER_IP, Math.ceil(info.maxPhones / 2));
      if (meta.ip && meta.ip !== 'unknown' && ipSeats >= ipCap) {
        this.report('join.failed', 'ip-cap');
        sendJson(ws, errorEnvelope('rate-limited', 'too many connections from your network'));
        ws.close(4429, 'too many seats from one ip');
        return;
      }
      playerId = this.newPlayerId(seats);
      name = dedupeName(name, seats);
      await this.ctx.storage.put(`seat:${playerId}`, { playerId, name, joinedAt: Date.now(), lastSeen: Date.now() });
      this.report('phone.seated');
    }
    meta.playerId = playerId;
    meta.name = name;
    ws.serializeAttachment(meta);

    const playerToken = await signPlayerToken(this.secret(), info.code, info.roomId ?? '', playerId);
    sendJson(ws, envelope('joined', {
      playerId,
      playerToken,
      name,
      hostOnline: !!host,
      room: { code: info.code, hostName: info.hostName, maxPlayers: info.maxPhones },
    }));
    if (host) sendJson(host, envelope('player-joined', { playerId, name }));
  }

  private playerSockets(playerId: string): WebSocket[] {
    return this.ctx.getWebSockets().filter(ws => {
      const m = ws.deserializeAttachment() as SocketMeta | null;
      return m?.role === 'phone' && m.playerId === playerId;
    });
  }

  private broadcastPhones(msg: Envelope | Message): void {
    for (const ws of this.ctx.getWebSockets()) {
      const m = ws.deserializeAttachment() as SocketMeta | null;
      if (m?.role === 'phone' && m.playerId) sendJson(ws, msg as Message);
    }
  }

  private codeFromWs(_ws: WebSocket, _meta: SocketMeta): Promise<string> {
    return this.info().then(i => i?.code ?? '');
  }

  private newPlayerId(seats: Map<string, SeatInfo>): string {
    let id: string;
    do {
      id = `p_${crypto.getRandomValues(new Uint32Array(1))[0]!.toString(36).padStart(8, '0')}`.slice(0, 10);
    } while (seats.has(id));
    return id;
  }

  /* ---------- rate limiting ---------- */

  private bucketTake(meta: SocketMeta): boolean {
    const now = Date.now();
    const cap = meta.role === 'host' && meta.authed ? HOST_BUCKET : BUCKET;
    const refill = ((now - meta.tokensAt) / cap.refillMs) * cap.size;
    meta.tokens = Math.min(cap.size, meta.tokens + refill);
    meta.tokensAt = now;
    if (meta.tokens < 1) return false;
    meta.tokens -= 1;
    return true;
  }

  private strike(ws: WebSocket, meta: SocketMeta, err: ReturnType<typeof errorEnvelope>, fatal: boolean): void {
    sendJson(ws, err);
    meta.strikes += 1;
    ws.serializeAttachment(meta);
    if (fatal || meta.strikes >= MAX_STRIKES) {
      try { ws.close(4003, err.payload.message); } catch { /* ignore */ }
    }
  }

  /* ---------- alarm: expiry + deadlines ---------- */

  private async ensureAlarm(): Promise<void> {
    const at = await this.ctx.storage.getAlarm();
    if (at === null) await this.ctx.storage.setAlarm(Date.now() + ALARM_GRAIN_MS);
  }

  async alarm(): Promise<void> {
    const now = Date.now();
    const info = await this.info();
    const lastMsg = await this.lastHostMsg();
    const host = this.hostSocket();

    // absolute expiry: registered room older than 12h, or host silent past grace
    const ageOut = info && now - info.createdAt > ROOM_MAX_AGE_MS;
    const hbOut = info && lastMsg > 0 && now - lastMsg > HOST_GRACE_MS;
    const emptyTooLong = !info && now - this.hostAt > EMPTY_ROOM_EXPIRY_MS && !host;
    if (ageOut || hbOut || emptyTooLong) {
      this.report('room.expired', ageOut ? 'max-age' : hbOut ? 'host-silent' : 'never-registered');
      for (const ws of this.ctx.getWebSockets()) {
        sendJson(ws, errorEnvelope('room-expired', 'room expired'));
        try { ws.close(4408, 'room expired'); } catch { /* ignore */ }
      }
      await this.ctx.storage.deleteAll();
      return; // no new alarm — room is dead
    }

    // unauthed host deadline
    if (host === null || !host) {
      for (const ws of this.ctx.getWebSockets()) {
        const m = ws.deserializeAttachment() as SocketMeta | null;
        if (m?.role === 'host' && !m.authed && now - this.hostAt > HOST_AUTH_DEADLINE_MS) {
          try { ws.close(4401, 'auth timeout'); } catch { /* ignore */ }
        }
      }
    }

    // seats: mark lastSeen only — reconnect grace is host-side logic, relay keeps seats while room lives
    try {
      await this.ctx.storage.setAlarm(now + ALARM_GRAIN_MS);
    } catch {
      // storage can throw transiently under hibernation races — the next
      // ensureAlarm() on any socket event re-arms the reaper
    }
  }

  /* ---------- registration (called by index.ts via stub) ---------- */

  async register(info: RoomInfo): Promise<void> {
    const existing = await this.info();
    if (existing) throw new Error('code-in-use');
    await this.ctx.storage.put('info', info);
    this.lastHostMsgAt = Date.now();
    this.lastHostMsgFlushed = this.lastHostMsgAt;
    await this.ctx.storage.put('lastHostMsg', this.lastHostMsgAt);
    await this.ctx.storage.put('hostConnected', false);
    this.report('room.created');
    await this.ensureAlarm();
  }
}
