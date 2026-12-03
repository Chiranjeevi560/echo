/* Measured results for the wave scorecard (scripts/wave-score.ts). Every file in reports/ carries the fingerprint of
   the source it was measured on, so the scorecard can refuse a result measured on different code.
   Everything tracked is in the fingerprint except reports/ itself, docs and Markdown included (review finding 5):
   the check validates docs/openapi.v1.json and docs/DOMAIN_MASTERY_MATRIX.md, so a result must go stale when they
   change. Committing anything changes HEAD and so the fingerprint too: a card is made from runs on its own commit. */
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { appendFileSync, lstatSync, mkdirSync, readFileSync, readlinkSync, writeFileSync } from 'node:fs';

/** ECHO_REPORTS_DIR lets a test score a folder of reports it built, without touching the real one. */
export const REPORTS = process.env.ECHO_REPORTS_DIR ?? 'reports';
const SOURCE = ['--', '.', ':(exclude)reports'];

/** HEAD plus every uncommitted change in the repository at cwd: two runs share a fingerprint only if they ran the
    same code and docs. */
export function fingerprintOf(cwd: string): string {
  const git = (...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
  const h = createHash('sha256').update(git('rev-parse', 'HEAD')).update(git('diff', 'HEAD', '--binary', ...SOURCE));
  // A link is hashed by where it points, never followed: an untracked `node_modules` link to a folder crashed this
  // with EISDIR (final review of Wave 2B, finding 10), and following it would hash a whole tree that is not source.
  for (const f of git('ls-files', '--others', '--exclude-standard', ...SOURCE).split('\n').filter(Boolean).sort()) {
    const p = `${cwd}/${f}`, st = lstatSync(p);
    h.update(f).update(st.isSymbolicLink() ? `link:${readlinkSync(p)}` : st.isFile() ? readFileSync(p) : `kind:${st.mode}`);
  }
  return h.digest('hex').slice(0, 16);
}
let cached: string | undefined;
/** This repository's fingerprint, taken once per process (before any mutation is written). */
export function fingerprint(): string { return (cached ??= fingerprintOf('.')); }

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
