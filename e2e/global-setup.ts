// Starts each browser run with empty per-test result files and stamps the run with the source fingerprint.
import { rmSync } from 'node:fs';
import { writeReport } from '../scripts/report.ts';

export default function setup(): void {
  for (const f of ['axe.jsonl', 'vitals.json', 'playwright.json']) rmSync(`reports/${f}`, { force: true });
  writeReport('playwright-run', { engines: process.env.CI || process.env.E2E_ALL_ENGINES ? ['chromium', 'firefox', 'webkit'] : ['chromium'] });
}
