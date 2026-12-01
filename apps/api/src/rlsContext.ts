import type pg from 'pg';
/** Identity is transaction-local, so a pooled connection never carries it to the next request. */
export async function asUser<T>(pool: pg.Pool, userId: number, fn: (c: pg.PoolClient) => Promise<T>): Promise<T> {
  if (!Number.isSafeInteger(userId) || userId <= 0) throw new Error('bad user id');
  const c = await pool.connect();
  let broken: Error | undefined;
  try {
    await c.query('BEGIN');
    await c.query('SET LOCAL ROLE echo_authenticated');
    await c.query("SELECT set_config('app.current_user_id', $1, true)", [String(userId)]);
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
