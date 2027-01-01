import { defineConfig } from 'vitest/config';
import { cloudflareTest } from '@cloudflare/vitest-plugin';

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: '../wrangler.jsonc' },
      miniflare: {
        bindings: { HOST_TOKEN_SECRET: 'test-secret', ALLOWED_ORIGINS: 'https://play.test', ENVIRONMENT: 'test', STATS_TOKEN: 'test-stats' },
      },
    }),
  ],
  test: { include: ['test/room.test.ts', 'test/site-feedback.test.ts'] },
});
