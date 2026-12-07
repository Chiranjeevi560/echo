/* The industrial guards (ADR 0031): each rule refuses what it should and lets the rest through, the Claude Code hook
   blocks with exit 2, and the git hooks, run for real in a scratch repository, refuse then accept. gitleaks, gh and npm
   are stand-ins here (scripts that record their arguments and answer as told); the real gitleaks is proven red then
   green by scripts/guards/prove-precommit.sh in the CI secret-scan job. */
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { STEPS } from '../check-steps.ts';
import { commands, HOOKS_PATH, refusal, secretFiles, type Ctx } from '../guards/guards.ts';

const ctx = (o: Partial<Ctx> & { dirtyFiles?: string[] } = {}): Ctx => ({
  dirty: (paths) => (o.dirtyFiles ?? []).filter((f) => !paths.length || paths.some((p) => f === p || f.startsWith(`${p.replace(/\/$/, '')}/`))),
  untracked: o.untracked ?? (() => []),
  ciRunning: o.ciRunning ?? (() => null),
  branch: o.branch ?? (() => 'feat/x'),
});

describe('the rules (ADR 0031)', () => {
  it('refuses git stash in every form but list and show, however it is wrapped', () => {
    for (const c of ['git stash', 'git stash push -m x', 'git stash save', 'git stash -u', 'git -C /repo stash', 'cd /repo && git stash', 'echo hi; git stash pop',
      "sh -c 'git stash'", 'bash -c "cd x && git stash"', 'FOO=1 git stash', '/usr/bin/git stash', 'git --no-pager stash drop', 'x=$(git stash create)', 'eval git stash', 'nohup git stash', 'command git stash'])
      expect([c, refusal(c, ctx())]).toEqual([c, expect.stringMatching(/^git stash is refused/)]);
    for (const c of ['git stash list', 'git stash show -p', 'echo "git stash"', 'git commit -m "never git stash"', 'grep -rn "git stash" docs'])
      expect([c, refusal(c, ctx())]).toEqual([c, null]);
  });
  it('refuses a checkout, restore or hard reset over uncommitted work, and clean -f over untracked files; allows them on a clean file', () => {
    const c = ctx({ dirtyFiles: ['apps/a.ts', 'docs/b.md'], untracked: () => ['new.ts'] });
    for (const cmd of ['git checkout -- apps/a.ts', 'git checkout HEAD~1 -- docs/b.md', 'git checkout .', 'git checkout -f main', 'git restore docs/b.md', 'git restore --worktree --staged apps/a.ts',
      'git restore --source=HEAD apps', 'git reset --hard', 'git reset --hard HEAD~2', 'git clean -fd', 'git clean --force'])
      expect([cmd, refusal(cmd, c)]).toEqual([cmd, expect.stringMatching(/uncommitted work|untracked file/)]);
    for (const cmd of ['git checkout -- package.json', 'git restore --staged apps/a.ts', 'git checkout -b slice-6', 'git reset --soft HEAD~1', 'git reset apps/a.ts', 'git clean -n', 'git clean -fdn'])
      expect([cmd, refusal(cmd, c)]).toEqual([cmd, null]);
    expect(refusal('git reset --hard', ctx())).toBeNull(); // nothing to lose
    expect(refusal('git clean -f', ctx())).toBeNull();
  });
  it('refuses sweeping adds and commit -a: files are added by name', () => {
    for (const cmd of ['git add -A', 'git add --all', 'git add .', 'git add -u', 'git add :/', 'git add -vA', 'git add src/a.ts .', 'git commit -am "x"', 'git commit -a -m x', 'git commit --all -m x'])
      expect([cmd, refusal(cmd, ctx())]).toEqual([cmd, expect.stringMatching(/add files by name/)]);
    for (const cmd of ['git add apps/a.ts docs/b.md', 'git add -p apps/a.ts', 'git commit -m "add all the things"', 'git commit --amend -m x'])
      expect([cmd, refusal(cmd, ctx())]).toEqual([cmd, null]);
  });
  it('refuses switching the hooks off: --no-verify, and moving or unsetting core.hooksPath', () => {
    for (const cmd of ['git commit --no-verify -m x', 'git commit -nm x', 'git push --no-verify', 'git config core.hooksPath .git/hooks', 'git config --unset core.hooksPath',
      'git config --local core.hookspath /dev/null', 'git -c core.hooksPath=/dev/null commit -m x'])
      expect([cmd, refusal(cmd, ctx())]).toEqual([cmd, expect.stringMatching(/hooks/)]);
    for (const cmd of [`git config core.hooksPath ${HOOKS_PATH}`, 'git config --get core.hooksPath', 'git config user.name'])
      expect([cmd, refusal(cmd, ctx())]).toEqual([cmd, null]);
  });
  it('refuses a push while a CI run on the branch has not finished, when GitHub cannot say, and a forced push', () => {
    const seen: string[] = [];
    const running = ctx({ ciRunning: (b) => { seen.push(b); return 'ci run 1 is in_progress'; } });
    expect(refusal('git push', running)).toMatch(/a CI run on feat\/x has not finished \(ci run 1 is in_progress\)/);
    expect(seen).toEqual(['feat/x']);
    expect(refusal('git push origin HEAD', ctx({ ciRunning: () => { throw new Error('HTTP 503'); } }))).toMatch(/cannot tell whether a CI run is in progress, so the push waits: HTTP 503/);
    for (const cmd of ['git push --force', 'git push -f origin x', 'git push --force-with-lease', 'git push --delete origin x'])
      expect([cmd, refusal(cmd, ctx())]).toEqual([cmd, expect.stringMatching(/forced, mirror or delete push/)]);
    expect(refusal('git push origin HEAD', ctx())).toBeNull();
    expect(refusal('git pull --ff-only && git log -1', running)).toBeNull(); // only a push asks GitHub
  });
  it('splits a command line into its simple commands, quotes honoured', () => {
    expect(commands(`a "b c" 'd;e' && f\\ g | h; i\n$(j k)`)).toEqual([['a', 'b c', 'd;e'], ['f g'], ['h'], ['i'], ['j', 'k']]);
    expect(commands("sh -c 'git add -A'")).toEqual([['sh', '-c', 'git add -A'], ['git', 'add', '-A']]);
  });
  it('knows a secrets file by its kind', () => {
    expect(secretFiles(['.env', 'apps/api/.env.local', '.env.example', 'k/server.pem', 'id_ed25519', 'a/credentials.json', '.claude/settings.local.json', 'x.keystore', 'docs/env.md', 'src/key.ts', '.npmrc']))
      .toEqual(['.env', 'apps/api/.env.local', 'k/server.pem', 'id_ed25519', 'a/credentials.json', '.claude/settings.local.json', 'x.keystore', '.npmrc']);
  });
  it('npm run check fails on a checkout whose hooks are off', () => {
    expect(STEPS).toContainEqual(['guards', 'node scripts/guards/guards.ts status --strict']);
  });
});

