/* The reviewer's experiments against scripts/wave-score.ts (docs/reviews/wave-2b.md, finding 2 and others), run on
   a folder of reports this test builds: a complete, passing set first, then one change at a time. Before the fix,
   deleting a report that showed a failure brought the card back to 100 with --gate passing. */
import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fingerprint } from '../report.ts';
import { STEPS } from '../check-steps.ts';

type Edit = (dir: string, fp: string) => void;
function build(dir: string, fp: string): void {
  const put = (name: string, data: object, stamp = true) => writeFileSync(join(dir, `${name}.json`), JSON.stringify(stamp ? { fingerprint: fp, ...data } : data));
  const t = (fullName: string) => ({ fullName, status: 'passed' });
  put('check', { steps: STEPS.map(([step]) => ({ step, ok: true, ms: 1 })), complete: true });
  put('vitest', { testResults: [{ name: `${process.cwd()}/apps/api/test/ports.test.ts`, status: 'passed', assertionResults: [t('IDOR: someone else\'s draft is not found'), t('Ghost Mode records nothing'), t('idempotency keys replay the first response'), t('contract: memory push')] }] }, false);
  put('jest', { testResults: [{ name: `${process.cwd()}/apps/mobile/test/a.test.ts`, status: 'passed', assertionResults: [t('text at 200% size'), t('outbox replays offline')] }] }, false);
  put('eslint', [] as unknown as object, false); writeFileSync(join(dir, 'eslint.json'), '[]'); writeFileSync(join(dir, 'eslint-mobile.json'), '[]');
  put('audit', { metadata: { vulnerabilities: {} } }, false);
  put('plans', { queries: [{ ms: 3, largeSeqScans: [], jit: false }], budgetMs: 50, rows: { captures: 10000 } });
  put('continuity', { tables: [{ table: 'users', rls: true, exported: true, deletion: 'cascade', retention: 'account lifetime', tested: true }],
    brief: [{ table: 'rate_windows', readableByPeople: false, agedOut: true, tested: true }], unclassified: [] });
  put('bundle', { gzipKB: { 'app.js': 10 }, budgetKB: { 'app.js': 15 } });
  put('playwright-run', { engines: ['chromium', 'firefox', 'webkit'], filtered: false });
  const tests = ['chromium', 'firefox', 'webkit'].map((projectName) => ({ projectName, status: 'expected' }));
  put('playwright', { suites: [{ file: 'web.spec.ts', specs: [{ title: 'keyboard only: consent and block', tests }, { title: 'screenshots', tests: [{ projectName: 'chromium', status: 'skipped' }] }] }, { file: 'mobile.spec.ts', specs: [{ title: 'phone app signs in', tests }] }] }, false);
  put('vitals', { lcp: 900, inp: 30, cls: 0, budget: { lcp: 1800, inp: 100, cls: 0.05 }, profile: 'Fast 3G' });
  writeFileSync(join(dir, 'axe.jsonl'), `${JSON.stringify({ fingerprint: fp, engine: 'chromium', violations: [] })}\n`);
  put('native', { prebuild: true, checks: ['a', 'b'], problems: [] });
  put('mutation-1-of-2', { total: 5, caught: 5, survivors: [], filtered: false, shard: [1, 2], defined: 10 });
  put('mutation-2-of-2', { total: 5, caught: 5, survivors: [], filtered: false, shard: [2, 2], defined: 10 });
}
function score(edit?: Edit, args: string[] = [], env: Record<string, string> = {}): { code: number; card: string } {
  const dir = mkdtempSync(join(tmpdir(), 'score-')), fp = fingerprint();
  try {
    build(dir, fp); edit?.(dir, fp);
    const r = spawnSync('node', ['scripts/wave-score.ts', '--gate', ...args], { env: { ...process.env, ECHO_REPORTS_DIR: dir, GITHUB_RUN_ID: '', ...env }, encoding: 'utf8' });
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
  it('a tenth check step cannot lift a score past 100 (finding 10)', () => {
    const { card } = score(set('check', (j) => { (j.steps as object[]).push({ step: 'extra', ok: true, ms: 1 }); }));
    expect(card).not.toMatch(/\| 1\d\d\.\d/); expect(card).toMatch(/9 of 9 ok/);
  }, 30_000);
});
