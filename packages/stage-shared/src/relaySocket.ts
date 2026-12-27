/**
 * RelaySocket — a Socket.IO-shaped client over the relay protocol.
 *
 * The ported UQ Stage phone code was written against Socket.IO
 * (socket.emit/on for `stage:*` events). This shim keeps that call shape
 * and translates it onto the uq-play wire protocol:
 *
 *   emit('stage:pitch', frames)   → batched `pitch` messages
 *   emit('stage:<action>', data)  → `action {name, data}`
 *   emit('stage:mic-sync'…)       → `req` + ack callback
 *   request(path, data)           → `req {path, data}` ↔ `res` by msg id
 *   inbound `state`               → 'stage:state'
 *   inbound `action` (host send)  → on(action.name)
 *
 * Extra events it fires locally (relay:* — never sent on the wire):
 *   connect · disconnect · relay:host-status · relay:pong ·
 *   relay:error · relay:unsupported
 */
import { envelope, type Message } from '@uq-play/protocol';
import { RelayClient, type RelayStatus } from './relay';

type Listener = (...args: any[]) => void;

/** stage:* emits that map straight to protocol `action` messages. */
const ACTION_EVENTS = new Set([
  'stage:control', 'stage:react', 'stage:twist', 'stage:predict',
  'stage:mission', 'stage:surprise-vote', 'stage:mic-request',
  'stage:carousel', // phone drives the TV's browse position — must reach the host
]);
/** stage:* emits that round-trip as `req` and answer via the ack callback. */
const REQ_EVENTS = new Set(['stage:mic-sync', 'stage:test-mic']);

const PITCH_FLUSH_MS = 80;
const PITCH_MAX_FRAMES = 12;
const REQ_TIMEOUT_MS = 8000;

export interface PitchFrame {
  midi?: number | null;
  hz?: number | null;
  /** Protocol confidence ∈ [0,1]. StagePhone emits `clarity`/`rms` instead — mapped in flushPitch. */
  conf?: number;
  clarity?: number;
  rms?: number;
  at?: number;
}

interface Pending {
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

/** The slice of RelayClient the socket drives (a fake can be injected). */
export interface RelayLike {
  connect(): void;
  close(): void;
  /** deliberate leave — frees the seat server-side and drops credentials */
  leave(): void;
  send(msg: Message): void;
  readonly playerId: string | null;
}

/** Machine codes the relay client reports for fatal closes — mapped here so
 *  UI state is keyed on codes, never on human message text. */
const FATAL_TEXT: Record<string, string> = {
  'kicked': 'You were removed from this room.',
  'room-full': 'That room is full — ask the host to free a seat.',
  'room-closed': 'This room has closed.',
  'room-expired': 'This room has closed.',
  'room-locked': 'The host locked this room to new guests.',
  'bad-pin': 'Wrong room PIN — go back and check it with the host.',
};

type ClientHandlers = ConstructorParameters<typeof RelayClient>[3];
export type ClientFactory = (handlers: ClientHandlers) => RelayLike;

export class RelaySocket {
  connected = false;
  id: string | null = null;
  hostOnline = false;
  /** the most recent relay:error (code + text) — admission errors like
   *  `bad-pin` can land before a lazily-mounted screen subscribes, so the
   *  last one stays readable here */
  lastError: { code: string; message: string } | null = null;

  private listeners = new Map<string, Set<Listener>>();
  private pending = new Map<string, Pending>();
  private pitchBuf: PitchFrame[] = [];
  private pitchTimer: ReturnType<typeof setTimeout> | undefined;
  private outbox: Message[] = [];
  private client: RelayLike;

  constructor(code: string, name: string, avatar?: string, makeClient?: ClientFactory, pin?: string) {
    const handlers: ClientHandlers = {
      onStatus: (s, detail) => this.onStatus(s, detail),
      onJoined: j => {
        this.id = j.playerId;
        this.hostOnline = j.hostOnline ?? false;
        this.fire('relay:host-status', this.hostOnline);
      },
      onHostOnline: online => {
        this.hostOnline = online;
        this.fire('relay:host-status', online);
      },
      onMessage: m => this.onMessage(m),
    };
    this.client = makeClient
      ? makeClient(handlers)
      : new RelayClient(code, name, avatar, handlers, pin);
  }

  connect(): this { this.client.connect(); return this; }

  disconnect(): this {
    this.teardown('disconnected');
    this.client.close();
    return this;
  }

  /** Deliberate leave — protocol `leave` + clearSeat on the way out, so the
   *  host sees reason 'left' instead of a ghost disconnect. */
  leave(): this {
    this.teardown('left room');
    this.client.leave();
    return this;
  }

  private teardown(reason: string): void {
    globalThis.clearTimeout(this.pitchTimer);
    this.pitchBuf = [];
    for (const p of this.pending.values()) {
      globalThis.clearTimeout(p.timer);
      p.reject(new Error(reason));
    }
    this.pending.clear();
  }

  on(event: string, fn: Listener): this {
    if (!this.listeners.has(event)) this.listeners.set(event, new Set());
    this.listeners.get(event)!.add(fn);
    return this;
  }

  off(event: string, fn?: Listener): this {
    if (!fn) this.listeners.delete(event);
    else this.listeners.get(event)?.delete(fn);
    return this;
  }

