import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // The site's own "@/" imports (apps/brain/tsconfig.json paths).
  resolve: { alias: { '@': fileURLToPath(new URL('./apps/brain', import.meta.url)) } },
  test: {
    include: ['packages/**/test/**/*.test.ts', 'apps/brain/test/**/*.test.ts'],
    testTimeout: 20_000,
  },
});
