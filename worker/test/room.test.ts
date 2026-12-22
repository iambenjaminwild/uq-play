import { SELF, env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { envelope } from '@uq-play/protocol';
import { signHostToken } from '../src/auth';
import type { Room } from '../src/room';

async function createRoom(hostName = 'TestHost', maxPhones?: number) {
  // fresh IP per room — per-isolate rate limits persist across tests with
  // isolatedStorage off, and the suite creates >10 rooms
  const res = await SELF.fetch('https://x.test/api/rooms', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` },
    body: JSON.stringify({ hostName, appVersion: '0.0.0', ...(maxPhones ? { maxPhones } : {}) }),
  });
  expect(res.status).toBe(201);
  return (await res.json()) as { code: string; hostToken: string; expiresAt: number };
}

/** open a websocket through the worker → DO and return it accepted */
async function openWs(path: string, ip = '5.6.7.8'): Promise<WebSocket> {
  const res = await SELF.fetch(`https://x.test${path}`, {
    headers: { Upgrade: 'websocket', 'cf-connecting-ip': ip },
  });
  expect(res.status).toBe(101);
  const ws = res.webSocket!;
  ws.accept();
  return ws;
}

function nextClose(ws: WebSocket, timeoutMs = 3000): Promise<{ code: number; reason: string }> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout waiting for close')), timeoutMs);
    const h = (ev: CloseEvent) => {
      clearTimeout(t);
      ws.removeEventListener('close', h);
      resolve({ code: ev.code, reason: ev.reason });
    };
    ws.addEventListener('close', h);
  });
}

function nextMessage(ws: WebSocket, timeoutMs = 3000): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout waiting for message')), timeoutMs);
    const h = (ev: MessageEvent) => {
      clearTimeout(t);
      ws.removeEventListener('message', h);
      resolve(JSON.parse(ev.data as string));
    };
    ws.addEventListener('message', h);
  });
}

