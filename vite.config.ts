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
  test: {
    include: ['test/**/*.test.ts'],
    // the traffic simulations take several seconds each with coverage on
    testTimeout: 30_000,
    coverage: {
      include: ['src/**/*.ts'],
      // the entry point only wires the modules together, which e2e/ plays in a real browser
      exclude: ['src/main.ts'],
      reporter: ['text', 'lcovonly'],
      // keep in step with codecov.yml
      thresholds: { statements: 90, branches: 90, functions: 90, lines: 90 },
    },
  },
});
