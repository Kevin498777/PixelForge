import { defineConfig } from 'vitest/config';

// npm run bench: the benchmarks in /bench, kept out of the normal test run.
export default defineConfig({
  test: {
    include: ['bench/**/*.bench.ts'],
    environment: 'node',
    testTimeout: 120_000,
  },
});
