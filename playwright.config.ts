import { defineConfig } from '@playwright/test';
// Locally this uses the installed Chrome, so nothing is downloaded. CI adds Firefox and WebKit, each running the
// tests tagged @all. WebKit refuses Secure cookies on http://localhost, so its tests go through a TLS test host
// (e2e/tls.ts) with a throwaway self-signed certificate, which only that project is told to accept.
// Results go to reports/playwright.json for the wave scorecard (scripts/wave-score.ts).
// Quarantine (ADR 0016, e2e/quarantine.json): a test tagged @quarantine-<engine>-<bug> leaves only that engine's
// blocking project. E2E_QUARANTINE=<engine> runs just that engine's quarantined tests instead, for CI's non-blocking
// quarantine job, with results in reports/quarantine-playwright.json, which the scorecard never reads.
const ALL = Boolean(process.env.CI || process.env.E2E_ALL_ENGINES);
const QUARANTINE = process.env.E2E_QUARANTINE;
if (QUARANTINE && !['chromium', 'firefox', 'webkit'].includes(QUARANTINE)) throw new Error(`E2E_QUARANTINE must be chromium, firefox or webkit, not ${QUARANTINE}`);
if (QUARANTINE && !['chromium', 'firefox', 'webkit'].includes(QUARANTINE)) throw new Error();
const out = (engine: string) => new RegExp(`@quarantine-${engine}-`);
export default defineConfig({
  testDir: 'e2e', workers: 1, forbidOnly: Boolean(process.env.CI), timeout: 30_000,
  reporter: [['line'], ['json', { outputFile: QUARANTINE ? 'reports/quarantine-playwright.json' : 'reports/playwright.json' }]],
  globalSetup: './e2e/global-setup.ts',
  use: { viewport: { width: 400, height: 820 } },
  projects: QUARANTINE ? [
    { name: `${QUARANTINE}-quarantine`, use: { browserName: QUARANTINE as 'firefox', ignoreHTTPSErrors: QUARANTINE === 'webkit' }, grep: out(QUARANTINE) },
  ] : [
    { name: 'chromium', use: { browserName: 'chromium', ...(process.env.CI ? {} : { channel: 'chrome' }) }, grepInvert: out('chromium') },
    ...(ALL ? [
      { name: 'firefox', use: { browserName: 'firefox' as const }, grep: /@all/, grepInvert: out('firefox') },
      { name: 'webkit', use: { browserName: 'webkit' as const, ignoreHTTPSErrors: true }, grep: /@all/, grepInvert: out('webkit') },
    ] : []),
  ],
});
