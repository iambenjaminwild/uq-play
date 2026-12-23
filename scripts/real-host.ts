/**
 * real-host.ts — boots the REAL uq stage server against the local relay
 * (wrangler dev on :8787) for the real-host e2e suite.
 *
 *   UQ_DIR=<checkout> ROOM_CODE_FILE=<file> npx tsx scripts/real-host.ts
 *
 * - builds a throwaway song library (one .txt + silence.mp3 fixture)
 * - starts `tsx server/index.ts` with UQ_RELAY_URL=http://localhost:8787
 * - POSTs /api/stage/open, polls /api/relay until a room code lands,
 *   writes it to ROOM_CODE_FILE (same contract as fake-host.ts)
 * - keeps running until killed
 */
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const UQ_DIR = resolve(process.env.UQ_DIR ?? '../uq');
const BASE = process.env.BASE ?? 'http://localhost:8787';
const UQ_PORT = Number(process.env.UQ_PORT ?? 4515);
const CODE_FILE = process.env.ROOM_CODE_FILE;

if (!CODE_FILE) { console.error('ROOM_CODE_FILE required'); process.exit(1); }
if (!existsSync(join(UQ_DIR, 'server', 'index.ts'))) {
  console.error(`no uq checkout at ${UQ_DIR}`); process.exit(1);
}

/* ---- throwaway library: one singable song ---- */
const tmp = mkdtempSync(join(tmpdir(), 'uq-real-host-'));
const songsDir = join(tmp, 'songs');
const dataDir = join(tmp, 'data');
mkdirSync(songsDir, { recursive: true });
mkdirSync(dataDir, { recursive: true });

const songDir = join(songsDir, 'IT Song - Test');
mkdirSync(songDir);
writeFileSync(join(songDir, 'it-song.txt'), `#TITLE:Integration Song
#ARTIST:Test Band
#MP3:silence.mp3
#BPM:300
#GAP:0
#YEAR:2020
#GENRE:Test
: 0 4 60 Test line one
: 4 4 62 test line two
: 8 4 64 last line here
-
E
`);
const silence = join(UQ_DIR, 'scripts', 'fixtures', 'silence.mp3');
if (existsSync(silence)) copyFileSync(silence, join(songDir, 'silence.mp3'));
else console.warn('! silence.mp3 fixture missing — song will report no-audio');

/* ---- boot the real uq server ---- */
const proc = spawn('npx', ['tsx', 'server/index.ts'], {
  cwd: UQ_DIR,
  env: {
    ...process.env,
    UQ_LIBRARY_DIRS: songsDir,
    UQ_DATA_DIR: dataDir,
    UQ_PORT: String(UQ_PORT),
    HOST: '127.0.0.1',
    UQ_RELAY_ENABLED: '1',
    UQ_RELAY_URL: BASE,
    UQ_RELAY_HOSTNAME: 'IT Host',
    UQ_HTTPS_PORT: '0',
  },
  stdio: ['ignore', 'pipe', 'inherit'],
});
proc.stdout!.on('data', d => process.stdout.write(String(d)));
proc.on('exit', c => { console.log(`uq server exited (${c})`); process.exit(c ?? 1); });

const api = (p: string, init?: RequestInit) =>
  fetch(`http://127.0.0.1:${UQ_PORT}${p}`, init);

async function main() {
  // wait for the server
  for (let i = 0; i < 90; i++) {
    try { if ((await api('/api/health')).ok) break; } catch { /* booting */ }
    await new Promise(r => setTimeout(r, 1000));
  }
  // open the stage → relayHost registers a room with the local relay
  const open = await api('/api/stage/open', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  console.log(`stage open → ${open.status}`);

  for (let i = 0; i < 60; i++) {
    try {
      const r = await api('/api/relay');
      const j = await r.json() as { code?: string | null; status?: string };
      if (j.code) {
        writeFileSync(CODE_FILE, j.code);
        console.log(`real host online — room ${j.code} (${j.status})`);
        return;
      }
    } catch { /* not yet */ }
    await new Promise(r => setTimeout(r, 1000));
  }
  console.error('uq server never produced a relay room code');
  proc.kill();
  process.exit(1);
}
void main();
