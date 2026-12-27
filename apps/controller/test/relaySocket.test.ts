/**
 * RelaySocket — Socket.IO-shaped shim over the relay protocol.
 * Tests drive it with a fake RelayLike so no network is needed.
 */
import { describe, expect, it, vi } from 'vitest';
import { envelope, type Message } from '@uq-play/protocol';
import { RelaySocket, type RelayLike } from '@uq-stage/shared';

type Handlers = {
  onStatus?: (s: string, d?: string) => void;
  onJoined?: (j: { playerId: string; hostOnline?: boolean }) => void;
  onHostOnline?: (online: boolean) => void;
  onMessage?: (m: Message) => void;
};

function makeSocket(name = 'Ben') {
  let handlers: Handlers = {};
  const sent: Message[] = [];
  const client: RelayLike & { connected: boolean; left: boolean } = {
    connected: false,
    left: false,
    connect() { this.connected = true; },
    close() { this.connected = false; },
    leave() { this.left = true; this.connected = false; },
    send(m) { sent.push(m); },
    playerId: null,
  };
  const socket = new RelaySocket('ABCD', name, undefined, h => {
    handlers = h as Handlers;
    return client;
  });
  const join = (playerId = 'p_test1') => {
    handlers.onJoined?.({ playerId, hostOnline: true });
    handlers.onStatus?.('joined');
  };
  return { socket, client, sent, handlers: () => handlers, join };
}

describe('RelaySocket emit→action mapping', () => {
  it('maps whitelisted stage:* events to action envelopes', () => {
    const { socket, sent, join } = makeSocket();
    socket.connect();
    join();
    socket.emit('stage:react', { kind: 'cheer' });
    socket.emit('stage:twist', { kind: 'speed-up' });
    expect(sent).toHaveLength(2);
    expect(sent[0].type).toBe('action');
    expect((sent[0].payload as any).name).toBe('stage:react');
    expect((sent[1].payload as any).name).toBe('stage:twist');
  });

  it('drops stage:hello (the protocol join already seats)', () => {
    const { socket, sent, join } = makeSocket();
    socket.connect(); join();
    socket.emit('stage:hello', { playerId: 'p_test1' });
    expect(sent).toHaveLength(0);
  });

  it('fires relay:unsupported for unmapped emits, never silently', () => {
    const { socket, sent, join } = makeSocket();
    socket.connect(); join();
    const seen: string[] = [];
    socket.on('relay:unsupported', e => seen.push(e));
    socket.emit('stage:live', { lyric: 'x' });
    socket.emit('random-thing', {});
    expect(sent).toHaveLength(0);
    expect(seen).toEqual(['stage:live', 'random-thing']);
  });
});

describe('RelaySocket send buffer', () => {
  it('queues emits while connecting and flushes on join', () => {
    const { socket, sent, join } = makeSocket();
    socket.connect();
    socket.emit('stage:react', { kind: 'cheer' });   // not joined yet → buffered
    expect(sent).toHaveLength(0);
    join();
    expect(sent).toHaveLength(1);
    expect(sent[0].type).toBe('action');
  });

  it('re-buffers during a reconnect window', () => {
    const { socket, sent, handlers, join } = makeSocket();
    socket.connect(); join();
    handlers().onStatus?.('reconnecting', 'retry in 1s');
    socket.emit('stage:react', {});
    expect(sent).toHaveLength(0);
    join('p_test1');
    expect(sent).toHaveLength(1);
  });
});

describe('RelaySocket pitch batching', () => {
  it('batches frames into ≤12-frame chunks on an ~80ms flush', async () => {
    vi.useFakeTimers();
    const { socket, sent, join } = makeSocket();
    socket.connect(); join();
    socket.emit('stage:pitch', { midi: 60, hz: 261.6, conf: 0.9 });
    socket.emit('stage:pitch', { midi: 62, hz: 293.7, conf: 0.8 });
    expect(sent).toHaveLength(0);
    vi.advanceTimersByTime(100);
    expect(sent).toHaveLength(1);
    const p = sent[0].payload as { t: number; frames: { t: number; midi: number | null }[] };
    expect(p.frames).toHaveLength(2);
    expect(p.frames[0].t).toBe(0);            // first frame anchors t0
    expect(p.frames[0].midi).toBe(60);
    vi.useRealTimers();
  });

  it('splits >12 frames into separate pitch messages', () => {
    vi.useFakeTimers();
    const { socket, sent, join } = makeSocket();
    socket.connect(); join();
    socket.emit('stage:pitch', Array.from({ length: 30 }, (_, i) => ({ midi: 60 + i, conf: 0.5, at: 1000 + i * 10 })));
    vi.advanceTimersByTime(100);
    expect(sent).toHaveLength(3);             // 12 + 12 + 6
    expect((sent[2].payload as any).frames).toHaveLength(6);
    vi.useRealTimers();
  });

  it('maps StagePhone {clarity, rms} frames onto protocol conf', () => {
    vi.useFakeTimers();
    const { socket, sent, join } = makeSocket();
    socket.connect(); join();
    socket.emit('stage:pitch', { playerId: 'p1', midi: 57, clarity: 0.83, rms: 0.4, latencyMs: 30 });
    socket.emit('stage:pitch', { midi: null, clarity: null, rms: 0 });
    vi.advanceTimersByTime(100);
    expect(sent).toHaveLength(1);
    const frames = (sent[0].payload as any).frames;
    expect(frames[0].conf).toBeCloseTo(0.83);
    expect(frames[1].conf).toBe(0);          // null clarity falls back to rms (0)
    expect(frames.every((f: any) => f.conf >= 0 && f.conf <= 1)).toBe(true);
    vi.useRealTimers();
  });
});

