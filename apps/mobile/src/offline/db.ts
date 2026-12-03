/* The offline store's port (D02-08). The app opens it with encrypted SQLite (sqlite.native.ts); tests open it with
   Node's own SQLite, so the outbox and snapshot code is exercised against a real SQL engine, not a mock. Both go
   through serialize() below, so the transaction rules the tests prove are the ones the phone runs. */

/** One connection's statements. */
export interface Query {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: (string | number | null)[]): Promise<{ changes: number }>;
  all<T>(sql: string, params?: (string | number | null)[]): Promise<T[]>;
}
export interface LocalDb extends Query {
  /** Runs fn inside one transaction on the same connection; no other statement interleaves with it. Statements
      inside must use the `q` it is given (using the store itself there would wait for the transaction to end). */
  tx<T>(fn: (q: Query) => Promise<T>): Promise<T>;
}

/** Makes one connection safe to share: every call takes its turn, and tx() runs BEGIN IMMEDIATE … COMMIT on that
    same connection with its statements inside, rolling back if anything in it fails. (Review finding 9: expo-sqlite's
    withExclusiveTransactionAsync opens a second connection, which never gets the SQLCipher key, and statements sent
    to the first connection ran outside its transaction.) */
export function serialize(raw: Query): LocalDb {
  let chain: Promise<unknown> = Promise.resolve();
  const turn = <T>(f: () => Promise<T>): Promise<T> => { const r = chain.then(f); chain = r.catch(() => undefined); return r; };
  return {
    exec: (sql) => turn(() => raw.exec(sql)),
    run: (sql, p) => turn(() => raw.run(sql, p)),
    all: <T>(sql: string, p?: (string | number | null)[]) => turn(() => raw.all<T>(sql, p)),
    tx: (fn) => turn(async () => {
      await raw.exec('BEGIN IMMEDIATE');
      try { const v = await fn(raw); await raw.exec('COMMIT'); return v; }
      catch (e) { await raw.exec('ROLLBACK').catch(() => undefined); throw e; }
    }),
  };
}

/* Every row names the person it belongs to (`owner`, their user id), so nothing queued or saved by one person can be
   sent or shown as another's, even if a wipe never ran (review finding 1). */
export const SCHEMA_VERSION = 4;
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner TEXT NOT NULL CHECK (length(owner) BETWEEN 1 AND 40),
  idem_key TEXT NOT NULL UNIQUE,
  method TEXT NOT NULL CHECK (method IN ('POST', 'PUT', 'PATCH', 'DELETE')),
  path TEXT NOT NULL CHECK (path LIKE '/v1/%'),
  body TEXT,
  label TEXT,
  created_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_at INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  held_since INTEGER,
  reached_at INTEGER
);
CREATE TABLE IF NOT EXISTS snapshots (
  owner TEXT NOT NULL, name TEXT NOT NULL, json TEXT NOT NULL, saved_at INTEGER NOT NULL, PRIMARY KEY (owner, name)
);
`;

/** Brings a store up to this schema. Version 1 rows had no owner, so nobody can be sure whose they are: they are
    dropped, never guessed. Version 2 gains `held_since` and version 3 gains `reached_at` in place, so captures
    already waiting are kept. Whether an older item ever reached the server is unknown, so its 23-hour clock is left
    unstarted (keep rather than drop: ADR 0012). */
export async function migrate(db: LocalDb): Promise<void> {
  await db.tx(async (q) => {
    const v = Number(Object.values((await q.all<Record<string, unknown>>('PRAGMA user_version'))[0] ?? {})[0] ?? 0);
    if (v >= SCHEMA_VERSION) return;
    if (v === 2) await q.exec('ALTER TABLE outbox ADD COLUMN held_since INTEGER');
    if (v === 2 || v === 3) await q.exec('ALTER TABLE outbox ADD COLUMN reached_at INTEGER');
    else { await q.exec('DROP TABLE IF EXISTS outbox; DROP TABLE IF EXISTS snapshots;'); await q.exec(SCHEMA); }
    await q.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  });
}

/** Last good copy of a screen's data, for reading in airplane mode. */
export async function saveSnapshot(db: LocalDb, owner: string, name: string, data: unknown, now = Date.now()): Promise<void> {
  await db.run('INSERT INTO snapshots (owner, name, json, saved_at) VALUES (?, ?, ?, ?) ON CONFLICT (owner, name) DO UPDATE SET json = excluded.json, saved_at = excluded.saved_at',
    [owner, name, JSON.stringify(data), now]);
}
export async function readSnapshot<T>(db: LocalDb, owner: string, name: string): Promise<{ data: T; savedAt: number } | null> {
  const r = (await db.all<{ json: string; saved_at: number }>('SELECT json, saved_at FROM snapshots WHERE owner = ? AND name = ?', [owner, name]))[0];
  return r ? { data: JSON.parse(r.json) as T, savedAt: r.saved_at } : null;
}
/** What a session's end removes from the outbox: `owner`'s items (everyone's when null), except, when
    `keepCaptures` is set, their unsent captures. Snapshots always go. */
export interface WipeScope { owner: string | null; keepCaptures: boolean }
export const FULL_WIPE: WipeScope = { owner: null, keepCaptures: false };
/** Ending a session, in one transaction, so a crash leaves all of it or none.
    - Sign out and account deletion remove everything of the person who signed out, and every cached screen.
    - An expired or revoked session (a 401) keeps that person's unsent captures, still tagged with their user id,
      for when the same person signs in again (owner decision, 2026-12-04; review of the fixes, finding 4). The outbox
      never sends an item under anyone else's session, so they wait, unseen, while someone else uses the phone.
    Captures another person left waiting are not theirs to remove. */
export async function wipe(db: LocalDb, scope: WipeScope = FULL_WIPE, now = Date.now()): Promise<void> {
  await db.tx(async (q) => {
    await q.run("DELETE FROM outbox WHERE (? IS NULL OR owner = ?) AND NOT (? = 1 AND path = '/v1/capture')", [scope.owner, scope.owner, scope.keepCaptures ? 1 : 0]);
    // The kept captures start waiting now: the 30-day limit (outbox.ts, HELD_LIMIT_MS) counts from here. The person
    // whose session ended was signed in until now, so all of theirs restart, whatever an older wait left behind
    // (final review of Wave 2B, finding 2). Others' clocks are never moved; only one that never started starts.
    if (scope.keepCaptures) await q.run('UPDATE outbox SET held_since = ? WHERE owner = ? OR (? IS NULL AND held_since IS NULL)', [now, scope.owner, scope.owner]);
    await q.run('DELETE FROM snapshots');
  });
}
