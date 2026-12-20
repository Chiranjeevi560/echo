// The shards of a mutation run are dealt by measured cost (slice 6 recheck 2, nit 2): every planted bug runs in exactly
// one shard, whatever the costs say, and the shards come out even.
import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COSTS, costGroup, costKey, costOf, costsFrom, deal, type Costs, type Planted } from '../mutation-shards.ts';

const bug = (file: string, from: string, grep?: string): Planted => (grep ? [file, from, 'x', grep] : [file, from, 'x']);
const costed = (bugs: Planted[], secs: number[]): Costs => costsFrom([{ seconds: bugs.map((m, i) => ({ group: costGroup(m), key: costKey(m), s: secs[i]! })) }]);

describe('mutation shards dealt by measured cost', () => {
  it('puts every planted bug in exactly one shard and keeps the shards even, for any costs and any shard count', () => {
    fc.assert(fc.property(fc.array(fc.integer({ min: 1, max: 300 }), { maxLength: 120 }), fc.integer({ min: 1, max: 20 }), (secs, n) => {
      const bugs = secs.map((_, i) => bug(`f${i % 7}.ts`, `text ${i}`)), costs = costed(bugs, secs), shards = deal(bugs, n, costs);
      expect(shards).toHaveLength(n);
      expect(shards.flat().map((m) => m[1]).sort()).toEqual(bugs.map((m) => m[1]).sort());
      const load = shards.map((s) => s.reduce((a, m) => a + costOf(m, costs), 0)), total = secs.reduce((a, b) => a + b, 0);
      expect(Math.max(...load)).toBeLessThanOrEqual(total / n + Math.max(0, ...secs)); // Graham's bound
      expect(deal(bugs, n, costs)).toEqual(shards); // every machine works out the same deal
    }));
  });
  it('spreads the costly ones, which a deal by position would put together', () => {
    const bugs = Array.from({ length: 8 }, (_, i) => bug('a.ts', `t${i}`)), costs = costed(bugs, [90, 10, 90, 10, 90, 10, 90, 10]);
    expect(deal(bugs, 2, costs).map((s) => s.reduce((a, m) => a + costOf(m, costs), 0))).toEqual([200, 200]);
    // The costliest first, each to the shard with the least so far: 5 | 4, then 3s. By count alone it would be 7 and 11.
    const some = [3, 3, 3, 4, 5], bs = some.map((_, i) => bug('b.ts', `u${i}`)), cs = costed(bs, some);
    expect(deal(bs, 2, cs).map((s) => s.reduce((a, m) => a + costOf(m, cs), 0)).sort()).toEqual([10, 8]);
  });
  it('costs a new planted bug as its file, else its kind, else a default; an edited one is measured afresh', () => {
    const a = bug('a.ts', 'one'), costs = costed([a, bug('a.ts', 'two'), bug('apps/mobile/b.ts', 'p'), bug('a.ts', 'w', 'web test')], [20, 40, 9, 80]);
    expect(costOf(a, costs)).toBe(20);
    expect(costOf(bug('a.ts', 'edited'), costs)).toBe(30);
    expect(costOf(bug('new.ts', 'x'), costs)).toBe(30);
    expect(costOf(bug('apps/mobile/new.ts', 'x'), costs)).toBe(9);
    expect(costOf(bug('new.ts', 'x', 'another web test'), costs)).toBe(80);
    expect([a, bug('apps/mobile/b.ts', 'p'), bug('a.ts', 'w', 'web test')].map((m) => costOf(m, {}))).toEqual([40, 2, 30]);
  });
  it('refuses a shard count that is not one', () => {
    for (const n of [0, -1, 1.5, NaN]) expect(() => deal([], n, {})).toThrow(/cannot deal/);
  });
  it('the committed costs are numbers of seconds', () => {
    for (const g of Object.values(JSON.parse(readFileSync(COSTS, 'utf8')) as Costs)) for (const s of Object.values(g)) expect(s).toBeGreaterThanOrEqual(0);
  });
});
