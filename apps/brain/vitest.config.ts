import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// For `npx vitest run` from this folder: the settings of the monorepo's root config, for the site's tests only.
// The starter projects in test-starters/ hold tests of their own: they are for testers, and never run here.
export default defineConfig({
    resolve: { alias: { '@': path.dirname(fileURLToPath(import.meta.url)) } },
    test: { include: ['test/**/*.test.ts'], testTimeout: 20_000 },
});
