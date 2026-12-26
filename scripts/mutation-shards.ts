/* Deals the planted bugs to CI's mutation shards by what each one was measured to cost (slice 6 recheck 2, nit 2), as
   Meta's and Google's test runners split a suite by recorded duration rather than by count. The runner
   (db/test/mutate.ts) writes the seconds of every planted bug into its report; `node scripts/mutation-shards.ts
   <folder>` reads a whole CI run's reports (gh run download) into db/test/mutation-costs.json, which is committed, so
   every shard of a run works out the same deal. A planted bug with no measurement costs its file's mean, else its
   kind's mean, else its kind's default below. Costs only decide which shard runs a planted bug, never whether it runs. */
import { createHash } from 'node:crypto';
import { globSync, readFileSync, writeFileSync } from 'node:fs';

export type Planted = readonly [file: string, from: string, to: string, grep?: string];
/** Seconds by kind and file, then by planted bug (costKey). */
export type Costs = Record<string, Record<string, number>>;
export const COSTS = 'db/test/mutation-costs.json';
/** Used only until a kind has been measured in CI. A suite bug costs about 40 seconds when a real test must notice it. */
const DEFAULT: Record<string, number> = { suite: 40, phone: 2, browser: 30 };

const kind = ([file, , , grep]: Planted): string => (grep ? 'browser' : file.startsWith('apps/mobile/') ? 'phone' : 'suite');
export const costGroup = (m: Planted): string => `${kind(m)} ${m[0]}`;
/** A planted bug's name in the costs file: its text, so one that is edited is measured afresh. */
export const costKey = (m: Planted): string => createHash('sha256').update(JSON.stringify(m)).digest('hex').slice(0, 10);

const mean = (xs: number[]): number | null => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
/** The seconds a planted bug is expected to take. */
export function costOf(m: Planted, costs: Costs): number {
  const group = costs[costGroup(m)];
  return group?.[costKey(m)] ?? mean(Object.values(group ?? {}))
    ?? mean(Object.entries(costs).filter(([g]) => g.startsWith(`${kind(m)} `)).flatMap(([, v]) => Object.values(v))) ?? DEFAULT[kind(m)]!;
}

/** Splits the planted bugs into `n` shards, each in exactly one: the costliest first, to the shard with the least so
 *  far (Graham's longest-processing-time rule, at most 4/3 of the best split). The order given breaks ties, so every
 *  machine that deals the same list gets the same shards. */
export function deal<P extends Planted>(all: readonly P[], n: number, costs: Costs): P[][] {
  if (!Number.isInteger(n) || n < 1) throw new Error(`cannot deal to ${n} shards`);
  const shards = Array.from({ length: n }, () => ({ load: 0, at: [] as number[] }));
  const order = all.map((m, i) => ({ i, cost: costOf(m, costs) })).sort((a, b) => b.cost - a.cost || a.i - b.i);
  for (const { i, cost } of order) {
    const least = shards.reduce((a, s) => (s.load < a.load || (s.load === a.load && s.at.length < a.at.length) ? s : a));
    least.load += cost; least.at.push(i);
  }
  return shards.map((s) => s.at.sort((a, b) => a - b).map((i) => all[i]!));
}

/** The costs file made from a run's mutation reports: each planted bug's seconds, rounded. */
export function costsFrom(reports: { seconds?: { group: string; key: string; s: number }[] }[]): Costs {
  const out: Costs = {};
  for (const { group, key, s } of reports.flatMap((r) => r.seconds ?? [])) (out[group] ??= {})[key] = Math.round(s);
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const files = globSync(`${process.argv[2] ?? 'reports'}/**/mutation*.json`);
  const costs = costsFrom(files.map((f) => JSON.parse(readFileSync(f, 'utf8'))));
  const n = Object.values(costs).reduce((a, g) => a + Object.keys(g).length, 0);
  if (!n) { console.error('no measured planted bugs in those reports'); process.exit(1); }
  writeFileSync(COSTS, `${JSON.stringify(costs, null, 1)}\n`);
  console.log(`${COSTS}: ${n} planted bugs from ${files.length} reports`);
}
