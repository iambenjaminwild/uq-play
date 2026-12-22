/**
 * RelayClient — resilient WebSocket client for phones.
 *
 * - connects to wss://<host>/ws/phone?code=XXXXX
 * - sends `join` (with stored playerId/playerToken when reconnecting)
 * - auto-reconnects with exponential backoff, re-seating the same playerId
 * - application-level heartbeat: pings every 15s and treats 5s of silence
 *   after a ping as a dead half-open socket (any inbound message counts)
 * - reconnects immediately on `online`, `pageshow` and `visibilitychange`
 *   instead of waiting out the backoff
 * - fatal close codes (4404/4408/4429/4001) stop retries; 4001 (kicked)
 *   also drops the stored seat so it can't be resurrected
 * - emits parsed protocol messages to subscribers
 */
import {
  MAX_INBOUND_MESSAGE_BYTES,
  envelope,
  parseMessage,
  type Envelope,
  type JoinedPayload,
  type Message,
} from '@uq-play/protocol';

export type RelayStatus = 'idle' | 'connecting' | 'joined' | 'reconnecting' | 'closed' | 'error';

export interface Seat {
  playerId: string;
  playerToken: string;
}

interface Handlers {
  onStatus?: (s: RelayStatus, detail?: string) => void;
  onJoined?: (j: JoinedPayload) => void;
  onMessage?: (m: Message) => void;
  onHostOnline?: (online: boolean) => void;
}

const SEAT_KEY = (code: string) => `uqplay-seat-${code}`;

/** close codes that end the session for good → machine detail for onStatus */
const FATAL_CLOSE: Record<number, string> = {
  4404: 'room-closed',
  4408: 'room-expired',
  4429: 'room-full',
  4001: 'kicked',
  4403: 'room-locked',
};
const PING_INTERVAL_MS = 15_000;
const PONG_DEADLINE_MS = 5_000;

export function loadSeat(code: string): Seat | null {
  try {
    const raw = localStorage.getItem(SEAT_KEY(code));
    return raw ? (JSON.parse(raw) as Seat) : null;
  } catch {
    return null;
  }
}

export function saveSeat(code: string, seat: Seat): void {
  localStorage.setItem(SEAT_KEY(code), JSON.stringify(seat));
}

export function clearSeat(code: string): void {
  localStorage.removeItem(SEAT_KEY(code));
}

export class RelayClient {
  private ws: WebSocket | null = null;
  private attempt = 0;
  private retryTimer = 0;
  private pingTimer = 0;
  private pongTimer = 0;
  private stopped = false;
  private resumeBound = false;
  private handlers: Handlers;
  private seat: Seat | null;
  readonly code: string;
  readonly name: string;
  readonly avatar?: string;

  constructor(code: string, name: string, avatar: string | undefined, handlers: Handlers, pin?: string) {
    this.code = code.toUpperCase();
    this.name = name;
    this.avatar = avatar;
    this.handlers = handlers;
    this.pin = pin;
    this.seat = loadSeat(this.code);
  }

  /** room PIN supplied at join when the room requires one */
  private pin?: string;

  get playerId(): string | null {
    return this.seat?.playerId ?? null;
  }

  connect(): void {
    this.stopped = false;
    this.installResumeTriggers();
    this.handlers.onStatus?.('connecting');
    this.open();
  }

  close(): void {
    this.stopped = true;
    this.removeResumeTriggers();
    window.clearTimeout(this.retryTimer);
    this.retryTimer = 0;
    this.stopHeartbeat();
    this.ws?.close(1000, 'bye');
    this.ws = null;
    this.handlers.onStatus?.('closed');
  }

  /** Deliberate leave — tell the relay to free the seat NOW, drop the stored
   *  credentials, then close. Without this the seat lingers as a ghost and a
   *  later rejoin would silently reclaim it. */
  leave(): void {
    const ws = this.ws;
    if (ws?.readyState === WebSocket.OPEN) {
      try { ws.send(JSON.stringify(envelope('leave', undefined))); } catch { /* ignore */ }
    }
    clearSeat(this.code);
    this.seat = null;
    this.close();
  }

