/**
 * @uq-play/protocol — versioned wire protocol for the UQ Play relay.
 *
 * Envelope: every message on the wire is a JSON object:
 *   { v, type, id, ts, playerId?, payload }
 *
 * - v        protocol major version (currently 1). Break = bump.
 * - type     message kind (see MessageType).
 * - id       client-generated message id (uuid-ish). req/res correlate on it.
 * - ts       sender timestamp, epoch ms — used for latency estimation.
 * - playerId relay-assigned id, stamped by the relay on forwarded messages.
 * - payload  message body; shape depends on `type`.
 *
 * Directions (from the relay's point of view):
 *   phone → relay: hello, join, leave, action, pitch, req, ping, pong
 *   host  → relay: hello, state, send, res, kick, settings, ping, pong
 *   relay → phone: joined, state, send, res, pong, host-status, error
 *   relay → host : joined, left, action, pitch, req, pong, error
 *
 * The relay NEVER interprets payloads. It validates envelope shape + size,
 * stamps playerId, applies rate/size limits, and forwards.
 */
import { z } from 'zod';

export const PROTOCOL_VERSION = 1;

/** 4-char room codes, unambiguous alphabet (matches UQ Stage's own codes). */
export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const CODE_LENGTH = 4;
/** A complete code. Derived from CODE_ALPHABET + CODE_LENGTH — never
 *  hard-code the length; change CODE_LENGTH and every check follows. */
export const CODE_RE = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);
/** `/<CODE>` deep-link path (trailing slash optional). Captures the code. */
export const CODE_PATH_RE = new RegExp(`^/([${CODE_ALPHABET}]{${CODE_LENGTH}})/?$`);
/** `/api/rooms/<CODE>` — the public room-info route. Captures the code. */
export const CODE_API_RE = new RegExp(`^/api/rooms/([${CODE_ALPHABET}]{${CODE_LENGTH}})$`);

/** Max bytes for a single envelope on the wire. */
export const MAX_MESSAGE_BYTES = 64 * 1024;
/** Generous bound for trusted inbound: host→relay (state broadcasts and `res`
 * payloads legitimately carry photo avatars and proxied REST bodies) and
 * relay→phone fan-out of the same. Phone→relay stays at MAX_MESSAGE_BYTES. */
export const MAX_INBOUND_MESSAGE_BYTES = 512 * 1024;
/** Pitch frame caps — see PitchPayload. */
export const PITCH_MAX_FPS = 60;
export const PITCH_BATCH_MS = { min: 50, max: 100 };
export const PITCH_MAX_FRAMES_PER_MSG = 12;

const zId = z.string().min(1).max(64);
const zPlayerId = z.string().regex(/^p_[0-9a-z]{8,16}$/);

/* ---------- payloads ---------- */

/** hello: first message from either side. Host must include `token`. */
export const HelloPayload = z.object({
  role: z.enum(['host', 'phone']),
  /** host only — HMAC token issued by POST /api/rooms */
  token: z.string().max(512).optional(),
  appVersion: z.string().max(40).optional(),
  /** host only — stage feature contract; echoed to phones in host-status */
  caps: z.array(z.string().max(64)).max(64).optional(),
});
export type HelloPayload = z.infer<typeof HelloPayload>;

/** join: phone asks to sit at the stage. */
export const JoinPayload = z.object({
  name: z.string().min(1).max(40),
  avatar: z.string().max(64).optional(),
  /** room PIN when the host has set one (see `settings`) */
  pin: z.string().max(32).optional(),
  /** present on reconnect — relay re-seats the same playerId if token verifies */
  playerId: zPlayerId.optional(),
  playerToken: z.string().max(256).optional(),
});
export type JoinPayload = z.infer<typeof JoinPayload>;

/** joined: relay → phone. Confirms seat + rejoin credentials. */
export const JoinedPayload = z.object({
  playerId: zPlayerId,
  playerToken: z.string(),
  /** the resolved seat name — may differ from the requested `join.name`
   *  (the relay suffixes duplicates: "Ben" → "Ben 2") */
  name: z.string().optional(),
  /** whether the host socket is currently authed (phones) */
  hostOnline: z.boolean().optional(),
  room: z.object({
    code: z.string().regex(CODE_RE),
    hostName: z.string(),
    maxPlayers: z.number().int().positive(),
  }),
});
export type JoinedPayload = z.infer<typeof JoinedPayload>;

/** player-joined: relay → host. A phone took a seat. */
export const PlayerJoinedPayload = z.object({
  playerId: zPlayerId,
  name: z.string().max(40),
});
export type PlayerJoinedPayload = z.infer<typeof PlayerJoinedPayload>;

/** left: relay → host. A phone seat went away. */
export const LeftPayload = z.object({
  playerId: zPlayerId,
  name: z.string().max(40).optional(),
  reason: z.enum(['disconnect', 'kicked', 'left']).optional(),
});
export type LeftPayload = z.infer<typeof LeftPayload>;

