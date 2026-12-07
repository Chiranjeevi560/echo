/* The reviewer's experiments against scripts/wave-score.ts (docs/reviews/wave-2b.md, finding 2 and others), run on
   a folder of reports this test builds: a complete, passing set first, then one change at a time. Before the fix,
   deleting a report that showed a failure brought the card back to 100 with --gate passing. */
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fingerprint } from '../report.ts';
import { digest, STEPS, testFiles, TOOL_OUTPUTS } from '../check-steps.ts';

type Edit = (dir: string, fp: string) => void;
function build(dir: string, fp: string): void {
  const put = (name: string, data: object, stamp = true) => writeFileSync(join(dir, `${name}.json`), JSON.stringify(stamp ? { fingerprint: fp, ...data } : data));
  const t = (fullName: string) => ({ fullName, status: 'passed' });
  // Every test file each runner finds has a result (review of the fixes, finding 1); the first carries the named tests.
  const files = (runner: 'vitest' | 'jest', first: object[]) => testFiles(runner).map((f, i) => ({ name: `${process.cwd()}/${f}`, status: 'passed', assertionResults: i ? [t(`${f} works`)] : first }));
  put('vitest', { testResults: files('vitest', [t('IDOR: someone else\'s draft is not found'), t('Ghost Mode records nothing'), t('idempotency keys replay the first response'), t('contract: memory push')]) }, false);
  put('jest', { testResults: files('jest', [t('text at 200% size'), t('outbox replays offline')]) }, false);
  put('eslint', [] as unknown as object, false); writeFileSync(join(dir, 'eslint.json'), '[]'); writeFileSync(join(dir, 'eslint-mobile.json'), '[]');
  put('audit', { metadata: { vulnerabilities: {} } }, false);
  put('plans', { queries: [{ ms: 3, largeSeqScans: [], jit: false }], budgetMs: 50, rows: { captures: 10000 } });
  put('continuity', { tables: [{ table: 'users', rls: true, exported: true, deletion: 'cascade', retention: 'account lifetime', tested: true }],
    brief: [{ table: 'rate_windows', readableByPeople: false, agedOut: true, tested: true }], unclassified: [] });
  put('bundle', { gzipKB: { 'app.js': 10, 'app.css': 3 }, budgetKB: { 'app.css': 8 } });
  put('playwright-run', { engines: ['chromium', 'firefox', 'webkit'], filtered: false });
  const tests = ['chromium', 'firefox', 'webkit'].map((projectName) => ({ projectName, status: 'expected' }));
  put('playwright', { suites: [{ file: 'web.spec.ts', specs: [{ title: 'keyboard only: consent and block', tests }, { title: 'screenshots', tests: [{ projectName: 'chromium', status: 'skipped' }] }] }, { file: 'mobile.spec.ts', specs: [{ title: 'phone app signs in', tests }] }] }, false);
  put('vitals', { lcp: 900, inp: 30, cls: 0, budget: { lcp: 1800, inp: 100, cls: 0.05 }, profile: 'Fast 3G' });
  writeFileSync(join(dir, 'axe.jsonl'), `${JSON.stringify({ fingerprint: fp, engine: 'chromium', violations: [] })}\n`);
  put('native', { prebuild: true, checks: ['a', 'b'], problems: [] });
  put('mutation-1-of-2', { total: 5, caught: 5, survivors: [], filtered: false, shard: [1, 2], defined: 10 });
  put('mutation-2-of-2', { total: 5, caught: 5, survivors: [], filtered: false, shard: [2, 2], defined: 10 });
  stampCheck(dir, fp);
}
/** check.json as a real check run writes it: its steps (every one ok, unless an edit changed them) and the SHA-256
    of each tool output now in the folder. */
function stampCheck(dir: string, fp: string): void {
  const f = join(dir, 'check.json'), was = (() => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } })();
  const outputs = Object.fromEntries(TOOL_OUTPUTS.map((n) => [n, digest(join(dir, `${n}.json`))]).filter(([, d]) => d !== null));
  writeFileSync(f, JSON.stringify({ fingerprint: fp, steps: STEPS.map(([step]) => ({ step, ok: true, ms: 1 })), complete: true, ...was, outputs }));
}
/** Scores the built folder after one edit. The edit stands for what a real check run produced, so check.json is
    stamped again afterwards, unless `restamp` is false (an edit made after the run, which must not count). */
