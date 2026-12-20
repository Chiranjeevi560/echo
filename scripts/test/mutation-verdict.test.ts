// A planted bug is caught only when a named test fails on it (review of slice 7, S7-H2).
import { describe, expect, it } from 'vitest';
import { failedSpec, failedTest, otherFailure, verdict } from '../mutation-verdict.ts';

const ran = { status: 1, late: false, test: null, other: 'SyntaxError' };
const unit = (status: string, message = '') => JSON.stringify({ testResults: [{ name: '/x/a.test.ts', message: '', assertionResults: [{ status: 'passed', fullName: 'fine' }] }, { name: '/x/b.test.ts', message, assertionResults: [{ status, fullName: 'group does it' }] }] });
describe('the verdict on a planted bug', () => {
  it('is caught by the test that failed, and says which', () => {
    expect(verdict({ ...ran, test: 'b.test.ts > group does it' })).toEqual({ caught: true, by: 'b.test.ts > group does it' });
    expect(failedTest(unit('failed'))).toBe('b.test.ts > group does it');
  });
  it('is no catch when the run failed and no test did, when it was stopped, and when all passed', () => {
    expect(verdict(ran)).toEqual({ caught: false, why: 'no test failed, though the run did: SyntaxError' });
    expect(verdict({ ...ran, status: null, late: true })).toMatchObject({ caught: false, why: expect.stringContaining('time limit') });
    expect(verdict({ ...ran, status: 0 })).toEqual({ caught: false, why: 'every test passed' });
    for (const r of [unit('skipped', 'Error: boom\n at x'), unit('passed'), '', 'half a rep', null]) expect(failedTest(r)).toBeNull();
    expect([otherFailure(unit('skipped', 'Error: boom\n at x')), otherFailure(null)]).toEqual(['Error: boom', 'no report']);
  });
  it('finds the failed browser test in nested groups', () => {
    const report = (ok: boolean) => JSON.stringify({ suites: [{ title: 'web.spec.ts', specs: [{ title: 'one', ok: true }], suites: [{ title: 'group', specs: [{ title: 'two', ok }] }] }] });
    expect([failedSpec(report(false)), failedSpec(report(true)), failedSpec(null)]).toEqual(['group > two', null, null]);
  });
});
