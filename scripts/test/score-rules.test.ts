/* The scorecard's evidence rules, one test per finding of the Wave 2B review (docs/reviews/wave-2b.md). Each test
   builds the reviewer's reproduction and shows it no longer passes. */
import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import fc from 'fast-check';
import { crosswalkSection, mdCell, refreshCrosswalk, waveRows, ATTACK, ciJobs, ciMetric, completeMutationSet, countIn, floor1, headline, jestLike, MARKERS, mergeOf, pct, shardMetric, SHARD_BUDGET, slowTimeout, uncovered } from '../score-rules.ts';
import { testFiles } from '../check-steps.ts';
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
    // Fifteen shards since the slice 6 fixes: 697 planted bugs did not fit eight shards in the 50-minute job limit (CI
    // run 47918077573), in ten the slowest shard took 49.5 minutes (CI run 48965879104), and 748 do not fit fourteen
    // under the cap below. Twenty since slice 7, whose fixes added some seventy. The minutes themselves are gated by shardMetric (S6-L5).
    const shards = jobs.filter((j) => j.startsWith('mutation'));
    expect(shards).toEqual(Array.from({ length: 20 }, (_, i) => `mutation ${i + 1} of 20`));
    // A budget, so the count cannot creep back to the limit: at most 52 planted bugs a shard (about 0.7 minutes each on
    // the slowest shard measured, so about 37 of the 50 minutes).
    const defined = Number(/(\d+) mutations defined/.exec(execFileSync('node', ['db/test/mutate.ts'], { env: { ...process.env, MUTATE_DRY: '1' }, encoding: 'utf8' }))![1]);
    expect(Math.ceil(defined / shards.length), `${defined} planted bugs over ${shards.length} shards`).toBeLessThanOrEqual(52);
    expect(jobs).not.toContain('scorecard'); expect(jobs).not.toContain('slow');
  });
  it('leaves out only the non-blocking quarantine job (ADR 0016), and only while it is marked continue-on-error: true', () => {
    expect(yml).toMatch(/^ {2}quarantine:\n[\s\S]*?^ {4}continue-on-error: true$/m);
    expect(jobs).not.toContain('quarantine');
    const y = (name: string, flag: string) => `on: push\njobs:\n  ${name}:\n    runs-on: x\n${flag}    steps: []\n  b:\n    runs-on: x\n`;
    expect(ciJobs(y('quarantine', '    continue-on-error: true\n'))).toEqual(['b']);
    expect(ciJobs(y('quarantine', '    continue-on-error: false\n'))).toEqual(['quarantine', 'b']);
    expect(ciJobs(y('quarantine', ''))).toEqual(['quarantine', 'b']);
    // Any other job stays on the card even when marked continue-on-error.
    expect(ciJobs(y('browser', '    continue-on-error: true\n'))).toEqual(['browser', 'b']);
  });
  it('a run for other code scores 0 and fails, even if every job was green', () => {
    const m = ciMetric('46966458323', run('d5b3f33aaaa', jobs), 'b75eb85bbbb', jobs);
    expect(m).toMatchObject({ score: 0, pass: false, gate: true }); expect(m.value).toMatch(/WRONG COMMIT/);
  });
  it('a run without a job ci.yml defines (the Wave 2A run had no native config job) fails', () => {
    const m = ciMetric('1', run('abc', jobs.filter((j) => j !== 'native config')), 'abc', jobs);
    expect(m.pass).toBe(false); expect(m.value).toMatch(/not in the run: native config/);
  });
  it('the run for this commit with every job green passes', () => {
    expect(ciMetric('1', run('abc', jobs), 'abc', jobs)).toMatchObject({ score: 100, pass: true });
  });
  // Review of the fixes, finding 5: GITHUB_RUN_ID used to make any run count as this code.
  it('a pull_request run counts only when HEAD is the clean merge of the head it names (from git, not the environment)', () => {
    const pr = { ...run('pr-head', jobs), event: 'pull_request' };
    expect(ciMetric('7', pr, 'merge-commit', jobs, 'pr-head')).toMatchObject({ pass: true });
    expect(ciMetric('7', pr, 'merge-commit', jobs)).toMatchObject({ pass: false, score: 0 }); // HEAD is not such a merge
    expect(ciMetric('7', pr, 'merge-commit', jobs, 'other-head')).toMatchObject({ pass: false });
    expect(ciMetric('7', run('pr-head', jobs), 'merge-commit', jobs, 'pr-head')).toMatchObject({ pass: false }); // a push run is for its own commit only
  });
  it('a finished run that ended red fails, even with every expected job green (the reviewer\'s cafc2ab run: completed, failure)', () => {
    const m = ciMetric('47133150531', { ...run('abc', jobs), conclusion: 'failure' }, 'abc', jobs);
    expect(m).toMatchObject({ pass: false }); expect(m.score).toBeLessThan(100); expect(m.value).toMatch(/RUN FINISHED RED/);
    expect(ciMetric('1', { ...run('abc', jobs), status: 'in_progress', conclusion: '' }, 'abc', jobs)).toMatchObject({ pass: true }); // the run computing its own card
  });
});

