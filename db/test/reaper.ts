/* Cleanup for runs that start throwaway Postgres servers in child processes (the mutation runner).
   A test process that is killed, times out or crashes never reaches its own `stop()`, so its server keeps running
   and its temp folder stays (29 servers and 1,372 folders after one local run, Wave 2C log). The runner therefore
   gives every child one private root folder (ECHO_PG_ROOT, read by startPg), and reaps that root after every child
   run and on every way the runner itself ends: normal exit, a thrown error, and SIGINT, SIGTERM or SIGHUP.
   A hard kill (SIGKILL, the OOM killer, a power cut) runs no handler, so each root also keeps a record of its owner,
   its children and the mutant being tested (a journal written before the mutant). The next guarded runner sweeps
   every root whose owner is gone: it stops the children, puts the original file back, and reaps the root (review of
   Wave 5A slices 1 to 3, M4; the pattern of Bazel's sandbox sweep and Stryker's sandbox folder). */
import { spawn, spawnSync, type SpawnOptions } from 'node:child_process';
import { existsSync, lstatSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';

export const PG_ROOT_ENV = 'ECHO_PG_ROOT';
/** Where startPg makes its folders: the runner's private root when one is set, else the system temp folder. */
export const pgRoot = () => process.env[PG_ROOT_ENV] || tmpdir();

const pause = (ms: number) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
/** A process's start time, so a pid the system has since given to another process is not taken for the original. */
const startedAt = (pid: number) => spawnSync('ps', ['-o', 'lstart=', '-p', String(pid)], { encoding: 'utf8' }).stdout?.trim() ?? '';
/** The same process that was recorded: alive, and started when it was recorded as starting. */
const same = (p: { pid: number; started: string }) => alive(p.pid) && startedAt(p.pid) === p.started;
/** A root is believed only when it is ours: a real folder, owned by this user, closed to everyone else, as mkdtemp makes
 *  them. The temp folder of a shared machine also holds what other people put there, and a root's records say which
 *  files to write, folders to delete and processes to stop (scan candidates 17, 18 and 44; ssh judges ~/.ssh the same way). */
export const ours = (dir: string): boolean => { try { const s = lstatSync(dir); return s.isDirectory() && s.uid === process.getuid!() && (s.mode & 0o077) === 0; } catch { return false; } };
/** Written whole or not at all, so a kill mid-write never leaves half a record. */
const writeWhole = (path: string, text: string) => { writeFileSync(`${path}.tmp`, text); renameSync(`${path}.tmp`, path); };
const readJson = <T>(path: string): T | null => { try { return JSON.parse(readFileSync(path, 'utf8')) as T; } catch { return null; } };
/** The records a root keeps for the sweep; reap leaves them, only the end of the run or the sweep removes them. */
const OWNER = 'owner.json', JOURNAL = 'current.json', KIDS = 'children.json';
const RECORDS = new Set([OWNER, JOURNAL, KIDS, `${OWNER}.tmp`, `${JOURNAL}.tmp`, `${KIDS}.tmp`]);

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
export function newRoot(prefix = 'er-', dir = tmpdir()): string {
  const root = mkdtempSync(join(dir, prefix));
  writeWhole(join(root, OWNER), JSON.stringify({ pid: process.pid, started: startedAt(process.pid) }));
  const outer = process.env[PG_ROOT_ENV];
  if (outer && existsSync(outer)) writeFileSync(join(outer, `${basename(root)}.root`), root);
  return root;
}

/** Stops a whole process group and returns once it is gone: SIGTERM, two seconds, then SIGKILL. */
/** A process that has ended but whose parent has not collected it yet (state Z) is over, though Linux still lets it be
 *  signalled. When `ps` gives no answer the group counts as running. */
const groupAlive = (pid: number) => {
  const all = spawnSync('ps', ['-A', '-o', 'pgid=,stat='], { encoding: 'utf8' }).stdout;
  return !all || all.split('\n').some((l) => { const [group, state] = l.trim().split(/\s+/); return Number(group) === pid && !state!.startsWith('Z'); });
};
function stopGroup(pid: number): void {
  for (const [signal, waits] of [['SIGTERM', 40], ['SIGKILL', 100]] as const) {
    try { process.kill(-pid, signal); } catch { return; } // no such group: it is over
    for (let i = 0; i < waits && groupAlive(pid); i++) pause(50);
  }
}
/** Stops the children a runner recorded in `root`, with all they started. A number now held by another process is left
 *  alone; one whose leader has ended may still have its group. */
const stopKids = (root: string) => { for (const k of readJson<{ pid: number; started: string }[]>(join(root, KIDS)) ?? []) if (!alive(k.pid) || same(k)) stopGroup(k.pid); };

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
        // A link leads only to the root it is named after, beside this one, and only when that is ours.
        if (`${basename(inner)}.root` !== e.name || dirname(inner) !== dirname(root) || !ours(inner)) continue;
        stopKids(inner); // what still writes there would put files back while they are deleted
        const r = reap(inner, seen);
        stopped += r.stopped;
        rmSync(inner, { recursive: true, force: true });
      }
    }
  };
  stopAll(root);
  for (const e of readdirSync(root)) { if (RECORDS.has(e) || /^sweeper-\d+\.json$/.test(e)) continue; rmSync(join(root, e), { recursive: true, force: true }); removed++; }
  return { stopped, removed };
}

