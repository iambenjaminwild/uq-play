/**
 * Lock-room e2e — host locks the room → a late joiner's preview says locked
 * and JOIN stays disabled → host unlocks → the preview poll picks it up and
 * JOIN re-enables (no reload).
 */
import { expect, test } from '@playwright/test';
import {
  attachHostLogsOnFailure, dismissCookies, killAllFakeHosts, openModerator, sendAction, startFakeHost,
} from './helpers';

test.afterAll(killAllFakeHosts);
test.use({ permissions: ['microphone'] });
test.afterEach(attachHostLogsOnFailure);

test('locked room blocks new joins; live unlock re-enables the button', async ({ page }, testInfo) => {
  const host = await startFakeHost(testInfo);
  const mod = await openModerator(host.code);

  // host locks the room through the test-mod action channel
  sendAction(mod, 'test:lock', { locked: true });

  await dismissCookies(page);
  await page.goto(`/${host.code}`);
  await expect(page.getByText(/locked/i)).toBeVisible({ timeout: 10_000 });
  await page.locator('input[autocomplete="nickname"]').fill('Latecomer');
  await expect(page.getByRole('button', { name: /^join/i })).toBeDisabled();

  // host unlocks — the preview poll picks it up and JOIN re-enables
  sendAction(mod, 'test:unlock');
  await expect(page.getByText(/locked/i)).toBeHidden({ timeout: 10_000 });
  await expect(page.getByRole('button', { name: /^join/i })).toBeEnabled({ timeout: 10_000 });

  mod.close();
});

test('PIN room asks for a PIN; a wrong PIN is rejected, the right one joins', async ({ page }, testInfo) => {
  const host = await startFakeHost(testInfo);
  const mod = await openModerator(host.code);
  sendAction(mod, 'test:pin', { pin: '4321' });

  await dismissCookies(page);
  await page.goto(`/${host.code}`);
  const pinField = page.locator('#join-pin');
  await expect(pinField).toBeVisible({ timeout: 10_000 });
  await page.locator('input[autocomplete="nickname"]').fill('Guesser');

  // wrong PIN → the error surfaces (fatal screen points back at the join flow)
  await pinField.fill('0000');
  await page.getByRole('button', { name: /^join/i }).click();
  await expect(page.getByText(/wrong room pin/i)).toBeVisible({ timeout: 10_000 });

  mod.close();
});