  emit<T = unknown>(event: string, data?: unknown, ack?: (res: T) => void): this {
    // the seat is taken by the protocol `join` on connect — nothing to send
    if (event === 'stage:hello') return this;
    if (event === 'stage:pitch') { this.queuePitch(data); return this; }
    if (ACTION_EVENTS.has(event)) {
      this.sendOrQueue(envelope('action', { name: event, data }));
      return this;
    }
    if (REQ_EVENTS.has(event)) {
      this.request(event, data)
        .then(r => ack?.(r as T))
        .catch(() => ack?.({ ok: false, error: 'timeout' } as T));
      return this;
    }
    // surface every unmapped emit — the UI can listen and degrade cleanly
    this.fire('relay:unsupported', event);
    return this;
  }

  /** typed request/response — resolves with the host's `res` payload data */
  request<T = unknown>(path: string, data?: unknown, timeoutMs = REQ_TIMEOUT_MS): Promise<T> {
    const msg = envelope('req', { path, data });
    return new Promise<T>((resolve, reject) => {
      const timer = globalThis.setTimeout(() => {
        this.pending.delete(msg.id);
        reject(new Error(`request ${path} timed out`));
      }, timeoutMs);
      this.pending.set(msg.id, { resolve: resolve as (v: unknown) => void, reject, timer });
      this.sendOrQueue(msg);
    });
  }

  /** latency calibration — 'relay:pong' fires with the RTT in ms */
  ping(): void {
    this.client.send(envelope('ping', { t: Date.now() }));
  }

  /** last relay status + detail (close reason / error code) */
  status: RelayStatus = 'idle';
  statusDetail?: string;

  private onStatus(s: RelayStatus, detail?: string) {
    this.status = s;
    this.statusDetail = detail;
    this.fire('status', s, detail);
    const now = s === 'joined';
    if (now && !this.connected) {
      this.connected = true;
      // flush queued emits — same semantic as Socket.IO's send buffer
      const q = this.outbox;
      this.outbox = [];
      for (const m of q) this.client.send(m);
      this.fire('connect');
    } else if (!now && this.connected) {
      this.connected = false;
      this.fire('disconnect', s, detail);
    }
    if (s === 'error' || s === 'closed') {
      // fatal closes carry a machine code in detail (kicked / room-full / …) —
      // relay:error gets (code, friendlyText); transient errors pass through
      const code = detail && FATAL_TEXT[detail] ? detail : s;
      // keep the error readable after fire() — a lazily-mounted screen may
      // subscribe too late, and the close() that follows an admission error
      // overwrites status/detail with 'closed'
      if (s === 'error') this.lastError = { code, message: FATAL_TEXT[detail ?? ''] ?? detail ?? '' };
      this.fire('relay:error', code, FATAL_TEXT[detail ?? ''] ?? detail);
    }
  }

  private onMessage(m: Message) {
    switch (m.type) {
      case 'state':
        this.fire('stage:state', m.payload.state);
        break;
      case 'action': {
        const p = m.payload;
        // host's per-player RTT probe for pitch timestamp compensation —
        // echo straight back, it's a wire concern not a UI event
        if (p?.name === '__ping') {
          this.client.send(envelope('action', { name: '__pong', data: p.data }));
          break;
        }
        if (p?.name) this.fire(p.name, p.data);
        break;
      }
      case 'res': {
        const x = this.pending.get(m.id);
        if (x) {
          globalThis.clearTimeout(x.timer);
          this.pending.delete(m.id);
          x.resolve(m.payload.data);
        }
        break;
      }
      case 'pong': {
        const t = (m.payload as { t?: number } | undefined)?.t ?? Date.now();
        this.fire('relay:pong', Date.now() - t);
        break;
      }
      case 'error': {
        // an error echoing a req's id is its response — reject the pending call
        const x = this.pending.get(m.id);
        if (x) {
          globalThis.clearTimeout(x.timer);
          this.pending.delete(m.id);
          x.reject(new Error(m.payload.message ?? m.payload.code));
          break;
        }
        this.lastError = { code: m.payload.code, message: m.payload.message ?? '' };
        this.fire('relay:error', m.payload.code, m.payload.message);
        break;
      }
      default:
        break;
    }
  }

  /** Socket.IO-style send buffer: holds req/action while (re)connecting. */
  private sendOrQueue(msg: Message) {
    if (this.connected) this.client.send(msg);
    else if (this.outbox.length < 64) this.outbox.push(msg);
  }

  private queuePitch(data: unknown) {
    const frames = (Array.isArray(data) ? data : [data]) as PitchFrame[];
    const now = Date.now();
    for (const f of frames) this.pitchBuf.push({ ...f, at: f.at ?? now });
    if (!this.pitchTimer) {
      this.pitchTimer = globalThis.setTimeout(() => this.flushPitch(), PITCH_FLUSH_MS);
    }
  }

  private flushPitch() {
    this.pitchTimer = undefined;
    const buf = this.pitchBuf;
    this.pitchBuf = [];
    for (let i = 0; i < buf.length; i += PITCH_MAX_FRAMES) {
      const chunk = buf.slice(i, i + PITCH_MAX_FRAMES);
      const t0 = chunk[0]!.at!;
      this.client.send(envelope('pitch', {
        t: t0,
        frames: chunk.map(f => ({
          t: f.at! - t0,
          midi: f.midi ?? null,
          hz: f.hz ?? null,
          // StagePhone emits {clarity, rms}; protocol wants conf ∈ [0,1]
          conf: Math.min(1, Math.max(0, f.conf ?? f.clarity ?? f.rms ?? 0)),
        })),
      }));
    }
  }

  private fire(event: string, ...args: unknown[]) {
    this.listeners.get(event)?.forEach(fn => fn(...args));
  }
}
