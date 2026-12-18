import { SELF } from 'cloudflare:test';
import { describe, expect, it } from 'vitest';
import { envelope } from '@uq-play/protocol';
import { signHostToken } from '../src/auth';

const SECRET = 'test-secret';

async function createRoom(hostName = 'TestHost') {
  const res = await SELF.fetch('https://x.test/api/rooms', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': '1.2.3.4' },
    body: JSON.stringify({ hostName, appVersion: '0.0.0' }),
  });
  expect(res.status).toBe(201);
  return (await res.json()) as { code: string; hostToken: string; expiresAt: number };
}

/** open a websocket through the worker → DO and return it accepted */
async function openWs(path: string): Promise<WebSocket> {
  const res = await SELF.fetch(`https://x.test${path}`, {
    headers: { Upgrade: 'websocket', 'cf-connecting-ip': '5.6.7.8' },
  });
  expect(res.status).toBe(101);
  const ws = res.webSocket!;
  ws.accept();
  return ws;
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
});
