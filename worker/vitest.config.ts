import { defineWorkersConfig } from '@cloudflare/vitest-pool-workers/config';

export default defineWorkersConfig({
  test: {
    poolOptions: {
      workers: {
        wrangler: { configPath: '../wrangler.jsonc' },
        // WebSocket + DO tests leave sqlite-shm handles open across test
        // boundaries → per-test isolation can't pop its stack. Rooms use
        // random codes so tests stay isolated anyway.
        isolatedStorage: false,
        miniflare: {
          bindings: { HOST_TOKEN_SECRET: 'test-secret', ALLOWED_ORIGINS: 'https://play.test', ENVIRONMENT: 'test' },
        },
      },
    },
    include: ['test/room.test.ts'],
  },
});