/** Children started through `run`, each in its own process group so the whole tree can be stopped at once. */
const children = new Set<number>();
const childStarts = new Map<number, string>();
/** The root of the guarded runner in this process, where the child list is kept for the sweep. */
let guarded: string | null = null;
const recordChildren = () => { if (guarded && existsSync(guarded)) writeWhole(join(guarded, KIDS), JSON.stringify([...children].map((pid) => ({ pid, started: childStarts.get(pid) ?? '' })))); };
/** Runs a command without blocking the event loop, so a signal to the runner is handled at once rather than after
 *  the child finishes. Resolves with the exit status (null when killed), the captured output when asked, and whether it
 *  was stopped at `limitMs`. It is over when the command itself ends, not when its pipes close: a process it left behind
 *  may hold those for ever (review of slice 7, S7-L2). */
export function run(cmd: string, args: string[], { limitMs, ...opts }: SpawnOptions & { capture?: boolean; limitMs?: number } = {}): Promise<{ status: number | null; out: string; late: boolean }> {
  return new Promise((resolve) => {
    const c = spawn(cmd, args, { ...opts, detached: true, stdio: opts.capture ? ['ignore', 'pipe', 'pipe'] : 'ignore' });
    let out = '', late = false;
    const limit = limitMs === undefined ? undefined : setTimeout(() => { late = true; if (c.pid) stopGroup(c.pid); }, limitMs);
    c.stdout?.on('data', (d) => { out += d; });
    c.stderr?.on('data', (d) => { out += d; });
    if (c.pid) { children.add(c.pid); childStarts.set(c.pid, startedAt(c.pid)); recordChildren(); }
    const done = () => { clearTimeout(limit); if (c.pid) { children.delete(c.pid); childStarts.delete(c.pid); recordChildren(); } };
    // A test run that stops early leaves processes behind (an initdb half way): they go before anything is cleaned up.
    c.on('exit', () => {
      if (c.pid) stopGroup(c.pid);
      setTimeout(() => { c.stdout?.destroy(); c.stderr?.destroy(); }, 2000).unref(); // held by one that left the group
    });
    c.on('close', (status) => { done(); resolve({ status, out, late }); });
    c.on('error', () => { done(); resolve({ status: null, out, late }); });
  });
}
/** Stops every child group still running: SIGTERM first, then SIGKILL for any that do not go. */
export function killChildren(): number {
  const n = children.size;
  for (const pid of children) { try { process.kill(-pid, 'SIGTERM'); } catch { /* already gone */ } }
  for (let i = 0; i < 40 && [...children].some(alive); i++) pause(50);
  for (const pid of children) { try { process.kill(-pid, 'SIGKILL'); } catch { /* already gone */ } }
  children.clear();
  childStarts.clear();
  recordChildren();
  return n;
}

interface Journal { file: string; original: string; mutant: string }
/** Writes a mutant into `file`, journalling the original first in `root`, so even a hard kill can be undone. */
export function writeMutant(root: string, file: string, original: string, mutant: string): void {
  writeWhole(join(root, JOURNAL), JSON.stringify({ file: resolve(file), original, mutant } satisfies Journal));
  writeFileSync(file, mutant);
}
/** Puts the journalled file back. Only a file that still holds the mutant is rewritten: one that holds anything
 *  else was edited after the mutant was written, and is left for a person ('edited'), with the journal kept. */
export function restoreMutant(root: string): 'none' | 'restored' | 'clean' | 'edited' {
  const j = readJson<Journal>(join(root, JOURNAL));
  if (!j) return 'none';
  const now = existsSync(j.file) ? readFileSync(j.file, 'utf8') : null;
  let result: 'restored' | 'clean' | 'edited';
  if (now === j.mutant) { writeFileSync(j.file, j.original); result = 'restored'; }
  else result = now === j.original ? 'clean' : 'edited';
  if (result !== 'edited') rmSync(join(root, JOURNAL), { force: true });
  return result;
}

