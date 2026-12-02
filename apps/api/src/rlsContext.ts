import type pg from 'pg';
/** Identity and the request's clock are transaction-local, so a pooled connection never carries them to the next
 *  request. `at` makes the database's "now" (app.clock()) the same instant the server used (ADR 0006). */
export async function asUser<T>(pool: pg.Pool, userId: number, fn: (c: pg.PoolClient) => Promise<T>, at?: Date): Promise<T> {
  if (!Number.isSafeInteger(userId) || userId <= 0) throw new Error('bad user id');
  const c = await pool.connect();
  let broken: Error | undefined;
  try {
    await c.query('BEGIN');
    await c.query('SET LOCAL ROLE echo_authenticated');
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
