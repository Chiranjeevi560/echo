/* How a planted bug is judged: plants it, runs the tests, and has any catch confirmed (scripts/mutation-verdict.ts has
   the rules). The mutation runner uses it on this repository; judge.test.ts uses it on a small project of its own, with
   the real Vitest, Jest and Playwright. */
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { type Answer, answerOf, browserResults, confirmed, failure, type Named, notAsked, otherFailure, type Ran, type Result, unitResults, type Verdict, verdict, withoutHooks } from '../../scripts/mutation-verdict.ts';
import { reap, run as sh, tryMutant } from './reaper.ts';

/** Each run has a time limit: ten times what the slowest suite takes, so only a hang meets it (S7-L9). */
const LIMIT = 15 * 60_000;
/** The adapters that note which failures were only a hook's (R-L4). */
const ADAPTERS = resolve('scripts/mutation-hooks');
/** A pattern that matches this text and nothing else in it. */
const exactly = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/* Browser-caught mutations: rebuild the web app from the mutated source, then run the named tests. A grep that starts
   with "phone:" rebuilds the phone app's web build instead and runs the phone tests. */
export const PHONE = 'phone:';
/** What the runners run: this repository's tests, unless a test of the judge says otherwise. */
export interface Project { vitest: string[]; jest: string[]; phoneDir: string; web: string; phone: string }
const ECHO: Project = {
  vitest: [], jest: [], phoneDir: 'apps/mobile',
  web: 'npm run build >/dev/null 2>&1 && npx playwright test e2e/web.spec.ts --project=chromium',
  phone: 'npm run -w @echo/mobile export:web >/dev/null 2>&1 && npx playwright test e2e/mobile.spec.ts --project=chromium',
};

export function judgeIn(root: string, p: Project = ECHO, say: (line: string) => void = (l) => console.log('         ', l)) {
  const judged = async (cmd: string, args: (report: string) => string[], read: (text: string | null) => Result[], { env, cwd }: { env?: (report: string) => Record<string, string>; cwd?: string } = {}): Promise<Ran> => {
    const report = join(mkdtempSync(join(root, 'judge-')), 'report.json'), notes = `${report}.hooks`;
    writeFileSync(notes, '');
    try {
      const { status, late } = await sh(cmd, args(report), { limitMs: LIMIT, ...(cwd ? { cwd } : {}), env: { ...process.env, ECHO_HOOK_FAILURES: notes, ...env?.(report) } });
      const text = existsSync(report) ? readFileSync(report, 'utf8') : null;
      return { status, late, tests: withoutHooks(read(text), readFileSync(notes, 'utf8')), other: otherFailure(text) };
    } finally { reap(root); }
  };
  const vitestRun = (more: string[]) => judged('npx', (f) => ['vitest', 'run', ...p.vitest, '--reporter=json', `--reporter=${ADAPTERS}/vitest.ts`, `--outputFile.json=${f}`, ...more], unitResults);
  const jestRun = (more: string[]) => judged('npx', (f) => ['jest', '--ci', ...p.jest, '--json', `--outputFile=${f}`, `--env=${ADAPTERS}/jest.mjs`, ...more], unitResults, { cwd: p.phoneDir });
  const suite = async (once: typeof vitestRun): Promise<Verdict> => {
    const first = await once(['--bail=1']);
    // A file that fails to load, or a hook, can end the run before any test fails, so the rest of the suite is asked too.
    return verdict(first.status === 0 || first.late || failure(first) ? first : await once([]));
  };
  const unitAgain = async (t: Named, alone: boolean): Promise<Answer> => {
    const only = (pattern: string) => (alone ? ['-t', `^${pattern}$`] : []), name = exactly(t.name);
    if (resolve(t.file).startsWith(`${resolve(p.phoneDir)}/`)) return answerOf(await jestRun(['--runTestsByPath', t.file, ...only(name)]), t);
    // Vitest's pattern is held against "group > test", while its report says "group test".
    return answerOf(await vitestRun([relative('.', t.file), ...only(name.replaceAll(' ', '(?: > | )'))]), t);
  };
  // The pattern goes in as a variable, so no shell reads it. Reports go to a scratch folder in the root, which the reap
  // removes, and the console is the only other reporter, so nothing measured on mutated code reaches reports/.
  const browserRun = (grep: string, pattern: string, bail: boolean) => judged('sh', () => ['-c', `${grep.startsWith(PHONE) ? p.phone : p.web} --reporter="json,$ADAPTER"${bail ? ' -x' : ''} -g "$PATTERN"`], browserResults,
    { env: (f) => ({ PATTERN: pattern, ADAPTER: `${ADAPTERS}/playwright.ts`, ECHO_REPORTS_DIR: mkdtempSync(join(root, 'mutate-e2e-')), PLAYWRIGHT_JSON_OUTPUT_FILE: f }) });

  const vitest = (file: string) => suite((more) => vitestRun([...notAsked(file).map((t) => `--exclude=${t}`), ...more])), jest = () => suite(jestRun);
  const browser = async (grep: string, bail = true): Promise<Verdict> => verdict(await browserRun(grep, grep.startsWith(PHONE) ? grep.slice(PHONE.length) : grep, bail));
  return {
    vitest, jest, browser,
    /** A planted bug's verdict, its catch confirmed (R-M1). Each run plants the bug anew and takes it out again. */
    tried: (f: string, mutant: string, all: () => Promise<Verdict>, grep?: string): Promise<Verdict> => {
      const src = readFileSync(f, 'utf8');
      return confirmed({
        judge: () => tryMutant(root, f, src, mutant, all),
        again: (t, code, alone) => {
          const once = async () => grep === undefined ? unitAgain(t, alone) : answerOf(await browserRun(grep, alone ? exactly(t.name) : '', false), t);
          return code === 'planted' ? tryMutant(root, f, src, mutant, once) : once();
        },
        say,
      });
    },
  };
}
