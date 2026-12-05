import { describe, expect, it } from 'vitest';
import { STEPS } from '../check-steps.ts';
import { lockErrors, sha } from '../migration-lock.ts';

const a = sha('CREATE TABLE a ();'), b = sha('CREATE TABLE b ();');

describe('migration lock (ADR 0025)', () => {
  it('accepts migrations that match their locked hashes', () => {
    expect(lockErrors({ '0001_a.sql': a, '0002_b.sql': b }, { '0001_a.sql': a, '0002_b.sql': b })).toEqual([]);
  });
  it('refuses an edit to a locked migration', () => {
    expect(lockErrors({ '0001_a.sql': a }, { '0001_a.sql': sha('CREATE TABLE a (x int);') }))
      .toEqual(['0001_a.sql: changed after it was locked; write a new migration instead (ADR 0025)']);
  });
  it('refuses a migration that is not locked, and a lock line whose migration is gone', () => {
    expect(lockErrors({ '0001_a.sql': a }, { '0002_b.sql': b })).toEqual([
      '0002_b.sql: not in db/migrations/LOCK.json; run node scripts/migration-lock.ts --add',
      '0001_a.sql: locked but missing',
    ]);
  });
  it('runs in npm run check', () => {
    expect(STEPS).toContainEqual(['migration-lock', 'node scripts/migration-lock.ts --check']);
  });
});