function score(edit?: Edit, args: string[] = [], env: Record<string, string> = {}, restamp = true): { code: number; card: string } {
  const dir = mkdtempSync(join(tmpdir(), 'score-')), fp = fingerprint();
  try {
    build(dir, fp); edit?.(dir, fp);
    if (restamp) stampCheck(dir, fp);
    const r = spawnSync('node', ['scripts/wave-score.ts', '--gate', ...args], { env: { ...process.env, ECHO_REPORTS_DIR: dir, ...env }, encoding: 'utf8' });
    return { code: r.status ?? 1, card: readFileSync(join(dir, 'scorecard.md'), 'utf8') };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const json = (dir: string, name: string) => JSON.parse(readFileSync(join(dir, `${name}.json`), 'utf8'));
const set = (name: string, f: (j: Record<string, unknown>) => void): Edit => (dir) => { const j = json(dir, name); f(j); writeFileSync(join(dir, `${name}.json`), JSON.stringify(j)); };
const drop = (file: string): Edit => (dir) => rmSync(join(dir, file));

describe('the scorecard fails closed', () => {
  it('a complete, passing set of reports passes the gate (the baseline the experiments change)', () => {
    const { code, card } = score();
    // Only the CI row is missing here: no run is named, which fails only a published card (--write).
    expect(card.split('\n').filter((l) => /MISSING|✗/.test(l))).toEqual([expect.stringMatching(/^\| GitHub Actions run \| MISSING: pass --ci/)]);
    expect(code).toBe(0);
  }, 30_000);
  // The reviewer's table: each failing report fails the gate, and so does deleting it.
  it.each([
    ['a hot query at 900 ms', set('plans', (j) => { (j.queries as { ms: number }[])[0]!.ms = 900; })], ['plans.json deleted', drop('plans.json')],
    ['an unclassified table', set('continuity', (j) => { j.unclassified = ['new_table']; })],
    ['a person table without RLS', set('continuity', (j) => { (j.tables as { rls: boolean }[])[0]!.rls = false; })], ['continuity.json deleted', drop('continuity.json')],
    ['a native check problem', set('native', (j) => { j.problems = ['x']; })], ['native.json deleted', drop('native.json')],
    ['native check run with --no-prebuild', set('native', (j) => { j.prebuild = false; })],
    ['an axe violation', (d, fp) => appendFileSync(join(d, 'axe.jsonl'), `${JSON.stringify({ fingerprint: fp, engine: 'chromium', violations: [{ id: 'x' }] })}\n`)], ['axe.jsonl deleted', drop('axe.jsonl')],
    ['INP 200 ms', set('vitals', (j) => { j.inp = 200; })], ['vitals.json deleted', drop('vitals.json')],
    ['playwright.json deleted (a crashed run)', drop('playwright.json')], ['a filtered browser run', set('playwright-run', (j) => { j.filtered = true; })],
    ['a browser engine with no results', set('playwright-run', (j) => { j.engines = ['chromium', 'firefox', 'webkit', 'edge']; })],
    ['a Vitest file that crashed at import', set('vitest', (j) => { (j.testResults as object[]).push({ name: 'x.test.ts', status: 'failed', message: 'boom', assertionResults: [] }); })],
    ['a mutation shard missing', drop('mutation-2-of-2.json')], ['mutation shards from different counts', (d, fp) => { rmSync(join(d, 'mutation-2-of-2.json')); writeFileSync(join(d, 'mutation-2-of-4.json'), JSON.stringify({ fingerprint: fp, total: 5, caught: 5, shard: [2, 4], defined: 10 })); }],
    ['shards that do not add up to the defined count', set('mutation-2-of-2', (j) => { j.total = 4; j.caught = 4; })],
    ['a report measured on other code', set('bundle', (j) => { j.fingerprint = '0000000000000000'; })],
    ['an unreadable report', (d) => writeFileSync(join(d, 'audit.json'), '{not json')],
    ['the check stopped at a step', set('check', (j) => { (j.steps as object[]).pop(); j.complete = false; })],
    ['a skip that borrows the pgvector reason from another file', set('jest', (j) => { (j.testResults as { assertionResults: object[] }[])[0]!.assertionResults.push({ fullName: 'pgvector recall', status: 'skipped' }); })],
    ['a test skipped with a borrowed reason', set('vitest', (j) => { (j.testResults as { assertionResults: object[] }[])[0]!.assertionResults.push({ fullName: 'erasure screenshot of export', status: 'skipped' }); })],
  ] as [string, Edit][])('%s fails the gate', (_name, edit) => {
    const { code, card } = score(edit);
    expect(code).toBe(1); expect(card).toMatch(/✗/);
  }, 30_000);
  it('npm run check inside a CI job (GITHUB_RUN_ID set) does not read the run: that belongs to the full card', () => {
    const { code, card } = score(undefined, ['--scope', 'check'], { GITHUB_RUN_ID: '1', GH_TOKEN: 'none' });
    expect(card).toMatch(/GitHub Actions run \| outside this run/); expect(code).toBe(0);
  }, 30_000);
  it('a check-scope run given --ci still leaves the run to the full card (it reads nothing from GitHub)', () => {
    const { code, card } = score(undefined, ['--scope', 'check', '--ci', '1'], { GH_TOKEN: 'none' });
    expect(card).toMatch(/GitHub Actions run \| outside this run/); expect(code).toBe(0);
  }, 30_000);
  it('GITHUB_RUN_ID never chooses or vouches for a run: only --ci names one (review of the fixes, finding 5)', () => {
    const { card } = score(undefined, [], { GITHUB_RUN_ID: '47133150531', GH_TOKEN: 'none' });
    expect(card).toMatch(/\| GitHub Actions run \| MISSING: pass --ci/); expect(card).toMatch(/CI run: none given/);
  }, 30_000);
});

/* Review of the fixes (docs/reviews/wave-2b-fixes.md), findings 1 and 6, with the reviewer's own experiments. */
describe('cut-down and rewritten test reports', () => {
  const keep = (name: string, n: number): Edit => set(name, (j) => { j.testResults = (j.testResults as object[]).slice(0, n); });
  it('a vitest.json cut down to 4 of its files fails as incomplete, naming what is missing', () => {
    const { code, card } = score(keep('vitest', 4));
    expect(code).toBe(1); expect(card).toMatch(/Backend, database, API and property tests \(Vitest, Postgres 17\) \| incomplete report: no results for \d+ test files/);
  }, 30_000);
  it('a jest.json cut down to 2 of its files fails as incomplete', () => {
    const { code, card } = score(keep('jest', 2));
    expect(code).toBe(1); expect(card).toMatch(/Phone unit and component tests \(Jest\) \| incomplete report/);
  }, 30_000);
  it('a vitest.json written after its check run (a one-file run over the top) is not counted', () => {
    const { code, card } = score(keep('vitest', 1), [], {}, false);
    expect(code).toBe(1); expect(card).toMatch(/vitest\.json \(not the file its check run wrote/);
  }, 30_000);
  it('an eslint.json written after its check run is not counted either', () => {
    const { code, card } = score((d) => writeFileSync(join(d, 'eslint.json'), '[ ]'), [], {}, false);
    expect(code).toBe(1); expect(card).toMatch(/eslint\.json \(not the file its check run wrote/);
  }, 30_000);
  it('a metric that did not pass never shows 100 (a check that says every step ran ok but did not complete)', () => {
    const { code, card } = score(set('check', (j) => { j.complete = false; }));
    expect(code).toBe(1); expect(card).toMatch(/\| Check steps [^\n]*\| 99\.9 ✗ \|/);
  }, 30_000);
  it('one crashed file among 330 tests: the gate fails and no headline reads 100', () => {
    const many: Edit = set('vitest', (j) => {
      const r = j.testResults as { assertionResults: object[] }[];
      for (let i = 0; i < 330; i++) r[0]!.assertionResults.push({ fullName: `case ${i}`, status: 'passed' });
      r.push({ name: 'x.test.ts', status: 'failed', message: 'boom', assertionResults: [] } as never);
    });
    const { code, card } = score(many);
    expect(code).toBe(1);
    expect(card).not.toMatch(/\*\*Overall 100 /); expect(card).toMatch(/\*\*Overall (99\.9|\d\d(\.\d)?) \/ 100\*\*/);
    expect(card).toMatch(/\| Correctness \| (99\.9|\d\d(\.\d)?) \|/);
  }, 30_000);
  it('an extra check step cannot lift a score past 100 (finding 10)', () => {
    const { card } = score(set('check', (j) => { (j.steps as object[]).push({ step: 'extra', ok: true, ms: 1 }); }));
    // Every score on the card, metric, category and overall, is at most 100 (not only 100 to 199.9: with 17 steps and
    // one extra, a score of ok steps over a fixed 9 reads 200.0; re-review of slice 5, CI run 47737439044, shard 6).
    const scores = [...card.matchAll(/^\|.*\| (\d+(?:\.\d+)?)(?: [✓✗])? \| [^|]+ \|$/gm), ...card.matchAll(/^\| [A-Z][a-z ]+ \| (\d+(?:\.\d+)?) \|$/gm), ...card.matchAll(/\*\*Overall (\d+(?:\.\d+)?) \/ 100\*\*/g)].map((m) => Number(m[1]));
    expect(scores.length).toBeGreaterThan(30);
    expect(Math.max(...scores)).toBeLessThanOrEqual(100);
    expect(card).toMatch(new RegExp(`${STEPS.length} of ${STEPS.length} ok`));
  }, 30_000);
});
