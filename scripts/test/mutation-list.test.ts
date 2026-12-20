// The tests that read the mutation runner or its list. Planting a bug takes its text out of the code, so a test here may
// fail on any planted bug, whatever it does: the runner leaves these files out when it judges one (RUNNER_TESTS).
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { testFiles } from '../check-steps.ts';
import { RUNNER_TESTS } from '../mutation-verdict.ts';
import { ciJobs } from '../score-rules.ts';

describe('the list of planted bugs', () => {
  it('is spread over twenty-four shards, at most 52 bugs each', () => {
    // Twenty-four since the recheck of slice 7, whose runner also confirms each catch (R-M1). The minutes themselves are gated by shardMetric (S6-L5). The count is printed whether or not
    // every entry is fresh; freshness is its own step of npm run check (mutations-fresh).
    const shards = ciJobs(readFileSync('.github/workflows/ci.yml', 'utf8')).filter((j) => j.startsWith('mutation'));
    expect(shards).toEqual(Array.from({ length: 24 }, (_, i) => `mutation ${i + 1} of 24`));
    const defined = Number(/(\d+) mutations defined/.exec(spawnSync('node', ['db/test/mutate.ts'], { env: { ...process.env, MUTATE_DRY: '1' }, encoding: 'utf8' }).stdout)![1]);
    expect(Math.ceil(defined / shards.length), `${defined} planted bugs over ${shards.length} shards`).toBeLessThanOrEqual(52);
  });
  it('is read by no test that has a say in whether a planted bug is caught (S7-H2)', () => {
    const readers = testFiles('vitest').filter((f) => /db\/test\/mutate|MUTATE_/.test(readFileSync(f, 'utf8')));
    expect(readers).toEqual([...RUNNER_TESTS]);
  });
});
