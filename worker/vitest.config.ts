import { defineWorkersConfig } from '@cloudflare/vitest-pool-workers/config';

export default defineWorkersConfig({
  test: {
    include: ['test/room.test.ts'],
    poolOptions: {
      workers: {
        // DO alarms continue outside test boundaries — disable per-test
        // storage isolation (rooms are keyed by unique codes anyway)
        isolatedStorage: false,
        wrangler: { configPath: '../wrangler.jsonc' },
        miniflare: {
          bindings: { HOST_TOKEN_SECRET: 'test-secret', ALLOWED_ORIGINS: 'https://play.test' },
        },
      },
    },
  },
});
