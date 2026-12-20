/* The judge of planted bugs, on a small project with the real Vitest, Jest and Playwright (review of slice 7: R-M1, R-L4).
   Each project has one line of code to break, one test of it, one unlucky test and one broken hook. */
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { said } from '../../scripts/mutation-verdict.ts';
import { judgeIn } from './judge.ts';
import { newRoot, reap } from './reaper.ts';

type Runner = 'vitest' | 'jest' | 'playwright';
const RUNNERS: Runner[] = ['vitest', 'jest', 'playwright'];
/** Makes the project, breaks its code and gives the verdict, with what the judge printed. */
async function judged(runner: Runner, mode: 'real' | 'unlucky' | 'always unlucky' | 'hook' | 'each') {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'echo-judge-'))), root = newRoot('er-', dir), lines: string[] = [];
  const phone = join(dir, 'phone'), at = runner === 'jest' ? phone : dir, code = join(at, 'code.txt'), runs = join(at, 'runs.txt');
  mkdirSync(phone); symlinkSync(resolve('node_modules'), join(dir, 'node_modules')); writeFileSync(code, 'right'); writeFileSync(runs, '');
  const spec = join(at, runner === 'playwright' ? 'a.spec.ts' : 'a.test.ts');
  // The project's tests read their paths from the environment, so no path is ever written into code (CodeQL #17 and #18).
  Object.assign(process.env, { JUDGE_CODE: code, JUDGE_RUNS: runs });
  const boom = "if (readFileSync(process.env.JUDGE_CODE, 'utf8') !== 'right') throw new Error('it did not start');";
  writeFileSync(spec, `${runner === 'jest' ? "const { appendFileSync, readFileSync } = require('node:fs');" : "import { appendFileSync, readFileSync } from 'node:fs';"}
${runner === 'playwright' ? "import { expect, test } from '@playwright/test'; const it = test, { describe, beforeAll, beforeEach } = test;" : ''}
describe('a group', () => {
  ${mode === 'hook' ? `beforeAll(() => { ${boom} });` : mode === 'each' ? `beforeEach(() => { ${boom} });` : ''}
  it('always (passes) $HOME', () => { expect(1).toBe(1); });
  it('notices "the" code?', () => { ${mode === 'real' ? "expect(readFileSync(process.env.JUDGE_CODE, 'utf8')).toBe('right');" : ''} });
  it('is unlucky', () => { ${mode.endsWith('unlucky') ? `appendFileSync(process.env.JUDGE_RUNS, 'x'); const n = readFileSync(process.env.JUDGE_RUNS, 'utf8').length; expect(n ${mode === 'unlucky' ? '=== 1' : '>= 1'}).toBe(false);` : ''} });
});
`);
  if (runner === 'playwright') writeFileSync(join(dir, 'playwright.config.ts'), "export default { workers: 1, projects: [{ name: 'chromium' }] };");
  const test = `npx playwright test a.spec.ts -c ${dir}`;
  const j = judgeIn(root, { vitest: ['--root', dir, '--globals'], jest: ['--config', JSON.stringify({ rootDir: phone, transform: {}, testMatch: ['**/*.test.ts'] })], phoneDir: phone, web: test, phone: test }, (l) => { lines.push(l); });
  try {
    const all = runner === 'playwright' ? () => j.browser('a group') : runner === 'jest' ? j.jest : () => j.vitest(code);
    // The project itself is sound: before the bug is planted every test passes (an unlucky one would spend its luck here).
    if (!mode.endsWith('unlucky')) expect(await all()).toEqual({ caught: false, why: 'every test passed' });
    const v = await j.tried(code, 'wrong', all, runner === 'playwright' ? 'a group' : undefined);
    return { v: v.caught ? said(v.by) : v.why, lines, code: readFileSync(code, 'utf8') };
  } finally { reap(root); rmSync(dir, { recursive: true, force: true }); }
}

describe.each(RUNNERS)('a planted bug judged by %s', (runner) => {
  const named = (n: string) => expect.stringMatching(new RegExp(`^a\\.(test|spec)\\.ts > (a group )?${n}`));
  it('a real failure is a catch: the same test fails again on the planted code and passes on the clean code', async () => {
    const r = await judged(runner, 'real');
    expect(r).toEqual({ v: named('notices "the" code\\?$'), lines: [named('notices "the" code\\?, again: failed on the planted code, passed on the clean code$')], code: 'right' });
  }, 60_000);
  it('a chance failure gets no credit: no test notices the bug, so it survives', async () => {
    const r = await judged(runner, 'unlucky');
    expect(r).toEqual({ v: 'every test passed', lines: [named('is unlucky, again: passed on the planted code, passed on the clean code$'), named('is unlucky, again with its whole file: passed on the planted code, passed on the clean code$')], code: 'right' });
  }, 60_000);
  it('a hook that fails, before all tests or before each, is no catch (R-L4)', async () => {
    for (const mode of ['hook', 'each'] as const) expect([mode, (await judged(runner, mode)).v]).toEqual([mode, expect.stringMatching(/^no test failed, though the run did/)]);
  }, 60_000);
});
it('a test that fails on the clean code too is never believed, however often it is asked', async () => {
  expect((await judged('vitest', 'always unlucky')).v).toMatch(/^not confirmed: a\.test\.ts > a group is unlucky failed, then failed on the planted code and failed on the clean code$/);
}, 120_000);