describe('slice 6 review, S6-L5: each mutation shard is timed against a budget, not only counted', () => {
  const job = (name: string, min: number | null) => ({ name, conclusion: 'success', startedAt: '2026-12-12T22:30:00Z', completedAt: min === null ? null : new Date(Date.parse('2026-12-12T22:30:00Z') + min * 60_000).toISOString() });
  it('reads the budget from the slow job\'s own timeout: 80% of its 50 minutes', () => {
    expect(slowTimeout(readFileSync('.github/workflows/ci.yml', 'utf8'))).toBe(50);
    expect(SHARD_BUDGET * slowTimeout(readFileSync('.github/workflows/ci.yml', 'utf8'))).toBe(40);
    expect(() => slowTimeout('jobs:\n  slow:\n    runs-on: x\n  other:\n    timeout-minutes: 5\n')).toThrow(/no timeout-minutes/);
  });
  it('passes when every shard is within the budget, and fails on one over it or one whose times cannot be read', () => {
    const run = (...j: object[]) => ({ jobs: [job('check', 90), ...j] });
    const ok = shardMetric('1', run(job('mutation 1 of 2', 34.6), job('mutation 2 of 2', 40)), 50);
    expect([ok.pass, ok.score, ok.gate, ok.value]).toEqual([true, 100, true, '2 shards; slowest mutation 2 of 2, 40.0 min']); // exactly at the budget passes
    const slow = shardMetric('1', run(job('mutation 1 of 2', 34.6), job('mutation 2 of 2', 40.1)), 50);
    expect([slow.pass, slow.score, slow.value]).toEqual([false, 0, '2 shards; slowest mutation 2 of 2, 40.1 min; over the budget or unreadable: mutation 2 of 2 (40.1 min)']);
    const unread = shardMetric('1', run(job('mutation 1 of 2', 10), job('mutation 2 of 2', null)), 50);
    expect([unread.pass, unread.value]).toEqual([false, '2 shards; slowest mutation 1 of 2, 10.0 min; over the budget or unreadable: mutation 2 of 2 (no times)']);
    expect(shardMetric('1', run(), 50).pass).toBe(false); // no shards at all is not a pass
  });
});

describe('finding 5: which commit HEAD merges, read from git', () => {
  const repo = () => {
    const root = mkdtempSync(join(tmpdir(), 'merge-'));
    const git = (...a: string[]) => execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', ...a], { cwd: root, encoding: 'utf8' }).trim();
    git('init', '-q', '-b', 'main'); writeFileSync(join(root, 'a'), '1'); git('add', '.'); git('commit', '-qm', 'base');
    git('checkout', '-qb', 'pr'); writeFileSync(join(root, 'b'), '2'); git('add', '.'); git('commit', '-qm', 'pr'); const head = git('rev-parse', 'HEAD');
    git('checkout', '-q', 'main'); writeFileSync(join(root, 'c'), '3'); git('add', '.'); git('commit', '-qm', 'main moves on');
    return { root, git, head };
  };
  it('a clean merge names its second parent; a plain commit names nothing', () => {
    const { root, git, head } = repo();
    try {
      expect(mergeOf(root)).toBeUndefined();
      git('merge', '-q', '--no-ff', '--no-edit', 'pr'); expect(mergeOf(root)).toBe(head);
    } finally { rmSync(root, { recursive: true, force: true }); }
  });
  it('a merge with edits made inside it names nothing (its code is not what the run tested)', () => {
    const { root, git } = repo();
    try {
      git('merge', '-q', '--no-ff', '--no-commit', 'pr'); writeFileSync(join(root, 'a'), 'edited in the merge'); git('add', '.'); git('commit', '-qm', 'evil merge');
      expect(mergeOf(root)).toBeUndefined();
    } finally { rmSync(root, { recursive: true, force: true }); }
  });
});

