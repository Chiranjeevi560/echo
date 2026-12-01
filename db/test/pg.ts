import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';

const BIN = process.env.PG_BIN ?? '/opt/homebrew/opt/postgresql@17/bin';
/** Resolves once some backend is waiting on a lock, so a race can be forced instead of hoped for. */
export async function untilBlocked(owner: pg.Pool): Promise<void> {
  for (let i = 0; i < 500; i++) {
    if ((await owner.query("SELECT 1 FROM pg_stat_activity WHERE wait_event_type = 'Lock' AND datname = current_database()")).rowCount) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('nothing blocked');
}
/** A throwaway server on a private socket: no TCP port, no shared data. */
export function startPg() {
  const dir = mkdtempSync(join(tmpdir(), 'echopg-'));
  const data = join(dir, 'd');
  execFileSync(join(BIN, 'initdb'), ['-D', data, '-U', 'owner', '-A', 'trust', '--no-sync'], { stdio: 'ignore', env: { ...process.env, LC_ALL: 'C' } });
  execFileSync(join(BIN, 'pg_ctl'), ['-D', data, '-w', '-l', join(dir, 'log'), '-o', `-k ${dir} -c listen_addresses='' -c fsync=off`, 'start'], { stdio: 'ignore', env: { ...process.env, LC_ALL: 'C' } });
  let stopped = false;
  process.once('exit', stop); // also covers a suite that dies before afterAll
  const pool = (user: string, max = 20) => new pg.Pool({ host: dir, user, database: 'postgres', max });
  return {
    dir,
    pool,
    async migrate() {
      const c = new pg.Client({ host: dir, user: 'owner', database: 'postgres' });
      await c.connect();
      const src = new URL('../migrations/', import.meta.url);
      for (const f of readdirSync(src).sort()) await c.query(readFileSync(new URL(f, src), 'utf8'));
      await c.end();
    },
    stop,
  };
  function stop() {
    if (stopped) return;
    stopped = true;
    execFileSync(join(BIN, 'pg_ctl'), ['-D', data, '-m', 'immediate', 'stop'], { stdio: 'ignore', env: { ...process.env, LC_ALL: 'C' } });
    rmSync(dir, { recursive: true, force: true });
  }
}