describe('RelaySocket req/res', () => {
  it('correlates responses by envelope id and resolves payload data', async () => {
    const { socket, sent, handlers, join } = makeSocket();
    socket.connect(); join();
    const promise = socket.request('songs/browse', { limit: 10 });
    const reqMsg = sent.find(m => m.type === 'req')!;
    expect((reqMsg.payload as any).path).toBe('songs/browse');
    handlers().onMessage?.(envelope('res', { data: { ok: true, songs: [] } }, { id: reqMsg.id }));
    await expect(promise).resolves.toEqual({ ok: true, songs: [] });
  });

  it('rejects requests that time out', async () => {
    vi.useFakeTimers();
    const { socket, join } = makeSocket();
    socket.connect(); join();
    const promise = socket.request('cover', { songId: 'x' });
    promise.catch(() => {});
    vi.advanceTimersByTime(9000);
    await expect(promise).rejects.toThrow(/timed out/);
    vi.useRealTimers();
  });

  it('stage:mic-sync emit becomes a req answered via the ack callback', async () => {
    const { socket, sent, handlers, join } = makeSocket();
    socket.connect(); join();
    const ack = await new Promise<any>(done => {
      socket.emit('stage:mic-sync', { mode: 'auto' }, done);
      const reqMsg = sent.find(m => m.type === 'req')!;
      expect((reqMsg.payload as any).path).toBe('stage:mic-sync');
      handlers().onMessage?.(envelope('res', { data: { ok: true } }, { id: reqMsg.id }));
    });
    expect(ack.ok).toBe(true);
  });
});

describe('RelaySocket lifecycle', () => {
  it('fires connect/disconnect from relay status', () => {
    const { socket, handlers, join } = makeSocket();
    const events: string[] = [];
    socket.on('connect', () => events.push('connect'));
    socket.on('disconnect', s => events.push(`disconnect:${s}`));
    socket.connect();
    join();
    handlers().onStatus?.('reconnecting', 'retry in 1s');
    join();
    expect(events).toEqual(['connect', 'disconnect:reconnecting', 'connect']);
  });

  it('tracks host-status + exposes hostOnline', () => {
    const { socket, handlers, join } = makeSocket();
    const seen: boolean[] = [];
    socket.on('relay:host-status', v => seen.push(v));
    socket.connect(); join();
    handlers().onHostOnline?.(false);
    expect(socket.hostOnline).toBe(false);
    expect(seen).toEqual([true, false]);      // initial join(true) then offline
  });

  it('maps inbound state → stage:state and action → event name', () => {
    const { socket, handlers, join } = makeSocket();
    socket.connect(); join();
    let stage: any = null;
    const actions: [string, unknown][] = [];
    socket.on('stage:state', s => { stage = s; });
    socket.on('stage:twist', d => actions.push(['stage:twist', d]));
    handlers().onMessage?.(envelope('state', { state: { phase: 'lobby' } }));
    handlers().onMessage?.(envelope('action', { name: 'stage:twist', data: { kind: 'retro' } }));
    expect(stage.phase).toBe('lobby');
    expect(actions).toEqual([['stage:twist', { kind: 'retro' }]]);
  });

  it('echoes the host __ping probe as action __pong (pitch latency compensation)', () => {
    const { socket, handlers, join, sent } = makeSocket();
    socket.connect(); join();
    const spy = vi.fn();
    socket.on('__ping', spy);
    handlers().onMessage?.(envelope('action', { name: '__ping', data: { t: 12345 } }));
    const pongs = sent.filter(m => m.type === 'action' && (m.payload as any).name === '__pong');
    expect(pongs).toHaveLength(1);
    expect((pongs[0].payload as any).data).toEqual({ t: 12345 });
    expect(spy).not.toHaveBeenCalled(); // wire concern — not a UI event
  });

  it('disconnect() rejects pending requests and stops the client', async () => {
    const { socket, client, join } = makeSocket();
    socket.connect(); join();
    const p = socket.request('cover', {});
    p.catch(() => {});
    socket.disconnect();
    await expect(p).rejects.toThrow('disconnected');
    expect(client.connected).toBe(false);
  });

  it('leave() rejects pending requests and frees the seat via client.leave', async () => {
    const { socket, client, join } = makeSocket();
    socket.connect(); join();
    const p = socket.request('cover', {});
    p.catch(() => {});
    socket.leave();
    await expect(p).rejects.toThrow('left room');
    expect(client.left).toBe(true);
    expect(client.connected).toBe(false);
  });
});

describe('RelaySocket fatal mapping', () => {
  it('close 4001 → relay:error(kicked, friendly) — the removed screen', () => {
    const { socket, handlers, join } = makeSocket();
    const errs: [string, unknown][] = [];
    socket.on('relay:error', (code, msg) => errs.push([code, msg]));
    socket.connect(); join();
    // RelayClient reports fatal closes as onStatus('error', <machine code>)
    handlers().onStatus?.('error', 'kicked');
    expect(errs).toContainEqual(['kicked', 'You were removed from this room.']);
  });

  it('fatal codes map by code, not message text', () => {
    const { socket, handlers, join } = makeSocket();
    const errs: [string, unknown][] = [];
    socket.on('relay:error', (code, msg) => errs.push([code, msg]));
    socket.connect(); join();
    handlers().onStatus?.('error', 'room-full');
    handlers().onStatus?.('error', 'room-expired');
    expect(errs).toContainEqual(['room-full', 'That room is full — ask the host to free a seat.']);
    expect(errs).toContainEqual(['room-expired', 'This room has closed.']);
  });
});