describe('finding 6: scores are never rounded up, and never 100 with a gate failing', () => {
  it('the reviewer\'s numbers: 99.96 shows as 99.9; one failure in 330 tests is not 100', () => {
    expect(floor1(99.96)).toBe(99.9); expect(pct(329, 330)).toBe(99.6); expect(pct(9999, 10000)).toBe(99.9); expect(pct(3, 3)).toBe(100);
    expect(headline([99.9, 100, 100, 100, 100, 100, 100, 100, 100], false)).toBe(99.9);
    expect(headline([100, 100], true)).toBe(99.9); expect(headline([100, 100], false)).toBe(100);
  });
  it('property: a headline is never above the true mean, and is 100 only when every score is 100 and nothing fails', () => {
    fc.assert(fc.property(fc.array(fc.double({ min: 0, max: 100, noNaN: true }), { minLength: 1, maxLength: 40 }), fc.boolean(), (xs, failing) => {
      const h = headline(xs, failing), mean = xs.reduce((a, b) => a + b, 0) / xs.length;
      return h <= mean + 1e-9 && (h === 100) === (!failing && xs.every((x) => x === 100));
    }));
    fc.assert(fc.property(fc.nat(100000), fc.nat(100000), (n, extra) => { const d = n + extra; const p = pct(n, d); return d === 0 ? p === 0 : p <= 100 * n / d + 1e-9 && (p === 100) === (extra === 0); }));
  });
});

describe('finding 1: every test file must have a result', () => {
  it('finds the files each runner runs (the phone\'s .tsx tests included)', () => {
    const v = testFiles('vitest'), j = testFiles('jest');
    expect(v).toContain('apps/api/test/ssrf.test.ts'); expect(v).toContain('scripts/test/wave-score.test.ts'); expect(v.some((f) => f.startsWith('apps/mobile/'))).toBe(false);
    expect(j).toContain('apps/mobile/test/app.test.tsx'); expect(j).toContain('apps/mobile/test/session.test.ts');
  });
  it('a report missing a file is incomplete; a CI path (/home/runner/...) still matches', () => {
    const want = ['db/test/rls.test.ts', 'apps/api/test/ssrf.test.ts'];
    expect(uncovered({ testResults: [{ name: '/home/runner/work/echo/echo/db/test/rls.test.ts' }] }, want)).toEqual(['apps/api/test/ssrf.test.ts']);
    expect(uncovered({ testResults: [{ name: '/x/db/test/rls.test.ts' }, { name: '/x/apps/api/test/ssrf.test.ts' }] }, want)).toEqual([]);
    expect(uncovered({ testResults: [{ name: '/x/adb/test/rls.test.ts' }] }, ['db/test/rls.test.ts'])).toEqual(['db/test/rls.test.ts']); // whole path parts only
  });
});