/** state: host → phones (broadcast). Small public snapshot; opaque to relay. */
export const StatePayload = z.object({
  state: z.unknown(),
  seq: z.number().int().nonnegative().optional(),
});
export type StatePayload = z.infer<typeof StatePayload>;

/** action: any controller interaction. Host→phone uses `send` (below). */
export const ActionPayload = z.object({
  name: z.string().min(1).max(80),
  data: z.unknown().optional(),
});
export type ActionPayload = z.infer<typeof ActionPayload>;

/**
 * send: host → one phone or broadcast. `to` is a playerId or '*'.
 * The relay forwards payload verbatim as an `action` to the target(s).
 */
export const SendPayload = z.object({
  to: z.union([zPlayerId, z.literal('*')]),
  action: ActionPayload,
});
export type SendPayload = z.infer<typeof SendPayload>;

/** req/res: generic request/response so phones can ask the host for things
 * (song search, thumbnails, queue ops). `path` is a host-defined route string. */
export const ReqPayload = z.object({
  path: z.string().min(1).max(120),
  data: z.unknown().optional(),
});
export type ReqPayload = z.infer<typeof ReqPayload>;

export const ResPayload = z.object({
  to: zPlayerId, // host fills; relay validates
  data: z.unknown().optional(),
});
export type ResPayload = z.infer<typeof ResPayload>;

/** pitch: phone → host. Batched 50–100 ms of mic readings; max 60 fps. */
export const PitchFrame = z.object({
  /** ms offset from payload.t (the batch start) */
  t: z.number().nonnegative().max(60_000),
  midi: z.number().min(0).max(127).nullable().optional(),
  hz: z.number().min(0).max(5000).nullable().optional(),
  conf: z.number().min(0).max(1),
});
export const PitchPayload = z.object({
  /** epoch ms of the first frame */
  t: z.number(),
  frames: z.array(PitchFrame).min(1).max(PITCH_MAX_FRAMES_PER_MSG),
});
export type PitchPayload = z.infer<typeof PitchPayload>;

/** ping/pong — ts echoed for RTT estimation. */
export const PingPayload = z.object({ t: z.number() }).strict();
export type PingPayload = z.infer<typeof PingPayload>;

/** host-status: relay → phones. Host went away or came back. */
export const HostStatusPayload = z.object({
  online: z.boolean(),
  /** host feature contract — absent on hosts that predate caps */
  caps: z.array(z.string()).optional(),
});
export type HostStatusPayload = z.infer<typeof HostStatusPayload>;

/** kick: host asks the relay to drop a seat. */
export const KickPayload = z.object({
  playerId: zPlayerId,
});
export type KickPayload = z.infer<typeof KickPayload>;

/** settings: host updates room admission policy. `pin: null` clears the PIN,
 *  `pin: "…"` (4 digits) sets/rotates it. Omitted fields are left unchanged.
 *  At least one field is required — an empty object is a no-op bug. */
export const SettingsPayload = z.object({
  locked: z.boolean().optional(),
  pin: z.string().regex(/^\d{4}$/).nullable().optional(),
}).refine(p => p.locked !== undefined || p.pin !== undefined, 'at least one field required');
export type SettingsPayload = z.infer<typeof SettingsPayload>;

export const ErrorPayload = z.object({
  code: z.enum([
    'bad-request',
    'bad-envelope',
    'bad-auth',
    'bad-code',
    'room-not-found',
    'room-full',
    'room-expired',
    'room-locked',
    'bad-pin',
    'kicked',
    'host-offline',
    'rate-limited',
    'too-large',
    'not-host',
    'not-joined',
    'version',
    'internal',
  ]),
  message: z.string().max(300),
});
export type ErrorPayload = z.infer<typeof ErrorPayload>;

/* ---------- envelope ---------- */

export const MESSAGE_TYPES = [
  'hello',
  'join',
  'joined',
  'player-joined',
  'leave',
  'left',
  'state',
  'action',
  'send',
  'req',
  'res',
  'pitch',
  'ping',
  'pong',
  'host-status',
  'kick',
  'settings',
  'error',
] as const;
export type MessageType = (typeof MESSAGE_TYPES)[number];

export const Envelope = z.object({
  v: z.literal(PROTOCOL_VERSION),
  type: z.enum(MESSAGE_TYPES),
  id: zId,
  ts: z.number(),
  playerId: zPlayerId.optional(),
  payload: z.unknown().optional(),
});
export type Envelope = z.infer<typeof Envelope>;

