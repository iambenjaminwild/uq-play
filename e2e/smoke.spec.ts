/**
 * Smoke: join with a name → reach the lobby controller → add a song →
 * the emulator flips to singing → the phone's fake mic streams pitch
 * frames (fake-device Chrome flags) → host counts them.
 */
import { expect, test } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';

let fakeHost: ChildProcess | undefined;
let hostLog = '';
test.afterAll(() => { fakeHost?.kill(); });

test.use({ permissions: ['microphone'] });

async function startFakeHost(testInfo: import('@playwright/test').TestInfo): Promise<string> {
  const file = (testInfo.config.metadata as { roomCodeFile?: string }).roomCodeFile!;
  fakeHost = spawn('npx', ['tsx', 'scripts/fake-host.ts'], {
    env: { ...process.env, ROOM_CODE_FILE: file, BASE: 'http://localhost:8787' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  fakeHost.stdout!.on('data', d => { hostLog += String(d); });
  for (let i = 0; i < 30; i++) {
    try {
      const c = readFileSync(file, 'utf8').trim();
      if (c) return c;
    } catch { /* not written yet */ }
    await new Promise(r => setTimeout(r, 1000));
  }
  throw new Error('fake-host did not write a room code');
}

test('join → wizard → lobby → add song → singing + pitch', async ({ page }, testInfo) => {
  const code = await startFakeHost(testInfo);
  console.log("ROOM CODE:", code);
  await page.goto(`/${code}`);
  await page.waitForTimeout(1500);
  console.log("URL:", page.url(), "tiles:", await page.evaluate(() => [...document.querySelectorAll('input')].map(i => i.value).join('|')));

  // join screen: code prefilled from the deep link, type the name, JOIN
  const name = page.locator('input[autocomplete="nickname"]');
  await expect(name).toBeVisible();
  await name.fill('Playwright');
  await page.getByRole('button', { name: /join/i }).click();

  // avatar wizard (step 1) → skip → mic wizard (step 2) → Ready!
  await expect(page.getByText(/pick your look/i)).toBeVisible({ timeout: 15000 });
  await page.getByRole('button', { name: /skip/i }).click();
  await expect(page.getByText(/your microphone/i)).toBeVisible({ timeout: 10000 });
  await page.getByRole('button', { name: /ready/i }).click();

  // lobby controller — seated and ready
  await expect(page.getByText(/you are ready/i)).toBeVisible({ timeout: 10000 });

  // VIP advances: Choose Mode → classic → song select → "+" a song
  await page.getByRole('button', { name: /choose mode/i }).click();
  await page.getByText(/one at a time/i).first().click({ timeout: 10000 });
  const songRow = page.locator('.stage-phone-song-list').getByText('Wonderwall').first();
  await songRow.waitFor({ timeout: 15000 });
  await page.locator('button[title="Add to UQ Queue"]').first().click();
  await page.getByRole('button', { name: /sing solo/i }).click();

  // singing phase: vox hero mounts and the emulator sees pitch frames
  await expect(page.locator('.stage-vox-hero')).toBeVisible({ timeout: 15000 });
  await expect.poll(() => hostLog.includes('first pitch frames'), { timeout: 20000 }).toBe(true);
});
