// A planted bug is caught only when a named test fails on it (review of slice 7, S7-H2), and does so twice, and passes
// without it (R-M1). A hook's failure is no test's (R-L4).
import { readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { type Answer, answerOf, browserResults, confirmed, failure, type Named, notAsked, otherFailure, type Ran, said, unitResults, type Verdict, verdict, withoutHooks } from '../mutation-verdict.ts';

const unit = (status: string, message = '') => JSON.stringify({ testResults: [{ name: '/x/a.test.ts', message: '', assertionResults: [{ status: 'passed', fullName: 'fine' }] }, { name: '/x/b.test.ts', message, assertionResults: [{ status, fullName: 'group does it' }] }] });
const ran = (o: Partial<Ran> = {}): Ran => ({ status: 1, late: false, tests: [], other: 'SyntaxError', ...o });
const IT: Named = { file: '/x/b.test.ts', name: 'group does it' };
describe('the verdict on a planted bug', () => {
  it('is caught by the test that failed, and says which', () => {
    expect(verdict(ran({ tests: unitResults(unit('failed')) }))).toEqual({ caught: true, by: IT });
    expect(said(IT)).toBe('b.test.ts > group does it');
  });
  it('is no catch when the run failed and no test did, when it was stopped, and when all passed', () => {
    expect(verdict(ran())).toEqual({ caught: false, why: 'no test failed, though the run did: SyntaxError' });
    expect(verdict(ran({ status: null, late: true }))).toMatchObject({ caught: false, why: expect.stringContaining('time limit') });
    expect(verdict(ran({ status: 0 }))).toEqual({ caught: false, why: 'every test passed' });
    for (const r of [unit('skipped', 'Error: boom\n at x'), unit('passed'), '', 'half a rep', null]) expect(failure(ran({ tests: unitResults(r) }))).toBeNull();
    expect([otherFailure(unit('skipped', 'Error: boom\n at x')), otherFailure(null)]).toEqual(['Error: boom', 'no report']);
  });
  it('finds the failed browser test in nested groups; one that did not run did not pass', () => {
    const report = (ok: boolean, status: string) => JSON.stringify({ suites: [{ file: 'web.spec.ts', specs: [{ title: 'one', ok: true, tests: [{ status: 'expected' }] }], suites: [{ title: 'group', file: 'web.spec.ts', specs: [{ title: 'two', ok, tests: [{ status }] }] }] }] });
    const two = { file: 'web.spec.ts', name: 'two' }, of = (r: string | null) => ran({ tests: browserResults(r) });
    expect([failure(of(report(false, 'unexpected'))), failure(of(report(true, 'expected'))), failure(of(null))]).toEqual([expect.objectContaining(two), null, null]);
    expect([report(false, 'unexpected'), report(true, 'expected'), report(true, 'skipped'), null].map((r) => answerOf(of(r), two))).toEqual(['failed', 'passed', 'no answer', 'no answer']);
  });
  it('takes back a failure that was a hook\'s, and no other (R-L4)', () => {
    const tests = unitResults(unit('failed')), note = (name: string) => `${JSON.stringify({ file: 'b.test.ts', name })}\n`;
    expect(failure(ran({ tests: withoutHooks(tests, note('group does it')) }))).toBeNull();
    expect(answerOf(ran({ tests: withoutHooks(tests, note('group does it')) }), IT)).toBe('no answer');
    expect(failure(ran({ tests: withoutHooks(tests, note('another')) }))).toEqual({ ...IT, state: 'failed' });
  });
});

describe('a catch is believed once it is confirmed (R-M1)', () => {
  const catches: Verdict = { caught: true, by: IT }, passes: Verdict = { caught: false, why: 'every test passed' };
  /** Judges with prepared verdicts, and answers: planted then clean, for the test alone, then for its whole file. */
  const run = async (verdicts: Verdict[], answers: Answer[]) => {
    const asked: string[] = [], lines: string[] = [];
    const v = await confirmed({ judge: async () => verdicts.shift()!, again: async (t, code, alone) => { asked.push(`${said(t)} ${code} ${alone ? 'alone' : 'file'}`); return answers.shift()!; }, say: (l) => { lines.push(l); } });
    return { v, asked, lines };
  };
  it('believes a test that fails again on the planted code and passes on the clean code, and prints both answers', async () => {
    const r = await run([catches], ['failed', 'passed']);
    expect(r.v).toEqual(catches);
    expect(r.asked).toEqual(['b.test.ts > group does it planted alone', 'b.test.ts > group does it clean alone']);
    expect(r.lines).toEqual(['b.test.ts > group does it, again: failed on the planted code, passed on the clean code']);
  });
  it('asks the whole file when the test alone cannot say: it may lean on the tests before it', async () => {
    const r = await run([catches], ['failed', 'failed', 'failed', 'passed']);
    expect([r.v, r.asked.slice(2)]).toEqual([catches, ['b.test.ts > group does it planted file', 'b.test.ts > group does it clean file']]);
    expect(r.lines[1]).toBe('b.test.ts > group does it, again with its whole file: failed on the planted code, passed on the clean code');
  });
  it('gives no credit to a chance failure: the bug is judged again, and survives when no test notices it', async () => {
    const r = await run([catches, passes], ['passed', 'passed', 'passed', 'passed']);
    expect([r.v, r.asked.length]).toEqual([passes, 4]);
  });
  it('lets the test that truly notices the bug have the credit at the second judging', async () => {
    const real: Verdict = { caught: true, by: { file: 'c.test.ts', name: 'real' } };
    expect((await run([catches, real], ['passed', 'passed', 'passed', 'passed', 'failed', 'passed'])).v).toEqual(real);
  });
  it('gives up after three judgings, and says what it saw: a test that fails on the clean code too proves nothing', async () => {
    for (const [planted, clean] of [['failed', 'failed'], ['no answer', 'passed'], ['failed', 'no answer'], ['passed', 'passed']] as const) {
      const r = await run([catches, catches, catches, catches], Array.from({ length: 20 }, (_, i) => (i % 2 ? clean : planted)));
      expect([r.v, r.asked.length]).toEqual([{ caught: false, why: `not confirmed: b.test.ts > group does it failed, then ${planted} on the planted code and ${clean} on the clean code` }, 12]);
    }
  });
});

describe('which tests are asked about a planted bug', () => {
  it("the judge's own slow test is asked only about the files it imports, and about all of them", () => {
    const list = 'scripts/test/mutation-list.test.ts', judge = 'db/test/judge.test.ts';
    for (const f of ['apps/api/src/domain/mime.ts', 'scripts/guards/guards.ts', 'db/test/pg.ts', 'db/migrations/0017_scan_findings.sql']) expect([f, notAsked(f)]).toEqual([f, [list, judge]]);
    for (const f of ['db/test/judge.ts', 'db/test/reaper.ts', 'scripts/mutation-verdict.ts', 'scripts/mutation-hooks/jest.mjs']) expect([f, notAsked(f)]).toEqual([f, [list]]);
    const imported = (f: string): string[] => [...readFileSync(f, 'utf8').matchAll(/from '(\.[^']+)'/g)].map((m) => relative('.', resolve(dirname(f), m[1]!)));
    for (const f of new Set([...imported(judge), ...imported('db/test/judge.ts')])) expect([f, notAsked(f)]).toEqual([f, [list]]);
  });
});
