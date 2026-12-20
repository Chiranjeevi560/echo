/* Judges one planted bug (review of Wave 5A slice 7, S7-H2; its recheck, R-M1 and R-L4). A planted bug is caught only
   when a named test fails on it, as in Google's mutation testing ("State of Mutation Testing at Google"): a run that ends
   badly for any other reason (a file that does not load, a build that fails, a hook, a hang) is no catch, because no test
   noticed a behaviour. And a test that failed once may have failed by bad luck ("Software Engineering at Google",
   chapter 11), so a catch is believed only when the same test fails again on the planted code and passes on the clean code.
   Tests that read the runner or its list fail on nearly every planted bug whatever it does, so they get no say. */
import { basename } from 'node:path';

export const RUNNER_TESTS = ['scripts/test/mutation-list.test.ts'] as const;
/** The judge's own test starts real runners for half a minute, and run for every planted bug it doubled the cost of a CI
 *  shard (run 50649912680). It tests only the files below, so it is asked only about those. Leaving it out can lose a
 *  catch, never make a false one. */
export const JUDGE_TEST = 'db/test/judge.test.ts';
export const JUDGE_FILES = ['db/test/judge.ts', 'db/test/reaper.ts', 'scripts/mutation-verdict.ts', 'scripts/mutation-hooks/'] as const;
/** The tests with no say about a planted bug in this file. */
export const notAsked = (file: string): string[] => [...RUNNER_TESTS, ...(JUDGE_FILES.some((f) => file.startsWith(f)) ? [] : [JUDGE_TEST])];

/** One test: the file it is in and its whole name. */
export interface Named { file: string; name: string }
export const said = (t: Named): string => `${basename(t.file)} > ${t.name}`;
type State = 'passed' | 'failed' | 'other';
export type Result = Named & { state: State };
interface Assertions { testResults?: { name?: string; message?: string; assertionResults?: { status: string; fullName?: string; title?: string }[] }[] }
interface Suite { file?: string; specs?: { title: string; ok: boolean; file?: string; tests?: { status?: string }[] }[]; suites?: Suite[] }
const parse = <T>(text: string | null): T | null => { try { return text === null ? null : JSON.parse(text) as T; } catch { return null; } };
const state = (s: string): State => (s === 'passed' || s === 'failed' ? s : 'other');

/** What a Vitest or Jest JSON report says of each test. */
export const unitResults = (report: string | null): Result[] => (parse<Assertions>(report)?.testResults ?? [])
  .flatMap((f) => (f.assertionResults ?? []).map((a) => ({ file: f.name ?? '', name: a.fullName ?? a.title ?? '', state: state(a.status) })));
/** What a Playwright JSON report says of each test. One that did not run is "ok" there, but it did not pass. */
export function browserResults(report: string | null): Result[] {
  const walk = (s: Suite): Result[] => [
    ...(s.specs ?? []).map((x) => ({ file: x.file ?? s.file ?? '', name: x.title, state: !x.ok ? 'failed' as const : x.tests?.some((t) => t.status === 'skipped') ? 'other' as const : 'passed' as const })),
    ...(s.suites ?? []).flatMap(walk),
  ];
  return walk(parse<Suite>(report) ?? {});
}
/** Takes back every "failed" that was a hook's, by the notes the runner's adapter left (scripts/mutation-hooks/). */
export function withoutHooks(results: Result[], notes: string): Result[] {
  const hook = new Set(notes.split('\n').filter(Boolean).map((l) => said(JSON.parse(l) as Named)));
  return results.map((r) => (r.state === 'failed' && hook.has(said(r)) ? { ...r, state: 'other' as const } : r));
}
/** Why a run failed though no test did, for the log. */
export const otherFailure = (report: string | null): string => (parse<Assertions>(report)?.testResults?.map((f) => f.message ?? '').find(Boolean) ?? 'no report').split('\n')[0]!.slice(0, 160);

export type Verdict = { caught: true; by: Named } | { caught: false; why: string };
/** One run on mutated code. */
export interface Ran { status: number | null; late: boolean; tests: Result[]; other: string }
export const failure = (r: Ran): Named | null => r.tests.find((t) => t.state === 'failed') ?? null;
export function verdict(r: Ran): Verdict {
  const by = failure(r);
  if (by) return { caught: true, by: { file: by.file, name: by.name } };
  if (r.late) return { caught: false, why: 'the run was stopped at its time limit, and no test had failed' };
  return { caught: false, why: r.status === 0 ? 'every test passed' : `no test failed, though the run did: ${r.other}` };
}

/** What the named test said when it was run again. */
export type Answer = 'failed' | 'passed' | 'no answer';
export function answerOf(r: Ran, t: Named): Answer {
  const same = r.tests.filter((x) => said(x) === said(t));
  return same.some((x) => x.state === 'failed') ? 'failed' : same.some((x) => x.state === 'passed') ? 'passed' : 'no answer';
}
export interface Judge {
  /** Every test, on the planted code. */ judge(): Promise<Verdict>;
  /** The named test once more: alone, or with the whole of its file. */ again(t: Named, code: 'planted' | 'clean', alone: boolean): Promise<Answer>;
  say(line: string): void;
}
/** How often a planted bug is judged before its catch is given up as chance. */
const ROUNDS = 3;
/** A verdict whose catch is confirmed: the named test failed again on the planted code and passed on the clean code. It is
 *  run alone first; one that leans on the tests before it can only answer with its whole file. If neither way confirms it,
 *  the planted bug is judged afresh. This only ever takes a catch away: it turns no failing suite green (ADR 0016). */
export async function confirmed({ judge, again, say }: Judge): Promise<Verdict> {
  let why = '';
  for (let round = 0; round < ROUNDS; round++) {
    const v = await judge();
    if (!v.caught) return v;
    for (const alone of [true, false]) {
      const planted = await again(v.by, 'planted', alone), clean = await again(v.by, 'clean', alone);
      say(`${said(v.by)}, again${alone ? '' : ' with its whole file'}: ${planted} on the planted code, ${clean} on the clean code`);
      if (planted === 'failed' && clean === 'passed') return v;
      why = `not confirmed: ${said(v.by)} failed, then ${planted} on the planted code and ${clean} on the clean code`;
    }
  }
  return { caught: false, why };
}
