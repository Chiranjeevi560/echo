/* Migrations are immutable once committed (ADR 0025), as Flyway's and Rails' checksums and Google's and Meta's schema
   change processes treat them: a change to the schema is a new migration, never an edit to an old one.
   db/migrations/LOCK.json holds the SHA-256 of every migration, the optional ones in db/migrations/optional included
   (review of slice 2, L4). A new migration adds its line; an edit to a locked one,
   a migration without a line and a line without a migration all fail npm run check. It runs as a check step, not a
   Vitest test, so the mutation runner's own edits to migrations are still judged by the tests of their behaviour.

   --check   (npm run check) the migrations match the lock.
   --add     records a new migration's hash; it refuses to change a hash already locked. */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

export const DIR = 'db/migrations', LOCK = `${DIR}/LOCK.json`, OPTIONAL = 'optional';
const MIGRATION = /^\d{4}_.*\.sql$/, OPTIONAL_MIGRATION = /^[a-z0-9_]+\.sql$/;
export const sha = (b: Buffer | string): string => createHash('sha256').update(b).digest('hex');

/** What is wrong, given the lock and each migration file's hash. */
export function lockErrors(lock: Record<string, string>, files: Record<string, string>): string[] {
  const errors: string[] = [];
  for (const [f, h] of Object.entries(files)) {
    if (!(f in lock)) errors.push(`${f}: not in ${LOCK}; run node scripts/migration-lock.ts --add`);
    else if (lock[f] !== h) errors.push(`${f}: changed after it was locked; write a new migration instead (ADR 0025)`);
  }
  for (const f of Object.keys(lock)) if (!(f in files)) errors.push(`${f}: locked but missing`);
  return errors;
}

/** Every migration the lock covers, by its path under db/migrations, with its hash. */
export const current = (dir = DIR): Record<string, string> => Object.fromEntries([
  ...readdirSync(dir).filter((f) => MIGRATION.test(f)).sort(),
  ...readdirSync(`${dir}/${OPTIONAL}`).filter((f) => OPTIONAL_MIGRATION.test(f)).sort().map((f) => `${OPTIONAL}/${f}`),
].map((f) => [f, sha(readFileSync(`${dir}/${f}`))]));
/** The optional migrations in the one order every runner applies them (db/migrations/optional/ORDER.json). */
export const optionalOrder = (dir = DIR): string[] => (JSON.parse(readFileSync(`${dir}/${OPTIONAL}/ORDER.json`, 'utf8')) as { order: string[] }).order;
/** What is wrong with that order: a file missing from it or listed twice, a name that is no file, or a file whose
 *  first line does not name the one before it ("after <file>"). */
export function orderErrors(order: string[], files: Record<string, string>): string[] {
  const errors: string[] = [], names = Object.keys(files);
  for (const f of names) if (order.filter((o) => o === f).length !== 1) errors.push(`${f}: must be listed once in ${OPTIONAL}/ORDER.json`);
  for (const o of order) if (!(o in files)) errors.push(`${o}: listed in ${OPTIONAL}/ORDER.json but no such file`);
  for (const [i, o] of order.entries()) {
    if (!(o in files)) continue;
    const head = (files[o] ?? '').split('\n')[0]!, before = order[i - 1];
    if (before ? !head.includes(`after ${before}`) : /\bafter \S+\.sql/.test(head)) errors.push(`${o}: its first line must say ${before ? `"after ${before}"` : 'it comes first'}`);
  }
  return errors;
}

/* The premise of the N-L5 deferral, guarded (re-review round 2, N2-L5). Until the Wave 6 deploy runner records every
   applied migration, the optional files and the numbered ones after OPTIONAL_SINCE run in different orders on a fresh
   and an upgraded database. That is harmless only while no numbered migration after OPTIONAL_SINCE names an object the
   optional files create or use; a migration that does fails npm run check here instead of passing unnoticed. */
export const OPTIONAL_SINCE = 12;
const strip = (sql: string) => sql.replace(/--[^\n]*/g, '').replace(/\/\*[\s\S]*?\*\//g, '');
/** The names the optional files create (extensions, tables, indexes, functions, types, views, sequences) or use from the
 *  extension's schema (public.<name>). Policies are left out: their names are local to a table. */
export function optionalObjects(optional: Record<string, string>): Set<string> {
  const names = new Set<string>();
  for (const sql of Object.values(optional)) {
    const body = strip(sql);
    for (const m of body.matchAll(/\bCREATE\s+(?:OR\s+REPLACE\s+)?(?:UNIQUE\s+)?(?:MATERIALIZED\s+)?(EXTENSION|TABLE|INDEX|FUNCTION|TYPE|VIEW|SEQUENCE)\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:CONCURRENTLY\s+)?(?:"?[a-z_][a-z0-9_]*"?\.)?"?([a-z_][a-z0-9_]*)"?/gi)) names.add(m[2]!.toLowerCase());
    for (const m of body.matchAll(/\bpublic\.([a-z_][a-z0-9_]*)/gi)) names.add(m[1]!.toLowerCase());
  }
  return names;
}
/** Each numbered migration after OPTIONAL_SINCE that names one of those objects, outside comments. */
export function optionalTouchErrors(numbered: Record<string, string>, objects: Set<string>): string[] {
  const errors: string[] = [];
  for (const [f, sql] of Object.entries(numbered)) {
    if (Number(f.slice(0, 4)) <= OPTIONAL_SINCE) continue;
    // The identifiers the migration names, compared exactly: no pattern is built from an object's name.
    const names = new Set(strip(sql).toLowerCase().match(/[a-z_][a-z0-9_]*/g));
    for (const o of objects) if (names.has(o)) errors.push(`${f}: names ${o}, an object of the optional migrations; until the Wave 6 runner records applied migrations, a numbered migration after ${String(OPTIONAL_SINCE).padStart(4, '0')} must not touch one (N2-L5)`);
  }
  return errors;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const lock = JSON.parse(readFileSync(LOCK, 'utf8')) as Record<string, string>, files = current();
  if (process.argv[2] === '--check') {
    const optional = Object.fromEntries(Object.keys(files).filter((f) => f.startsWith(`${OPTIONAL}/`))
      .map((f) => [f.slice(OPTIONAL.length + 1), readFileSync(`${DIR}/${f}`, 'utf8')]));
    const numbered = Object.fromEntries(Object.keys(files).filter((f) => !f.startsWith(`${OPTIONAL}/`)).map((f) => [f, readFileSync(`${DIR}/${f}`, 'utf8')]));
    const errors = [...lockErrors(lock, files), ...orderErrors(optionalOrder(), optional), ...optionalTouchErrors(numbered, optionalObjects(optional))];
    for (const e of errors) console.error(`migration lock: ${e}`);
    if (errors.length) process.exit(1);
    console.log(`migration lock: ${Object.keys(files).length} migrations match`);
  } else if (process.argv[2] === '--add') {
    const changed = lockErrors(lock, files).filter((e) => !e.includes('not in'));
    if (changed.length) { for (const e of changed) console.error(`migration lock: ${e}`); process.exit(1); }
    writeFileSync(LOCK, `${JSON.stringify({ ...lock, ...files }, null, 2)}\n`);
  } else {
    console.error('usage: node scripts/migration-lock.ts --check | --add');
    process.exit(2);
  }
}