  send(msg: Message): void {
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  action(name: string, data?: unknown): void {
    this.send(envelope('action', { name, data }));
  }

  ping(): void {
    this.send(envelope('ping', { t: Date.now() }));
  }

  private open(): void {
    if (this.stopped) return;
    // Drop any previous socket BEFORE replacing — its late onclose must not
    // schedule another retry (that would kill this new socket → flap loop:
    // each new socket makes the relay close the old one 'reconnected
    // elsewhere', whose close then spawns yet another connect).
    const old = this.ws;
    this.ws = null;
    try { old?.close(1000, 'replaced'); } catch { /* already gone */ }

    const proto = location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${location.host}/ws/phone?code=${encodeURIComponent(this.code)}`);
    this.ws = ws;

    ws.onopen = () => {
      if (this.ws !== ws) return;
      this.startHeartbeat(ws);
      const seat = this.seat;
      ws.send(JSON.stringify(envelope('join', {
        name: this.name,
        ...(this.avatar ? { avatar: this.avatar } : {}),
        ...(this.pin ? { pin: this.pin } : {}),
        ...(seat ? { playerId: seat.playerId, playerToken: seat.playerToken } : {}),
      })));
    };

    ws.onmessage = ev => {
      if (this.ws !== ws) return;
      // any inbound traffic proves the socket is alive — reset the pong
      // deadline armed by the last heartbeat ping
      window.clearTimeout(this.pongTimer);
      this.pongTimer = 0;
      // inbound bound is generous: state/res fan-out can legitimately carry
      // photo avatars and proxied REST bodies past the phone send cap
      const parsed = parseMessage(typeof ev.data === 'string' ? ev.data : '', MAX_INBOUND_MESSAGE_BYTES);
      if (!parsed.ok) return;
      const msg = parsed.msg;
      if (msg.type === 'joined') {
        this.attempt = 0;
        this.seat = { playerId: msg.payload.playerId, playerToken: msg.payload.playerToken };
        saveSeat(this.code, this.seat);
        this.handlers.onJoined?.(msg.payload);
        this.handlers.onStatus?.('joined');
      } else if (msg.type === 'host-status') {
        this.handlers.onHostOnline?.(msg.payload.online);
      } else if (msg.type === 'error') {
        const c = msg.payload.code;
        if (c === 'room-full' || c === 'room-expired' || c === 'kicked' || c === 'room-locked' || c === 'bad-pin') {
          if (c === 'kicked') { clearSeat(this.code); this.seat = null; }
          this.handlers.onStatus?.('error', c);
          this.close();
        }
      } else {
        this.handlers.onMessage?.(msg);
      }
    };

    ws.onclose = ev => {
      this.stopHeartbeat();
      if (this.stopped || this.ws !== ws) return;
      const fatal = FATAL_CLOSE[ev.code];
      if (fatal) {
        if (ev.code === 4001) { clearSeat(this.code); this.seat = null; }
        this.handlers.onStatus?.('error', fatal);
        return;
      }
      this.scheduleRetry();
    };

    ws.onerror = () => { /* onclose follows */ };
  }

  /** 15s application ping — a half-open socket (OS kept it, network died)
   *  never fires onclose, so silence after a ping is the only reliable dead
   *  signal. Missing the 5s deadline → close → normal retry path. */
  private startHeartbeat(ws: WebSocket): void {
    this.stopHeartbeat();
    this.pingTimer = window.setInterval(() => {
      if (this.ws !== ws || ws.readyState !== WebSocket.OPEN) return;
      try { ws.send(JSON.stringify(envelope('ping', { t: Date.now() }))); } catch { return; }
      this.pongTimer = window.setTimeout(() => {
        try { ws.close(4000, 'pong timeout'); } catch { /* ignore */ }
      }, PONG_DEADLINE_MS);
    }, PING_INTERVAL_MS);
  }

  private stopHeartbeat(): void {
    window.clearInterval(this.pingTimer);
    window.clearTimeout(this.pongTimer);
    this.pingTimer = 0;
    this.pongTimer = 0;
  }

  /** Mobile browsers kill background sockets silently and `online` events
   *  are the only wake-up signal — when one fires, skip the remaining backoff
   *  and reconnect immediately if the socket is down or a retry is pending. */
  private installResumeTriggers(): void {
    if (this.resumeBound) return;
    this.resumeBound = true;
    window.addEventListener('online', this.onResume);
    window.addEventListener('pageshow', this.onResume);
    document.addEventListener('visibilitychange', this.onVis);
  }

  private removeResumeTriggers(): void {
    if (!this.resumeBound) return;
    this.resumeBound = false;
    window.removeEventListener('online', this.onResume);
    window.removeEventListener('pageshow', this.onResume);
    document.removeEventListener('visibilitychange', this.onVis);
  }

  private onResume = (): void => {
    if (this.stopped) return;
    const dead = !this.ws || this.ws.readyState === WebSocket.CLOSED || this.ws.readyState === WebSocket.CLOSING;
    if (!this.retryTimer && !dead) return;
    window.clearTimeout(this.retryTimer);
    this.retryTimer = 0;
    this.attempt = 0;
    this.open();
  };

  private onVis = (): void => {
    if (document.visibilityState === 'visible') this.onResume();
  };

  private scheduleRetry(): void {
    if (this.retryTimer) return;
    this.attempt += 1;
    const delay = Math.min(30_000, 500 * Math.pow(2, Math.min(this.attempt, 6))) + Math.random() * 250;
    this.handlers.onStatus?.('reconnecting', `retry in ${(delay / 1000).toFixed(0)}s`);
    this.retryTimer = window.setTimeout(() => {
      this.retryTimer = 0;
      this.open();
    }, delay);
  }
}

export type { Envelope, Message };
