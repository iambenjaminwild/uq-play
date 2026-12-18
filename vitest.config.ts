import { defineConfig } from 'vitest/config';

/** Node-pool tests: pure protocol + crypto logic. DO tests live in worker/. */
export default defineConfig({
  test: {
    include: [
      'packages/protocol/test/**/*.test.ts',
      'worker/test/auth.test.ts',
      'apps/controller/test/**/*.test.{ts,tsx}',
    ],
  },
});
