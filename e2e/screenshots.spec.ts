/**
 * Screenshots: drives the real join → lobby → modes → select → singing flow
 * against the fake-host emulator and writes docs/screenshots/stage-*.png so
 * the README never rots behind the synced stage UI.
 *
 *   npm run build && npx playwright test e2e/screenshots.spec.ts
 */
import { test } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs', 'screenshots');
let fakeHost: ChildProcess | undefined;
test.afterAll(() => { fakeHost?.kill(); });
test.use({ permissions: ['microphone'] });

async function startFakeHost(testInfo: import('@playwright/test').TestInfo): Promise<string> {
  const file = (testInfo.config.metadata as { roomCodeFile?: string }).roomCodeFile!;
  fakeHost = spawn('npx', ['tsx', 'scripts/fake-host.ts'], {
    env: { ...process.env, ROOM_CODE_FILE: file, BASE: 'http://localhost:8787' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  fakeHost.stdout!.on('data', () => {});
  for (let i = 0; i < 30; i++) {
    try {
      const c = readFileSync(file, 'utf8').trim();
      if (c) return c;
    } catch { /* not written yet */ }
    await new Promise(r => setTimeout(r, 1000));
  }
  throw new Error('fake-host did not write a room code');
}

test('capture README screens', async ({ page }, testInfo) => {
  mkdirSync(OUT, { recursive: true });
  const code = await startFakeHost(testInfo);
  const snap = (name: string) => page.screenshot({ path: join(OUT, `${name}.png`) });

  // join screen
  await page.goto(`/${code}`);
  await page.waitForTimeout(1200);
  await snap('stage-join');

  const name = page.locator('input[autocomplete="nickname"]');
  await name.fill('Pixel');
  await page.getByRole('button', { name: /join/i }).click();

  // avatar wizard → skip → mic wizard → ready
  await page.getByText(/pick your look/i).waitFor({ timeout: 15000 });
  await page.getByRole('button', { name: /skip/i }).click();
  await page.getByText(/your microphone/i).waitFor({ timeout: 10000 });
  await page.getByRole('button', { name: /ready/i }).click();
  await page.getByText(/you are ready/i).waitFor({ timeout: 10000 });
  await snap('stage-lobby');

  // mode picker on the phone
  await page.getByRole('button', { name: /choose mode/i }).click();
  await page.waitForTimeout(1200);
  await snap('stage-modes');
  await page.getByText(/one at a time/i).first().click({ timeout: 10000 });

  // song select
  const songRow = page.locator('.stage-phone-song-list').getByText('Wonderwall').first();
  await songRow.waitFor({ timeout: 15000 });
  await snap('stage-select');
  await page.locator('button[title="Add to UQ Queue"]').first().click();
  await page.getByRole('button', { name: /sing solo/i }).click();

  // singing HUD
  await page.locator('.stage-vox-hero').waitFor({ timeout: 15000 });
  await page.waitForTimeout(1500);
  await snap('stage-singing');
});
