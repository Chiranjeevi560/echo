// The mutation runner leaves no test Postgres server, child process or temp folder behind, however it ends
// (Wave 5A, first backlog item: 29 servers and 1,372 folders were left after one local run).
// Each case cleans up after itself even when the cleanup code under test is broken (the mutation runner breaks it on
// purpose), so a mutated run cannot leak either.
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { newRoot, reap, stopServer } from './reaper.ts';

const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const gone = async (pid: number) => { for (let i = 0; i < 200 && alive(pid); i++) await new Promise((r) => setTimeout(r, 25)); return !alive(pid); };
const kill = (pid?: number) => { if (pid && alive(pid)) try { process.kill(pid, 'SIGKILL'); } catch { /* gone */ } };
/** Starts a node script and resolves with its first JSON line, plus a promise of how it ends. */
function start(args: string[], env: NodeJS.ProcessEnv = {}) {
  const c = spawn('node', args, { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  const ended = new Promise<{ code: number | null }>((r) => c.on('close', (code) => r({ code })));
  const ready = new Promise<Record<string, number | string>>((resolve, reject) => {
    c.stdout.on('data', (d) => { out += d; const l = out.split('\n').find((x) => x.startsWith('{')); if (l) resolve(JSON.parse(l)); });
    void ended.then(() => reject(new Error(`ended before reporting: ${out}`)));
  });
  return { c, ready, ended };
}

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
      const outer = newRoot();
      const file = join(outer, 'mutated.txt');
      let ids: { root: string; pid: number; childPid: number; dir: string } | undefined;
      const s = start([new URL('./fixtures/guarded.ts', import.meta.url).pathname, mode, file], { ECHO_PG_ROOT: outer });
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
        reap(outer); rmSync(outer, { recursive: true, force: true });
      }
    }, 60_000);
  }
});

describe('nested runners', () => {
  it('an outer reap stops the server of an inner runner that was killed outright', async () => {
    const outer = newRoot();
    const file = join(outer, 'mutated.txt');
    let ids: { root: string; pid: number; childPid: number; dir: string } | undefined;
    const s = start([new URL('./fixtures/guarded.ts', import.meta.url).pathname, 'wait', file], { ECHO_PG_ROOT: outer });
    try {
      ids = await s.ready as typeof ids & object;
      s.c.kill('SIGKILL'); // the inner runner gets no chance to clean up
      await s.ended;
      expect(alive(ids.pid)).toBe(true);
      expect(reap(outer).stopped).toBe(1);
      expect(await gone(ids.pid)).toBe(true);
      expect(existsSync(ids.root)).toBe(false);
    } finally {
      s.c.kill('SIGKILL'); kill(ids?.childPid);
      if (ids) { stopServer(join(ids.dir, 'd')); rmSync(ids.dir, { recursive: true, force: true }); }
      reap(outer); rmSync(outer, { recursive: true, force: true });
    }
  }, 60_000);
});

describe('the mutation runner is wired to the reaper', () => {
  it('starts every child through the guarded runner and reaps after each one', () => {
    const src = readFileSync(new URL('./mutate.ts', import.meta.url), 'utf8');
    expect(src).not.toMatch(/\b(spawnSync|execSync|execFileSync|spawn)\(/);
    expect(src).toMatch(/const ROOT = guardRoot\(\(\) => \{ if \(current\) writeFileSync\(current\.f, current\.src\)/);
    expect(src).toContain('try { return await sh(cmd, args, opts); } finally { reap(ROOT); }');
    expect(src).toContain('current = { f, src };\n    writeFileSync(f, src.replace(from, () => to));');
  });
});
