import { defineConfig, devices } from '@playwright/test';

const PORT = 8081;

/** End-to-end tests run the web build in Chrome at the size of a small phone. */
export default defineConfig({
  testDir: './e2e',
  timeout: 90_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    ...devices['Desktop Chrome'],
    // The Chrome already on the machine: no browser download needed.
    channel: 'chrome',
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 360, height: 800 },
    locale: 'en-US',
    permissions: ['microphone'],
    launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
    trace: 'retain-on-failure',
  },
  webServer: {
    command: `npx expo start --port ${PORT}`,
    url: `http://localhost:${PORT}`,
    env: { CI: '1' },
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
