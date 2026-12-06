import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { STEPS } from '../check-steps.ts';
import { current, lockErrors, optionalOrder, orderErrors, sha } from '../migration-lock.ts';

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
  it('locks the optional migrations too (review of slice 2, L4)', () => {
    expect(Object.keys(current())).toEqual(expect.arrayContaining(['0012_security_log.sql', 'optional/pgvector.sql', 'optional/pgvector_definer_owner.sql', 'optional/pgvector_definer_grants.sql']));
    expect(lockErrors({ 'optional/x.sql': a }, { 'optional/x.sql': b })).toEqual(['optional/x.sql: changed after it was locked; write a new migration instead (ADR 0025)']);
  });
  it('the optional migrations have one run order, which matches the files and what each says comes before it', () => {
    const files = { 'v.sql': '-- Optional: the extension\n', 'o.sql': '-- Optional, after v.sql: owner\n', 'g.sql': '-- Optional, after o.sql: grants\n' };
    expect(orderErrors(['v.sql', 'o.sql', 'g.sql'], files)).toEqual([]);
    expect(orderErrors(['v.sql', 'g.sql', 'o.sql'], files)).toEqual(['g.sql: its first line must say "after v.sql"', 'o.sql: its first line must say "after g.sql"']);
    expect(orderErrors(['o.sql', 'v.sql', 'g.sql'], files)).toEqual(['o.sql: its first line must say it comes first', 'v.sql: its first line must say "after o.sql"', 'g.sql: its first line must say "after v.sql"']);
    expect(orderErrors(['v.sql', 'o.sql'], files)).toEqual(['g.sql: must be listed once in optional/ORDER.json']);
    expect(orderErrors(['v.sql', 'o.sql', 'g.sql', 'x.sql'], files)).toEqual(['x.sql: listed in optional/ORDER.json but no such file']);
    // The committed list against the committed files (npm run check runs the same).
    const real = Object.fromEntries(Object.keys(current()).filter((f) => f.startsWith('optional/')).map((f) => [f.slice(9), readFileSync(`db/migrations/${f}`, 'utf8')]));
    expect(optionalOrder()).toEqual(['pgvector.sql', 'pgvector_definer_owner.sql', 'pgvector_definer_grants.sql']);
    expect(orderErrors(optionalOrder(), real)).toEqual([]);
  });
  it('runs in npm run check', () => {
    expect(STEPS).toContainEqual(['migration-lock', 'node scripts/migration-lock.ts --check']);
  });
});
