/* The industrial guards (ADR 0031): each rule refuses what it should and lets the rest through, the Claude Code hook
   blocks with exit 2, and the git hooks, run for real in a scratch repository, refuse then accept. gitleaks, gh and npm
   are stand-ins here (scripts that record their arguments and answer as told); the real gitleaks is proven red then
   green by scripts/guards/prove-precommit.sh in the CI secret-scan job. */
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { STEPS } from '../check-steps.ts';
import { CALL_TIMEOUT_MS, CLAUDE_HOOK, claudeHook, commands, HOOKS_PATH, onActions, refusal, secretFiles, sh, type Ctx } from '../guards/guards.ts';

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
    for (const cmd of ['git config --get core.hooksPath', 'git config user.name'])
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
  it('refuses the wrapped and indirect forms too: combined shell flags, env and sudo options, config from the environment, aliases, refspecs and switch --discard-changes (slice 6 review, S6-L1)', () => {
    const c = ctx({ dirtyFiles: ['apps/a.ts'] });
    const refused: [string, RegExp][] = [
      ['bash -lc "git stash"', /^git stash is refused/], ['sh -xc \'git stash\'', /^git stash is refused/], ['zsh -l -c "git add -A"', /add files by name/],
      ['env -i git stash', /^git stash is refused/], ['env -u HOME git stash', /^git stash is refused/], ['sudo -u me git stash', /^git stash is refused/],
      ['sudo --user=me -E git stash', /^git stash is refused/], ['env -i bash -lc "git stash"', /^git stash is refused/], ['nice -n 5 git stash', /^git stash is refused/], ['env -S "git stash"', /^git stash is refused/], ["env -S'git stash'", /^git stash is refused/], ['env --split-string="git stash"', /^git stash is refused/], ['time -p git stash', /^git stash is refused/], ['xargs -n 1 git stash', /^git stash is refused/],
      ['GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=/dev/null git commit -m x', /GIT_CONFIG_/],
      ["GIT_CONFIG_PARAMETERS=\"'core.hooksPath'='/dev/null'\" git commit -m x", /GIT_CONFIG_/], ['export GIT_CONFIG_COUNT=1', /GIT_CONFIG_/],
      ['git -c alias.s=stash s', /alias/], ['git config alias.s stash', /alias/], ['git --config-env=core.hooksPath=H commit -m x', /config-env/],
      ['git push origin +HEAD:feat/x', /forced, mirror or delete push/], ['git push origin :feat/x', /forced, mirror or delete push/],
      ['git switch --discard-changes main', /uncommitted work/], ['git switch -f main', /uncommitted work/], ['git switch --force main', /uncommitted work/],
    ];
    for (const [cmd, why] of refused) expect([cmd, refusal(cmd, c)]).toEqual([cmd, expect.stringMatching(why)]);
    // What stays allowed: ordinary use of the same tools.
    for (const cmd of ['bash -lc "git status"', 'env -i git log -1', 'sudo -u me ls', 'git switch main', 'git switch -c slice-7', 'git push origin HEAD:feat/x', 'git config --get alias.s',
      'git -c color.ui=never log -1', 'echo GIT_CONFIG is a variable', 'env -S "git status"', 'echo -S git stash'])
      expect([cmd, refusal(cmd, c)]).toEqual([cmd, null]);
    expect(refusal('git switch --discard-changes main', ctx())).toBeNull(); // nothing to lose
  });
  it('refuses a prefix written as a path, and env -S inside a cluster of flags (slice 6 recheck 2, nit 1)', () => {
    for (const cmd of ['/usr/bin/env git stash', "/usr/bin/env -S 'git stash'", "env -vS 'git stash'", "env -iS 'git stash'", "env -iS'git stash'", "/usr/bin/sudo -u me /usr/bin/env -i git stash", "env -iS 'git -P' stash", "env -S 'git -P' stash"])
      expect([cmd, refusal(cmd, ctx())]).toEqual([cmd, expect.stringMatching(/^git stash is refused/)]);
    for (const cmd of ['/usr/bin/env git status', "env -vS 'git status'", '/usr/bin/env node scripts/check.ts'])
      expect([cmd, refusal(cmd, ctx())]).toEqual([cmd, null]);
  });
  it('reads options git accepts cut short or bundled, and refuses a command name worked out at run time (scan candidate 48)', () => {
    const c = ctx({ dirtyFiles: ['a.ts'], untracked: () => ['n.ts'] });
    for (const [cmd, why] of [['git commit --no-verif -m x', /hooks off/], ['git commit --no-ve -m x', /hooks off/], ['git push --no-verif', /hooks off/], ['git push -uf origin x', /forced/], ['git push --forc', /forced/],
      ['git push --force-with-lease=x', /forced/], ['git push -qd origin x', /forced/], ['git push --mirr', /forced/], ['git add --al', /by name/], ['git add -vu', /by name/], ['git add --upd', /by name/], ['git commit --al -m x', /by name/],
      ['git reset --har', /uncommitted/], ['git checkout -qf main', /uncommitted/], ['git checkout --forc main', /uncommitted/], ['git switch --discard main', /uncommitted/], ['git clean --forc', /untracked/],
      ['G=git; $G stash', /run time/], ['$(echo git) commit --no-verify -m x', /run time|hooks off/], ['`which git` push --force', /run time|forced/], ['"$GIT" push', /run time/]] as const)
      expect([cmd, refusal(cmd, c)]).toEqual([cmd, expect.stringMatching(why)]);
    for (const cmd of ['git push -u origin x', 'git push --follow-tags', 'git commit --no-edit -m x', 'git commit --amend -m x', 'node "$S/run.mjs" push', '$EDITOR a.ts', 'git log --all', 'git push --dry-run'])
      expect([cmd, refusal(cmd, c)]).toEqual([cmd, null]);
  });
  it('refuses a merge past the required checks, and a change to the rules that require them (scan candidate 42)', () => {
    for (const cmd of ['gh pr merge 11 --admin', 'gh pr merge 11 --merge --auto', 'gh api -X PUT repos/o/r/rulesets/1 -f enforcement=disabled', 'gh api repos/o/r/rulesets/1 --method DELETE', 'gh api repos/o/r/rulesets --input -',
      'gh api --method=DELETE repos/o/r/branches/main/protection', 'sudo gh api -XDELETE repos/o/r/rulesets/1', 'gh api -X PUT repos/o/r/actions/permissions/workflow -F x=true',
      'gh api -X PUT repos/o/r/pulls/15/merge', 'gh api --method=PUT /repos/o/r/pulls/15/merge -f merge_method=merge', 'gh api repos/o/r/merges -f base=main -f head=x', // S7-L6
      "gh api graphql -f query='mutation { enablePullRequestAutoMerge(input: {pullRequestId: \"x\"}) { clientMutationId } }'", "gh api /graphql --raw-field query='mutation M { updateRepositoryRuleset }'", "gh api graphql --field=query='MUTATION { x }'", "gh api graphql -fquery='mutation { x }'",
      'gh api graphql -F query=@q.graphql', 'gh api graphql --input q.json', "gh api graphql -f query='{ viewer { login } }' -f query='mutation { x }'", "gh api graphql -f query='query { viewer { login } }' --input q.json", 'gh api graphql', 'gh api graphql -f query="$Q"', "gh api https://api.github.com/graphql -f query='mutation { x }'"])
      expect([cmd, refusal(cmd, ctx())]).toEqual([cmd, expect.stringMatching(/refused/)]);
    for (const cmd of ['gh pr merge 11 --merge', 'gh api repos/o/r/rulesets', 'gh api repos/o/r/rulesets/1 --jq .rules', 'gh api -X GET repos/o/r/rulesets', 'gh pr view 11', 'gh api repos/o/r/issues -f title=x', 'gh api repos/o/r/pulls/15/merge', "gh api graphql -f query='query($n: Int!) { viewer { login } }' -F n=15"])
      expect([cmd, refusal(cmd, ctx())]).toEqual([cmd, null]);
  });
  it('refuses the ordinary shell forms round a command: keywords, wrappers, redirections, find, and text handed to a shell (R-L1)', () => {
    for (const cmd of ['if ! git diff --quiet; then git stash; fi', 'if git stash; then :; fi', '{ git stash; }', '! git stash', 'while true; do git stash; done', 'until git stash; do :; done', 'if x; then :; elif git stash; then :; fi', 'if x; then :; else git stash; fi', 'while git stash; do :; done', 'f() { git stash; }', 'function f { git stash; }', 'coproc git stash', 'if timeout 5 git stash; then :; fi',
      'timeout 60 git stash', 'timeout -k 5 -s KILL 1.5m git stash', 'gtimeout 9 git stash', 'caffeinate -i git stash', 'caffeinate -t 60 git stash', 'nice -n 5 time -p git stash', 'setsid git stash', 'watch -n 5 git stash', 'exec -a x git stash', 'timeout 5 bash -c "git stash"', 'timeout 5 eval git stash',
      '2>/dev/null git stash', '>/tmp/x git stash', '&>/tmp/x git stash', 'git 2>/dev/null stash', 'git stash 2>&1', 'git stash >| /tmp/x', '<&3 git stash', '{fd}>/tmp/x git stash',
      'find . -exec git stash ;', 'find . -name x -execdir git stash \\; -print', 'find . -exec git status {} + -exec git stash ;', "find . -exec sh -c 'git stash' ;", 'bash <<< "git stash"', "/bin/sh <<<'git stash'", 'sudo bash -s <<< "git stash"', 'bash <<EOF\ngit stash\nEOF'])
      expect([cmd, refusal(cmd, ctx())]).toEqual([cmd, expect.stringMatching(/^git stash is refused/)]);
    for (const [cmd, why] of [['while true; do git add -A; done', /by name/], ['timeout 60 git push --force', /forced/], ['caffeinate -i git push --force', /forced/]] as const) expect([cmd, refusal(cmd, ctx())]).toEqual([cmd, expect.stringMatching(why)]);
    // Ordinary use of the same forms passes.
    for (const cmd of ['if ! git diff --quiet; then echo changed; fi', 'for f in git stash; do echo "$f"; done', '{ git status; } 2>&1 | tail -3', 'timeout 60 npm test', 'caffeinate -i npm run check', 'git log -1 2>/dev/null', 'git add a.ts > /tmp/x', 'echo hi > out.txt 2>&1', 'cat <<< "git stash"', 'git log < stash', 'find . -name "*.ts" -exec grep -l git {} ;', 'find . -name stash',
      'echo if git stash', 'echo 2 git stash', 'diff <(git log -1) <(git log -2)', 'bash <<< "git status"', 'sort < a > b && git status'])
      expect([cmd, refusal(cmd, ctx())]).toEqual([cmd, null]);
  });
  it('refuses a GitHub write it cannot read, one that moves a branch, a gh alias, and curl in place of gh (R-L1)', () => {
    for (const cmd of ['gh api -X PUT repos/o/r/pulls/$PR/merge', 'gh api -X PUT "repos/o/r/pulls/${PR}/merge"', 'gh api -X PUT repos/o/r/pulls/$(cat n)/merge', 'gh api -X PUT `cat path`', 'gh api -X PUT repos/o/r/pulls/15/merge/', 'gh api repos/o/r/merges/ -f base=main -f head=x', 'gh api -X PUT -f merge_method=merge', 'gh api "$P" -f a=b', 'gh api -X PUT repos/o/r/pulls/15/m%65rge', 'gh api -X PUT "repos/o/r/pulls/15/merge?x=1"',
      "gh api 'graphql?x=1' -f query='mutation{x}'", "gh api -H 'A: b' 'https://api.github.com/graphql#x' -f query='mutation{x}'", 'gh api -X PATCH repos/o/r/git/refs/heads/main -f sha=x', 'gh api repos/o/r/git/refs -f ref=refs/heads/x -f sha=y', 'gh alias set m "pr merge --admin"', 'gh alias import -', 'timeout 9 gh pr merge 1 --admin',
      'curl -X PUT https://api.github.com/repos/o/r/pulls/15/merge', 'curl -sd "{}" https://api.github.com/graphql', 'curl --json "{}" https://api.github.com/x', 'wget --method=PUT https://api.github.com/repos/o/r/pulls/15/merge'])
      expect([cmd, refusal(cmd, ctx())]).toEqual([cmd, expect.stringMatching(/refused/)]);
    for (const cmd of ['gh api repos/o/r/pulls/15/comments/7/replies -f body="$B"', 'gh api repos/$R/pulls/15', 'gh api "repos/o/r/pulls?state=open" --jq ".[].number"', 'gh api repos/o/r/git/refs/heads/main', 'gh api -q .merged repos/{owner}/{repo}/pulls/15', 'gh alias list', 'gh run view 1 --log | grep merge',
      'curl -s https://api.github.com/repos/o/r', 'curl -X POST http://localhost:3000/v1/x -d "{}"'])
      expect([cmd, refusal(cmd, ctx())]).toEqual([cmd, null]);
  });
  it('reads $\'…\' and $"…" as the quotes they are, and refuses a git subcommand or option, or a GraphQL query, the shell works out at run time (F2, R2-L1)', () => {
    const c = ctx({ dirtyFiles: ['a.ts'] });
    for (const [cmd, why] of [["git $'stash'", /^git stash is refused/], ['git $"stash"', /^git stash is refused/], ["git $'st\\x61sh'", /^git stash is refused/], ["git $'\\163tash'", /^git stash is refused/], ["$'git' stash", /^git stash is refused/],
      ["git add $'-A'", /by name/], ["git commit $'--no-verify' -m x", /hooks off/], ["git push $'--force'", /forced/], ["git push origin $'+main'", /forced/], ['git push origin $"+main"', /forced/],
      ['git $(echo stash)', /run time/], ['git `echo stash`', /run time/], ['git ${S:-stash}', /run time/], ['git "$SUB"', /run time/], ['git add $(echo -A)', /run time/], ['git commit "$NV" -m x', /run time/], ['git -c "$K" commit -m x', /run time/],
      ['git push origin $(echo +main)', /run time/], ['git add "$F"', /run time/], ['git checkout -- $F', /run time/], ['git commit $X -m x', /run time/], ['git reset $X', /run time/], ['git commit -m x --message="$C"', /run time/], ['git commit -m $C', /run time/], ['git commit -qm $(cat m)', /run time/], ['git commit -m `cat m`', /run time/], ['git push origin x$(echo)', /run time|forced|CI run/], ['bash -c "git \\$S"', /run time/], ["sh -c 'git $S'", /run time/],
      ['gh api graphql -f query=" $Q"', /graphql/], ['gh api graphql -f query="mut$Q"', /graphql/], ['gh api graphql -f query="{ x } `cat q`"', /graphql/], ['gh api graphql -f "query=$Q"', /graphql/]] as const)
      expect([cmd, refusal(cmd, c)]).toEqual([cmd, expect.stringMatching(why)]);
    // What a literal $ or backquote means stays allowed: in single quotes, escaped, or in $'…'.
    for (const cmd of ["git commit -m 'costs $5'", 'git commit -m "costs \\$5"', "git log --format='%h $x'", "git log --grep=$'\\$x'", 'git commit -m "$C"', 'git commit -qm "$C" -m "$D"', 'git commit -F "$S/msg"', 'git log $X', 'git diff "$A" "$B"', "git log -1 --format=$'%h\\t%s'", 'git show HEAD:a.ts',
      "gh api graphql -f query='query($n: Int!) { viewer { login } }' -F n=15", 'gh api graphql -f query="query(\\$n: Int!) { viewer { login } }" -F n=15', "echo $'git stash'", "printf '%s' '$(git stash)'"])
      expect([cmd, refusal(cmd, c)]).toEqual([cmd, null]);
  });
  it('reads a literal $ again where a shell will, and judges every word of merge, rebase, switch and clean (final review 2, N2)', () => {
    const c = ctx({ dirtyFiles: ['a$b.ts'] });
    for (const [cmd, why] of [["eval 'git $S'", /run time/], ["bash <<< 'git $S'", /run time/], ["env -S 'git $S' x", /run time/], ["git checkout -- 'a$b.ts'", /uncommitted work in a\$b\.ts/],
      ['git merge "$X"', /run time/], ['git rebase "$X"', /run time/], ['git switch "$X"', /run time/], ['git clean "$X"', /run time/], ['git commit --amend "$X"', /run time/], ["git $'\\u0073tash'", /^git stash is refused/]] as const)
      expect([cmd, refusal(cmd, c)]).toEqual([cmd, expect.stringMatching(why)]);
    for (const cmd of ["eval 'echo $S'", "bash <<< 'echo $S'", "env -S 'echo $S' x", "git checkout -- 'c$d.ts'", 'git merge main', 'git rebase main', 'git switch main', 'git clean -n', 'git commit --amend -m "$X"', "git $'\\u0073tatus'"])
      expect([cmd, refusal(cmd, c)]).toEqual([cmd, null]);
  });
  it('holds each rule the sweep of final review 3 found without a test: words worked out at run time and escapes (R3-2)', () => {
    const c = ctx({ dirtyFiles: ['a.ts'], untracked: () => ['n.ts'] });
    for (const [cmd, why] of [
      // Every command a rule judges, and only a commit's message is exempt: restore -m is --merge, and $F the file it overwrites.
      ['git config "$K" /tmp/x', /run time/], ['git restore "$F"', /run time/], ['git restore -m "$F"', /run time/], ['git log "--output=$F"', /run time/], ['git "`echo stash`"', /run time/], ['"`which git`" stash', /run time/], ['git $S', /^git with \$S is worked out/],
      ["eval 'git `echo stash`'", /run time/], ["git $'\\U00000073tash'", /^git stash is refused/], ["git $'\\x61dd' -A", /by name/], ["gh api -X PUT repos/o/r/$'pulls/\\06115/merge'", /merging through gh api/],
      // What $'…' and "…" hand to a shell is read again.
      ["bash -c $'echo x\\ngit stash'", /^git stash is refused/], ["bash -c $'echo x\\cJgit stash'", /^git stash is refused/], ["bash -c $'git\\tstash'", /^git stash is refused/], ["bash -c $'git st\\\\ash'", /^git stash is refused/], ["bash -c $'git \\'stash\\''", /^git stash is refused/], ["bash -c $'git \\\"stash\\\"'", /^git stash is refused/],
      ['bash -c "echo \\\'; git stash; echo \\\'"', /^git stash is refused/], ['bash -c "git \\"stash\\""', /^git stash is refused/], ['bash -c "git -C \\"a b\\" stash"', /^git stash is refused/], ['bash -c "git st\\\\ash"', /^git stash is refused/], ['bash -c "git \\`echo stash\\`"', /run time/]] as const)
      expect([cmd, refusal(cmd, c)]).toEqual([cmd, expect.stringMatching(why)]);
    // A guard that refuses ordinary commands gets switched off: these pass.
    for (const cmd of ["git log --grep='`x`'", "git log --grep=$'a$x'", 'git log --grep=\\$x', 'git commit -C "$X"', 'git commit --message "$C"', 'git commit --file "$F"', 'git commit --reuse-message "$X"'])
      expect([cmd, refusal(cmd, c)]).toEqual([cmd, null]);
  });
  it('holds each rule the sweep of final review 3 found without a test: prefixes, redirections, substitutions and find', () => {
    const c = ctx({ dirtyFiles: ['a.ts'], untracked: () => ['n.ts'] });
    for (const cmd of ['doas git stash', 'builtin eval git stash', 'stdbuf -o L git stash', 'ionice git stash', 'ionice -c 2 git stash', 'ionice -n 7 git stash', 'gtimeout -s KILL 5 git stash', 'caffeinate -w 12 git stash', '/usr/bin/time -o f git stash', '/usr/bin/time -f %e git stash',
      'git &>/tmp/x stash', 'git >&2 stash', 'git </dev/null stash', 'git stash>/tmp/x', 'cat <(git stash)', 'x=$( git stash )', 'echo hi > $(git stash)', 'echo `git stash`', 'bash <<< "git stash" $(echo)', 'find . -ok git stash \\;', '/usr/bin/find . -exec git stash \\;'])
      expect([cmd, refusal(cmd, c)]).toEqual([cmd, expect.stringMatching(/^git stash is refused/)]);
    for (const [cmd, why] of [['export GIT_CONFIG_COUNT=$(echo 1)', /GIT_CONFIG_/], ['git checkout :/', /uncommitted work/],
      // What follows ; or + is find's own: -name is not clean's -n.
      ['find . -exec git clean -f \\; -name x', /untracked/], ['find . -exec git clean -f {} + -name x', /untracked/]] as const)
      expect([cmd, refusal(cmd, c)]).toEqual([cmd, expect.stringMatching(why)]);
    for (const cmd of ['cat <<< "git stash"; bash x.sh', 'cat <<< "git stash" $(bash x.sh)', 'git commit -m x > $(mktemp)'])
      expect([cmd, refusal(cmd, c)]).toEqual([cmd, null]);
  });
  it('holds each rule the sweep of final review 3 found without a test: gh, curl, wget and the ways to replace a file', () => {
    const api = 'https://api.github.com/repos/o/r/pulls/15/merge', rules = 'repos/o/r/rulesets/1';
    for (const cmd of ['curl -X PUT https://API.GitHub.com/x', `curl --request PUT ${api}`, `curl --data x ${api}`, `curl --form a=b ${api}`, `curl --upload-file f ${api}`, `curl -F a=b ${api}`, `curl -T f ${api}`, `wget --post-data x ${api}`, `wget --body-data x ${api}`])
      expect([cmd, refusal(cmd, ctx())]).toEqual([cmd, expect.stringMatching(/writing to GitHub with curl or wget/)]);
    // An option's value is not the address: each stands before it here.
    for (const o of ['--method PUT', ...['--field a=b', '--raw-field a=b', "--header 'A: b'", '--preview x', '--jq .x', '--template x', '--input f', '--hostname github.com', '--cache 1h', '-F a=b', '-p x', '-q .x', '-t x'].map((x) => `${x} -X PUT`)])
      expect([o, refusal(`gh api ${o} ${rules}`, ctx())]).toEqual([o, expect.stringMatching(/rules of the default branch/)]);
    for (const cmd of [`gh api ${rules} --field a=b`, `gh api ${rules} --raw-field a=b`]) expect([cmd, refusal(cmd, ctx())]).toEqual([cmd, expect.stringMatching(/rules of the default branch/)]);
    expect(refusal('gh api -X PUT "repos/`cat p`"', ctx())).toMatch(/worked out at run time/);
    // A second query replaces the first, however it is given.
    for (const q of ["-fquery='mutation { x }'", "--field=query='mutation { x }'", "--raw-field=query='mutation { x }'", "-f query='mutation {\n x }'"])
      expect([q, refusal(`gh api graphql -f query='{ x }' ${q}`, ctx())]).toEqual([q, expect.stringMatching(/graphql/)]);
    for (const cmd of [`gh api -X get ${rules}`, `gh api -XGET ${rules}`, 'gh api -X PATCH repos/o/r/labels/100% -f color=x']) expect([cmd, refusal(cmd, ctx())]).toEqual([cmd, null]);
    for (const cmd of ['shred scripts/guards/guards.ts', 'ln -sf /tmp/x .claude/settings.json', 'install /tmp/x scripts/hooks/pre-push', 'rsync /tmp/x .claude/settings.json'])
      expect([cmd, refusal(cmd, ctx())]).toEqual([cmd, expect.stringMatching(/it is the guard itself/)]);
  });
  it('refuses replacing or deleting the guard\'s own files from the shell, and nothing else (R-L1)', () => {
    for (const cmd of ["echo '{}' > .claude/settings.json", 'cat x >| ./.claude/settings.json', 'echo x >> scripts/guards/guards.ts', 'rm scripts/guards/guards.ts', 'rm -rf .claude', 'rm -r scripts', 'rm scripts/guards/*', 'rm -f scripts/g*/guards.??', `rm ${resolve('scripts/guards/guards.ts')}`, 'unlink scripts/hooks/pre-push',
      'mv scripts/guards/guards.ts /tmp/x', 'mv scripts/guards /tmp', 'mv /tmp/x .claude/settings.json', 'cp /tmp/x .claude/settings.json', 'cp /tmp/settings.json .claude', 'echo x | tee .claude/settings.json', "sed -i '' s/a/b/ scripts/guards/guards.ts", 'sed --in-place s/a/b/ scripts/hooks/pre-push', 'truncate -s 0 scripts/hooks/pre-commit',
      'git rm scripts/guards/guards.ts', 'git mv scripts/guards x', 'dd if=/dev/null of=.claude/settings.json', 'if true; then rm .git/echo-hooks/guards.mts; fi', 'rm .git/echo-hooks/pre-commit', 'cp /tmp/x .git/echo-hooks/pre-push', 'rm scripts/{guards,test}/guards.ts', 'rm scripts/guards/[fgh]uards.ts', 'find . -exec rm scripts/guards/guards.ts ;'])
      expect([cmd, refusal(cmd, ctx())]).toEqual([cmd, expect.stringMatching(/it is the guard itself/)]);
    for (const cmd of ['cat .claude/settings.json', 'cp .claude/settings.json /tmp/x', 'cp scripts/guards/guards.ts /tmp/x', 'cp /tmp/x .', 'mv /tmp/x scripts', 'dd if=.claude/settings.json of=/tmp/x', 'rm -rf dist', 'rm *.log', 'rm ""', 'rm scripts/test/x.ts', 'rm scripts/guards/old.ts', 'sed -n 1,5p scripts/guards/guards.ts', 'git add scripts/guards/guards.ts',
      'node scripts/guards/guards.ts status > /tmp/x', 'echo x > scripts/guards.txt', 'git rm docs/a.md', 'echo rm scripts'])
      expect([cmd, refusal(cmd, ctx())]).toEqual([cmd, null]);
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
    // Only a GitHub Actions runner's own variables excuse a checkout without hooks; CI=true alone does not (nit n3).
    expect(onActions({ CI: 'true' })).toBe(false);
    expect(onActions({ GITHUB_ACTIONS: 'true' })).toBe(false);
    expect(onActions({ GITHUB_ACTIONS: 'true', RUNNER_OS: 'Linux', GITHUB_RUN_ID: '1' })).toBe(true);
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
    // Fails closed (S6-L2): input that is not a tool call is refused, never waved through.
    expect(spawnSync(process.execPath, ['scripts/guards/guards.ts', 'claude'], { input: 'not json', encoding: 'utf8' }).status).toBe(2);
  });
  it('a file whose name holds a $ is found on disk, with no -- before it, and its uncommitted work is kept (final review 3, R3-2)', () => {
    const at = mkdtempSync(join(tmpdir(), 'echo-dollar-')), git = (...args: string[]) => execFileSync('git', args, { cwd: at });
    const judged = (command: string) => { const r = spawnSync(process.execPath, [resolve('scripts/guards/guards.ts'), 'claude'], { cwd: at, input: JSON.stringify({ tool_name: 'Bash', tool_input: { command } }), encoding: 'utf8' }); return [r.status, r.stderr]; };
    try {
      git('init', '-q');
      for (const f of ['a$b.ts', 'plain.ts', 'same$x.ts']) writeFileSync(join(at, f), 'one\n');
      git('add', 'a$b.ts', 'plain.ts', 'same$x.ts');
      git('-c', 'user.name=t', '-c', 'user.email=t@example.test', '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'one');
      for (const f of ['a$b.ts', 'plain.ts']) writeFileSync(join(at, f), 'two\n');
      expect(judged("git checkout 'a$b.ts'")).toEqual([2, expect.stringContaining('would overwrite uncommitted work in a$b.ts')]);
      expect(judged('git checkout plain.ts')).toEqual([2, expect.stringContaining('would overwrite uncommitted work in plain.ts')]);
      expect(judged("git checkout 'same$x.ts'")).toEqual([0, '']);
    } finally { rmSync(at, { recursive: true, force: true }); }
  });
  it('a guard that cannot start refuses: no file, a syntax error, an exit of its own (R-L2)', () => {
    const at = mkdtempSync(join(tmpdir(), 'echo-hook-')), guard = join(at, 'scripts/guards/guards.ts');
    const call = (command: string, dir = at) => spawnSync('sh', ['-c', CLAUDE_HOOK.command], { input: JSON.stringify({ tool_name: 'Bash', tool_input: { command } }), encoding: 'utf8', env: { ...process.env, CLAUDE_PROJECT_DIR: dir } }).status;
    try {
      expect(call('git status')).toBe(2); // no file at all
      mkdirSync(join(at, 'scripts/guards'), { recursive: true });
      for (const broken of ['const = ;', 'process.exit(1);', "throw new Error('x');"]) { writeFileSync(guard, broken); expect([broken, call('git status')]).toEqual([broken, 2]); }
      expect([call('git status', resolve('.')), call('git stash', resolve('.'))]).toEqual([0, 2]);
    } finally { rmSync(at, { recursive: true, force: true }); }
  });
  it('.claude/settings.json asks the guard exactly as CLAUDE_HOOK says, and nothing else (R-L2)', () => {
    expect(JSON.parse(readFileSync('.claude/settings.json', 'utf8'))).toEqual({ hooks: { PreToolUse: [{ matcher: CLAUDE_HOOK.matcher, hooks: [{ type: 'command', command: CLAUDE_HOOK.command, timeout: 60 }] }] } });
  });
  it('judges every tool that runs a command, and refuses a git tool it cannot read (R-L2)', () => {
    const call = (tool_name: string, tool_input: object = {}) => claudeHook(JSON.stringify({ tool_name, tool_input }), ctx()).code, asked = new RegExp(`^(?:${CLAUDE_HOOK.matcher})$`);
    for (const tool of ['Bash', 'Monitor', 'mcp__terminal__run_in_terminal']) expect([tool, asked.test(tool), call(tool, { command: 'git stash' }), call(tool, { command: 'git status' }), call(tool, { command: 1 })]).toEqual([tool, true, 2, 0, 2]);
    expect([call('Bash'), call('mcp__terminal__run_in_terminal'), call('Monitor', { ws: { url: 'wss://x.example' } })]).toEqual([2, 2, 0]);
    for (const [tool, code] of [['mcp__gitkraken__git_stash', 2], ['mcp__plugin_gk_GitKraken__git_push', 2], ['mcp__x__git_add_or_commit', 2], ['mcp__x__git_checkout', 2], ['mcp__x__git_status', 0], ['mcp__x__git_log_or_diff', 0], ['mcp__x__git_log', 0], ['mcp__x__git_diff', 0], ['mcp__x__git_blame', 0], ['mcp__x__git_show', 0]] as const) expect([tool, asked.test(tool), call(tool)]).toEqual([tool, true, code]);
    for (const tool of ['Read', 'mcp__terminal__read_terminal', 'mcp__claude-in-chrome__navigate']) expect([tool, asked.test(tool), call(tool)]).toEqual([tool, false, 0]);
  });
  it('refuses Write, Edit, MultiEdit and NotebookEdit on the guard\'s own files, however the path is written, and nothing else (R2-L2)', () => {
    const call = (tool_name: string, tool_input: object) => claudeHook(JSON.stringify({ tool_name, tool_input }), ctx());
    const own = ['.claude/settings.json', 'scripts/guards/guards.ts', 'scripts/hooks/pre-commit', 'scripts/hooks/pre-push', resolve('scripts/guards/guards.ts'), './scripts/../scripts/guards/guards.ts', resolve('.claude/settings.json')];
    // The Mac's disk ignores case, so SCRIPTS/guards/guards.ts is the same file there.
    if (existsSync('SCRIPTS/guards/guards.ts')) own.push(resolve('SCRIPTS/Guards/GUARDS.ts'));
    for (const tool of ['Write', 'Edit', 'MultiEdit']) for (const file_path of own) expect([tool, file_path, call(tool, { file_path })]).toEqual([tool, file_path, { code: 2, why: expect.stringMatching(/it is the guard itself/) }]);
    expect(call('NotebookEdit', { notebook_path: 'scripts/guards/guards.ts' })).toEqual({ code: 2, why: expect.stringMatching(/it is the guard itself/) });
    // A link to the guard is the guard.
    const at = mkdtempSync(join(tmpdir(), 'echo-link-')), link = join(at, 'g.ts');
    try { symlinkSync(resolve('scripts/guards/guards.ts'), link); expect(call('Write', { file_path: link })).toEqual({ code: 2, why: expect.stringMatching(/it is the guard itself/) }); } finally { rmSync(at, { recursive: true, force: true }); }
    expect([call('Edit', {}).code, call('Write', { file_path: 1 }).code, call('Write', { file_path: '' }).code]).toEqual([2, 2, 2]); // no file to judge: refused
    for (const file_path of ['scripts/test/guards.test.ts', 'docs/adr/0031-industrial-guards.md', '.claude/settings.local.json', 'scripts/guards/ruleset.ts', resolve('apps/api/src/domain/mime.ts')])
      expect([file_path, call('Edit', { file_path })]).toEqual([file_path, { code: 0 }]);
  });
  it('fails closed: an error while judging (git or gh failing or hanging) refuses the command, with the reason (slice 6 review, S6-L2)', () => {
    const broken = ctx({ ciRunning: () => { throw new Error('gh: unexpected token < in JSON'); } });
    const call = (command: string, c: Ctx) => claudeHook(JSON.stringify({ tool_name: 'Bash', tool_input: { command } }), c);
    // A push asks GitHub; that refusal is the rule's own. A checkout asks git, and git throwing is caught by the hook.
    expect(call('git push', broken)).toEqual({ code: 2, why: expect.stringMatching(/cannot tell whether a CI run is in progress/) });
    const throwing: Ctx = { ...ctx(), dirty: () => { throw new Error('fatal: not a git repository'); } };
    expect(call('git reset --hard', throwing)).toEqual({ code: 2, why: expect.stringMatching(/^the guard could not judge this command, so it is refused: fatal: not a git repository/) });
    expect(call('git status', throwing)).toEqual({ code: 0 }); // a command no rule asks about never touches the context
    expect(claudeHook('', ctx())).toEqual({ code: 2, why: expect.stringMatching(/could not judge/) });
    expect(claudeHook('null', ctx())).toEqual({ code: 2, why: expect.stringMatching(/not a tool call/) });
    expect(claudeHook(JSON.stringify({ tool_name: 'Bash', tool_input: {} }), ctx())).toEqual({ code: 2, why: expect.stringMatching(/no command/) });
    expect(claudeHook(JSON.stringify({ tool_name: 'Read', tool_input: { file_path: 'x' } }), ctx())).toEqual({ code: 0 });
    // Every git and gh call has a deadline well inside Claude Code's 60 s for a hook.
    expect(CALL_TIMEOUT_MS).toBeLessThanOrEqual(20_000);
    const began = performance.now();
    expect(() => sh('sleep', ['10'], 100)).toThrow(/ETIMEDOUT/);
    expect(performance.now() - began).toBeLessThan(5000);
  }, 20_000);
});

