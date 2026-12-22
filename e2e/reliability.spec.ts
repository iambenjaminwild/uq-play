/**
 * Reliability e2e — the party-readiness behaviours that only exist end to end:
 *
 *   1. 6 phones on one IP can all sit at the stage (per-IP cap ≥8 now —
 *      parties share one Wi-Fi)
 *   2. a kicked phone sees "You were removed" and does NOT reconnect
 *   3. a host outage inside the 5-min grace keeps phones seated; they see
 *      the offline banner and recover when the host returns
 *   4. a phone that loses + regains connectivity reconnects immediately
 *      (no waiting out the exponential backoff)
 *
 * `test:kick` / `test:drop` actions sent by a protocol-level moderator phone
 * tell the fake-host to exercise those paths — see scripts/fake-host.ts.
 */
import { expect, test } from '@playwright/test';
import { envelope } from '@uq-play/protocol';
import {
  attachHostLogsOnFailure, joinPhone, killAllFakeHosts, openModerator, startFakeHost,
} from './helpers';

test.afterAll(killAllFakeHosts);
test.use({ permissions: ['microphone'] });
test.afterEach(attachHostLogsOnFailure);

test('six phones on one IP all get seats', async ({ browser }, testInfo) => {
  test.setTimeout(120_000); // six full join wizards take a while
  const host = await startFakeHost(testInfo);
  const code = host.code;
  const names = ['Ana', 'Bo', 'Cy', 'Di', 'Ed', 'Fi'];
  const contexts: import('@playwright/test').BrowserContext[] = [];
  // each phone gets its OWN browser context — same device IP but separate
  // storage, so each holds a distinct stored seat (one context would share
  // the seat key and the pages would fight over a single seat)
  for (const name of names) {
    const context = await browser.newContext({ permissions: ['microphone'] });
    contexts.push(context);
    await joinPhone(await context.newPage(), code, name);
  }
  // every phone is seated and ready — the host saw six seats
  await expect.poll(() => (host.log().match(/\+ seat /g) ?? []).length, { timeout: 15000 }).toBe(6);
  await Promise.all(contexts.map(c => c.close()));
});

test('kicked phone sees the removed screen and does not reconnect', async ({ page }, testInfo) => {
  const host = await startFakeHost(testInfo);
  const code = host.code;
  await joinPhone(page, code, 'Rudy');
  const mod = await openModerator(code);

  mod.send(JSON.stringify(envelope('action', { name: 'test:kick', data: { name: 'Rudy' } })));
  await expect(page.getByText('You were removed from this room.')).toBeVisible({ timeout: 8000 });
  // no reconnect flap: the removed screen stays put until the countdown leaves
  await page.waitForTimeout(3000);
  await expect(page.getByText('You were removed from this room.')).toBeVisible();
  mod.close();
});

test('host outage inside the grace keeps phones seated', async ({ page }, testInfo) => {
  const host = await startFakeHost(testInfo);
  const code = host.code;
  await joinPhone(page, code, 'Grace');
  const mod = await openModerator(code);

  // host drops for ~10s — well inside the 5-minute grace the DO now allows
  // (the 90s spec value exercises the same code path; the boundary itself is
  // covered by worker tests)
  mod.send(JSON.stringify(envelope('action', { name: 'test:drop', data: { ms: 10_000 } })));
  await expect(page.getByText(/Stage is offline/i)).toBeVisible({ timeout: 15000 });

  // host returns → banner clears, the seat was never released (no rejoin flap)
  await expect.poll(() => host.log().includes('socket closed'), { timeout: 8000 }).toBe(true);
  await expect(page.getByText(/Stage is offline/i)).toBeHidden({ timeout: 25000 });
  await expect.poll(() => (host.log().match(/\+ seat Grace/g) ?? []).length, { timeout: 5000 }).toBe(1);
  mod.close();
});

test('a phone that regains connectivity reconnects immediately', async ({ page }, testInfo) => {
  const host = await startFakeHost(testInfo);
  const code = host.code;
  await page.addInitScript(() => { (window as unknown as { __UQ_E2E?: boolean }).__UQ_E2E = true; });
  await joinPhone(page, code, 'Flaky');

  // emulate a network drop: offline mode blocks NEW connection attempts while
  // the existing socket is force-closed — backoff schedules a retry that
  // can't succeed until connectivity returns
  await page.context().setOffline(true);
  await page.evaluate(() => {
    const s = (window as unknown as { __uqSocket?: { client?: { ws?: WebSocket } } }).__uqSocket;
    s?.client?.ws?.close(4000, 'e2e drop');
  });
  await expect(page.getByText(/Reconnecting/i).first()).toBeVisible({ timeout: 10000 });

  // 'online' fires → the client skips the remaining backoff and reopens —
  // both the banner and the full overlay (two matches) must clear
  await page.context().setOffline(false);
  await expect(page.getByText(/Reconnecting/i)).toHaveCount(0, { timeout: 15000 });
});
