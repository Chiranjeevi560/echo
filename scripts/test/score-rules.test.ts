/* The scorecard's evidence rules, one test per finding of the Wave 2B review (docs/reviews/wave-2b.md). Each test
   builds the reviewer's reproduction and shows it no longer passes. */
import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ATTACK, ciJobs, ciMetric, completeMutationSet, countIn, jestLike } from '../score-rules.ts';
import { fingerprintOf } from '../report.ts';
import { isFiltered } from '../../e2e/global-setup.ts';

describe('finding 4: a test file that crashes counts as failed', () => {
  it('a file that throws at import (no tests) and one whose beforeAll threw (tests skipped) are both failures', () => {
    const t = jestLike({ testResults: [
      { name: '/r/a.test.ts', status: 'passed', assertionResults: [{ fullName: 'ok', status: 'passed' }] },
      { name: '/r/b.test.ts', status: 'failed', message: 'boom at import', assertionResults: [] },
      { name: '/r/c.test.ts', status: 'failed', message: 'db down', assertionResults: [{ fullName: 'needs db', status: 'skipped' }] },
    ] }, '/r');
    expect(t.filter((x) => x.status === 'failed').map((x) => x.file)).toEqual(['b.test.ts', 'c.test.ts']);
    expect(t.find((x) => x.file === 'b.test.ts')!.name).toMatch(/boom at import/);
  });
  it('a failed file that already has a failing test is not counted twice', () => {
    expect(jestLike({ testResults: [{ name: 'x', status: 'failed', assertionResults: [{ fullName: 'f', status: 'failed' }] }] }).length).toBe(1);
  });
});

describe('finding 6: mutation shards must make one complete run', () => {
  const r = (shard: [number, number] | null, total: number, defined = 189) => ({ shard, total, caught: total, defined, filtered: false });
  it('the reviewer\'s mix (1 of 2 with 95, 2 of 4 with 48) is refused', () => {
    const out = completeMutationSet([r([1, 2], 95), r([2, 4], 48)]);
    expect(out.ok).toBe(false);
  });
  it('shards of one count that do not add up to the defined total are refused', () => {
    expect(completeMutationSet([r([1, 2], 95), r([2, 2], 90)]).ok).toBe(false);
    expect(completeMutationSet([r([1, 2], 95), r([2, 2], 94, 190)]).ok).toBe(false); // they disagree on what is defined
    expect(completeMutationSet([r([1, 2], 95), r([1, 2], 94)]).ok).toBe(false); // the same shard twice
  });
  it('a full run that ran fewer than were defined (filtered or stale) is refused', () => {
    expect(completeMutationSet([r(null, 100)]).ok).toBe(false);
  });
  it('a complete set is accepted, and a full run is preferred', () => {
    const set = completeMutationSet([r([2, 2], 94), r([1, 2], 95), r([3, 4], 47)]);
    expect(set.ok && set.reports.map((m) => m.shard[0])).toEqual([1, 2]);
    expect(completeMutationSet([r(null, 189)]).ok).toBe(true);
  });
});

describe('finding 3: --ci must name a run for this commit with every job', () => {
  const yml = readFileSync('.github/workflows/ci.yml', 'utf8');
  const jobs = ciJobs(yml);
  const run = (sha: string, names: string[]) => ({ headSha: sha, status: 'completed', conclusion: 'success', jobs: names.map((name) => ({ name, conclusion: 'success' })) });
  it('reads the job list from ci.yml (the scorecard job excepted)', () => {
    expect(jobs).toContain('check'); expect(jobs).toContain('native config'); expect(jobs).toContain('browser');
    expect(jobs.filter((j) => j.startsWith('mutation'))).toHaveLength(8);
    expect(jobs).not.toContain('scorecard'); expect(jobs).not.toContain('slow');
  });
  it('a run for other code scores 0 and fails, even if every job was green', () => {
    const m = ciMetric('46966458323', run('d5b3f33aaaa', jobs), 'b75eb85bbbb', jobs);
    expect(m).toMatchObject({ score: 0, pass: false, gate: true }); expect(m.value).toMatch(/WRONG COMMIT/);
  });
  it('a run without a job ci.yml defines (the Wave 2A run had no native config job) fails', () => {
    const m = ciMetric('1', run('abc', jobs.filter((j) => j !== 'native config')), 'abc', jobs);
    expect(m.pass).toBe(false); expect(m.value).toMatch(/not in the run: native config/);
  });
  it('the run for this commit with every job green passes; the run computing the card counts as this commit', () => {
    expect(ciMetric('1', run('abc', jobs), 'abc', jobs)).toMatchObject({ score: 100, pass: true });
    expect(ciMetric('7', run('pr-head', jobs), 'merge-commit', jobs, '7')).toMatchObject({ pass: true });
  });
});

