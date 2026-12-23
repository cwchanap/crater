/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    // three.js is one large dependency; splitting it would not make the single page load any sooner
    chunkSizeWarningLimit: 900,
  },
  server: { host: '127.0.0.1' },
  // e2e/ is Playwright's
  test: { include: ['test/**/*.test.ts'] },
});
