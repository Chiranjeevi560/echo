/* Judges one planted bug (review of Wave 5A slice 7, S7-H2). A planted bug is caught only when a named test fails on
   it, as in Google's mutation testing ("State of Mutation Testing at Google"): a run that ends badly for any other
   reason (a file that does not load, a build that fails, a hang) is no catch, because no test noticed a behaviour.
   Tests that read the runner or its list fail on nearly every planted bug whatever it does, so they get no say. */
export const RUNNER_TESTS = ['scripts/test/mutation-list.test.ts'] as const;

interface Assertions { testResults?: { name?: string; message?: string; assertionResults?: { status: string; fullName?: string; title?: string }[] }[] }
interface Suite { title?: string; specs?: { title: string; ok: boolean }[]; suites?: Suite[] }
const parse = <T>(text: string | null): T | null => { try { return text === null ? null : JSON.parse(text) as T; } catch { return null; } };

/** The first test a Vitest or Jest JSON report says failed, as `file > test`; null when no test did. */
export function failedTest(report: string | null): string | null {
  for (const f of parse<Assertions>(report)?.testResults ?? []) {
    const t = f.assertionResults?.find((a) => a.status === 'failed');
    if (t) return `${(f.name ?? '').split('/').slice(-1)[0]} > ${t.fullName ?? t.title ?? ''}`;
  }
  return null;
}
/** The first test a Playwright JSON report says failed. */
export function failedSpec(report: string | null): string | null {
  const walk = (s: Suite): string | null => {
    const bad = s.specs?.find((x) => !x.ok);
    if (bad) return `${s.title ?? ''} > ${bad.title}`;
    for (const x of s.suites ?? []) { const b = walk(x); if (b) return b; }
    return null;
  };
  return walk({ suites: parse<Suite>(report)?.suites ?? [] });
}
/** Why a run failed though no test did, for the log. */
export const otherFailure = (report: string | null): string => (parse<Assertions>(report)?.testResults?.map((f) => f.message ?? '').find(Boolean) ?? 'no report').split('\n')[0]!.slice(0, 160);

export type Verdict = { caught: true; by: string } | { caught: false; why: string };
/** One run on mutated code. */
export interface Ran { status: number | null; late: boolean; test: string | null; other: string }
export function verdict(r: Ran): Verdict {
  if (r.test !== null) return { caught: true, by: r.test };
  if (r.late) return { caught: false, why: 'the run was stopped at its time limit, and no test had failed' };
  return { caught: false, why: r.status === 0 ? 'every test passed' : `no test failed, though the run did: ${r.other}` };
}
