import { defineConfig } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * E2E smoke — full join → stage-controller flow over a real local relay.
 *
 *   npx playwright install chromium   (once)
 *   npm run build && npm run test:e2e
 *
 * webServer spawns: wrangler dev (worker + static assets on :8787) and the
 * fake-host stage emulator, which writes its room code to ROOM_CODE_FILE.
 */
const ROOM_CODE_DIR = mkdtempSync(join(tmpdir(), 'uq-play-e2e-'));

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  retries: 0,
  use: {
    baseURL: 'http://localhost:8787',
    viewport: { width: 390, height: 844 },
    launchOptions: {
      args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'],
    },
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { browserName: 'chromium' } }],
  webServer: [
    {
      command: 'npx wrangler dev --var ENVIRONMENT:dev --port 8787',
      url: 'http://localhost:8787/',
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
  // the fake-host emulator is spawned per-test by the spec (ROOM_CODE_DIR —
  // a unique file per testId so a run can never read a previous test's code)
  metadata: { roomCodeDir: ROOM_CODE_DIR },
});
