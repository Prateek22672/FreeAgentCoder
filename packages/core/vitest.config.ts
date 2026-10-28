import { defineConfig } from 'vitest/config';

// The same tests as the root config runs for this package: starters/ holds tests for the projects it writes, run there.
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    testTimeout: 20_000,
  },
});