describe('Room DO', () => {
  it('registers a room and returns code + hostToken', async () => {
    const room = await createRoom();
    expect(room.code).toMatch(/^[A-HJ-NP-Z2-9]{4}$/);
    expect(room.hostToken).toMatch(/^uqh_./);
    expect(room.hostToken.split('.')).toHaveLength(3);
    expect(room.expiresAt).toBeGreaterThan(Date.now());
  });

  it('host connects, auths, and receives joined', async () => {
    const room = await createRoom();
    const ws = await openWs(`/ws/host?code=${room.code}`);
    const send = nextMessage(ws);
    ws.send(JSON.stringify(envelope('hello', { role: 'host', token: room.hostToken })));
    const msg = (await send) as { type: string; payload: { room: { code: string } } };
    expect(msg.type).toBe('joined');
    ws.close();
  });

  it('rejects a host with a bad token', async () => {
    const room = await createRoom();
    const ws = await openWs(`/ws/host?code=${room.code}`);
    const bad = await signHostToken('wrong-secret', room.code, 'room-x', Date.now() + 60_000);
    const send = nextMessage(ws);
    ws.send(JSON.stringify(envelope('hello', { role: 'host', token: bad })));
    const msg = (await send) as { type: string };
    expect(msg.type).toBe('error');
    ws.close();
  });

  it('phone joins and receives playerId + token; host is notified', async () => {
    const room = await createRoom();
    const host = await openWs(`/ws/host?code=${room.code}`);
    const hostJoined = nextMessage(host);
    host.send(JSON.stringify(envelope('hello', { role: 'host', token: room.hostToken })));
    await hostJoined;

    const phone = await openWs(`/ws/phone?code=${room.code}`);
    const phoneJoined = nextMessage(phone);
    const hostNotice = nextMessage(host);
    phone.send(JSON.stringify(envelope('join', { name: 'Tester' })));

    const joined = (await phoneJoined) as { type: string; payload: { playerId: string; playerToken: string; hostOnline: boolean } };
    expect(joined.type).toBe('joined');
    expect(joined.payload.playerId).toMatch(/^p_/);
    expect(joined.payload.playerToken.length).toBeGreaterThan(10);
    expect(joined.payload.hostOnline).toBe(true);

    const notice = (await hostNotice) as { type: string; payload: { playerId: string; name: string } };
    expect(notice.type).toBe('player-joined');
    expect(notice.payload.name).toBe('Tester');

    host.close();
    phone.close();
  });

  it('routes phone action → host with playerId stamped', async () => {
    const room = await createRoom();
    const host = await openWs(`/ws/host?code=${room.code}`);
    host.send(JSON.stringify(envelope('hello', { role: 'host', token: room.hostToken })));
    await nextMessage(host);

    const phone = await openWs(`/ws/phone?code=${room.code}`);
    phone.send(JSON.stringify(envelope('join', { name: 'Rudy' })));
    const joined = (await nextMessage(phone)) as { payload: { playerId: string } };
    await nextMessage(host); // player-joined

    const hostGot = nextMessage(host);
    phone.send(JSON.stringify(envelope('action', { name: 'queue-add', data: { songId: 'song1' } })));
    const fwd = (await hostGot) as { type: string; playerId: string; payload: { name: string } };
    expect(fwd.type).toBe('action');
    expect(fwd.playerId).toBe(joined.payload.playerId);
    expect(fwd.payload.name).toBe('queue-add');

    host.close(); phone.close();
  });

  it('routes host send → phone (targeted + broadcast)', async () => {
    const room = await createRoom();
    const host = await openWs(`/ws/host?code=${room.code}`);
    host.send(JSON.stringify(envelope('hello', { role: 'host', token: room.hostToken })));
    await nextMessage(host);

    const phone = await openWs(`/ws/phone?code=${room.code}`);
    phone.send(JSON.stringify(envelope('join', { name: 'Rudy' })));
    const joined = (await nextMessage(phone)) as { payload: { playerId: string } };
    await nextMessage(host);

    const got1 = nextMessage(phone);
    host.send(JSON.stringify(envelope('send', { to: joined.payload.playerId, action: { name: 'your-turn' } })));
    expect(((await got1) as { payload: { name: string } }).payload.name).toBe('your-turn');

    const got2 = nextMessage(phone);
    host.send(JSON.stringify(envelope('send', { to: '*', action: { name: 'results' } })));
    expect(((await got2) as { payload: { name: string } }).payload.name).toBe('results');

    host.close(); phone.close();
  });

  it('phone reconnect reclaims the seat with playerToken', async () => {
    const room = await createRoom();
    const p1 = await openWs(`/ws/phone?code=${room.code}`);
    p1.send(JSON.stringify(envelope('join', { name: 'Rudy' })));
    const j1 = (await nextMessage(p1)) as { payload: { playerId: string; playerToken: string } };

    p1.close();
    await new Promise(r => setTimeout(r, 100));

    const p2 = await openWs(`/ws/phone?code=${room.code}`);
    p2.send(JSON.stringify(envelope('join', { name: 'Rudy', playerId: j1.payload.playerId, playerToken: j1.payload.playerToken })));
    const j2 = (await nextMessage(p2)) as { payload: { playerId: string } };
    expect(j2.payload.playerId).toBe(j1.payload.playerId);
    p2.close();
  });

  it('rejects phone joins to a nonexistent room', async () => {
    const res = await SELF.fetch('https://x.test/ws/phone?code=ZZZZ', {
      headers: { Upgrade: 'websocket', 'cf-connecting-ip': '9.9.9.9' },
    });
    expect(res.status).toBe(404);
  });

  it('rejects malformed codes on the ws route', async () => {
    const res = await SELF.fetch('https://x.test/ws/phone?code=O0IL', {
      headers: { Upgrade: 'websocket', 'cf-connecting-ip': '9.9.9.8' },
    });
    expect(res.status).toBe(400);
  });

  it('room info endpoint reports hostName + occupancy', async () => {
    const room = await createRoom('InfoHost');
    const res = await SELF.fetch(`https://x.test/api/rooms/${room.code}`);
    expect(res.status).toBe(200);
    const info = (await res.json()) as { hostName: string; code: string };
    expect(info.hostName).toBe('InfoHost');
    expect(info.code).toBe(room.code);
  });

  it('per-IP seat cap is max(8, ceil(maxPhones/2)) — a party on one Wi-Fi gets ≥8', async () => {
    // maxPhones 10 → cap = max(8, 5) = 8 live seats per IP
    const room = await createRoom('PartyHost', 10);
    const ip = '7.7.7.7';
    const phones: WebSocket[] = [];
    for (let i = 0; i < 8; i++) {
      const p = await openWs(`/ws/phone?code=${room.code}`, ip);
      const joined = nextMessage(p);
      p.send(JSON.stringify(envelope('join', { name: `P${i}` })));
      expect(((await joined) as { type: string }).type).toBe('joined');
      phones.push(p);
    }
    // 9th seat from the same IP → rate-limited + close 4429
    const ninth = await openWs(`/ws/phone?code=${room.code}`, ip);
    const err = nextMessage(ninth);
    const closed = nextClose(ninth);
    ninth.send(JSON.stringify(envelope('join', { name: 'P9' })));
    expect(((await err) as { payload: { code: string } }).payload.code).toBe('rate-limited');
    expect((await closed).code).toBe(4429);
    phones.forEach(p => p.close());
  });

  it('a bad-code ban never locks out /ws/host (but still blocks /ws/phone)', async () => {
    const room = await createRoom();
    const ip = '8.8.8.8';
    // trip the ban: >15 room-info 404s in the window
    for (let i = 0; i < 16; i++) {
      await SELF.fetch('https://x.test/api/rooms/ZZZZ', { headers: { 'cf-connecting-ip': ip } });
    }
    // banned ip: phone upgrade rejected…
    const phoneRes = await SELF.fetch(`https://x.test/ws/phone?code=${room.code}`, {
      headers: { Upgrade: 'websocket', 'cf-connecting-ip': ip },
    });
    expect(phoneRes.status).toBe(429);
    // …but the host still connects and authenticates with its signed token
    const hostRes = await SELF.fetch(`https://x.test/ws/host?code=${room.code}`, {
      headers: { Upgrade: 'websocket', 'cf-connecting-ip': ip },
    });
    expect(hostRes.status).toBe(101);
    const host = hostRes.webSocket!;
    host.accept();
    const joined = nextMessage(host);
    host.send(JSON.stringify(envelope('hello', { role: 'host', token: room.hostToken })));
    expect(((await joined) as { type: string }).type).toBe('joined');
    host.close();
  });

  it('kick deletes the seat, closes 4001, and a stored token cannot rejoin', async () => {
    const room = await createRoom();
    const host = await openWs(`/ws/host?code=${room.code}`);
    const hj = nextMessage(host);
    host.send(JSON.stringify(envelope('hello', { role: 'host', token: room.hostToken })));
    await hj;

    const phone = await openWs(`/ws/phone?code=${room.code}`);
    const pj = nextMessage(phone);
    const notice = nextMessage(host);
    phone.send(JSON.stringify(envelope('join', { name: 'Rudy' })));
    const joined = (await pj) as { payload: { playerId: string; playerToken: string } };
    await notice; // player-joined

    const err = nextMessage(phone);
    const closed = nextClose(phone);
    host.send(JSON.stringify(envelope('kick', { playerId: joined.payload.playerId })));
    expect(((await err) as { payload: { code: string } }).payload.code).toBe('kicked');
    expect((await closed).code).toBe(4001);

    // same playerId + a valid token → still rejected with 'kicked' + 4001
    const p2 = await openWs(`/ws/phone?code=${room.code}`);
    const err2 = nextMessage(p2);
    const closed2 = nextClose(p2);
    p2.send(JSON.stringify(envelope('join', {
      name: 'Rudy',
      playerId: joined.payload.playerId,
      playerToken: joined.payload.playerToken,
    })));
    expect(((await err2) as { payload: { code: string } }).payload.code).toBe('kicked');
    expect((await closed2).code).toBe(4001);

    // a fresh join without credentials is unaffected
    const p3 = await openWs(`/ws/phone?code=${room.code}`);
    const j3 = nextMessage(p3);
    p3.send(JSON.stringify(envelope('join', { name: 'Rudy' })));
    expect(((await j3) as { type: string }).type).toBe('joined');

    host.close(); p3.close();
  });

  it('host silence under 5min keeps the room; past grace it expires', async () => {
    const room = await createRoom();
    const host = await openWs(`/ws/host?code=${room.code}`);
    const hj = nextMessage(host);
    host.send(JSON.stringify(envelope('hello', { role: 'host', token: room.hostToken })));
    await hj;
    host.close();
    await new Promise(r => setTimeout(r, 100));

    const stub = env.ROOM.get(env.ROOM.idFromName(room.code));
    const info = () => stub.fetch('https://do.internal/internal/info');

    // 70s of host silence — inside the 5-minute grace, room must survive
    await runInDurableObject(stub, async (inst: Room, ctx) => {
      const t = Date.now() - 70_000;
      (inst as unknown as { lastHostMsgAt: number }).lastHostMsgAt = t;
      await ctx.storage.put('lastHostMsg', t);
    });
    expect(await runDurableObjectAlarm(stub)).toBe(true);
    expect((await info()).status).toBe(200);

    // 6 minutes of silence — past grace → the room is reaped
    await runInDurableObject(stub, async (inst: Room, ctx) => {
      const t = Date.now() - 6 * 60_000;
      (inst as unknown as { lastHostMsgAt: number }).lastHostMsgAt = t;
      await ctx.storage.put('lastHostMsg', t);
    });
    await runDurableObjectAlarm(stub);
    expect((await info()).status).toBe(404);
  });
});

