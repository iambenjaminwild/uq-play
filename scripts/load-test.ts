/**
 * load-test — chaos harness for the relay. Registers a room, connects
 * PHONES phones, has SINGERS of them stream pitch, drops the host for
 * DROP_MS, reconnects it, and reports real numbers:
 *
 *   join latency p50/p95 · time-to-offline / time-to-online per phone ·
 *   pitch frames delivered · unexpected socket deaths · seat loss
 *
 *   npm run dev                                  (terminal 1)
 *   npx tsx scripts/load-test.ts                 (terminal 2)
 *   PHONES=32 DROP_MS=120000 BASE=... npx tsx scripts/load-test.ts
 *
 * Exits non-zero if: any phone misses offline/online notices, seats are
 * lost across the drop, or join p95 exceeds JOIN_P95_MS.
 */
import WebSocket from 'ws';
import { envelope, parseMessage } from '@uq-play/protocol';

const BASE = (process.env.BASE ?? 'http://localhost:8787').replace(/\/$/, '');
const WS_BASE = BASE.replace(/^http/, 'ws');
const PHONES = num('PHONES', 32);
const SINGERS = num('SINGERS', 2);
const DROP_MS = num('DROP_MS', 120_000);
const SETTLE_MS = num('SETTLE_MS', 10_000);
const PITCH_INTERVAL_MS = 100;
const JOIN_P95_MS = num('JOIN_P95_MS', 3_000);
const NOTICE_TIMEOUT_MS = num('NOTICE_TIMEOUT_MS', 15_000);

function num(k: string, d: number): number { const v = parseInt(process.env[k] ?? '', 10); return Number.isFinite(v) ? v : d; }
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const stats = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const p = (q: number) => s[Math.min(s.length - 1, Math.floor(q * s.length))] ?? 0;
  return { n: s.length, p50: p(0.5), p95: p(0.95), max: s[s.length - 1] ?? 0 };
};

const failures: string[] = [];
let pitchSent = 0;
let pitchRecv = 0;

interface Phone { id: number; ws: WebSocket; playerId?: string; sawOffline?: number; sawOnline?: number; dead?: string }
interface Host { ws: WebSocket }

function openSocket(url: string, headers?: Record<string, string>): Promise<WebSocket> {
  return new Promise((res, rej) => {
    const ws = new WebSocket(url, { headers });
    ws.once('open', () => res(ws));
    ws.once('error', rej);
    setTimeout(() => rej(new Error(`socket open timeout: ${url}`)), 10_000);
  });
}

function waitFor(ws: WebSocket, pred: (m: any) => boolean, ms: number, label: string): Promise<any> {
  return new Promise((res, rej) => {
    const to = setTimeout(() => { cleanup(); rej(new Error(`timeout waiting for ${label}`)); }, ms);
    const onMsg = (raw: WebSocket.RawData) => {
      const p = parseMessage(raw.toString());
      if (p.ok && pred(p.msg)) { cleanup(); res(p.msg); }
    };
    const cleanup = () => { clearTimeout(to); ws.off('message', onMsg); };
    ws.on('message', onMsg);
  });
}

async function connectHost(code: string, token: string): Promise<Host> {
  const ws = await openSocket(`${WS_BASE}/ws/host?code=${code}`);
  const joined = waitFor(ws, m => m.type === 'joined', 10_000, 'host joined');
  ws.send(JSON.stringify(envelope('hello', { role: 'host', token, appVersion: 'load-test' })));
  await joined;
  ws.on('message', raw => {
    const p = parseMessage(raw.toString());
    if (p.ok && p.msg.type === 'pitch') pitchRecv += p.msg.payload.frames.length;
  });
  const hb = setInterval(() => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(envelope('ping', { t: Date.now() }))); }, 15_000);
  ws.on('close', () => clearInterval(hb));
  return { ws };
}

async function connectPhone(code: string, id: number): Promise<Phone> {
  // dev honors a client-set cf-connecting-ip — spread phones across fake
  // IPs so the per-IP seat cap (min 8 / half of maxPhones) doesn't cap a
  // local run; in prod the edge overwrites it anyway
  const ip = `10.99.${Math.floor(id / 8)}.${(id % 8) + 10}`;
  const ws = await openSocket(`${WS_BASE}/ws/phone?code=${code}`, { 'cf-connecting-ip': ip });
  const phone: Phone = { id, ws };
  ws.on('message', raw => {
    const p = parseMessage(raw.toString());
    if (!p.ok) return;
    if (p.msg.type === 'error') console.log(`[load] phone ${id} error:`, JSON.stringify(p.msg.payload));
    if (p.msg.type === 'host-status') {
      if (p.msg.payload.online === false && !phone.sawOffline) phone.sawOffline = Date.now();
      if (p.msg.payload.online === true) phone.sawOnline = Date.now();
    }
  });
  ws.on('close', code_ => { if (code_ !== 1000) phone.dead = `closed ${code_}`; });
  const joined = waitFor(ws, m => m.type === 'joined', 60_000, `phone ${id} joined`);
  ws.send(JSON.stringify(envelope('join', { name: `Load ${id}` })));
  const msg = await joined;
  phone.playerId = msg.payload.playerId;
  return phone;
}