describe('finding 8: attack tests are matched by whole words', () => {
  it.each(['DatabasePort sets the database clock to the request time', 'plays counts once per play and again on a replay', 'telemetry is idempotent, clamps clocks',
    'keyboard only: consent, publish a draft, block someone', 'mute is private and only hides', 'unlocks the screen'])('not an attack test: %s', (n) => expect(ATTACK.test(n)).toBe(false));
  it.each(['IDOR: someone else\'s draft is not found', 'two requests race for the last slot', 'a forged origin is refused', 'rate limits the sign-in route', 'takes the row lock'])('an attack test: %s', (n) => expect(ATTACK.test(n)).toBe(true));
});

describe('finding 7: the to-do scan reads the hand-written Swift and Kotlin', () => {
  it('counts plugins/ios and plugins/android, skips only the generated ios and android folders', () => {
    const root = mkdtempSync(join(tmpdir(), 'todo-')), todoWord = ['TO', 'DO'].join(''), fixWord = ['FIX', 'ME'].join(''); // spelled apart so this file scans clean
    try {
      for (const [p, text] of ([['apps/mobile/plugins/ios/Share.swift', `// ${todoWord} one`], ['apps/mobile/plugins/android/Share.kt', `// ${fixWord} two`],
        ['apps/mobile/ios/Pods/Gen.swift', `// ${todoWord} generated`], ['apps/mobile/android/app/Gen.kt', `// ${todoWord} generated`]] as [string, string][])) {
        mkdirSync(join(root, p, '..'), { recursive: true }); writeFileSync(join(root, p), text);
      }
      expect(countIn(['apps'], new RegExp(`\\b(${todoWord}|${fixWord})\\b`, 'g'), /\.(swift|kt)$/, root)).toBe(2);
    } finally { rmSync(root, { recursive: true, force: true }); }
  });
});

describe('finding 5: docs are in the fingerprint', () => {
  it('editing a doc, or adding one, changes the fingerprint; reports/ does not', () => {
    const root = mkdtempSync(join(tmpdir(), 'fp-'));
    const git = (...a: string[]) => execFileSync('git', a, { cwd: root, stdio: 'ignore' });
    try {
      git('init', '-q'); mkdirSync(join(root, 'docs')); writeFileSync(join(root, 'docs/openapi.v1.json'), '{}'); writeFileSync(join(root, 'README.md'), 'x');
      git('add', '.'); git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'x');
      const a = fingerprintOf(root);
      writeFileSync(join(root, 'docs/openapi.v1.json'), '{} '); const b = fingerprintOf(root);
      writeFileSync(join(root, 'docs/MATRIX.md'), 'VERIFIED_100'); const c = fingerprintOf(root);
      mkdirSync(join(root, 'reports')); writeFileSync(join(root, 'reports/x.json'), '{}'); const d = fingerprintOf(root);
      expect(new Set([a, b, c]).size).toBe(3); expect(d).toBe(c);
    } finally { rmSync(root, { recursive: true, force: true }); }
  });
});

describe('finding 2: a filtered browser run is recorded as filtered', () => {
  it.each([[['node', 'playwright', 'test'], false], [['node', 'playwright', 'test', 'e2e/mobile.spec.ts'], true], [['node', 'playwright', 'test', '-g', 'x'], true],
    [['node', 'playwright', 'test', '--last-failed'], true], [['node', 'playwright', 'test', '--project=webkit'], true], [['node', 'playwright', 'test', '--workers', '1'], false], [['node', 'playwright', 'test', '--workers', '1', 'e2e/web.spec.ts'], true]])('%j filtered: %s', (argv, want) => {
    expect(isFiltered(argv)).toBe(want);
  });
});
