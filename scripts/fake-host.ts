/**
 * fake-host — acts as a UQ host server for end-to-end relay testing.
 *
 * Usage:
 *   npm run fake-host                    (against local wrangler dev on :8787)
 *   BASE=https://your.workers.dev npx tsx scripts/fake-host.ts
 *
 * Registers a room, connects the host socket, heartbeats, and echoes:
 * - actions from phones get logged + ACKed via `send`
 * - reqs get a canned response { echo: <data> }
 * - pitch frames get counted
 * - broadcasts a tiny `state` snapshot every 5s
 */
import WebSocket from 'ws';
import { envelope, parseMessage, type Message } from '@uq-play/protocol';

const BASE = (process.env.BASE ?? 'http://localhost:8787').replace(/\/$/, '');
const WS_BASE = BASE.replace(/^http/, 'ws');
const HOST_NAME = process.env.HOST_NAME ?? 'Fake Host';
const HEARTBEAT_MS = 20_000;

let pitchCount = 0;

async function main() {
  console.log(`[fake-host] registering room at ${BASE} …`);
  const res = await fetch(`${BASE}/api/rooms`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ hostName: HOST_NAME, appVersion: 'fake-0.1' }),
  });
  if (!res.ok) {
    console.error(`[fake-host] register failed: ${res.status} ${await res.text()}`);
    process.exit(1);
  }
  const { code, hostToken, expiresAt } = (await res.json()) as {
    code: string; hostToken: string; expiresAt: number;
  };
  console.log(`[fake-host] ROOM CODE: ${code}  (expires ${new Date(expiresAt).toLocaleTimeString()})`);
  console.log(`[fake-host] join page: ${BASE}/${code}`);

  const ws = new WebSocket(`${WS_BASE}/ws/host?code=${code}`);
  let hb: NodeJS.Timeout | undefined;
  let stateTimer: NodeJS.Timeout | undefined;

  ws.on('open', () => {
    ws.send(JSON.stringify(envelope('hello', { role: 'host', token: hostToken, appVersion: 'fake-0.1' })));
    hb = setInterval(() => {
      if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(envelope('ping', { t: Date.now() })));
    }, HEARTBEAT_MS);
    let seq = 0;
    stateTimer = setInterval(() => {
      if (ws.readyState !== ws.OPEN) return;
      ws.send(JSON.stringify(envelope('state', { state: { phase: 'lobby', pitchFramesSeen: pitchCount }, seq: seq++ })));
    }, 5_000);
  });

  ws.on('message', raw => {
    const parsed = parseMessage(raw.toString());
    if (!parsed.ok) return;
    const msg = parsed.msg;
    switch (msg.type) {
      case 'player-joined':
        console.log(`[fake-host] + player ${msg.payload.name} (${msg.payload.playerId})`);
        break;
      case 'left':
        console.log(`[fake-host] - player ${msg.payload.name ?? msg.payload.playerId} (${msg.payload.reason ?? '?'})`);
        break;
      case 'action':
        console.log(`[fake-host] action from ${msg.playerId}: ${msg.payload.name}`, JSON.stringify(msg.payload.data ?? ''));
        // ACK the action back to that phone
        if (msg.playerId) {
          ws.send(JSON.stringify(envelope('send', { to: msg.playerId, action: { name: 'ack', data: { of: msg.payload.name } } })));
        }
        break;
      case 'req':
        console.log(`[fake-host] req ${msg.payload.path} from ${msg.playerId}`);
        if (msg.playerId) {
          ws.send(JSON.stringify(envelope('res', { to: msg.playerId, data: { echo: msg.payload.data ?? null } }, { id: msg.id })));
        }
        break;
      case 'pitch':
        pitchCount += msg.payload.frames.length;
        break;
      case 'pong':
        break;
      default:
        console.log(`[fake-host] ${msg.type}`, JSON.stringify(msg.payload));
    }
  });

  ws.on('close', (code_, reason) => {
    clearInterval(hb); clearInterval(stateTimer);
    console.log(`[fake-host] socket closed ${code_} ${reason} — reconnecting in 2s`);
    setTimeout(main, 2000);
  });
  ws.on('error', err => console.error('[fake-host] ws error', err.message));
}

void main();
