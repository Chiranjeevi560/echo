/* Migrations are immutable once committed (ADR 0025), as Flyway's and Rails' checksums and Google's and Meta's schema
   change processes treat them: a change to the schema is a new migration, never an edit to an old one.
   db/migrations/LOCK.json holds the SHA-256 of every migration. A new migration adds its line; an edit to a locked one,
   a migration without a line and a line without a migration all fail npm run check. It runs as a check step, not a
   Vitest test, so the mutation runner's own edits to migrations are still judged by the tests of their behaviour.

   --check   (npm run check) the migrations match the lock.
   --add     records a new migration's hash; it refuses to change a hash already locked. */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';

export const DIR = 'db/migrations', LOCK = `${DIR}/LOCK.json`;
const MIGRATION = /^\d{4}_.*\.sql$/;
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

const current = (): Record<string, string> => Object.fromEntries(readdirSync(DIR).filter((f) => MIGRATION.test(f)).sort().map((f) => [f, sha(readFileSync(`${DIR}/${f}`))]));

if (import.meta.url === `file://${process.argv[1]}`) {
  const lock = JSON.parse(readFileSync(LOCK, 'utf8')) as Record<string, string>, files = current();
  if (process.argv[2] === '--check') {
    const errors = lockErrors(lock, files);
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