describe('room admission policy (lock + PIN)', () => {
  async function hostFor(room: { code: string; hostToken: string }) {
    const host = await openWs(`/ws/host?code=${room.code}`);
    const hj = nextMessage(host);
    host.send(JSON.stringify(envelope('hello', { role: 'host', token: room.hostToken })));
    await hj;
    return host;
  }

  it('locked room rejects new joins with room-locked + 4403, unlock restores them', async () => {
    const room = await createRoom();
    const host = await hostFor(room);

    // lock the room
    const ack = nextMessage(host);
    host.send(JSON.stringify(envelope('settings', { locked: true })));
    const a = (await ack) as { type: string; payload: { locked: boolean } };
    expect(a.type).toBe('settings');
    expect(a.payload.locked).toBe(true);

    // preview reports locked
    const stub = env.ROOM.get(env.ROOM.idFromName(room.code));
    const info = (await (await stub.fetch('https://do.internal/internal/info')).json()) as { locked: boolean };
    expect(info.locked).toBe(true);

    const phone = await openWs(`/ws/phone?code=${room.code}`);
    const err = nextMessage(phone);
    const closed = nextClose(phone);
    phone.send(JSON.stringify(envelope('join', { name: 'Latecomer' })));
    expect(((await err) as { payload: { code: string } }).payload.code).toBe('room-locked');
    expect((await closed).code).toBe(4403);

    // unlock → joins work again
    const ack2 = nextMessage(host);
    host.send(JSON.stringify(envelope('settings', { locked: false })));
    await ack2;
    const p2 = await openWs(`/ws/phone?code=${room.code}`);
    const j = nextMessage(p2);
    p2.send(JSON.stringify(envelope('join', { name: 'Latecomer' })));
    expect(((await j) as { type: string }).type).toBe('joined');

    host.close(); p2.close();
  });

  it('PIN gate: no pin → bad-pin (socket stays open for a retry); right pin → joined', async () => {
    const room = await createRoom();
    const host = await hostFor(room);
    const ack = nextMessage(host);
    host.send(JSON.stringify(envelope('settings', { pin: '4321' })));
    const a = (await ack) as { payload: { pin: string | null } };
    expect(a.payload.pin).toBe('set'); // the ack never echoes the PIN

    const phone = await openWs(`/ws/phone?code=${room.code}`);
    const err = nextMessage(phone);
    phone.send(JSON.stringify(envelope('join', { name: 'Guesser' })));
    expect(((await err) as { payload: { code: string } }).payload.code).toBe('bad-pin');

    // same socket, corrected PIN → join succeeds
    const j = nextMessage(phone);
    phone.send(JSON.stringify(envelope('join', { name: 'Guesser', pin: '4321' })));
    expect(((await j) as { type: string }).type).toBe('joined');

    host.close(); phone.close();
  });

  it('lock does not evict a verified seat-token rejoin', async () => {
    const room = await createRoom();
    const host = await hostFor(room);

    const p1 = await openWs(`/ws/phone?code=${room.code}`);
    const j1 = nextMessage(p1);
    p1.send(JSON.stringify(envelope('join', { name: 'Regular' })));
    const joined = (await j1) as { payload: { playerId: string; playerToken: string } };
    p1.close();
    await new Promise(r => setTimeout(r, 100));

    const ack = nextMessage(host);
    host.send(JSON.stringify(envelope('settings', { locked: true, pin: '9999' })));
    await ack;

    // rejoin with seat credentials — bypasses lock AND pin (already a guest)
    const p2 = await openWs(`/ws/phone?code=${room.code}`);
    const j2 = nextMessage(p2);
    p2.send(JSON.stringify(envelope('join', {
      name: 'Regular',
      playerId: joined.payload.playerId,
      playerToken: joined.payload.playerToken,
    })));
    expect(((await j2) as { type: string }).type).toBe('joined');

    host.close(); p2.close();
  });

  it('PIN brute-force: 5 misses lock the IP (rate-limited) — even the right PIN; host re-setting the PIN resets', async () => {
    const room = await createRoom();
    const host = await hostFor(room);
    const ack = nextMessage(host);
    host.send(JSON.stringify(envelope('settings', { pin: '4321' })));
    await ack;

    const ip = '9.9.9.9';
    // 5 wrong tries (separate sockets, like a real attacker)
    for (let i = 0; i < 5; i++) {
      const p = await openWs(`/ws/phone?code=${room.code}`, ip);
      const e = nextMessage(p);
      p.send(JSON.stringify(envelope('join', { name: 'Guesser', pin: '0000' })));
      expect(((await e) as { payload: { code: string } }).payload.code).toBe('bad-pin');
      p.close();
    }

    // locked: even the RIGHT pin from that IP now gets rate-limited
    const p6 = await openWs(`/ws/phone?code=${room.code}`, ip);
    const e6 = nextMessage(p6);
    p6.send(JSON.stringify(envelope('join', { name: 'Guesser', pin: '4321' })));
    expect(((await e6) as { payload: { code: string } }).payload.code).toBe('rate-limited');
    p6.close();

    // host re-setting the PIN resets the counters → the guest joins
    const ack2 = nextMessage(host);
    host.send(JSON.stringify(envelope('settings', { pin: '4321' })));
    await ack2;
    const p7 = await openWs(`/ws/phone?code=${room.code}`, ip);
    const j = nextMessage(p7);
    p7.send(JSON.stringify(envelope('join', { name: 'Guesser', pin: '4321' })));
    expect(((await j) as { type: string }).type).toBe('joined');

    host.close(); p7.close();
  });
});

