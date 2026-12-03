/* The offline store's port (D02-08). The app opens it with encrypted SQLite (sqlite.native.ts); tests open it with
   Node's own SQLite, so the outbox and snapshot code is exercised against a real SQL engine, not a mock. */
export interface LocalDb {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: (string | number | null)[]): Promise<{ changes: number }>;
  all<T>(sql: string, params?: (string | number | null)[]): Promise<T[]>;
  /** Runs fn inside one transaction; no other write interleaves with it. */
  tx<T>(fn: () => Promise<T>): Promise<T>;
}

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  idem_key TEXT NOT NULL UNIQUE,
  method TEXT NOT NULL CHECK (method IN ('POST', 'PUT', 'PATCH', 'DELETE')),
  path TEXT NOT NULL CHECK (path LIKE '/v1/%'),
  body TEXT,
  label TEXT,
  created_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_at INTEGER NOT NULL DEFAULT 0,
  last_error TEXT
);
CREATE TABLE IF NOT EXISTS snapshots (name TEXT PRIMARY KEY, json TEXT NOT NULL, saved_at INTEGER NOT NULL);
`;

/** Last good copy of a screen's data, for reading in airplane mode. */
export async function saveSnapshot(db: LocalDb, name: string, data: unknown, now = Date.now()): Promise<void> {
  await db.run('INSERT INTO snapshots (name, json, saved_at) VALUES (?, ?, ?) ON CONFLICT (name) DO UPDATE SET json = excluded.json, saved_at = excluded.saved_at', [name, JSON.stringify(data), now]);
}
export async function readSnapshot<T>(db: LocalDb, name: string): Promise<{ data: T; savedAt: number } | null> {
  const r = (await db.all<{ json: string; saved_at: number }>('SELECT json, saved_at FROM snapshots WHERE name = ?', [name]))[0];
  return r ? { data: JSON.parse(r.json) as T, savedAt: r.saved_at } : null;
}
/** Signing out or deleting the account leaves nothing of the person on the phone. */
export async function wipe(db: LocalDb): Promise<void> {
  await db.tx(async () => { await db.run('DELETE FROM outbox'); await db.run('DELETE FROM snapshots'); });
}
