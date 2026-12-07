import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STEPS } from '../check-steps.ts';
import { current, DIR, lockErrors, OPTIONAL_SINCE, optionalObjects, optionalOrder, optionalTouchErrors, orderErrors, sha } from '../migration-lock.ts';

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

describe('no numbered migration after 0012 touches an optional object (re-review round 2, N2-L5)', () => {
  const read = (f: string) => readFileSync(`${DIR}/${f}`, 'utf8');
  const optional = Object.fromEntries(optionalOrder().map((f) => [f, read(`optional/${f}`)]));
  it('collects what the optional files create and use', () => {
    expect([...optionalObjects(optional)].sort()).toEqual(['cosine_distance', 'entity_embeddings', 'entity_embeddings_hnsw', 'similar_entities', 'vector']);
    expect([...optionalObjects({ 'x.sql': 'CREATE OR REPLACE FUNCTION app."f_x"(a int)\nCREATE UNIQUE INDEX IF NOT EXISTS i_x ON t (a);\n-- CREATE TABLE app.not_this\nCREATE POLICY p ON t' })].sort()).toEqual(['f_x', 'i_x']);
  });
  it('refuses a later numbered migration that names one, outside comments; an earlier one, or a comment, is fine', () => {
    const objs = optionalObjects(optional);
    const why = (f: string, o: string) => `${f}: names ${o}, an object of the optional migrations; until the Wave 6 runner records applied migrations, a numbered migration after 0012 must not touch one (N2-L5)`;
    expect(optionalTouchErrors({ '0016_x.sql': 'ALTER TABLE app.entity_embeddings ADD COLUMN x int;' }, objs)).toEqual([why('0016_x.sql', 'entity_embeddings')]);
    expect(optionalTouchErrors({ '0013_x.sql': 'GRANT EXECUTE ON FUNCTION app.SIMILAR_ENTITIES(bigint, integer) TO echo_api;' }, objs)).toEqual([why('0013_x.sql', 'similar_entities')]);
    expect(optionalTouchErrors({ '0016_x.sql': 'SELECT a <=> b FROM t; -- uses vector\n/* entity_embeddings */' }, objs)).toEqual([]);
    expect(optionalTouchErrors({ '0012_x.sql': 'ALTER TABLE app.entity_embeddings ADD COLUMN x int;' }, objs)).toEqual([]);
    expect(optionalTouchErrors({ '0016_x.sql': 'CREATE TABLE app.entity_embeddings_log (vectors int);' }, objs)).toEqual([]); // whole words only
    expect(OPTIONAL_SINCE).toBe(12);
  });
  it('holds for every committed migration', () => {
    const numbered = Object.fromEntries(Object.keys(current()).filter((f) => !f.startsWith('optional/')).map((f) => [f, read(f)]));
    expect(Object.keys(numbered).length).toBeGreaterThan(14);
    expect(optionalTouchErrors(numbered, optionalObjects(optional))).toEqual([]);
  });
  it('npm run check\'s step fails when a new migration names one', () => {
    const dir = mkdtempSync(join(tmpdir(), 'echo-ml-'));
    try {
      cpSync(DIR, join(dir, DIR), { recursive: true });
      writeFileSync(join(dir, DIR, '0099_touch.sql'), 'ALTER TABLE app.entity_embeddings ADD COLUMN x int;\n');
      const r = spawnSync(process.execPath, [resolve('scripts/migration-lock.ts'), '--check'], { cwd: dir, encoding: 'utf8' });
      expect(r.status).toBe(1);
      expect(r.stderr).toContain('migration lock: 0099_touch.sql: names entity_embeddings, an object of the optional migrations');
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
