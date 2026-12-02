/* Measured results for the wave scorecard (scripts/wave-score.ts). Every file in reports/ carries the fingerprint of
   the source it was measured on, so the scorecard can refuse a result measured on different code. Documentation
   (docs/, Markdown) is left out of the fingerprint: editing the work log does not make a test result stale. */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

export const REPORTS = 'reports';
const git = (...a: string[]) => execFileSync('git', a, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
const SOURCE = ['--', '.', ':(exclude)docs', ':(exclude)*.md', ':(exclude)reports'];

let cached: string | undefined;
/** HEAD plus every uncommitted change outside docs: two runs share a fingerprint only if they ran the same code. */
export function fingerprint(): string {
  if (cached) return cached;
  const h = createHash('sha256').update(git('rev-parse', 'HEAD')).update(git('diff', 'HEAD', '--binary', ...SOURCE));
  for (const f of git('ls-files', '--others', '--exclude-standard', ...SOURCE).split('\n').filter(Boolean).sort()) h.update(f).update(readFileSync(f));
  return (cached = h.digest('hex').slice(0, 16));
}

/** Writes reports/<name>.json, stamped with the source fingerprint and the time it was measured. */
export function writeReport(name: string, data: object): void {
  mkdirSync(REPORTS, { recursive: true });
  writeFileSync(`${REPORTS}/${name}.json`, JSON.stringify({ fingerprint: fingerprint(), at: new Date().toISOString(), ...data }, null, 1));
}

/** Appends one stamped line to reports/<name>.jsonl (for results gathered one test at a time, such as axe scans). */
export function appendReport(name: string, data: object): void {
  mkdirSync(REPORTS, { recursive: true });
  appendFileSync(`${REPORTS}/${name}.jsonl`, JSON.stringify({ fingerprint: fingerprint(), ...data }) + '\n');
}

/** Test files write results only when a measuring run asks (the check runner, e2e); mutation runs must not. */
export const reporting = (): boolean => process.env.ECHO_REPORT === '1';
