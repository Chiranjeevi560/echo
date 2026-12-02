import { defineConfig } from '@playwright/test';
// Locally this uses the installed Chrome, so nothing is downloaded. CI adds Firefox and WebKit, each running the
// tests tagged @all. WebKit refuses Secure cookies on http://localhost, so its tests go through a TLS test host
// (e2e/tls.ts) with a throwaway self-signed certificate, which only that project is told to accept.
// Results go to reports/playwright.json for the wave scorecard (scripts/wave-score.ts).
const ALL = Boolean(process.env.CI || process.env.E2E_ALL_ENGINES);
export default defineConfig({
  testDir: 'e2e', workers: 1, forbidOnly: Boolean(process.env.CI), timeout: 30_000,
  reporter: [['line'], ['json', { outputFile: 'reports/playwright.json' }]],
  globalSetup: './e2e/global-setup.ts',
  use: { viewport: { width: 400, height: 820 } },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium', ...(process.env.CI ? {} : { channel: 'chrome' }) } },
    ...(ALL ? [
      { name: 'firefox', use: { browserName: 'firefox' as const }, grep: /@all/ },
      { name: 'webkit', use: { browserName: 'webkit' as const, ignoreHTTPSErrors: true }, grep: /@all/ },
    ] : []),
  ],
});
