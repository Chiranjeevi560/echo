import type pg from 'pg';

interface Log { info(o: object, m: string): void; error(o: object, m: string): void }
/** Claims one due job with SKIP LOCKED and runs it in the same transaction; a failure backs the job off (ADR 0005). */
export async function runOneJob(pool: pg.Pool, log?: Log): Promise<string | null> {
  const c = await pool.connect();
  let broken: Error | undefined;
  try {
    await c.query('BEGIN');
    const name = (await c.query('SELECT app.claim_job() j')).rows[0].j as string | null;
    if (name) {
      await c.query('SAVEPOINT job');
      try {
        const n = (await c.query('SELECT app.run_job($1) n', [name])).rows[0].n as number;
        log?.info({ job: name, rows: n }, 'job ran');
      } catch (e) {
        await c.query('ROLLBACK TO SAVEPOINT job');
        await c.query('SELECT app.job_failed($1,$2)', [name, (e as Error).message]);
        log?.error({ job: name, err: e }, 'job failed');
      }
    }
    await c.query('COMMIT');
    return name;
  } catch (e) {
    await c.query('ROLLBACK').catch((r: Error) => { broken = r; });
    throw e;
  } finally {
    c.release(broken);
  }
}

/** Runs every due job each tick. stop() waits for a tick in progress. */
export function startWorker(pool: pg.Pool, log?: Log, everyMs = 60_000): { stop(): Promise<void> } {
  let current: Promise<void> = Promise.resolve(), stopped = false;
  const tick = () => {
    current = (async () => {
      for (let i = 0; i < 50 && !stopped; i++) if (!(await runOneJob(pool, log))) break;
    })().catch((e: Error) => log?.error({ err: e }, 'worker tick failed'));
  };
  tick();
  const timer = setInterval(() => { if (!stopped) tick(); }, everyMs);
  timer.unref();
  return { async stop() { stopped = true; clearInterval(timer); await current; } };
}