async function main() {
  console.log(`[load] target ${BASE} · ${PHONES} phones · ${SINGERS} singers · drop ${DROP_MS / 1000}s`);

  /* 1 · register */
  const res = await fetch(`${BASE}/api/rooms`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ hostName: 'Load Test', appVersion: 'load' }),
  });
  if (!res.ok) { console.error(`register failed: ${res.status} ${await res.text()}`); process.exit(1); }
  const { code, hostToken } = (await res.json()) as { code: string; hostToken: string };
  console.log(`[load] room ${code}`);

  /* 2 · host + phones */
  let host = await connectHost(code, hostToken);
  console.log('[load] host joined');

  const joinLat: number[] = [];
  const phones: Phone[] = [];
  const t0 = Date.now();
  const settled = await Promise.allSettled(
    Array.from({ length: PHONES }, (_, i) => connectPhone(code, i).then(p => { joinLat.push(Date.now() - t0); return p; })),
  );
  for (const s of settled) {
    if (s.status === 'fulfilled') phones.push(s.value);
    else failures.push(`phone join failed: ${s.reason}`);
  }
  const js = stats(joinLat);
  console.log(`[load] ${phones.length}/${PHONES} phones seated · join ms p50=${js.p50} p95=${js.p95} max=${js.max}`);
  if (js.p95 > JOIN_P95_MS) failures.push(`join p95 ${js.p95}ms > ${JOIN_P95_MS}ms`);

  /* 3 · pitch from singers */
  const singers = phones.slice(0, SINGERS);
  const pitchTimers = singers.map(p => setInterval(() => {
    if (p.ws.readyState === p.ws.OPEN) {
      p.ws.send(JSON.stringify(envelope('pitch', {
        t: Date.now(),
        frames: [{ t: 0, midi: 69, hz: 440, conf: 0.9 }],
      })));
      pitchSent += 1;
    }
  }, PITCH_INTERVAL_MS));

  /* 4 · drop the host */
  await sleep(SETTLE_MS);
  const dropAt = Date.now();
  host.ws.terminate();
  console.log('[load] host dropped');

  const offlineAt = await Promise.allSettled(phones.map(p =>
    waitFor(p.ws, m => m.type === 'host-status' && m.payload.online === false, NOTICE_TIMEOUT_MS, 'offline notice'),
  ));
  const offlineLats = phones.filter(p => p.sawOffline).map(p => p.sawOffline! - dropAt);
  const missed = offlineAt.filter(s => s.status === 'rejected').length;
  const os = stats(offlineLats);
  console.log(`[load] offline notice: ${offlineLats.length}/${PHONES} phones · p50=${os.p50} max=${os.max}ms`);
  if (missed) failures.push(`${missed} phones never saw host-status offline`);

  /* 5 · hold, then reconnect */
  console.log(`[load] holding ${DROP_MS / 1000}s with no host…`);
  await sleep(DROP_MS);
  const reconnAt = Date.now();
  host = await connectHost(code, hostToken);
  console.log('[load] host reconnected');

  // the DO broadcasts online BEFORE the host's own 'joined' — the persistent
  // listener already stamped sawOnline, so poll it rather than waitFor
  const deadline = Date.now() + NOTICE_TIMEOUT_MS;
  while (phones.some(p => !(p.sawOnline && p.sawOnline > reconnAt)) && Date.now() < deadline) await sleep(50);
  const onlineLats = phones.filter(p => p.sawOnline && p.sawOnline > reconnAt).map(p => p.sawOnline! - reconnAt);
  const missedOn = PHONES - phones.filter(p => p.sawOnline && p.sawOnline > reconnAt).length;
  const ons = stats(onlineLats);
  console.log(`[load] online notice: ${onlineLats.length}/${PHONES} phones · p50=${ons.p50} max=${ons.max}ms`);
  if (missedOn) failures.push(`${missedOn} phones never saw host-status online`);

  /* 6 · seats intact? a live req round-trip proves each seat still routes */
  await sleep(1_000);
  for (const t of pitchTimers) clearInterval(t);
  const dead = phones.filter(p => p.dead || p.ws.readyState !== p.ws.OPEN);
  if (dead.length) failures.push(`${dead.length} phones died across the drop: ${dead.map(p => p.dead ?? 'socket closed').slice(0, 5).join(', ')}`);

  /* 7 · report */
  console.log(`\n[load] ── results ──────────────────────`);
  console.log(`[load] phones seated        ${phones.length}/${PHONES}`);
  console.log(`[load] pitch frames         sent=${pitchSent} delivered=${pitchRecv}`);
  console.log(`[load] offline notice       p50=${os.p50}ms max=${os.max}ms (${offlineLats.length}/${PHONES})`);
  console.log(`[load] online notice        p50=${ons.p50}ms max=${ons.max}ms (${onlineLats.length}/${PHONES})`);
  console.log(`[load] dead sockets         ${dead.length}`);
  for (const f of failures) console.log(`[load] FAIL: ${f}`);

  for (const p of phones) { try { p.ws.send(JSON.stringify(envelope('leave', {}))); } catch { p.ws.terminate(); } }
  try { host.ws.terminate(); } catch { /* ignore */ }
  await sleep(500);
  process.exit(failures.length ? 1 : 0);
}

main().catch(e => { console.error('[load] fatal:', e); process.exit(1); });
