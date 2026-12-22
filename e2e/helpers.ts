/**
 * Shared e2e helpers — the fake-host launcher (registers a real room over
 * HTTP + holds a real host WebSocket), the full join wizard, and a bare
 * protocol phone used to inject test-mod actions (test:kick / test:drop /
 * test:lock / test:pin) that tell the fake host to exercise edge paths.
 */
import { expect, type Page, type TestInfo } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import WebSocket from 'ws';
import { envelope } from '@uq-play/protocol';

export interface FakeHost {
  proc: ChildProcess;
  code: string;
  log(): string;
}

const hosts: FakeHost[] = [];

export async function startFakeHost(testInfo: TestInfo): Promise<FakeHost> {
  const dir = (testInfo.config.metadata as { roomCodeDir?: string }).roomCodeDir!;
  const file = join(dir, `code-${testInfo.testId}`);
  const proc = spawn('npx', ['tsx', 'scripts/fake-host.ts'], {
    env: { ...process.env, ROOM_CODE_FILE: file, BASE: 'http://localhost:8787' },
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  let log = '';
  proc.stdout!.on('data', d => { log += String(d); });
  const host: FakeHost = { proc, code: '', log: () => log };
  hosts.push(host);
  for (let i = 0; i < 30; i++) {
    try {
      const c = readFileSync(file, 'utf8').trim();
      if (c) { host.code = c; return host; }
    } catch { /* not written yet */ }
    await new Promise(r => setTimeout(r, 1000));
  }
  throw new Error('fake-host did not write a room code');
}

/** call from test.afterAll — kills every fake host this file started */
export function killAllFakeHosts(): void {
  for (const h of hosts) h.proc.kill();
}

/** call from test.afterEach — attaches the fake-host log on failure */
export async function attachHostLogsOnFailure({ }: object, testInfo: TestInfo): Promise<void> {
  if (testInfo.status !== 'passed') {
    const body = hosts.map(h => h.log()).join('\n---\n') || '(empty)';
    await testInfo.attach('fake-host log', { body });
    console.log(`\n---- fake-host log ----\n${body}\n-----------------------`);
  }
}

/** pose as a returning guest — the consent banner otherwise sits over the
 *  bottom of the join card and can intercept the JOIN button click */
export async function dismissCookies(page: Page): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('uq-play-consent', 'essential'));
}

/** join through the real UI: code link → name → avatar skip → mic ready */
export async function joinPhone(page: Page, code: string, name: string, query = ''): Promise<void> {
  await dismissCookies(page);
  await page.goto(`/${code}${query}`);
  const nameInput = page.locator('input[autocomplete="nickname"]');
  await expect(nameInput).toBeVisible();
  await nameInput.fill(name);
  await page.getByRole('button', { name: /join/i }).click();
  await expect(page.getByText(/pick your look/i)).toBeVisible({ timeout: 25000 });
  await page.getByRole('button', { name: /skip/i }).click();
  await expect(page.getByText(/your microphone/i)).toBeVisible({ timeout: 15000 });
  await page.getByRole('button', { name: /ready/i }).click();
  await expect(page.getByText(/you are ready/i)).toBeVisible({ timeout: 15000 });
}

/** a bare protocol phone — joins for real, then can send test-mod actions */
export async function openModerator(code: string): Promise<WebSocket> {
  const ws = new WebSocket(`ws://localhost:8787/ws/phone?code=${code}`);
  await new Promise<void>((res, rej) => { ws.on('open', res); ws.on('error', rej); });
  ws.send(JSON.stringify(envelope('join', { name: 'Moderator' })));
  await new Promise<void>((res, rej) => {
    const t = setTimeout(() => rej(new Error('moderator join timeout')), 8000);
    ws.on('message', raw => {
      if ((JSON.parse(String(raw)) as { type: string }).type === 'joined') { clearTimeout(t); res(); }
    });
  });
  return ws;
}

/** fire a phone action envelope at the host (see scripts/fake-host.ts) */
export function sendAction(ws: WebSocket, name: string, data?: unknown): void {
  ws.send(JSON.stringify(envelope('action', { name, data })));
}
