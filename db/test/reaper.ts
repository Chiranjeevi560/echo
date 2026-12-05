/* Cleanup for runs that start throwaway Postgres servers in child processes (the mutation runner).
   A test process that is killed, times out or crashes never reaches its own `stop()`, so its server keeps running
   and its temp folder stays (29 servers and 1,372 folders after one local run, Wave 2C log). The runner therefore
   gives every child one private root folder (ECHO_PG_ROOT, read by startPg), and reaps that root after every child
   run and on every way the runner itself ends: normal exit, a thrown error, and SIGINT, SIGTERM or SIGHUP. */
import { spawn, spawnSync, type SpawnOptions } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';

export const PG_ROOT_ENV = 'ECHO_PG_ROOT';
/** Where startPg makes its folders: the runner's private root when one is set, else the system temp folder. */
export const pgRoot = () => process.env[PG_ROOT_ENV] || tmpdir();

const pause = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };

/** Stops the postmaster that serves `data`, if it is still running. Only a process whose command line names this
 *  data folder is signalled, so a recycled pid never hits an unrelated process. SIGQUIT is Postgres's immediate
 *  shutdown: the postmaster takes its backends down with it. Returns true when a server was stopped. */
export function stopServer(data: string): boolean {
  const pidFile = join(data, 'postmaster.pid');
  if (!existsSync(pidFile)) return false;
  const pid = Number(readFileSync(pidFile, 'utf8').split('\n')[0]);
  if (!Number.isInteger(pid) || pid <= 0 || !alive(pid)) return false;
  const cmd = spawnSync('ps', ['-o', 'command=', '-p', String(pid)], { encoding: 'utf8' }).stdout ?? '';
  if (!cmd.includes(data)) return false;
  process.kill(pid, 'SIGQUIT');
  for (let i = 0; i < 100 && alive(pid); i++) pause(50);
  if (alive(pid)) process.kill(pid, 'SIGKILL');
  for (let i = 0; i < 100 && alive(pid); i++) pause(50);
  return true;
}

/** Makes a fresh root. Roots stay flat in the system temp folder, because a Postgres socket path must fit in about
 *  103 bytes on macOS; when an outer runner's root is set, a link file in it names the new root, so the outer reap
 *  reaches it too. */
export function newRoot(prefix = 'er-'): string {
  const root = mkdtempSync(join(tmpdir(), prefix));
  const outer = process.env[PG_ROOT_ENV];
  if (outer && existsSync(outer)) writeFileSync(join(outer, `${basename(root)}.root`), root);
  return root;
}

/** Stops every server under `root`, and under every root it links to, and removes them all. Never call it on the
 *  shared temp folder. */
export function reap(root: string, seen = new Set<string>()): { stopped: number; removed: number } {
  let stopped = 0, removed = 0;
  if (seen.has(root) || !existsSync(root)) return { stopped, removed };
  seen.add(root);
  const stopAll = (dir: string) => {
    if (existsSync(join(dir, 'postmaster.pid')) && stopServer(dir)) stopped++;
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) stopAll(join(dir, e.name));
      else if (e.name.endsWith('.root')) {
        const inner = readFileSync(join(dir, e.name), 'utf8');
        const r = reap(inner, seen);
        stopped += r.stopped;
        rmSync(inner, { recursive: true, force: true });
      }
    }
  };
  stopAll(root);
  for (const e of readdirSync(root)) { rmSync(join(root, e), { recursive: true, force: true }); removed++; }
  return { stopped, removed };
}

/** Children started through `run`, each in its own process group so the whole tree can be stopped at once. */
const children = new Set<number>();
/** Runs a command without blocking the event loop, so a signal to the runner is handled at once rather than after
 *  the child finishes. Resolves with the exit status (null when killed) and, when asked, the captured output. */
export function run(cmd: string, args: string[], opts: SpawnOptions & { capture?: boolean } = {}): Promise<{ status: number | null; out: string }> {
  return new Promise((resolve) => {
    const c = spawn(cmd, args, { ...opts, detached: true, stdio: opts.capture ? ['ignore', 'pipe', 'pipe'] : 'ignore' });
    let out = '';
    c.stdout?.on('data', (d) => { out += d; });
    c.stderr?.on('data', (d) => { out += d; });
    if (c.pid) children.add(c.pid);
    c.on('close', (status) => { if (c.pid) children.delete(c.pid); resolve({ status, out }); });
    c.on('error', () => { if (c.pid) children.delete(c.pid); resolve({ status: null, out }); });
  });
}
/** Stops every child group still running: SIGTERM first, then SIGKILL for any that do not go. */
export function killChildren(): number {
  const n = children.size;
  for (const pid of children) { try { process.kill(-pid, 'SIGTERM'); } catch { /* already gone */ } }
  for (let i = 0; i < 40 && [...children].some(alive); i++) pause(50);
  for (const pid of children) { try { process.kill(-pid, 'SIGKILL'); } catch { /* already gone */ } }
  children.clear();
  return n;
}

const SIGNALS = { SIGINT: 2, SIGTERM: 15, SIGHUP: 1 } as const;

/** Makes a private root, points children at it, and runs `cleanup` then reaps and removes the root on every exit
 *  path. A signal ends the process with the conventional 128 + n status after cleanup. */
export function guardRoot(cleanup: () => void = () => undefined): string {
  const root = newRoot();
  process.env[PG_ROOT_ENV] = root;
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    try { killChildren(); cleanup(); } finally { reap(root); rmSync(root, { recursive: true, force: true }); }
  };
  process.once('exit', finish);
  // A thrown error already ends through 'exit'; a signal does not, so it is turned into an exit.
  for (const [s, n] of Object.entries(SIGNALS)) process.once(s, () => process.exit(128 + n));
  return root;
}