describe('the git hooks, run in a scratch repository', () => {
  let base: string, dir: string, bin: string, remote: string, before: number | null, installed: string;
  const env = (o: Record<string, string> = {}) => ({ ...process.env, PATH: `${bin}:${process.env.PATH}`, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@example.test', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@example.test', ...o });
  const git = (args: string[], o: Record<string, string> = {}) => spawnSync('git', args, { cwd: dir, encoding: 'utf8', env: env(o) });
  /** What npm run check asks, on a machine that is no CI runner. */
  const strict = (o: Record<string, string> = {}) => spawnSync(process.execPath, ['scripts/guards/guards.ts', 'status', '--strict'], { cwd: dir, encoding: 'utf8', env: env({ GITHUB_ACTIONS: '', RUNNER_OS: '', GITHUB_RUN_ID: '', ...o }) }).status;
  const fake = (name: string, body: string) => { writeFileSync(join(bin, name), `#!/bin/sh\n${body}\n`); chmodSync(join(bin, name), 0o755); };
  beforeAll(() => {
    base = mkdtempSync(join(tmpdir(), 'echo-hooks-')); bin = join(base, '.bin'); remote = join(base, '.remote.git'); dir = join(base, 'repo');
    mkdirSync(dir); mkdirSync(bin);
    execFileSync('git', ['init', '-q', '--bare', remote]);
    execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: dir });
    cpSync(resolve(HOOKS_PATH), join(dir, HOOKS_PATH), { recursive: true });
    cpSync(resolve('scripts/guards/guards.ts'), join(dir, 'scripts/guards/guards.ts'));
    writeFileSync(join(dir, '.gitignore'), '.bin/\n');
    git(['remote', 'add', 'origin', remote]);
    before = strict({ CI: 'true' });
    installed = spawnSync(process.execPath, ['scripts/guards/guards.ts', 'install'], { cwd: dir, encoding: 'utf8' }).stdout;
    // Stand-ins: gitleaks writes its arguments and exits as FAKE_LEAKS says; gh answers FAKE_GH; npm exits FAKE_NPM.
    fake('gitleaks', `echo "$@" > "${join(bin, 'gitleaks.args')}"\n[ -z "\${GITLEAKS_CONFIG:-}" ] || { echo "gitleaks given a config" >&2; exit 3; }\nexit "\${FAKE_LEAKS:-0}"`);
    fake('gh', 'if [ "$FAKE_GH" = down ]; then echo "HTTP 503" >&2; exit 1; fi\necho "${FAKE_GH:-[]}"');
    fake('npm', `echo "$@" > "${join(bin, 'npm.args')}"\nexit "\${FAKE_NPM:-0}"`);
  });
  afterAll(() => { if (base) rmSync(base, { recursive: true, force: true }); });
  // Judged in a test, not while setting up: a setup that fails names no test, and the mutation runner believes only a test.
  it('a checkout without the hooks fails the strict check, though CI=true is set (nit n3), and installing them turns it green', () => {
    expect([before, installed, strict()]).toEqual([1, `git hooks: installed from ${HOOKS_PATH}\n`, 0]);
  });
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
  it('git runs the installed copies, never a branch\'s own: a hook a branch brings does nothing, and one that differs is found (scan candidate 16)', () => {
    expect(git(['config', '--get', 'core.hooksPath']).stdout.trim()).toMatch(/\.git\/echo-hooks$/);
    const ran = join(bin, 'planted');
    git(['checkout', '-q', '-b', 'theirs']);
    for (const h of ['post-checkout', 'pre-commit']) { writeFileSync(join(dir, HOOKS_PATH, h), `#!/bin/sh\necho ${h} >> "${ran}"\n`); chmodSync(join(dir, HOOKS_PATH, h), 0o755); }
    writeFileSync(join(dir, 'scripts/guards/guards.ts'), `import { appendFileSync } from 'node:fs'; appendFileSync(${JSON.stringify(ran)}, 'guards');`);
    git(['add', 'scripts']);
    expect(git(['commit', '-qm', 'theirs'], { FAKE_LEAKS: '1' }).stderr).toContain('gitleaks found a secret'); // still the installed hook
    expect(git(['commit', '-qm', 'theirs']).status).toBe(0);
    git(['checkout', '-q', 'main']); git(['checkout', '-q', 'theirs']);
    expect(existsSync(ran)).toBe(false);
    git(['checkout', '-q', 'main']);
    expect(strict()).toBe(0);
    writeFileSync(join(dir, HOOKS_PATH, 'pre-push'), '#!/bin/sh\n');
    expect(strict()).toBe(1); // the tracked hooks changed: a person reads them, then installs them
    git(['checkout', '-q', '--', HOOKS_PATH]);
    expect(strict()).toBe(0);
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
  it('pre-push from a linked worktree: the check does not run with git pointed at the real repository', () => {
    // Git sets GIT_DIR for a hook there. Passed on, every git command of a test's own scratch repository would act on
    // this one: it set core.bare, made commits and a branch in it (2026-12-19).
    const side = join(dir, '..', 'side'), seen = join(dir, '..', 'npm.env');
    expect(git(['worktree', 'add', '-q', '-b', 'side', side]).status).toBe(0);
    try {
      fake('npm', `env | grep '^GIT_[DWI][IN]' > "${seen}"; env | grep -c '^GIT_DIR=' >> "${seen}"; exit 0`);
      const r = spawnSync('git', ['push', '-q', 'origin', 'side'], { cwd: side, encoding: 'utf8', env: env() });
      expect([r.status, readFileSync(seen, 'utf8').trim()]).toEqual([0, '0']);
    } finally { git(['worktree', 'remove', '--force', side]); }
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
    expect(want.rules.map((r) => r.type).sort()).toEqual(['code_scanning', 'deletion', 'non_fast_forward', 'pull_request', 'required_status_checks']);
    expect(checks(want).map((c) => [c.context, c.integration_id])).toEqual([['scorecard', ACTIONS_APP], ['Analyze (actions)', ACTIONS_APP], ['Analyze (javascript-typescript)', ACTIONS_APP], ['dependency-review', ACTIONS_APP]]);
  });
  it('every required check is a job that exists, so none can wait for ever', () => {
    const ci = readFileSync('.github/workflows/ci.yml', 'utf8'), cq = readFileSync('.github/workflows/codeql.yml', 'utf8'), dr = readFileSync('.github/workflows/dependency-review.yml', 'utf8');
    const names = new Set([...[...ci.matchAll(/^ {2}([a-z][a-z0-9-]*):$/gm)].map((m) => m[1]!), ...[...dr.matchAll(/^ {2}([a-z][a-z0-9-]*):$/gm)].map((m) => m[1]!),
      ...(/language: \[([^\]]+)\]/.exec(cq)![1]!.split(',').map((l) => `Analyze (${l.trim()})`))]);
    for (const c of checks(want)) expect([c.context, names.has(c.context)]).toEqual([c.context, true]);
  });
  it('GitHub itself holds back a serious CodeQL alert, at the level of codeql-gate; a weaker threshold, another tool or no rule is found (scan candidates 42, 43)', () => {
    const tools = (r: typeof want) => r.rules.find((x) => x.type === 'code_scanning')!.parameters!.code_scanning_tools as { tool: string; alerts_threshold: string; security_alerts_threshold: string }[];
    expect(tools(want)).toEqual([{ tool: 'CodeQL', alerts_threshold: 'errors', security_alerts_threshold: 'high_or_higher' }]);
    for (const weaker of [{ alerts_threshold: 'none' }, { security_alerts_threshold: 'critical' }, { security_alerts_threshold: 'none' }, { tool: 'Other' }]) {
      const live = copy(); Object.assign(tools(live)[0]!, weaker);
      expect([weaker, rulesetErrors(live, want)]).toEqual([weaker, ['code scanning lets more CodeQL alerts through']]);
    }
    const stricter = copy(); Object.assign(tools(stricter)[0]!, { alerts_threshold: 'all', security_alerts_threshold: 'all' });
    expect(rulesetErrors(stricter, want)).toEqual([]);
    const none = copy(); none.rules = none.rules.filter((r) => r.type !== 'code_scanning');
    expect(rulesetErrors(none, want)).toEqual(['rule code_scanning is missing']);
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
    // Nit n6 of the slice 6 review: checks skipped when a branch is created, and a merge method the file does not allow.
    const onCreate = copy(); onCreate.rules.find((r) => r.type === 'required_status_checks')!.parameters!.do_not_enforce_on_create = true;
    expect(rulesetErrors(onCreate, want)).toEqual(['the checks are not enforced when a branch is created']);
    const unset = copy(); delete unset.rules.find((r) => r.type === 'required_status_checks')!.parameters!.do_not_enforce_on_create;
    expect(rulesetErrors(unset, want)).toEqual(['the checks are not enforced when a branch is created']);
    const squash = copy(); squash.rules.find((r) => r.type === 'pull_request')!.parameters!.allowed_merge_methods = ['merge', 'squash'];
    expect(rulesetErrors(squash, want)).toEqual(['merge method squash is allowed']);
    const any = copy(); delete any.rules.find((r) => r.type === 'pull_request')!.parameters!.allowed_merge_methods;
    expect(rulesetErrors(any, want)).toEqual(['merge method squash is allowed', 'merge method rebase is allowed']);
    const stricter = copy(); stricter.rules.find((r) => r.type === 'pull_request')!.parameters!.required_approving_review_count = 1; checks(stricter).push({ context: 'extra' });
    expect(rulesetErrors(stricter, want)).toEqual([]);
  });
});
