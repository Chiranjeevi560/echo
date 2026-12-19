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
  /* The shared connection goes back to the pool when its last subscriber leaves, so its two handlers go with it: left on,
     each visit added one more, and every message was then handed out once per earlier visit (candidate 12). While it is
     held, the pool does not watch it, and an error with no handler ends the process: here a lost connection ends its
     subscribers' waits with the error (their streams close, the clients reconnect), and the next one gets a new one. */
  interface Hub { users: number; subs: Map<string, Set<(p: string) => void>>; ready: Promise<pg.PoolClient>; lost: Promise<never>; leave(): void }
  let hub: Hub | null = null;
  const open = (): Hub => {
    const subs: Hub['subs'] = new Map();
    let fail: (e: Error) => void = () => undefined;
    const lost = new Promise<never>((_, reject) => { fail = reject; });
    lost.catch(() => undefined);
    const h: Hub = { users: 0, subs, lost, leave: () => undefined, ready: primary.connect().then((c) => {
      let gone: Error | undefined;
      const heard = (m: pg.Notification) => { if (m.payload !== undefined) for (const f of subs.get(m.channel) ?? []) f(m.payload); };
      const down = (e: Error) => { gone ??= e; if (hub === h) hub = null; fail(e); };
      c.on('notification', heard); c.on('error', down);
      h.leave = () => { c.off('notification', heard); if (!gone) c.off('error', down); c.release(gone); };
      return c;
    }) };
    return h;
  };
  return {
    query: (text, params) => primary.query(text, params as unknown[]) as never,
    transaction: (fn) => tx(primary, (c) => fn(c as Sql)),
    asUser: (userId, at, fn, opts) => asUser(opts?.readOnly && replica ? replica : primary, userId, (c) => fn(c as Sql), at, Boolean(opts?.readOnly), userTimeoutMs),
    async listen(channel, onPayload, signal) {
      if (!/^[a-z_]{1,40}$/.test(channel)) throw new Error('bad channel');
      if (signal.aborted) return;
      const h = hub ??= open();
      h.users++; // counted before connecting, so the shared connection is never released under a joining subscriber
      try {
        const c = await h.ready;
        let set = h.subs.get(channel);
        if (!set) { set = new Set(); h.subs.set(channel, set); await c.query(`LISTEN ${channel}`); }
        set.add(onPayload);
        await Promise.race([h.lost, new Promise<void>((resolve) => { if (signal.aborted) resolve(); else signal.addEventListener('abort', () => resolve(), { once: true }); })]);
        set.delete(onPayload);
        if (!set.size && h.subs.get(channel) === set) { h.subs.delete(channel); await c.query(`UNLISTEN ${channel}`); }
      } finally {
        if (--h.users === 0) { if (hub === h) hub = null; h.leave(); }
      }
    },
  };
}