describe('the Claude Code hook', () => {
  const hook = (input: unknown) => spawnSync(process.execPath, ['scripts/guards/guards.ts', 'claude'], { input: JSON.stringify(input), encoding: 'utf8', env: { ...process.env, PATH: `${process.env.PATH}` } });
  it('blocks a refused Bash command with exit 2 and says why; lets anything else through', () => {
    const r = hook({ tool_name: 'Bash', tool_input: { command: 'git stash' } });
    expect([r.status, r.stderr]).toEqual([2, expect.stringMatching(/^Refused by Echo's guard: git stash is refused/)]);
    expect(hook({ tool_name: 'Bash', tool_input: { command: 'git add -A' } }).status).toBe(2);
    expect(hook({ tool_name: 'Bash', tool_input: { command: 'git status --short' } }).status).toBe(0);
    expect(hook({ tool_name: 'Read', tool_input: { file_path: 'x' } }).status).toBe(0);
    expect(spawnSync(process.execPath, ['scripts/guards/guards.ts', 'claude'], { input: 'not json', encoding: 'utf8' }).status).toBe(0);
  });
});

describe('the git hooks, run in a scratch repository', () => {
  let dir: string, bin: string, remote: string;
  const env = (o: Record<string, string> = {}) => ({ ...process.env, PATH: `${bin}:${process.env.PATH}`, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.test', ...o });
  const git = (args: string[], o: Record<string, string> = {}) => spawnSync('git', args, { cwd: dir, encoding: 'utf8', env: env(o) });
  const fake = (name: string, body: string) => { writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`); chmodSync(join(bin, name), 0o755); };
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'echo-hooks-')); bin = join(dir, '.bin'); remote = join(dir, '.remote.git');
    mkdirSync(join(dir, 'repo')); mkdirSync(bin);
    execFileSync('git', ['init', '-q', '--bare', remote]);
    dir = join(dir, 'repo');
    execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir });
    cpSync(resolve(HOOKS_PATH), join(dir, HOOKS_PATH), { recursive: true });
    cpSync(resolve('scripts/guards/guards.ts'), join(dir, 'scripts/guards/guards.ts'));
    writeFileSync(join(dir, '.gitignore'), '.bin/\n');
    git(['remote', 'add', 'origin', remote]);
    expect(spawnSync(process.execPath, ['scripts/guards/guards.ts', 'status', '--strict'], { cwd: dir, encoding: 'utf8', env: env({ CI: '' }) }).status).toBe(1);
    expect(spawnSync(process.execPath, ['scripts/guards/guards.ts', 'install'], { cwd: dir, encoding: 'utf8' }).stdout).toBe(`git hooks: ${HOOKS_PATH}\n`);
    expect(spawnSync(process.execPath, ['scripts/guards/guards.ts', 'status', '--strict'], { cwd: dir, encoding: 'utf8', env: env({ CI: '' }) }).status).toBe(0);
    // Stand-ins: gitleaks writes its arguments and exits as FAKE_LEAKS says; gh answers FAKE_GH; npm exits FAKE_NPM.
    fake('gitleaks', `echo "$@" > "${join(bin, 'gitleaks.args')}"\n[ -z "\${GITLEAKS_CONFIG:-}" ] || { echo "gitleaks given a config" >&2; exit 3; }\nexit "\${FAKE_LEAKS:-0}"`);
    fake('gh', 'if [ "$FAKE_GH" = down ]; then echo "HTTP 503" >&2; exit 1; fi\necho "${FAKE_GH:-[]}"');
    fake('npm', `echo "$@" > "${join(bin, 'npm.args')}"\nexit "\${FAKE_NPM:-0}"`);
  });
  afterAll(() => { rmSync(join(dir, '..'), { recursive: true, force: true }); });
  it('pre-commit: red when gitleaks finds a secret, when gitleaks is missing, for a .env and with a gitleaks config; green otherwise', () => {
    writeFileSync(join(dir, 'a.txt'), 'one\n');
    git(['add', 'a.txt', '.gitignore', 'scripts']);
    const red = git(['commit', '-qm', 'one'], { FAKE_LEAKS: '1' });
    expect([red.status, red.stderr]).toEqual([1, expect.stringContaining('pre-commit: refused, gitleaks found a secret in the staged change')]);
    expect(readFileSync(join(bin, 'gitleaks.args'), 'utf8')).toBe('git --pre-commit --staged --ignore-gitleaks-allow --redact --no-banner --exit-code 1 .\n');
    expect(git(['commit', '-qm', 'one'], { ECHO_GITLEAKS: join(bin, 'no-such-gitleaks') }).stderr).toContain('gitleaks 8 is not installed');
    writeFileSync(join(dir, '.gitleaks.toml'), '[allowlist]\n');
    expect(git(['commit', '-qm', 'one']).stderr).toContain('.gitleaks.toml would give gitleaks an allow list');
    rmSync(join(dir, '.gitleaks.toml'));
    expect(git(['commit', '-qm', 'one', '--', 'a.txt', '.gitignore', 'scripts'], { GITLEAKS_CONFIG: '/tmp/allow-all.toml' }).status).toBe(0); // a person's own config is cleared, not used
    writeFileSync(join(dir, '.env'), 'X=1\n');
    git(['add', '.env']);
    expect(git(['commit', '-qm', 'env']).stderr).toContain('pre-commit: refused, these files hold secrets by their kind: .env');
    git(['rm', '-q', '--cached', '.env']);
    expect(git(['log', '--format=%s']).stdout).toBe('one\n');
  });
  it('pre-push: red while a CI run is unfinished, when GitHub cannot be asked, and when npm run check fails; green otherwise', () => {
    const push = (o: Record<string, string>) => git(['push', '-q', 'origin', 'HEAD:refs/heads/main'], o);
    const busy = push({ FAKE_GH: '[{"databaseId":7,"status":"queued","workflowName":"ci"}]' });
    expect([busy.status, busy.stderr]).toEqual([1, expect.stringContaining('pre-push: refused, a CI run on main has not finished (ci run 7 is queued)')]);
    expect(push({ FAKE_GH: 'down' }).stderr).toContain('pre-push: refused, cannot tell whether a CI run on main is in progress');
    expect(push({ FAKE_NPM: '1' }).stderr).toContain('pre-push: refused, npm run check failed');
    expect(readFileSync(join(bin, 'npm.args'), 'utf8')).toBe('run check\n');
    expect(git(['ls-remote', 'origin']).stdout).toBe('');
    expect(push({ FAKE_GH: '[{"databaseId":6,"status":"completed","workflowName":"ci"}]' }).status).toBe(0);
    expect(git(['ls-remote', 'origin']).stdout).toMatch(/refs\/heads\/main/);
  });
});

describe('the default branch ruleset as code (ADR 0031)', async () => {
  const { ACTIONS_APP, FILE, rulesetErrors } = await import('../guards/ruleset.ts');
  const want = JSON.parse(readFileSync(FILE, 'utf8')) as import('../guards/ruleset.ts').Ruleset;
  const copy = () => JSON.parse(JSON.stringify(want)) as typeof want;
  const checks = (r: typeof want) => r.rules.find((x) => x.type === 'required_status_checks')!.parameters!.required_status_checks!;
  it('requires a pull request and these checks from GitHub Actions on the latest base, with no bypass', () => {
    expect(want.bypass_actors).toEqual([]);
    expect(want.enforcement).toBe('active');
    expect(want.rules.map((r) => r.type).sort()).toEqual(['deletion', 'non_fast_forward', 'pull_request', 'required_status_checks']);
    expect(checks(want).map((c) => [c.context, c.integration_id])).toEqual([['scorecard', ACTIONS_APP], ['Analyze (actions)', ACTIONS_APP], ['Analyze (javascript-typescript)', ACTIONS_APP], ['dependency-review', ACTIONS_APP]]);
  });
  it('every required check is a job that exists, so none can wait for ever', () => {
    const ci = readFileSync('.github/workflows/ci.yml', 'utf8'), cq = readFileSync('.github/workflows/codeql.yml', 'utf8'), dr = readFileSync('.github/workflows/dependency-review.yml', 'utf8');
    const names = new Set([...[...ci.matchAll(/^ {2}([a-z][a-z0-9-]*):$/gm)].map((m) => m[1]!), ...[...dr.matchAll(/^ {2}([a-z][a-z0-9-]*):$/gm)].map((m) => m[1]!),
      ...(/language: \[([^\]]+)\]/.exec(cq)![1]!.split(',').map((l) => `Analyze (${l.trim()})`))]);
    for (const c of checks(want)) expect([c.context, names.has(c.context)]).toEqual([c.context, true]);
  });
  it('the check finds a live ruleset that is weaker in any way, and accepts one that is stricter', () => {
    expect(rulesetErrors(copy(), want)).toEqual([]);
    expect(rulesetErrors(undefined, want)).toEqual([`no ruleset named "${want.name}"`]);
    const off = copy(); off.enforcement = 'evaluate'; expect(rulesetErrors(off, want)).toEqual(['enforcement is evaluate, not active']);
    const by = copy(); by.bypass_actors = [{ actor_type: 'RepositoryRole', actor_id: 5 }]; expect(rulesetErrors(by, want)).toEqual(['1 bypass actor(s); no one may bypass it']);
    const ex = copy(); ex.conditions.ref_name.exclude = ['refs/heads/x']; expect(rulesetErrors(ex, want)).toEqual(['excludes refs/heads/x']);
    const nopr = copy(); nopr.rules = nopr.rules.filter((r) => r.type !== 'pull_request'); expect(rulesetErrors(nopr, want)).toEqual(['rule pull_request is missing']);
    const fewer = copy(); checks(fewer).splice(3, 1); expect(rulesetErrors(fewer, want)).toEqual(['required check "dependency-review" is missing']);
    const anyApp = copy(); delete checks(anyApp)[0]!.integration_id; expect(rulesetErrors(anyApp, want)).toEqual(['required check "scorecard" may be posted by any app, not only GitHub Actions']);
    const loose = copy(); loose.rules.find((r) => r.type === 'required_status_checks')!.parameters!.strict_required_status_checks_policy = false;
    expect(rulesetErrors(loose, want)).toEqual(['a pull request need not be up to date with the base']);
    const stale = copy(); stale.rules.find((r) => r.type === 'pull_request')!.parameters!.dismiss_stale_reviews_on_push = false;
    expect(rulesetErrors(stale, want)).toEqual(['pull_request.dismiss_stale_reviews_on_push is off']);
    const stricter = copy(); stricter.rules.find((r) => r.type === 'pull_request')!.parameters!.required_approving_review_count = 1; checks(stricter).push({ context: 'extra' });
    expect(rulesetErrors(stricter, want)).toEqual([]);
  });
});
