// The mutation runner leaves no test Postgres server, child process or temp folder behind, however it ends
// (Wave 5A, first backlog item: 29 servers and 1,372 folders were left after one local run).
// Each case cleans up after itself even when the cleanup code under test is broken (the mutation runner breaks it on
// purpose), so a mutated run cannot leak either.
import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { newRoot, ours, reap, run, stopServer, sweepStale } from './reaper.ts';

const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const gone = async (pid: number) => { for (let i = 0; i < 200 && alive(pid); i++) await new Promise((r) => setTimeout(r, 25)); return !alive(pid); };
const kill = (pid?: number) => { if (pid && alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { /* gone */ } };
/** Starts a node script and resolves with its first JSON line, plus a promise of how it ends. */
function start(args: string[], env: NodeJS.ProcessEnv = {}) {
  const c = spawn('node', ['--import', new URL('./fixtures/with-parent.ts', import.meta.url).href, ...args], { env: { ...process.env, ECHO_PARENT_PID: String(process.pid), ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  const ended = new Promise<{ code: number | null }>((r) => c.on('close', (code) => r({ code })));
  const ready = new Promise<Record<string, number | string>>((resolve, reject) => {
    c.stdout.on('data', (d) => { out += d; const l = out.split('\n').find((x) => x.startsWith('{')); if (l) resolve(JSON.parse(l)); });
    void ended.then(() => reject(new Error(`ended before reporting: ${out}`)));
  });
  return { c, ready, ended };
}

/** A private temp folder for a runner a test starts. Each runner sweeps its temp folder first: in the machine's own one, a
 *  broken sweep would stop the mutation runner that is judging it and put the file back, and every test would then pass
 *  on the unbroken code (CI run 50602266178). It is short, because a Postgres socket path must fit in about 103 bytes. */
const privateTemp = () => mkdtempSync('/tmp/ert-');

describe('test Postgres cleanup', () => {
  it('reap stops a server whose owning process was killed, and removes its folder', async () => {
    const root = newRoot();
    let seen: { dir: string; pid: number } | undefined, s: ReturnType<typeof start> | undefined;
    try {
      const script = `import { startPg } from ${JSON.stringify(new URL('./pg.ts', import.meta.url).pathname)}; import { readFileSync } from 'node:fs';
        const db = startPg(); console.log(JSON.stringify({ dir: db.dir, pid: Number(readFileSync(db.dir + '/d/postmaster.pid', 'utf8').split('\\n')[0]) })); setInterval(() => {}, 1000);`;
      s = start(['--input-type=module', '-e', script], { ECHO_PG_ROOT: root });
      seen = await s.ready as { dir: string; pid: number };
      expect(seen.dir.startsWith(root)).toBe(true);
      s.c.kill('SIGKILL'); // no exit handler runs: this is the leak
      await s.ended;
      expect(alive(seen.pid)).toBe(true);
      expect(reap(root)).toEqual({ stopped: 1, removed: 1 });
      expect(await gone(seen.pid)).toBe(true);
      expect(existsSync(seen.dir)).toBe(false);
    } finally {
      s?.c.kill('SIGKILL');
      if (seen) { stopServer(join(seen.dir, 'd')); rmSync(seen.dir, { recursive: true, force: true }); }
      reap(root); rmSync(root, { recursive: true, force: true });
    }
  }, 60_000);

  // CI run 50521898493: an initdb left by a test run that stopped early was still writing while its folder was deleted.
  it('a command is over only when all it started is over: what it left running is stopped, even if it ignores SIGTERM', async () => {
    const root = newRoot(), file = join(root, 'pid');
    let pid = 0;
    try {
      const left = "process.on('SIGTERM', () => {}); require('fs').writeFileSync(process.env.PID_FILE, String(process.pid)); setInterval(() => {}, 1000)";
      const { status } = await run('sh', ['-c', 'node -e "$LEFT" & while [ ! -s "$PID_FILE" ]; do sleep 0.05; done; exit 3'], { env: { ...process.env, LEFT: left, PID_FILE: file } });
      pid = Number(readFileSync(file, 'utf8'));
      expect([status, alive(pid)]).toEqual([3, false]);
    } finally { kill(pid); rmSync(root, { recursive: true, force: true }); }
  }, 30_000);
  it('a command is over when it ends, though a process it left holds its output open; and it is stopped at its limit (S7-L2, S7-L9)', async () => {
    const began = performance.now();
    expect(await run('sh', ['-c', 'sleep 40 & echo done'], { capture: true })).toEqual({ status: 0, out: 'done\n', late: false });
    expect(await run('sleep', ['40'], { limitMs: 200 })).toEqual({ status: null, out: '', late: true });
    expect(performance.now() - began).toBeLessThan(20_000);
  }, 60_000);
  it('reap stops the children an inner runner left before it deletes their folder, and no process that only has a child\'s old number', async () => {
    const outer = newRoot(), inner = newRoot(), other = spawn('sleep', ['30'], { detached: true });
    const c = spawn('sh', ['-c', 'while :; do mkdir -p "$INNER/echopg-x/d"; date > "$INNER/echopg-x/d/f$(date +%s)$$"; rm -f "$INNER/echopg-x/d/"*; date > "$INNER/echopg-x/d/f"; done'], { detached: true, stdio: 'ignore', env: { ...process.env, INNER: inner } });
    try {
      const started = spawnSync('ps', ['-o', 'lstart=', '-p', String(c.pid)], { encoding: 'utf8' }).stdout.trim();
      writeFileSync(join(inner, 'children.json'), JSON.stringify([{ pid: c.pid, started }, { pid: other.pid, started: 'another time' }]));
      writeFileSync(join(outer, `${inner.split('/').at(-1)}.root`), inner);
      await new Promise((r) => setTimeout(r, 200));
      reap(outer);
      expect([await gone(c.pid!), alive(other.pid!), existsSync(inner)]).toEqual([true, true, false]);
    } finally { kill(c.pid); kill(other.pid); for (const r of [inner, outer]) rmSync(r, { recursive: true, force: true }); }
  }, 30_000);
  it('a helper ends when the process that started it is gone, even one gone before the helper could look (R-L5)', async () => {
    const helper = new URL('./fixtures/with-parent.ts', import.meta.url).href, idle = 'setInterval(() => {}, 1000)';
    const asked = (end: string) => Number(spawnSync('sh', ['-c', `ECHO_PARENT_PID=$$ node --import "$HELPER" -e "${idle}" >/dev/null 2>&1 & echo $!; ${end}`], { encoding: 'utf8', env: { ...process.env, HELPER: helper } }).stdout);
    const pids = [asked('exit 0'), asked('sleep 1')]; // the parent is gone at once; the parent is gone a little later
    const mine = spawn('node', ['--import', helper, '-e', idle], { stdio: 'ignore', env: { ...process.env, ECHO_PARENT_PID: String(process.pid) } });
    try {
      expect(await Promise.all(pids.map(gone))).toEqual([true, true]);
      expect(alive(mine.pid!)).toBe(true); // while its parent lives, so does it
    } finally { [...pids, mine.pid].forEach((p) => { kill(p); }); }
  }, 30_000);
  it('reap never signals a process that does not serve the named data folder', () => {
    const root = newRoot();
    const other = spawn('sleep', ['30']);
    try {
      mkdirSync(join(root, 'echopg-x', 'd'), { recursive: true });
      writeFileSync(join(root, 'echopg-x', 'd', 'postmaster.pid'), `${other.pid}\n`);
      expect(reap(root)).toEqual({ stopped: 0, removed: 1 });
      expect(alive(other.pid!)).toBe(true);
    } finally { other.kill('SIGKILL'); rmSync(root, { recursive: true, force: true }); }
  });

  const cases: [string, NodeJS.Signals | null, number][] = [['exit', null, 0], ['throw', null, 1], ['SIGINT', 'SIGINT', 130], ['SIGTERM', 'SIGTERM', 143], ['SIGHUP', 'SIGHUP', 129]];
  for (const [mode, signal, code] of cases) {
    it(`a guarded runner that ends by ${mode} restores the file and leaves no server, child or folder`, async () => {
      const base = privateTemp(), outer = newRoot('er-', base);
      const file = join(outer, 'mutated.txt');
      let ids: { root: string; pid: number; childPid: number; dir: string } | undefined;
      const s = start([new URL('./fixtures/guarded.ts', import.meta.url).pathname, mode, file], { ECHO_PG_ROOT: outer, TMPDIR: base });
      try {
        ids = await s.ready as typeof ids & object;
        expect(existsSync(join(outer, `${ids.root.split('/').at(-1)}.root`))).toBe(true);
        expect(alive(ids.pid) && alive(ids.childPid)).toBe(true);
        if (signal) s.c.kill(signal);
        expect((await s.ended).code).toBe(code);
        expect(readFileSync(file, 'utf8')).toBe('original');
        expect(await gone(ids.pid)).toBe(true);
        expect(await gone(ids.childPid)).toBe(true);
        expect(existsSync(ids.root)).toBe(false);
      } finally {
        s.c.kill('SIGKILL'); kill(ids?.childPid);
        if (ids) { stopServer(join(ids.dir, 'd')); rmSync(ids.dir, { recursive: true, force: true }); }
        reap(outer); rmSync(base, { recursive: true, force: true });
      }
    }, 60_000);
  }
});

describe('nested runners', () => {
  it('an outer reap stops the server of an inner runner that was killed outright', async () => {
    const base = privateTemp(), outer = newRoot('er-', base);
    const file = join(outer, 'mutated.txt');
    let ids: { root: string; pid: number; childPid: number; dir: string } | undefined;
    const s = start([new URL('./fixtures/guarded.ts', import.meta.url).pathname, 'wait', file], { ECHO_PG_ROOT: outer, TMPDIR: base });
    try {
      ids = await s.ready as typeof ids & object;
      s.c.kill('SIGKILL'); // the inner runner gets no chance to clean up
      await s.ended;
      // A sweep leaves it to the live outer runner that links to it.
      expect(sweepStale(base)).toEqual({ swept: [], restored: [], kept: [] });
      expect(alive(ids.pid) && existsSync(ids.root)).toBe(true);
      expect(reap(outer).stopped).toBe(1);
      expect(await gone(ids.pid)).toBe(true);
      expect(existsSync(ids.root)).toBe(false);
    } finally {
      s.c.kill('SIGKILL'); kill(ids?.childPid);
      if (ids) { stopServer(join(ids.dir, 'd')); rmSync(ids.dir, { recursive: true, force: true }); }
      reap(outer); rmSync(base, { recursive: true, force: true });
    }
  }, 60_000);
});

/* A hard kill (SIGKILL, the OOM killer, a power cut) runs no handler (review of Wave 5A slices 1 to 3, M4). Each case
   runs its runners in a private temp folder (TMPDIR), so a sweep started by another suite on this machine never sees
   them. */
describe('a runner killed outright', () => {
  const GUARDED = new URL('./fixtures/guarded.ts', import.meta.url).pathname;
  /** A guarded runner in its own temp folder, not linked to any outer root, so only a sweep can clean up after it. */
  const lone = (base: string, mode: string, file: string) => start([GUARDED, mode, file], { TMPDIR: base, ECHO_PG_ROOT: '' });
  const setUp = () => { const base = privateTemp(); return { base, file: join(base, 'mutated.txt') }; };
  const tearDown = (base: string, ids?: { pid: number; childPid: number; dir: string }) => {
    kill(ids?.childPid);
    if (ids) { stopServer(join(ids.dir, 'd')); rmSync(ids.dir, { recursive: true, force: true }); }
    rmSync(base, { recursive: true, force: true });
  };

  it('leaves the mutant, its server and its child behind; the next runner to start restores and removes them all', async () => {
    const { base, file } = setUp();
    let ids: { root: string; pid: number; childPid: number; dir: string } | undefined;
    const s = lone(base, 'wait', file);
    try {
      ids = await s.ready as typeof ids & object;
      s.c.kill('SIGKILL');
      await s.ended;
      // The leak, as it was before the sweep existed.
      expect(readFileSync(file, 'utf8')).toBe('mutated');
      expect(alive(ids.pid) && alive(ids.childPid)).toBe(true);
      // The next runner on this machine starts: its sweep repairs everything the killed one left.
      const next = lone(base, 'exit', join(base, 'next.txt'));
      const n = await next.ready as { root: string };
      expect((await next.ended).code).toBe(0);
      expect(readFileSync(file, 'utf8')).toBe('original');
      expect(await gone(ids.pid)).toBe(true);
      expect(await gone(ids.childPid)).toBe(true);
      expect(existsSync(ids.root)).toBe(false);
      expect(existsSync(n.root)).toBe(false);
    } finally { s.c.kill('SIGKILL'); tearDown(base, ids); }
  }, 60_000);

  it('never overwrites a file that was edited after the kill: it is left with its journal for a person', async () => {
    const { base, file } = setUp();
    let ids: { root: string; pid: number; childPid: number; dir: string } | undefined;
    const s = lone(base, 'wait', file);
    try {
      ids = await s.ready as typeof ids & object;
      s.c.kill('SIGKILL');
      await s.ended;
      writeFileSync(file, 'edited by a person');
      const r = sweepStale(base);
      expect(readFileSync(file, 'utf8')).toBe('edited by a person');
      expect(r.kept).toEqual([ids.root]);
      expect(JSON.parse(readFileSync(join(ids.root, 'current.json'), 'utf8'))).toMatchObject({ original: 'original', mutant: 'mutated' });
      expect(await gone(ids.pid)).toBe(true); // its server is still stopped
    } finally { s.c.kill('SIGKILL'); tearDown(base, ids); }
  }, 60_000);

  it('never touches a runner that is still alive', async () => {
    const { base, file } = setUp();
    let ids: { root: string; pid: number; childPid: number; dir: string } | undefined;
    const s = lone(base, 'wait', file);
    try {
      ids = await s.ready as typeof ids & object;
      expect(sweepStale(base)).toEqual({ swept: [], restored: [], kept: [] });
      expect(readFileSync(file, 'utf8')).toBe('mutated');
      expect(alive(ids.pid) && alive(ids.childPid)).toBe(true);
      expect(existsSync(ids.root)).toBe(true);
      s.c.kill('SIGTERM');
      expect((await s.ended).code).toBe(143);
      expect(readFileSync(file, 'utf8')).toBe('original');
    } finally { s.c.kill('SIGKILL'); tearDown(base, ids); }
  }, 60_000);

  it('after each mutant the file is back before the runner goes on (the runner\'s own tryMutant)', async () => {
    const { base, file } = setUp();
    const s = lone(base, 'next', file);
    try {
      const r = await s.ready as { root: string; after: string };
      expect(r.after).toBe('original');
      expect((await s.ended).code).toBe(0);
      expect(existsSync(r.root)).toBe(false);
    } finally { s.c.kill('SIGKILL'); tearDown(base); }
  }, 60_000);

  it('a file a person edits during a run is never overwritten: the run stops and keeps the original in its journal', async () => {
    const { base, file } = setUp();
    const s = lone(base, 'edit', file);
    try {
      const r = await s.ready as { root: string };
      expect((await s.ended).code).toBe(1);
      expect(readFileSync(file, 'utf8')).toBe('edited by a person');
      expect(JSON.parse(readFileSync(join(r.root, 'current.json'), 'utf8'))).toMatchObject({ original: 'original' });
    } finally { s.c.kill('SIGKILL'); tearDown(base); }
  }, 60_000);

  it('takes a recycled pid for a dead owner: the owner is the same process only if it also started at the same time', () => {
    const { base } = setUp();
    try {
      const root = mkdtempSync(join(base, 'er-'));
      const file = join(base, 'f.txt');
      writeFileSync(file, 'mutant');
      writeFileSync(join(root, 'owner.json'), JSON.stringify({ pid: process.pid, started: 'Thu Jan  1 00:00:00 1970' }));
      writeFileSync(join(root, 'current.json'), JSON.stringify({ file, original: 'original', mutant: 'mutant' }));
      expect(sweepStale(base)).toEqual({ swept: [root], restored: [file], kept: [] });
      expect(readFileSync(file, 'utf8')).toBe('original');
    } finally { rmSync(base, { recursive: true, force: true }); }
  });
});

describe('two sweeps at once (recheck of slice 7, nit 4)', () => {
  it('a root another live runner is sweeping is left to it; one whose sweeper is gone too is taken over', () => {
    const base = mkdtempSync(join(tmpdir(), 'er-base-')), root = mkdtempSync(join(base, 'er-')), claim = join(root, 'sweeper-0.json');
    const started = spawnSync('ps', ['-o', 'lstart=', '-p', String(process.pid)], { encoding: 'utf8' }).stdout.trim();
    try {
      writeFileSync(join(root, 'owner.json'), JSON.stringify({ pid: 999_999, started: 'x' })); mkdirSync(join(root, 'echopg-x'));
      writeFileSync(claim, JSON.stringify({ pid: process.pid, started }));
      expect([sweepStale(base).swept, existsSync(join(root, 'echopg-x'))]).toEqual([[], true]);
      writeFileSync(claim, JSON.stringify({ pid: 999_999, started: 'x' }));
      expect([sweepStale(base).swept, existsSync(root)]).toEqual([[root], false]);
    } finally { rmSync(base, { recursive: true, force: true }); }
  });
  it('a swept root is out of sight before its deletion starts: one that stops half way leaves nothing to take', () => {
    const base = mkdtempSync(join(tmpdir(), 'er-base-')), root = mkdtempSync(join(base, 'er-')), stuck = join(root, 'sweeper-99.json');
    try {
      writeFileSync(join(root, 'owner.json'), JSON.stringify({ pid: 999_999, started: 'x' }));
      mkdirSync(stuck); writeFileSync(join(stuck, 'x'), ''); chmodSync(stuck, 0o500); // its file cannot be deleted
      expect(() => sweepStale(base)).toThrow();
      expect(readdirSync(base).filter((e) => e.startsWith('er-'))).toEqual([]);
    } finally { for (const d of [root, join(base, `gone-${basename(root)}`)]) if (existsSync(d)) chmodSync(join(d, 'sweeper-99.json'), 0o700); rmSync(base, { recursive: true, force: true }); }
  });
  it('runners that all find a dead sweeper take its root over once', async () => {
    const base = mkdtempSync(join(tmpdir(), 'er-base-')), roots = Array.from({ length: 30 }, () => mkdtempSync(join(base, 'er-')));
    const script = `const { claim } = await import(process.env.REAPER); while (Date.now() < Number(process.env.AT)); console.log(JSON.stringify({ got: JSON.parse(process.env.ROOTS).filter((r) => claim(r)) })); setTimeout(() => {}, 4000);`; // all stay alive until the last has answered
    try {
      for (const r of roots) writeFileSync(join(r, 'sweeper-0.json'), JSON.stringify({ pid: 999_999, started: 'x' }));
      const at = String(Date.now() + 1500), all = Array.from({ length: 4 }, () => start(['--input-type=module', '-e', script], { AT: at, REAPER: new URL('./reaper.ts', import.meta.url).href, ROOTS: JSON.stringify(roots) }));
      const got = (await Promise.all(all.map((s) => s.ready))).flatMap((r) => r.got as unknown as string[]);
      expect(got.sort()).toEqual(roots.sort());
      expect(roots.filter((r) => !readFileSync(join(r, 'sweeper-0.json'), 'utf8').includes('999999'))).toEqual([]); // a dead sweeper's claim is passed over, never deleted
    } finally { rmSync(base, { recursive: true, force: true }); }
  }, 30_000);
  it('runners that start together sweep each leftover root once, and none of them fails', async () => {
    const base = mkdtempSync(join(tmpdir(), 'er-base-')), roots = Array.from({ length: 150 }, () => mkdtempSync(join(base, 'er-')));
    const script = `const { sweepStale } = await import(process.env.REAPER); while (Date.now() < Number(process.env.AT)); console.log(JSON.stringify(sweepStale(process.env.BASE)));`;
    try {
      for (const r of roots) { writeFileSync(join(r, 'owner.json'), JSON.stringify({ pid: 999_999, started: 'x' })); for (let i = 0; i < 3; i++) mkdirSync(join(r, `echopg-${i}`, 'd'), { recursive: true }); }
      const at = String(Date.now() + 1500), all = Array.from({ length: 4 }, () => start(['--input-type=module', '-e', script], { AT: at, REAPER: new URL('./reaper.ts', import.meta.url).href, BASE: base }));
      const swept = (await Promise.all(all.map((s) => s.ready))).flatMap((r) => r.swept as unknown as string[]);
      expect(swept.sort()).toEqual(roots.sort());
    } finally { rmSync(base, { recursive: true, force: true }); }
  }, 30_000);
});

describe('roots that are not ours (Claude Security candidates 17, 18 and 44)', () => {
  const planted = (mode: number) => {
    const base = mkdtempSync(join(tmpdir(), 'er-base-')), root = join(base, 'er-zz'), mine = join(base, 'mine'), file = join(base, 'config.ts');
    mkdirSync(root); mkdirSync(mine); writeFileSync(join(mine, 'work.txt'), 'uncommitted'); writeFileSync(file, 'now');
    const victim = spawn('sleep', ['60'], { detached: true, stdio: 'ignore' });
    writeFileSync(join(root, 'owner.json'), JSON.stringify({ pid: 999_999, started: 'x' }));
    writeFileSync(join(root, 'a.root'), mine);
    writeFileSync(join(root, 'current.json'), JSON.stringify({ file, original: 'planted', mutant: 'now' }));
    writeFileSync(join(root, 'children.json'), JSON.stringify([{ pid: victim.pid, started: spawnSync('ps', ['-o', 'lstart=', '-p', String(victim.pid)], { encoding: 'utf8' }).stdout.trim() }]));
    chmodSync(root, mode);
    return { base, root, mine, file, victim };
  };
  it('a root others can open is left alone: nothing it names is deleted, rewritten or stopped', async () => {
    const p = planted(0o777);
    try {
      expect(sweepStale(p.base)).toEqual({ swept: [], restored: [], kept: [] });
      await new Promise((r) => setTimeout(r, 100));
      expect([existsSync(join(p.mine, 'work.txt')), readFileSync(p.file, 'utf8'), p.victim.exitCode, p.victim.signalCode]).toEqual([true, 'now', null, null]);
    } finally { p.victim.kill('SIGKILL'); rmSync(p.base, { recursive: true, force: true }); }
  });
  it('even in our own root, a link leads only to the root it is named after', () => {
    const p = planted(0o700);
    try {
      expect(sweepStale(p.base).swept).toEqual([p.root]);
      expect(readFileSync(join(p.mine, 'work.txt'), 'utf8')).toBe('uncommitted');
    } finally { p.victim.kill('SIGKILL'); rmSync(p.base, { recursive: true, force: true }); }
  });
  it('a link in place of a root, and a file, are not roots', () => {
    const base = mkdtempSync(join(tmpdir(), 'er-base-'));
    try {
      mkdirSync(join(base, 'real'), { mode: 0o700 }); symlinkSync(join(base, 'real'), join(base, 'er-link')); writeFileSync(join(base, 'er-file'), '', { mode: 0o600 });
      expect([ours(join(base, 'real')), ours(join(base, 'er-link')), ours(join(base, 'er-file')), ours(join(base, 'none'))]).toEqual([true, false, false, false]);
    } finally { rmSync(base, { recursive: true, force: true }); }
  });
});
