# ADR 0025: A migration is immutable once committed

Status: Accepted, 2026-12-06. Recorded in Wave 5A for the review of slices 1 to 3, finding L8.

## Context

Migration `0010_flags_default_on.sql` was edited after it had been committed (`d598f8d`, review of Wave 2C, finding
2), to read "set by a moderator" from the FLAGS audit stream instead of `updated_by`. The file explained why in a SQL
comment: no database outside tests had run it. The review asked for that justification in an ADR, and noted that the
new check filters the audit chain, the largest append-only table, by a JSON key with no index of its own.

Google's and Meta's schema-change processes, and the migration tools most teams use (Flyway's checksums, Rails'
schema versions), treat a committed migration as fixed: every database that ran it must end in the same state, so a
change is always a new migration. An edit works only while no database has run the old text.

## Decision

1. **A committed migration is never edited.** A change to the schema, a function or data is a new migration with the
   next number.
2. **The one past edit stays as it is.** `0010` was edited before any database outside tests existed (no production,
   staging or shared database has ever run Echo's migrations); `db/test/upgrade.test.ts` upgrades a populated
   database through the edited file. It is not reverted, because a revert would itself be an edit.
3. **Enforced, not remembered.** `db/migrations/LOCK.json` holds the SHA-256 of every migration.
   `node scripts/migration-lock.ts --check`, a step of `npm run check` (so CI runs it on every push), fails on an edited
   migration, on a migration that is not locked and on a lock line without its file. `--add` records a new migration
   and refuses to change a hash already locked. It is a check step rather than a Vitest test so that the mutation
   runner's deliberate edits to migrations are still judged by the tests of their behaviour, not by the lock.
4. **The audit-chain check is measured.** With 105,000 audit entries (5,000 in FLAGS), `0010`'s own selection query,
   read from the file, uses the `(stream, seq)` primary key, never reads another stream, and stays under 50 ms and
   2,000 pages (`db/test/plans.test.ts`, "migration 0010: the flags check reads only the FLAGS stream"). The FLAGS
   stream holds moderator flag changes only, so it stays small; no expression index is added. A mutation that drops
   the stream filter is caught by that test.

## Consequences

- A fix to a released migration is a new migration, and the review sees a lock change only as a new line.
- Changing a lock line by hand is visible in the diff and contradicts this ADR; the reviewer treats it as a finding.
