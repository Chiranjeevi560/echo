// Starts each browser run with empty per-test result files and stamps the run with the source fingerprint.
import { rmSync } from 'node:fs';
import { writeReport } from '../scripts/report.ts';

/* A run limited to some files, a grep, or the last failures is recorded as filtered: the scorecard refuses it, since
   the axe, vitals and keyboard results it leaves would otherwise drop out quietly (review finding 2). */
const FILTERS = /^(-g|--grep|--grep-invert|--last-failed|--only-changed|--project|--shard)(=|$)/;
// Options that take a separate value, so that value is not read as a file filter.
const VALUED = new Set(['-j', '--workers', '--retries', '--reporter', '--timeout', '--global-timeout', '--repeat-each', '--max-failures', '-c', '--config', '--output', '--trace']);
export function isFiltered(argv: string[]): boolean {
  const i = argv.indexOf('test');
  const rest = i < 0 ? [] : argv.slice(i + 1);
  for (let k = 0; k < rest.length; k++) {
    const a = rest[k]!;
    if (FILTERS.test(a) || !a.startsWith('-')) return true;
    if (VALUED.has(a)) k++;
  }
  return false;
}

export default function setup(): void {
  for (const f of ['axe.jsonl', 'vitals.json', 'playwright.json']) rmSync(`reports/${f}`, { force: true });
  writeReport('playwright-run', { engines: process.env.CI || process.env.E2E_ALL_ENGINES ? ['chromium', 'firefox', 'webkit'] : ['chromium'], filtered: isFiltered(process.argv) });
}