describe('review of the fixes, finding 11: the scorecard\'s own files are scanned for left-in markers', () => {
  it('a marker in scripts/wave-score.ts or score-rules.ts is counted', () => {
    const root = mkdtempSync(join(tmpdir(), 'marker-')), word = ['TO', 'DO'].join('');
    try {
      mkdirSync(join(root, 'scripts')); writeFileSync(join(root, 'scripts/wave-score.ts'), `// ${word} one`); writeFileSync(join(root, 'scripts/score-rules.ts'), `// ${word} two`);
      expect(countIn(['scripts'], MARKERS, /\.ts$/, root)).toBe(2);
    } finally { rmSync(root, { recursive: true, force: true }); }
  });
  it('this repository has none, these files included', () => expect(countIn(['apps', 'packages', 'db', 'scripts', 'e2e'], MARKERS, /\.(ts|tsx|sql|swift|kt|kts|java|m|mm|js|mjs)$/)).toBe(0));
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

describe('final review of Wave 2B, finding 10: an untracked link to a folder is hashed, not followed', () => {
  it('a node_modules link neither crashes the fingerprint nor hides a change to where it points', () => {
    const root = mkdtempSync(join(tmpdir(), 'fp-')), other = mkdtempSync(join(tmpdir(), 'fp-dir-'));
    const git = (...a: string[]) => execFileSync('git', a, { cwd: root, stdio: 'ignore' });
    try {
      git('init', '-q'); writeFileSync(join(root, 'README.md'), 'x'); writeFileSync(join(root, '.gitignore'), 'node_modules/\n');
      git('add', '.'); git('-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'x');
      const a = fingerprintOf(root);
      symlinkSync(other, join(root, 'node_modules'));
      const b = fingerprintOf(root);
      rmSync(join(root, 'node_modules')); symlinkSync(tmpdir(), join(root, 'node_modules'));
      expect(new Set([a, b, fingerprintOf(root)]).size).toBe(3);
    } finally { rmSync(root, { recursive: true, force: true }); rmSync(other, { recursive: true, force: true }); }
  });
});

describe('finding 2: a filtered browser run is recorded as filtered', () => {
  it.each([[['node', 'playwright', 'test'], false], [['node', 'playwright', 'test', 'e2e/mobile.spec.ts'], true], [['node', 'playwright', 'test', '-g', 'x'], true],
    [['node', 'playwright', 'test', '--last-failed'], true], [['node', 'playwright', 'test', '--project=webkit'], true], [['node', 'playwright', 'test', '--workers', '1'], false], [['node', 'playwright', 'test', '--workers', '1', 'e2e/web.spec.ts'], true]])('%j filtered: %s', (argv, want) => {
    expect(isFiltered(argv)).toBe(want);
  });
});

describe('final review of Wave 2B, finding 4: the card lists its wave\'s crosswalk rows, proven only when every control is verified', () => {
  const matrix = ['| D02-08 | a | b | PARTIAL | P2 | x |', '| D03-02 | a | b | VERIFIED_100 | P2 | x |', '| D03-04 | a | b | VERIFIED_100 | P1 | x |'].join('\n');
  const walk = ['| P2.5 | Outbox | D02-08, D03-02 | 2B |', '| P3.T2 | Vitals | D03-02, D03-04 | 2B |', '| P3.1 | Shell | D03-04 | 1 |', '| X | Decision | ADR 0011 | 2B, 5A |', '| Y | Gone | D09-99 | 2B |'].join('\n');
  it('a row with any unverified, missing or no control is not proven; other waves are left out', () => {
    expect(waveRows('2B', walk, matrix)).toEqual([
      { ref: 'P2.5', item: 'Outbox', controls: ['D02-08 PARTIAL', 'D03-02 VERIFIED_100'], proven: false },
      { ref: 'P3.T2', item: 'Vitals', controls: ['D03-02 VERIFIED_100', 'D03-04 VERIFIED_100'], proven: true },
      { ref: 'X', item: 'Decision', controls: [], proven: false },
      { ref: 'Y', item: 'Gone', controls: ['D09-99 MISSING'], proven: false },
    ]);
  });
  it("refreshing a published card replaces only its crosswalk section (review of Wave 2C, finding 5)", () => {
    const measured = '# Quality scorecard: wave-2b\n\n**Overall 100 / 100**\n\n## Integration\n\n| m | 1 |\n\n';
    const card = measured + crosswalkSection('2B', walk, matrix).join('\n') + '\n## Results not counted\n\n- none\n';
    const now = matrix.replace(/^\| D02-08 \|([^|]*)\|([^|]*)\| PARTIAL \|/m, '| D02-08 |$1|$2| VERIFIED_100 |');
    const out = refreshCrosswalk(card, crosswalkSection('2B', walk, now, 'Recomputed.'));
    expect(out.startsWith(measured)).toBe(true);
    expect(out.endsWith('## Results not counted\n\n- none\n')).toBe(true);
    expect(out).toContain('2 of 4 rows are proven. Recomputed.');
    expect(out).toContain('| P2.5 | Outbox | D02-08 VERIFIED_100, D03-02 VERIFIED_100 | yes |');
    expect(card).toContain('1 of 4 rows are proven.');
    expect(() => refreshCrosswalk(measured, [])).toThrow(/not a wave card/);
    expect(() => refreshCrosswalk('## Results not counted\n' + crosswalkSection('2B', walk, now).join('\n'), [])).toThrow(/not a wave card/);
  });
});

describe('a table cell (CodeQL js/incomplete-sanitization, alerts #10 and #11)', () => {
  /** Splits a Markdown table row the way GitHub's parser (cmark-gfm) does: a backslash escapes the next character,
   *  and only an unescaped pipe ends a cell. Returns each cell with its escapes undone. */
  const split = (row: string): string[] => {
    const cells: string[] = []; let cur = '';
    for (let i = 1; i < row.length - 1; i++) {
      if (row[i] === '\\' && i + 1 < row.length - 1) { cur += row[++i]; continue; }
      if (row[i] === '|') { cells.push(cur.trim()); cur = ''; continue; }
      cur += row[i];
    }
    return [...cells, cur.trim()];
  };
  it('keeps a cell ending in a backslash, or holding one before a pipe, in its own column', () => {
    for (const s of ['a\\', 'a\\|b', 'C:\\path\\', '|', '\\\\|', 'plain']) expect(split(`| ${mdCell(s)} | next |`)).toEqual([s, 'next']);
    expect(mdCell('two\nlines\r\nhere')).toBe('two lines here');
  });
  it('any text stays one cell and reads back as itself', () => {
    fc.assert(fc.property(fc.string({ unit: fc.constantFrom('a', ' ', '\\', '|', 'x') }), (s) => {
      expect(split(`| ${mdCell(s)} | next |`)).toEqual([s.trim(), 'next']);
    }), { numRuns: 2000 });
  });
});
