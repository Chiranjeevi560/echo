import { defineConfig } from '@playwright/test';
// Locally this uses the installed Chrome, so nothing is downloaded. CI adds Firefox.
// WebKit refuses Secure cookies on http://localhost, so it needs a TLS test host first.
export default defineConfig({
  testDir: 'apps/web/e2e', workers: 1, forbidOnly: Boolean(process.env.CI), reporter: 'line', timeout: 30_000,
  use: { viewport: { width: 400, height: 820 } },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium', ...(process.env.CI ? {} : { channel: 'chrome' }) } },
    ...(process.env.CI ? [{ name: 'firefox', use: { browserName: 'firefox' as const }, grep: /@all/ }] : []),
  ],
});
