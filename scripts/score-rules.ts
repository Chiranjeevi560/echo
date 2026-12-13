/* The scorecard's rules that decide whether evidence is complete, kept apart from scripts/wave-score.ts (which runs
   on import) so each can be tested on its own (scripts/test/score-rules.test.ts). Each answers one finding of the
   Wave 2B review. */
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

type Json = ReturnType<typeof JSON.parse>;
export type T = { name: string; status: 'passed' | 'failed' | 'skipped'; engine?: string; file: string };
export type M = { cat: string; name: string; value: string; target: string; score: number | null; gate?: boolean; pass?: boolean; source: string };
/** One decimal, never rounded up (review of the fixes, finding 6): 99.96 shows as 99.9. The 1e-9 absorbs float error
    (100 * 29 / 100 is 28.999…), so pct and headline also refuse 100 outright unless every part is whole. */
export const floor1 = (x: number): number => Math.floor(10 * x + 1e-9) / 10;
export const pct = (n: number, d: number): number => d ? (n < d ? Math.min(99.9, floor1(100 * n / d)) : floor1(100 * n / d)) : 0;
/** A category's or the card's headline: the mean of its scores, never rounded up, and never 100 while any gate in it
    fails (finding 6: one crashed file among 330 tests made the total round to 100 with a gate failing). */
export function headline(scores: number[], failing: boolean): number {
  const m = floor1(scores.reduce((a, b) => a + b, 0) / scores.length);
  return failing || scores.some((s) => s < 100) ? Math.min(m, 99.9) : m;
}

/** Flattened results from a Jest or Vitest JSON report. A file that fails without a failing test (it threw at
    import, or in beforeAll so its tests show as skipped) counts as one failed test named after the file (finding 4). */
export function jestLike(j: Json | null, cwd = process.cwd()): T[] {
  if (!j) return [];
  return (j.testResults as Json[]).flatMap((f) => {
    const file = String(f.name).replace(cwd + '/', '');
    const tests = ((f.assertionResults ?? []) as Json[]).map((a) => ({ name: a.fullName as string, file,
      status: a.status === 'passed' ? 'passed' : a.status === 'failed' ? 'failed' : 'skipped' }) as T);
    const crashed = f.status === 'failed' && !tests.some((t) => t.status === 'failed');
    return crashed ? [...tests, { name: `${file} failed outside any test: ${String(f.message ?? '').split('\n')[0]!.slice(0, 120)}`, file, status: 'failed' } as T] : tests;
  });
}

/** Test files with no result in a Vitest or Jest report (review of the fixes, finding 1). Matched by path suffix, so
    a report written on another machine (CI's /home/runner/...) still matches its files here. */
export function uncovered(j: Json | null, expected: string[]): string[] {
  const got = ((j?.testResults ?? []) as Json[]).map((f) => String(f.name).split('\\').join('/'));
  return expected.filter((e) => !got.some((g) => g === e || g.endsWith(`/${e}`)));
}

/** The mutation reports that make one complete run, or why there is none (finding 6): a full run that ran every
    defined mutation, or shards 1..n of a single n that agree on the defined count and add up to exactly it. */
export function completeMutationSet(reports: Json[], missing?: string): { ok: true; reports: Json[] } | { ok: false; why: string } {
  if (!reports.length) return { ok: false, why: missing ?? 'no mutation report measured on this code' };
  const full = reports.find((m) => !m.shard && m.total === m.defined);
  if (full) return { ok: true, reports: [full] };
  for (const n of [...new Set(reports.filter((m) => m.shard).map((m) => m.shard[1] as number))]) {
    const group = reports.filter((m) => m.shard && m.shard[1] === n);
    const idx = new Set(group.map((m) => m.shard[0] as number));
    const total = group.reduce((a, m) => a + (m.total as number), 0), d = group[0]!.defined as number;
    if (group.length === n && idx.size === n && [...idx].every((i) => i >= 1 && i <= n) && group.every((m) => m.defined === d) && total === d)
      return { ok: true, reports: [...group].sort((a, b) => a.shard[0] - b.shard[0]) };
  }
  const have = reports.map((m) => (m.shard ? `${m.shard[0]} of ${m.shard[1]} (${m.total})` : `full (${m.total})`)).join(', ');
  return { ok: false, why: `no complete set: have ${have}; ${[...new Set(reports.map((m) => m.defined))].join(' or ')} mutations defined` };
}

