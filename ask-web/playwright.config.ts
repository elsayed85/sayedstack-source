import { defineConfig, devices } from '@playwright/test';
export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  fullyParallel: false,
  timeout: 30000,
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: 'http://localhost:4322', trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    {
      command: 'node tests/fixtures/api.ts',
      url: 'http://127.0.0.1:4351/health',
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'node server/server.mjs',
      url: 'http://localhost:4322/health',
      env: { PORT: '4322', HOST: '127.0.0.1', ASK_API_URL: 'http://127.0.0.1:4351/ask/v1' },
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'node server/server.mjs',
      url: 'http://localhost:4328/health',
      env: { PORT: '4328', HOST: '127.0.0.1', ASK_API_URL: 'http://127.0.0.1:4399/ask/v1' },
      reuseExistingServer: !process.env.CI,
    },
  ],
});
