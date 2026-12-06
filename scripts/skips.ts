/* The flaky-test policy, read by a check (D11-22, ADR 0016; Google's "Flaky Tests at Google" and Meta's flaky-test
   work: a flake is fixed at its cause, never hidden by a retry or a silent skip).

   - No test is skipped, left as a to-do or marked to fix later in the source: a test that cannot run blocking goes to
     the quarantine registry under ADR 0016, which has its own expiry and job.
   - A test may skip itself at run time only for a condition of where it runs (an engine, a missing extension), and
     only with a written reason: test.skip(condition, 'reason') or ctx.skip('reason').
   - No runner retries a failed test: no retries in playwright.config.ts or vitest.config.ts, no jest.retryTimes, no
     per-describe retries.
   - No .only, which would silently drop every other test.

   --check (npm run check) reads every test file and both runner configs. */
import { globSync, readFileSync } from 'node:fs';
import { testFiles } from './check-steps.ts';

const REASON = /^\s*(['"`])(.{10,}?)\1\s*\)/s;
/** What is wrong in one test file's source. */
export function skipErrors(file: string, src: string): string[] {
  const errors: string[] = [];
  const line = (i: number) => src.slice(0, i).split('\n').length;
  for (const m of src.matchAll(/\b(it|test|describe|suite)(\.describe)?\.(only|todo|fixme)\s*\(|\b(xit|xdescribe|xtest|fit|fdescribe)\s*\(|\.(skipIf|runIf)\s*\(/g))
    errors.push(`${file}:${line(m.index)}: ${m[0].replace(/\s*\($/, '')} is not allowed; fix the test, or quarantine it under ADR 0016`);
  for (const m of src.matchAll(/\b(it|test|describe|suite)(\.describe)?\.skip\s*\(/g)) {
    const after = src.slice(m.index + m[0].length);
    // Only the run-time form passes: a condition, then a written reason. A declaration (a title, then the body) has a
    // function where the reason should be, so it fails here too.
    const reason = /^[^,()]*?(?:\([^()]*\)[^,()]*?)*,(.*)$/s.exec(after.slice(0, 400));
    if (!reason || !REASON.test(reason[1]!)) errors.push(`${file}:${line(m.index)}: test.skip needs a condition and a written reason of at least 10 characters`);
  }
  for (const m of src.matchAll(/\bctx\.skip\s*\(/g)) if (!REASON.test(src.slice(m.index + m[0].length, m.index + m[0].length + 300)))
    errors.push(`${file}:${line(m.index)}: ctx.skip needs a written reason of at least 10 characters`);
  if (/\bjest\.retryTimes\s*\(/.test(src)) errors.push(`${file}: jest.retryTimes hides failures`);
  if (/\.configure\s*\(\s*\{[^}]*\bretries\s*:/.test(src)) errors.push(`${file}: per-describe retries hide failures`);
  return errors;
}
/** What is wrong in a runner's config: any retry setting above zero. */
export function retryErrors(file: string, src: string): string[] {
  return [...src.matchAll(/\b(retries|retry)\s*:\s*([^,}\n]+)/g)].filter((m) => m[2]!.trim() !== '0').map((m) => `${file}: ${m[1]}: ${m[2]!.trim()} retries failed tests; a flake is fixed at its cause (ADR 0016)`);
}
export const TEST_FILES = (): string[] => [...testFiles('vitest'), ...testFiles('jest'), ...globSync('e2e/**/*.spec.ts')].sort();
export const CONFIGS = ['playwright.config.ts', 'vitest.config.ts'];

if (import.meta.url === `file://${process.argv[1]}`) {
  const files = TEST_FILES();
  const errors = [...files.flatMap((f) => skipErrors(f, readFileSync(f, 'utf8'))), ...CONFIGS.flatMap((f) => retryErrors(f, readFileSync(f, 'utf8')))];
  for (const e of errors) console.error(`skips: ${e}`);
  if (errors.length) process.exit(1);
  console.log(`skips: ${files.length} test files; every skip has a written reason and no runner retries`);
}
