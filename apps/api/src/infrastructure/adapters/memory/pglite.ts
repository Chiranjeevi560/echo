import { PGlite, type Transaction } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';
import type { DatabasePort, Sql } from '../../../application/ports.ts';

/** The in-memory database: real Postgres compiled to WebAssembly, in this process, with the same migrations, roles and
 *  row-level security. It passes the same DatabasePort contract as the server adapter (apps/api/test/ports.test.ts),
 *  so the API runs with no database server at all. One connection, so transactions run one after another. */
export async function pgliteDatabase(migrations: URL): Promise<DatabasePort & { close(): Promise<void> }> {
  const db = new PGlite();
  for (const f of readdirSync(migrations).filter((x) => /^\d{4}_.*\.sql$/.test(x)).sort()) await db.exec(readFileSync(new URL(f, migrations), 'utf8'));
  // Like the server adapter, everything after migration runs as the API's login role, never as an owner.
  await db.exec('SET ROLE echo_api');
  const wrap = (t: PGlite | Transaction): Sql => ({ query: async (text, params) => { const r = await t.query(text, params as unknown[]); return { rows: r.rows as never[], rowCount: r.affectedRows ?? r.rows.length }; } });
  let chain: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => { const run = chain.then(fn, fn); chain = run.catch(() => undefined); return run; };
  return {
    query: (text, params) => serial(() => wrap(db).query(text, params)),
    transaction: (fn) => serial(() => db.transaction((tx) => fn(wrap(tx)))),
    asUser: (userId, at, fn, opts) => {
      if (!Number.isSafeInteger(userId) || userId <= 0) return Promise.reject(new Error('bad user id'));
      return serial(() => db.transaction(async (tx) => {
        if (opts?.readOnly) await tx.query('SET TRANSACTION READ ONLY');
        await tx.query('SET LOCAL ROLE echo_authenticated');
        await tx.query("SELECT set_config('app.current_user_id', $1, true)", [String(userId)]);
        await tx.query("SELECT set_config('app.now', $1, true)", [at.toISOString()]);
        return fn(wrap(tx));
      }));
    },
    async listen(channel, onPayload, signal) {
      if (!/^[a-z_]{1,40}$/.test(channel)) throw new Error('bad channel');
      if (signal.aborted) return;
      const off = await db.listen(channel, onPayload);
      await new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }));
      await off();
    },
    close: () => db.close(),
  };
}