/** Envelope + validated payload, keyed by type. Parse via parseMessage(). */
export type Message =
  | { v: 1; type: 'hello'; id: string; ts: number; playerId?: string; payload: HelloPayload }
  | { v: 1; type: 'join'; id: string; ts: number; playerId?: string; payload: JoinPayload }
  | { v: 1; type: 'joined'; id: string; ts: number; playerId?: string; payload: JoinedPayload }
  | { v: 1; type: 'player-joined'; id: string; ts: number; playerId?: string; payload: PlayerJoinedPayload }
  | { v: 1; type: 'leave'; id: string; ts: number; playerId?: string; payload: Record<string, never> | undefined }
  | { v: 1; type: 'pong'; id: string; ts: number; playerId?: string; payload: Record<string, never> | undefined }
  | { v: 1; type: 'left'; id: string; ts: number; playerId?: string; payload: LeftPayload }
  | { v: 1; type: 'state'; id: string; ts: number; playerId?: string; payload: StatePayload }
  | { v: 1; type: 'action'; id: string; ts: number; playerId?: string; payload: ActionPayload }
  | { v: 1; type: 'send'; id: string; ts: number; playerId?: string; payload: SendPayload }
  | { v: 1; type: 'req'; id: string; ts: number; playerId?: string; payload: ReqPayload }
  | { v: 1; type: 'res'; id: string; ts: number; playerId?: string; payload: ResPayload }
  | { v: 1; type: 'pitch'; id: string; ts: number; playerId?: string; payload: PitchPayload }
  | { v: 1; type: 'ping'; id: string; ts: number; playerId?: string; payload: PingPayload }
  | { v: 1; type: 'host-status'; id: string; ts: number; playerId?: string; payload: HostStatusPayload }
  | { v: 1; type: 'kick'; id: string; ts: number; playerId?: string; payload: KickPayload }
  | { v: 1; type: 'settings'; id: string; ts: number; playerId?: string; payload: SettingsPayload }
  | { v: 1; type: 'error'; id: string; ts: number; playerId?: string; payload: ErrorPayload };

const PAYLOAD_SCHEMAS: Partial<Record<MessageType, z.ZodType<unknown>>> = {
  hello: HelloPayload,
  join: JoinPayload,
  joined: JoinedPayload,
  'player-joined': PlayerJoinedPayload,
  state: StatePayload,
  action: ActionPayload,
  send: SendPayload,
  req: ReqPayload,
  res: ResPayload,
  pitch: PitchPayload,
  ping: PingPayload,
  'host-status': HostStatusPayload,
  kick: KickPayload,
  settings: SettingsPayload,
  error: ErrorPayload,
};

export type ParseResult =
  | { ok: true; msg: Message }
  | { ok: false; code: ErrorPayload['code']; error: string };

/** Validate an envelope + its payload. Never throws. */
export function parseMessage(raw: string | ArrayBufferLike, maxBytes = MAX_MESSAGE_BYTES): ParseResult {
  let text: string;
  try {
    text = typeof raw === 'string' ? raw : new TextDecoder().decode(raw);
  } catch {
    return { ok: false, code: 'bad-envelope', error: 'not decodable' };
  }
  if (text.length > maxBytes) {
    return { ok: false, code: 'too-large', error: `message exceeds ${maxBytes} bytes` };
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, code: 'bad-envelope', error: 'invalid JSON' };
  }
  const env = Envelope.safeParse(json);
  if (!env.success) {
    return { ok: false, code: 'bad-envelope', error: 'invalid envelope' };
  }
  if (env.data.v !== PROTOCOL_VERSION) {
    return { ok: false, code: 'version', error: `protocol v${env.data.v} unsupported` };
  }
  const schema = PAYLOAD_SCHEMAS[env.data.type];
  if (schema) {
    const p = schema.safeParse(env.data.payload);
    if (!p.success) {
      return { ok: false, code: 'bad-request', error: `invalid ${env.data.type} payload` };
    }
    return { ok: true, msg: { ...env.data, payload: p.data } as Message };
  }
  // payload-less types
  return { ok: true, msg: env.data as Message };
}

/* ---------- helpers ---------- */

let seq = 0;
export function nextId(prefix = 'm'): string {
  seq = (seq + 1) % 0xffffff;
  return `${prefix}_${Date.now().toString(36)}${seq.toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function makeCode(rng: () => number = Math.random): string {
  let out = '';
  for (let i = 0; i < CODE_LENGTH; i++) {
    out += CODE_ALPHABET[Math.floor(rng() * CODE_ALPHABET.length)];
  }
  return out;
}

export function envelope<T extends MessageType>(
  type: T,
  payload: Extract<Message, { type: T }>['payload'],
  extra?: { id?: string; playerId?: string },
): Extract<Message, { type: T }> {
  return { v: PROTOCOL_VERSION, type, id: extra?.id ?? nextId(), ts: Date.now(), ...(extra?.playerId ? { playerId: extra.playerId } : {}), payload } as Extract<Message, { type: T }>;
}

export function errorEnvelope(code: ErrorPayload['code'], message: string, id?: string): Extract<Message, { type: 'error' }> {
  return envelope('error', { code, message }, { id });
}

export function sendJson(ws: { send: (d: string) => void }, msg: Message): void {
  try {
    ws.send(JSON.stringify(msg));
  } catch {
    /* socket dying — close handler will clean up */
  }
}
