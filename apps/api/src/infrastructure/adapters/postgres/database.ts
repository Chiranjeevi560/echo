import pg from 'pg';
import type { DatabasePort, Sql } from '../../../application/ports.ts';

export type PgPool = pg.Pool;

/** Identity and the request's clock are transaction-local, so a pooled connection never carries them to the next
 *  request, behind a transaction-mode pooler too (D04-11). `at` makes the database's "now" (app.clock()) the same
 *  instant the server used (ADR 0006). */
/** Statements run for a person are cancelled after this long (D04-12); the login role allows 15 s for jobs. */
export const USER_STATEMENT_TIMEOUT_MS = 3000;
export async function asUser<T>(pool: pg.Pool, userId: number, fn: (c: pg.PoolClient) => Promise<T>, at?: Date, readOnly = false, timeoutMs = USER_STATEMENT_TIMEOUT_MS): Promise<T> {
  if (!Number.isSafeInteger(userId) || userId <= 0) throw new Error('bad user id');
  const c = await pool.connect();
  let broken: Error | undefined;
  try {
    await c.query(readOnly ? 'BEGIN READ ONLY' : 'BEGIN');
    await c.query('SET LOCAL ROLE echo_authenticated');
    await c.query("SELECT set_config('statement_timeout', $1, true)", [`${Math.max(1, Math.trunc(timeoutMs))}ms`]);
    await c.query("SELECT set_config('app.current_user_id', $1, true)", [String(userId)]);
    if (at) await c.query("SELECT set_config('app.now', $1, true)", [at.toISOString()]);
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK').catch((r: Error) => { broken = r; });
    throw e;
  } finally {
    c.release(broken);
  }
}

export async function tx<T>(pool: pg.Pool, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  let broken: Error | undefined;
  try {
    await c.query('BEGIN');
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK').catch((r: Error) => { broken = r; });
    throw e;
  } finally {
    c.release(broken);
  }
}

/** The Postgres adapter. Read-only per-person work goes to `replica` when one is configured (READ_DATABASE_URL);
 *  otherwise everything uses the primary (D04-13). Live notifications share one connection for all subscribers,
 *  held only while someone listens (D04-05). */
export function pgDatabase(primary: pg.Pool, replica: pg.Pool | null = null, userTimeoutMs = USER_STATEMENT_TIMEOUT_MS): DatabasePort {
  const subs = new Map<string, Set<(p: string) => void>>();
  let hub: Promise<pg.PoolClient> | null = null, active = 0;
  const connect = () => hub ??= primary.connect().then((c) => {
    c.on('notification', (m) => { if (m.payload !== undefined) for (const f of subs.get(m.channel) ?? []) f(m.payload); });
    return c;
  });
  return {
    query: (text, params) => primary.query(text, params as unknown[]) as never,
    transaction: (fn) => tx(primary, (c) => fn(c as Sql)),
    asUser: (userId, at, fn, opts) => asUser(opts?.readOnly && replica ? replica : primary, userId, (c) => fn(c as Sql), at, Boolean(opts?.readOnly), userTimeoutMs),
    async listen(channel, onPayload, signal) {
      if (!/^[a-z_]{1,40}$/.test(channel)) throw new Error('bad channel');
      if (signal.aborted) return;
      active++; // counted before connecting, so the shared connection is never released under a joining subscriber
      try {
        const c = await connect();
        let set = subs.get(channel);
        if (!set) { set = new Set(); subs.set(channel, set); await c.query(`LISTEN ${channel}`); }
        set.add(onPayload);
        await new Promise<void>((resolve) => signal.addEventListener('abort', () => resolve(), { once: true }));
        set.delete(onPayload);
        if (!set.size && subs.get(channel) === set) { subs.delete(channel); await c.query(`UNLISTEN ${channel}`); }
      } finally {
        if (--active === 0 && hub) { const h = hub; hub = null; (await h).release(); }
      }
    },
  };
}