describe('/api/stats', () => {
  it('is bearer-gated and reports aggregate counters', async () => {
    const noAuth = await SELF.fetch('https://x.test/api/stats');
    expect(noAuth.status).toBe(401);
    const badAuth = await SELF.fetch('https://x.test/api/stats', { headers: { authorization: 'Bearer nope' } });
    expect(badAuth.status).toBe(401);

    // drive one event through: a room registration reports room.created
    await createRoom();
    // give the fire-and-forget report a beat to land in the stats DO
    await new Promise(r => setTimeout(r, 300));

    const okRes = await SELF.fetch('https://x.test/api/stats', {
      headers: { authorization: `Bearer ${env.STATS_TOKEN}` },
    });
    expect(okRes.status).toBe(200);
    const stats = (await okRes.json()) as {
      roomsCreated: number; phonesSeated: number;
      joinFailures: Record<string, number>; expiries: Record<string, number>;
    };
    expect(stats.roomsCreated).toBeGreaterThanOrEqual(1);
    expect(stats).toHaveProperty('joinFailures');
    expect(stats).toHaveProperty('expiries');
  });
});

describe('duplicate display names', () => {
  it('suffixes the newcomer ("Ben" → "Ben 2") and reports it in joined', async () => {
    const room = await createRoom();
    const host = await openWs(`/ws/host?code=${room.code}`);
    const hj = nextMessage(host);
    host.send(JSON.stringify(envelope('hello', { role: 'host', token: room.hostToken })));
    await hj;

    const p1 = await openWs(`/ws/phone?code=${room.code}`);
    const j1 = nextMessage(p1);
    p1.send(JSON.stringify(envelope('join', { name: 'Ben' })));
    expect(((await j1) as { payload: { name?: string } }).payload.name).toBe('Ben');

    const p2 = await openWs(`/ws/phone?code=${room.code}`);
    const j2 = nextMessage(p2);
    const notice = nextMessage(host);
    p2.send(JSON.stringify(envelope('join', { name: 'ben' }))); // case-insensitive clash
    expect(((await j2) as { payload: { name?: string } }).payload.name).toBe('ben 2');
    // the host hears the resolved name — its roster is unambiguous
    expect(((await notice) as { payload: { name: string } }).payload.name).toBe('ben 2');

    host.close(); p1.close(); p2.close();
  });
});
