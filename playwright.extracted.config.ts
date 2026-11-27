import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/extracted',
  timeout: 120000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list'], ['html', { outputFolder: 'playwright-report-extracted', open: 'never' }]],
  use: {
    baseURL: 'http://127.0.0.1:4318',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    command: 'node scripts/serve-static.mjs',
    url: 'http://127.0.0.1:4318',
    reuseExistingServer: false,
    timeout: 120000,
    env: { SILVERGUARD_STATIC_DIR: process.env.SILVERGUARD_STATIC_DIR ?? 'dist', SILVERGUARD_STATIC_PORT: '4318' },
  },
});
