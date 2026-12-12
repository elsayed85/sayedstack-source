import { defineConfig, devices } from '@playwright/test';
import { FIXTURE_API, OFFLINE_SITE, SITE } from './tests/e2e/servers';

// The built site's Node server against the fixture Content API (run `npm run build` first). A second server
// points at a port nothing listens on, to check the outage page.

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: SITE,
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'desktop-chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    {
      command: 'node tests/fixtures/content-api/server.ts',
      url: `${FIXTURE_API}/health`,
      env: { FIXTURE_API_PORT: '4331' },
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'node server/server.mjs',
      url: `${SITE}/health`,
      env: {
        PORT: '4325',
        HOST: '127.0.0.1',
        CONTENT_API_URL: `${FIXTURE_API}/content/v1`,
        ASK_API_URL: `${FIXTURE_API}/ask/v1`,
      },
      reuseExistingServer: !process.env.CI,
    },
    {
      command: 'node server/server.mjs',
      url: `${OFFLINE_SITE}/health`,
      env: { PORT: '4327', HOST: '127.0.0.1', CONTENT_API_URL: 'http://127.0.0.1:4339/content/v1' },
      reuseExistingServer: !process.env.CI,
    },
  ],
});
