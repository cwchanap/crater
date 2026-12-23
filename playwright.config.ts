import { defineConfig } from '@playwright/test';

const PORT = 4188;

export default defineConfig({
  testDir: 'e2e',
  // software rendering is slow, above all on the real world
  timeout: 180_000,
  expect: { timeout: 30_000 },
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    viewport: { width: 640, height: 360 },
    screenshot: 'only-on-failure',
    launchOptions: {
      // a browser of your own instead of the one `playwright install` fetches
      executablePath: process.env.CHROME,
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    },
  },
  webServer: { command: `bun e2e/serve.ts ${PORT}`, url: `http://127.0.0.1:${PORT}`, timeout: 120_000 },
});
