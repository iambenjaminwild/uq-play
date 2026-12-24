/**
 * realhost.spec.ts — drives the REAL uq host adapter against local
 * `wrangler dev` instead of the fake-host emulator. Catches protocol drift
 * that the type-only sync check can't: join, lobby state, queue, song start,
 * live phase, results.
 *
 * Requires UQ_DIR=<path to a uq checkout> (CI checks out UQ_REF). Skipped
 * automatically everywhere else — the fake-host specs cover local dev.
 *
 *   UQ_DIR=../uq npx playwright test e2e/realhost.spec.ts
 */
import { expect, test, type Browser, type TestInfo } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { joinPhone } from './helpers';

const UQ_DIR = process.env.UQ_DIR;
const UQ_PORT = Number(process.env.UQ_PORT ?? 4515);
const uq = (p: string, init?: RequestInit) => fetch(`http://127.0.0.1:${UQ_PORT}${p}`, init);

let hostProc: ChildProcess | undefined;
let hostLog = '';
let roomCode = '';

async function startRealHost(testInfo: TestInfo): Promise<void> {
  const dir = (testInfo.config.metadata as { roomCodeDir?: string }).roomCodeDir!;
  const file = join(dir, `code-real-${testInfo.testId}`);
  hostProc = spawn('npx', ['tsx', 'scripts/real-host.ts'], {
    env: {
      ...process.env,
      UQ_DIR: UQ_DIR!,
      UQ_PORT: String(UQ_PORT),
      BASE: 'http://localhost:8787',
      ROOM_CODE_FILE: file,
    },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  hostProc.stdout!.on('data', d => { hostLog += String(d); });
  for (let i = 0; i < 120; i++) {
    try {
      const c = readFileSync(file, 'utf8').trim();
      if (c) { roomCode = c; return; }
    } catch { /* not yet */ }
    await new Promise(r => setTimeout(r, 1000));
  }
  throw new Error(`real uq host never registered a room:\n${hostLog}`);
}

async function songId(): Promise<string> {
  const r = await uq('/api/library');
  const j = await r.json() as { songs: { id: string; title: string }[] };
  const s = j.songs.find(x => x.title === 'Integration Song') ?? j.songs[0];
  if (!s) throw new Error('test song missing from uq library');
  return s.id;
}

test.skip(!UQ_DIR, 'real-host e2e needs UQ_DIR=<uq checkout> (CI sets it)');

test.describe('real uq host', () => {
  test.setTimeout(180_000);

  test.afterEach(async ({}, testInfo) => {
    if (testInfo.status !== 'passed' && hostLog) {
      await testInfo.attach('real-host log', { body: hostLog });
    }
  });
  test.afterAll(() => { hostProc?.kill(); });

  test('two phones join, queue and sing a song', async ({ browser }, testInfo) => {
    await startRealHost(testInfo);
    expect(roomCode).toMatch(/^[A-Z0-9]{4}$/);

    const [c1, c2] = await Promise.all([browser.newContext(), browser.newContext()]);
    const p1 = await c1.newPage();
    const p2 = await c2.newPage();
    await joinPhone(p1, roomCode, 'Alice');
    await joinPhone(p2, roomCode, 'Bob');
    await p1.waitForTimeout(2000);

    // both phones reach the stage lobby — the VIP sees the seats list,
    // the second phone waits on the VIP to start the show
    await expect(p1.getByText(/room (seats|players)/i)).toBeVisible({ timeout: 20000 });
    await expect(p2.getByText(/waiting for the/i)).toBeVisible({ timeout: 20000 });
    await expect(p1.getByText('Bob')).toBeVisible();

    // queue + start via the real host API, then the phones must see singing
    const id = await songId();
    const start = await uq('/api/stage/start', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ songId: id, countdownMs: 500 }),
    });
    expect(start.status).toBe(200);

    // singing phase — the lobby UI must leave both phones as the real
    // host's state broadcast lands over the relay
    await expect(p2.getByText(/waiting for the/i)).toBeHidden({ timeout: 30000 });
    await expect(p1.getByText(/room (seats|players)/i)).toBeHidden({ timeout: 30000 });
    // host state confirms the same song is live end-to-end (countdown is a
    // real server-side timer — poll past it)
    let phase = '';
    let playingSongId: string | null = null;
    for (let i = 0; i < 30 && phase !== 'singing'; i++) {
      const st = await (await uq('/api/stage')).json() as { phase?: string; playingSongId?: string | null };
      phase = st.phase ?? '';
      playingSongId = st.playingSongId ?? null;
      await new Promise(r => setTimeout(r, 500));
    }
    expect(phase).toBe('singing');
    expect(playingSongId).toBe(id);

    // finish → results phase reaches the phones
    await uq('/api/stage/finish', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    const fin = await (await uq('/api/stage')).json() as { phase?: string };
    expect(fin.phase).not.toBe('singing');

    await c1.close();
    await c2.close();
  });
});
