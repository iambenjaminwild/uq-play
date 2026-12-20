import { cloudflareTest } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: '../wrangler.jsonc' },
      miniflare: {
        bindings: { HOST_TOKEN_SECRET: 'test-secret', ALLOWED_ORIGINS: 'https://play.test' },
      },
    }),
  ],
  test: {
    include: ['test/room.test.ts'],
  },
});