/** Tests one mutant: journals and writes it, runs `check`, and always puts the file back. The mutation runner and the
 *  fixture of `reaper.test.ts` both go through this, so the kill tests exercise the runner's own path. A file edited
 *  during the check is not overwritten: the run stops and the journal keeps the original. */
export async function tryMutant<T>(root: string, file: string, original: string, mutant: string, check: () => Promise<T>): Promise<T> {
  try {
    writeMutant(root, file, original, mutant);
    return await check();
  } finally {
    if (restoreMutant(root) === 'edited') throw new Error(`${file} was edited during the run; its original is journalled in ${root}`);
  }
}

let myStart: string | undefined;
/** Takes a leftover root for this process to sweep, and returns its claim; null when another has it. Two runners that start
 *  together would otherwise delete under each other's feet (recheck of slice 7, nit 4). A claim whose sweeper died is never
 *  deleted: the next number is taken instead, and the system lets only one process create each file. */
export function claim(root: string): string | null {
  const me = JSON.stringify({ pid: process.pid, started: (myStart ??= startedAt(process.pid)) });
  for (let n = 0; ; n++) {
    const file = join(root, `sweeper-${n}.json`);
    try { writeFileSync(file, me, { flag: 'wx' }); return file; } catch { /* taken, or the root is gone */ }
    const by = readJson<{ pid: number; started: string }>(file);
    if (!by || same(by)) return null;
  }
}
/** Repairs what runners that were killed outright left behind: for every root in `dir` whose owner is gone, stops the
 *  children it recorded (only if still the same processes), restores its mutant, stops its servers and removes it.
 *  A root whose file was edited since is kept, with its journal, and named in `kept`. Live runners, and roots a live
 *  runner links to, are never touched. */
export function sweepStale(dir = tmpdir()): { swept: string[]; restored: string[]; kept: string[] } {
  const out = { swept: [] as string[], restored: [] as string[], kept: [] as string[] };
  const roots = readdirSync(dir).filter((e) => e.startsWith('er-')).map((e) => join(dir, e)).filter(ours);
  const ownerOf = (root: string) => readJson<{ pid: number; started: string }>(join(root, OWNER));
  // A root that a live runner links to (a nested runner) is that runner's to reap, so it is left alone.
  const linked = new Set(roots.filter((r) => { const o = ownerOf(r); return o && same(o); })
    .flatMap((r) => { try { return readdirSync(r).filter((x) => x.endsWith('.root')).map((x) => readFileSync(join(r, x), 'utf8')); } catch { return []; } }));
  for (const root of roots) {
    const owner = ownerOf(root);
    if (!owner || same(owner) || linked.has(root)) continue;
    const mine = claim(root);
    if (!mine) continue;
    stopKids(root);
    const journal = readJson<Journal>(join(root, JOURNAL));
    const r = restoreMutant(root);
    if (r === 'restored') out.restored.push(journal!.file);
    reap(root);
    if (r === 'edited') { rmSync(mine, { force: true }); out.kept.push(root); continue; }
    // Out of the sweep's sight in one step: a root half deleted has lost its claims, so another sweeper would take it.
    const gone = join(dir, `gone-${basename(root)}`);
    renameSync(root, gone);
    rmSync(gone, { recursive: true, force: true });
    out.swept.push(root);
  }
  if (out.restored.length || out.kept.length) {
    console.error(`swept ${out.swept.length} root(s) of killed runners; restored ${out.restored.join(', ') || 'no file'}${out.kept.length ? `; edited since, left with their journal: ${out.kept.join(', ')}` : ''}`);
  }
  return out;
}

const SIGNALS = { SIGINT: 2, SIGTERM: 15, SIGHUP: 1 } as const;

/** Sweeps the roots of runners that were killed outright, then makes a private root, points children at it, and on
 *  every exit path stops the children, restores the mutant, runs `cleanup`, then reaps and removes the root (kept only
 *  when its file was edited since the mutant was written). A signal ends the process with 128 + n after cleanup. */
export function guardRoot(cleanup: () => void = () => undefined): string {
  sweepStale();
  const root = newRoot();
  process.env[PG_ROOT_ENV] = root;
  guarded = root;
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    try { killChildren(); restoreMutant(root); cleanup(); } finally { reap(root); if (readJson(join(root, JOURNAL)) === null) rmSync(root, { recursive: true, force: true }); }
  };
  process.once('exit', finish);
  // A thrown error already ends through 'exit'; a signal does not, so it is turned into an exit.
  for (const [s, n] of Object.entries(SIGNALS)) process.once(s, () => process.exit(128 + n));
  return root;
}
