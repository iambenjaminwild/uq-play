/**
 * Smoke: join with a name → reach the lobby controller → add a song →
 * the emulator flips to singing → the phone's fake mic streams pitch
 * frames (fake-device Chrome flags) → host counts them.
 */
import { expect, test } from '@playwright/test';
import { attachHostLogsOnFailure, dismissCookies, killAllFakeHosts, startFakeHost } from './helpers';

test.afterAll(killAllFakeHosts);
test.afterEach(attachHostLogsOnFailure);
test.use({ permissions: ['microphone'] });

test('join → wizard → lobby → add song → singing + pitch', async ({ page }, testInfo) => {
  const host = await startFakeHost(testInfo);
  const code = host.code;
  console.log("ROOM CODE:", code);
  await dismissCookies(page);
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
  await expect.poll(() => host.log().includes('first pitch frames'), { timeout: 20000 }).toBe(true);
});
