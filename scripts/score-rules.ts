/* The scorecard's rules that decide whether evidence is complete, kept apart from scripts/wave-score.ts (which runs
   on import) so each can be tested on its own (scripts/test/score-rules.test.ts). Each answers one finding of the
   Wave 2B review. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

type Json = ReturnType<typeof JSON.parse>;
export type T = { name: string; status: 'passed' | 'failed' | 'skipped'; engine?: string; file: string };
export type M = { cat: string; name: string; value: string; target: string; score: number | null; gate?: boolean; pass?: boolean; source: string };
export const pct = (n: number, d: number): number => d ? Math.round(1000 * n / d) / 10 : 0;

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
  return [...top.filter((t) => t !== 'scorecard' && !withMatrix.includes(t)), ...matrix];
}
const nextJob = (jobs: string, t: string): number => { const i = jobs.indexOf(`\n  ${t}:`); const m = /\n {2}[a-z][\w-]*:\s*\n/g; m.lastIndex = i + 1; const r = m.exec(jobs); return r ? r.index : jobs.length; };

/** The CI metric (finding 3): green only if the run is for the commit being scored (or is the very run computing
    this card) and every job ci.yml defines is in it and passed. */
export function ciMetric(id: string, r: Json, head: string, jobs: string[], thisRun?: string): M {
  const others = (r.jobs as Json[]).filter((j) => j.name !== 'scorecard');
  const green = jobs.filter((j) => others.some((o) => o.name === j && o.conclusion === 'success'));
  const lacking = jobs.filter((j) => !others.some((o) => o.name === j));
  const sameCode = r.headSha === head || (thisRun !== undefined && thisRun === id);
  const score = sameCode ? pct(green.length, jobs.length) : 0;
  const value = `${sameCode ? '' : `WRONG COMMIT: run is for ${String(r.headSha).slice(0, 7)}, code is ${head.slice(0, 7)}; `}${green.length} of ${jobs.length} expected jobs green${lacking.length ? `; not in the run: ${lacking.join(', ')}` : ''} (${r.status}${r.conclusion ? `, ${r.conclusion}` : ''})`;
  return { cat: 'Reliability', name: `GitHub Actions run ${id}`, value, target: 'all green, same commit', score, gate: true, pass: sameCode && green.length === jobs.length, source: 'gh run view' };
}

/** Test names that say they attack something (finding 8): whole words only, so "block", "clock" and "unlock" are
    not "lock", and a play counter's "replay" is not a replayed request. */
export const ATTACK = /\b(IDOR|forg(e|ed|es|ery|ing)|cross-origin|inject(s|ed|ion)?|XSS|SSRF|replay(s|ed)? (attack|of|the same|a request|with)|races?|lock(s|ed)?|escalat\w*|bypass\w*|someone else'?s?|another (person|user)'?s?|cannot read|step-up|rate[- ]limit\w*|nonces?)\b/i;

/** Generated native folders (expo prebuild), skipped by their exact path. Hand-written Swift and Kotlin live in
    apps/mobile/plugins/ios and plugins/android and are read (finding 7). */
export const GENERATED = ['apps/mobile/ios', 'apps/mobile/android'];
/** Counts matches of re in files under dirs (paths relative to root). */
export function countIn(dirs: string[], re: RegExp, file: RegExp, root = '.'): number {
  let n = 0;
  const visit = (rel: string): void => {
    for (const e of readdirSync(join(root, rel), { withFileTypes: true })) {
      const p = rel ? `${rel}/${e.name}` : e.name;
      if (['node_modules', 'dist', 'dist-web', '.expo'].includes(e.name) || GENERATED.includes(p)) continue;
      if (e.isDirectory()) visit(p);
      else if (file.test(e.name) && p !== 'scripts/score-rules.ts' && p !== 'scripts/wave-score.ts') n += (readFileSync(join(root, p), 'utf8').match(re) ?? []).length;
    }
  };
  for (const d of dirs) if (existsSync(join(root, d))) visit(d);
  return n;
}
