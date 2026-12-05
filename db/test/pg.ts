import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import pg from 'pg';
import { pgRoot } from './reaper.ts';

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
/** `durable` keeps fsync and synchronous commit on, as in production; tests leave it off for speed. On macOS a plain
 *  fsync does not reach the disk, so durable mode uses fsync_writethrough (F_FULLFSYNC), which does. */
export function startPg(opts: { durable?: boolean } = {}) {
  const dir = mkdtempSync(join(pgRoot(), 'echopg-'));
  const data = join(dir, 'd');
  execFileSync(join(BIN, 'initdb'), ['-D', data, '-U', 'owner', '-A', 'trust', '--no-sync'], { stdio: 'ignore', env: { ...process.env, LC_ALL: 'C' } });
  execFileSync(join(BIN, 'pg_ctl'), ['-D', data, '-w', '-l', join(dir, 'log'), '-o', `-k ${dir} -c listen_addresses=''${opts.durable ? ` -c fsync=on -c synchronous_commit=on${process.platform === 'darwin' ? ' -c wal_sync_method=fsync_writethrough' : ''}` : ' -c fsync=off'}`, 'start'], { stdio: 'ignore', env: { ...process.env, LC_ALL: 'C' } });
  let stopped = false;
  process.once('exit', stop); // also covers a suite that dies before afterAll
  const pool = (user: string, max = 20) => new pg.Pool({ host: dir, user, database: 'postgres', max });
  return {
    dir,
    pool,
    /** Applies migrations in order; `only` picks a subset (the upgrade test applies all but the newest, seeds data,
     *  then applies the newest). Returns the file names applied. */
    async migrate(only: (file: string, index: number, all: string[]) => boolean = () => true) {
      const c = new pg.Client({ host: dir, user: 'owner', database: 'postgres' });
      await c.connect();
      const src = new URL('../migrations/', import.meta.url);
      const all = readdirSync(src).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort(), done: string[] = [];
      for (const [i, f] of all.entries()) if (only(f, i, all)) { await c.query(readFileSync(new URL(f, src), 'utf8')); done.push(f); }
      await c.end();
      return done;
    },
    stop,
  };
  function stop() {
    if (stopped) return;
    stopped = true;
    // A runner's reaper (db/test/reaper.ts) may have stopped this server already; then there is nothing to stop.
    if (existsSync(join(data, 'postmaster.pid'))) execFileSync(join(BIN, 'pg_ctl'), ['-D', data, '-m', 'immediate', 'stop'], { stdio: 'ignore', env: { ...process.env, LC_ALL: 'C' } });
    rmSync(dir, { recursive: true, force: true });
  }
}