/** The jobs ci.yml defines, by the names GitHub shows (the scorecard job, which runs this, excepted). */
export function ciJobs(yml: string): string[] {
  const jobs = yml.slice(yml.indexOf('\njobs:'));
  const top = [...jobs.matchAll(/^ {2}([a-z][\w-]*):\s*$/gm)].map((m) => m[1]!);
  const matrix = [...jobs.matchAll(/^\s*- \{ name: ([^,]+),/gm)].map((m) => m[1]!.trim());
  // A job with a matrix shows once per entry, under each entry's name; the others show under their key.
  const withMatrix = top.filter((t) => new RegExp(`^ {2}${t}:[\\s\\S]*?^ {6}matrix:`, 'm').test(jobs.slice(jobs.indexOf(`\n  ${t}:`), nextJob(jobs, t))));
  // The quarantine job (ADR 0016) is marked continue-on-error and never blocks, so its result is not one the card needs.
  // Only that job: marking any other job continue-on-error does not take it off the card.
  const nonBlocking = top.filter((t) => t === 'quarantine' && /^ {4}continue-on-error: true\s*$/m.test(jobs.slice(jobs.indexOf(`\n  ${t}:`), nextJob(jobs, t))));
  return [...top.filter((t) => t !== 'scorecard' && !withMatrix.includes(t) && !nonBlocking.includes(t)), ...matrix];
}
const nextJob = (jobs: string, t: string): number => { const i = jobs.indexOf(`\n  ${t}:`); const m = /\n {2}[a-z][\w-]*:\s*\n/g; m.lastIndex = i + 1; const r = m.exec(jobs); return r ? r.index : jobs.length; };

/** The CI metric (finding 3): green only if the run is for the code being scored and every job ci.yml defines is in
    it and passed, and a finished run finished green. The code is the same when the run's commit is HEAD, or, for a
    pull_request run (GitHub tests the merge of the pull request into its base, and names the pull request's head),
    when HEAD is a clean merge whose second parent is that head (`mergeOf`, from git, see wave-score.ts). No
    environment variable can stand in for this (review of the fixes, finding 5: GITHUB_RUN_ID did). */
export function ciMetric(id: string, r: Json, head: string, jobs: string[], mergeOf?: string): M {
  const others = (r.jobs as Json[]).filter((j) => j.name !== 'scorecard');
  const green = jobs.filter((j) => others.some((o) => o.name === j && o.conclusion === 'success'));
  const lacking = jobs.filter((j) => !others.some((o) => o.name === j));
  const sameCode = r.headSha === head || (r.event === 'pull_request' && mergeOf !== undefined && r.headSha === mergeOf);
  const finishedRed = r.status === 'completed' && r.conclusion !== 'success';
  const pass = sameCode && !finishedRed && green.length === jobs.length;
  const score = sameCode ? pct(green.length, jobs.length) : 0;
  const value = `${sameCode ? '' : `WRONG COMMIT: run is for ${String(r.headSha).slice(0, 7)}, code is ${head.slice(0, 7)}; `}${finishedRed ? 'RUN FINISHED RED; ' : ''}${green.length} of ${jobs.length} expected jobs green${lacking.length ? `; not in the run: ${lacking.join(', ')}` : ''} (${r.status}${r.conclusion ? `, ${r.conclusion}` : ''})`;
  return { cat: 'Reliability', name: `GitHub Actions run ${id}`, value, target: 'all green, same commit', score: pass ? score : Math.min(score, 99.9), gate: true, pass, source: 'gh run view' };
}

/** Slice 6 review, S6-L5: the shard cap bounds planted bugs, not minutes, so the run itself is timed. Every mutation
    shard must finish within SHARD_BUDGET of its job's timeout, as Google gives each test size a time budget well inside
    the hard limit: a shard nearing the limit fails the gate before a timeout turns a run red. A shard whose minutes
    cannot be read counts as over (fail closed). */
export const SHARD_BUDGET = 0.8;
/** The slow job's timeout-minutes in ci.yml (the mutation shards run in it). */
export function slowTimeout(yml: string): number {
  const job = yml.slice(yml.indexOf('\n  slow:'));
  const m = /^ {4}timeout-minutes: (\d+)\s*$/m.exec(job.slice(0, nextJob(job, 'slow')));
  if (!m) throw new Error('ci.yml: the slow job has no timeout-minutes');
  return Number(m[1]);
}
export function shardMetric(id: string, r: Json, timeoutMin: number): M {
  const budget = timeoutMin * SHARD_BUDGET;
  const shards = (r.jobs as Json[]).filter((j) => /^mutation \d+ of \d+$/.test(String(j.name)))
    .map((j) => ({ name: String(j.name), min: (Date.parse(String(j.completedAt)) - Date.parse(String(j.startedAt))) / 60_000 }));
  const over = shards.filter((s) => !(s.min >= 0 && s.min <= budget));
  const slowest = shards.reduce((a, s) => (Number.isFinite(s.min) && s.min > a.min ? s : a), { name: 'none', min: 0 });
  const pass = shards.length > 0 && !over.length;
  const value = `${shards.length} shards; slowest ${slowest.name}, ${slowest.min.toFixed(1)} min${over.length ? `; over the budget or unreadable: ${over.map((s) => `${s.name} (${Number.isFinite(s.min) ? `${s.min.toFixed(1)} min` : 'no times'})`).join(', ')}` : ''}`;
  return { cat: 'Reliability', name: `Mutation shard time budget, run ${id}`, value, target: `every shard within ${budget} minutes (${SHARD_BUDGET * 100}% of its ${timeoutMin})`, score: pass ? 100 : 0, gate: true, pass, source: 'gh run view' };
}

/** For a pull_request run: the pull request head that HEAD merges, if HEAD is exactly the clean merge of its two
    parents (its tree is what git merge-tree makes of them, so nothing was edited in the merge). Else undefined. */
export function mergeOf(cwd = '.'): string | undefined {
  const git = (...a: string[]) => execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  try {
    const parents = git('rev-parse', 'HEAD^@').split('\n').filter(Boolean);
    if (parents.length !== 2) return undefined;
    const tree = git('merge-tree', '--write-tree', parents[0]!, parents[1]!).split('\n')[0];
    return tree === git('rev-parse', 'HEAD^{tree}') ? parents[1] : undefined;
  } catch { return undefined; } // a conflicted merge, a shallow clone or no git: only an exact commit match counts
}

/** Test names that say they attack something (finding 8): whole words only, so "block", "clock" and "unlock" are
    not "lock", and a play counter's "replay" is not a replayed request. */
export const ATTACK = /\b(IDOR|forg(e|ed|es|ery|ing)|cross-origin|inject(s|ed|ion)?|XSS|SSRF|replay(s|ed)? (attack|of|the same|a request|with)|races?|lock(s|ed)?|escalat\w*|bypass\w*|someone else'?s?|another (person|user)'?s?|cannot read|step-up|rate[- ]limit\w*|nonces?)\b/i;

/** Generated native folders (expo prebuild), skipped by their exact path. Hand-written Swift and Kotlin live in
    apps/mobile/plugins/ios and plugins/android and are read (finding 7). */
export const GENERATED = ['apps/mobile/ios', 'apps/mobile/android'];
/** The left-in-code markers, spelled in pieces so no file here holds the words themselves; every file is scanned,
    the scorecard's own included (review of the fixes, finding 11: these two files used to be skipped). */
export const MARKER_WORDS = [['TO', 'DO'], ['FIX', 'ME'], ['X', 'XX']].map((w) => w.join(''));
export const MARKERS = new RegExp(`\\b(${MARKER_WORDS.join('|')})\\b`, 'g');
/** Counts matches of re in files under dirs (paths relative to root). */
export function countIn(dirs: string[], re: RegExp, file: RegExp, root = '.'): number {
  let n = 0;
  const visit = (rel: string): void => {
    for (const e of readdirSync(join(root, rel), { withFileTypes: true })) {
      const p = rel ? `${rel}/${e.name}` : e.name;
      if (['node_modules', 'dist', 'dist-web', '.expo'].includes(e.name) || GENERATED.includes(p)) continue;
      if (e.isDirectory()) visit(p);
      else if (file.test(e.name)) n += (readFileSync(join(root, p), 'utf8').match(re) ?? []).length;
    }
  };
  for (const d of dirs) if (existsSync(join(root, d))) visit(d);
  return n;
}

/** The card's crosswalk section for a wave, computed from the two files. */
/** Text made safe for one Markdown table cell: backslashes first, so an escaped pipe can never be undone by a
 *  trailing backslash (CodeQL js/incomplete-sanitization), then pipes, then line breaks. */
export const mdCell = (s: string): string => s.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

export function crosswalkSection(wave: string, crosswalk: string, matrix: string, note = ''): string[] {
  const cell = mdCell;
  const rows = waveRows(wave.replace(/^wave-/i, '').toUpperCase(), crosswalk, matrix);
  return [`## What this card covers: the wave's crosswalk rows`, '',
    `The score above measures the code in CI. A brief item is **proven** only when every matrix control its crosswalk row names is VERIFIED_100. ${rows.filter((r) => r.proven).length} of ${rows.length} rows are proven.${note ? ` ${note}` : ''}`, '',
    '| Ref | Brief item | Controls (matrix status) | Proven |', '|---|---|---|---|', ...rows.map((r) => `| ${r.ref} | ${cell(r.item)} | ${r.controls.join(', ') || 'ADR only'} | ${r.proven ? 'yes' : 'no'} |`), ''];
}
const SECTION = "## What this card covers: the wave's crosswalk rows", AFTER = '## Results not counted';
/** A published card with its crosswalk section replaced (review of Wave 2C, finding 5: the card is computed before
    the close-out moves controls, so that section goes stale). Only that section changes: every measured line, and
    the run it cites, stay exactly as computed. A card without both headings is refused. */
export function refreshCrosswalk(card: string, section: string[]): string {
  const a = card.indexOf(SECTION), b = card.indexOf(AFTER);
  if (a < 0 || b < a) throw new Error('not a wave card: no crosswalk section before "Results not counted"');
  return card.slice(0, a) + section.join('\n') + '\n' + card.slice(b);
}

/** A wave's rows of docs/BRIEF_CROSSWALK.md with the matrix status of every control they name (final review of Wave
    2B, finding 4: "scorecard 100" was read as "the wave is verified"). A row is proven only when every control it
    names is VERIFIED_100; an ADR alone proves nothing. Computed from the two files, never typed. */
export interface WaveRow { ref: string; item: string; controls: string[]; proven: boolean }
export function waveRows(wave: string, crosswalk: string, matrix: string): WaveRow[] {
  const status = new Map([...matrix.matchAll(/^\| (D\d{2}-\d{2}) \|[^|]*\|[^|]*\| (\w+) \|/gm)].map((m) => [m[1]!, m[2]!]));
  return [...crosswalk.matchAll(/^\| ([A-Z][0-9A-Za-z.]*) \| ([^|]+) \| ([^|]+) \| ([^|]+) \|$/gm)]
    .filter((m) => m[4]!.split(',').map((w) => w.trim()).includes(wave))
    .map((m) => {
      const ids = m[3]!.match(/D\d{2}-\d{2}/g) ?? [];
      return { ref: m[1]!, item: m[2]!.trim(), controls: ids.map((id) => `${id} ${status.get(id) ?? 'MISSING'}`), proven: ids.length > 0 && ids.every((id) => status.get(id) === 'VERIFIED_100') };
    });
}
