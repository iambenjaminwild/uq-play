/**
 * RelayClient — resilient WebSocket client for phones.
 *
 * - connects to wss://<host>/ws/phone?code=XXXXX
 * - sends `join` (with stored playerId/playerToken when reconnecting)
 * - auto-reconnects with exponential backoff, re-seating the same playerId
 * - emits parsed protocol messages to subscribers
 */
import {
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
  private stopped = false;
  private handlers: Handlers;
  private seat: Seat | null;
  readonly code: string;
  readonly name: string;
  readonly avatar?: string;

  constructor(code: string, name: string, avatar: string | undefined, handlers: Handlers) {
    this.code = code.toUpperCase();
    this.name = name;
    this.avatar = avatar;
    this.handlers = handlers;
    this.seat = loadSeat(this.code);
  }

  get playerId(): string | null {
    return this.seat?.playerId ?? null;
  }

  connect(): void {
    this.stopped = false;
    this.handlers.onStatus?.('connecting');
    this.open();
  }

  close(): void {
    this.stopped = true;
    window.clearTimeout(this.retryTimer);
    this.ws?.close(1000, 'bye');
    this.ws = null;
    this.handlers.onStatus?.('closed');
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
      const seat = this.seat;
      ws.send(JSON.stringify(envelope('join', {
        name: this.name,
        ...(this.avatar ? { avatar: this.avatar } : {}),
        ...(seat ? { playerId: seat.playerId, playerToken: seat.playerToken } : {}),
      })));
    };

    ws.onmessage = ev => {
      if (this.ws !== ws) return;
      const parsed = parseMessage(typeof ev.data === 'string' ? ev.data : '');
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
        if (msg.payload.code === 'room-full' || msg.payload.code === 'room-expired') {
          this.handlers.onStatus?.('error', msg.payload.message);
          this.close();
        }
      } else {
        this.handlers.onMessage?.(msg);
      }
    };

    ws.onclose = ev => {
      if (this.stopped || this.ws !== ws) return;
      if (ev.code === 4404 || ev.code === 4408 || ev.code === 4429) {
        // room gone / full — don't retry forever
        this.handlers.onStatus?.('error', ev.reason || 'room unavailable');
        return;
      }
      this.scheduleRetry();
    };

    ws.onerror = () => { /* onclose follows */ };
  }

  private scheduleRetry(): void {
    this.attempt += 1;
    const delay = Math.min(30_000, 500 * Math.pow(2, Math.min(this.attempt, 6))) + Math.random() * 250;
    this.handlers.onStatus?.('reconnecting', `retry in ${(delay / 1000).toFixed(0)}s`);
    this.retryTimer = window.setTimeout(() => this.open(), delay);
  }
}

export type { Envelope, Message };
