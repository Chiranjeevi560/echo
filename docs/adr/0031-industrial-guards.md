# ADR 0031: Industrial guards: rules that machines enforce

Status: Accepted, 2026-12-08. Records the product owner's decision of 2026-12-06 ("add all guards and walls",
`docs/BACKLOG.md`, "After slice 2: industrial guards") and the owner's answers of 2026-12-08 in the slice 6 builder
session: install gitleaks and turn the git hooks on; the owner adds `.claude/settings.json`; the ruleset is applied
after slice 6 lands. Built in Wave 5A, slice 6.

## Context

Rules written only in words were broken: a `git stash` swept uncommitted work away (2026-12-07), an advisor push
cancelled CI run 47602462395 (`cancel-in-progress`), a scraped page carrying Google's keys was committed without a
scan, and a builder was given new scope before the gates passed. Google's presubmit and submit queue and Meta's
land-blocking checks make a rule impossible to break rather than asking people to remember it.

## Decision

1. **One guard, three doors.** `scripts/guards/guards.ts` holds the rules as pure functions (Node only, no imports),
   used by the Claude Code `PreToolUse` hook (`claude`), the git `pre-commit` and `pre-push` hooks
   (`scripts/hooks/`), and `npm run check` (`status --strict`).
2. **The rules** (each refuses, never warns):
   - `git stash` in any form but `list` and `show`, wrapped or not (`sh -c`, `eval`, `-C`, env prefixes).
   - `git checkout`, `git restore` (not `--staged` alone) or `git reset --hard` over a file with uncommitted changes,
     and `git clean -f` over untracked files.
   - `git add -A`, `--all`, `-u`, `.`, `:/` or `*`, and `git commit -a`: files are committed by name.
   - `--no-verify` on commit, push, merge or rebase; `core.hooksPath` moved anywhere but `scripts/hooks`, unset, or
     overridden with `-c`.
   - A forced, mirror or delete push, and any push while a CI run on the branch is queued, waiting or in progress.
     When GitHub cannot be asked, the push waits (fail closed).
   - The pre-commit hook scans the staged change with gitleaks 8 (`--ignore-gitleaks-allow`, no config, a person's
     `GITLEAKS_CONFIG` cleared, a `.gitleaks.toml` in the folder refused) and refuses staged files that hold secrets
     by their kind (`.env*` but `.env.example`, keys, keystores, `credentials.json`, `settings.local.json`, `.npmrc`).
   - The pre-push hook refuses a push while CI runs on the target branch, then runs `npm run check`.
3. **Turned on by default.** `npm install` runs `prepare`, which points git at `scripts/hooks`; `npm run hooks` does it
   by hand. `npm run check`'s `guards` step fails on a checkout whose hooks are off (CI's fresh checkout excepted: there
   the jobs are the guard).
4. **The Claude Code hook.** The owner adds this file as `.claude/settings.json` (the auto-mode classifier refused the
   builder's write of agent settings, and the owner chose to add it). It only adds a check:

   ```json
   {
     "hooks": {
       "PreToolUse": [
         { "matcher": "Bash", "hooks": [ { "type": "command", "command": "node \"$CLAUDE_PROJECT_DIR/scripts/guards/guards.ts\" claude", "timeout": 60 } ] }
       ]
     }
   }
   ```

   The repository has no `.claude/settings.json` today (checked 2026-12-12), so the file above is the whole file: one
   `PreToolUse` entry and nothing else. It sets no permission, no `allow` or `deny` list, no mode and no environment,
   so it can only add a refusal. If the owner's copy already holds other settings, add only this entry to its
   `hooks.PreToolUse` list and change nothing else. Red then green on 2026-12-12 with this exact command:
   `{"tool_name":"Bash","tool_input":{"command":"git stash"}}` on standard input exits 2 with the reason, and
   `git status` exits 0.
5. **The ruleset as code.** `.github/rulesets/default-branch.json`: no bypass actors; deletion and force pushes
   refused; a pull request for every change, stale approvals dismissed, threads resolved; required checks
   `scorecard`, `Analyze (actions)`, `Analyze (javascript-typescript)` and `dependency-review`, each only from GitHub
   Actions (integration 15368), on a branch up to date with the base (strict). `scripts/guards/ruleset.ts --apply`
   writes it; `--check` fails when the live ruleset is weaker. GitHub offers a merge queue only to organisation-owned
   repositories, so strict up-to-date checks stand in for it while the repository belongs to a user.
   The owner is the only collaborator and GitHub refuses approval of one's own pull request, so the ruleset requires
   0 approving reviews: the required checks are the gate, and a pull request merges once they are green (proved by a
   merge after the ruleset was applied; see the work log). **Recovery when a required check is stuck** (a GitHub
   outage, a renamed job): the owner, as repository admin, sets the ruleset's enforcement to "Evaluate" (Settings,
   Rules, Rulesets, "protect default branch") or runs `gh api -X PUT repos/<owner>/<repo>/rulesets/<id> -f
   enforcement=evaluate`, lands the fix through a pull request, then runs `node scripts/guards/ruleset.ts --apply`
   and `--check` to restore "active". No bypass actor is ever added. `--check` fails on a live ruleset with a bypass
   actor or with any enforcement but "active", so an "evaluate" left in place shows up the next time it runs. It
   reads the live ruleset over the GitHub API, so it is run by hand and is not a step of `npm run check`.
6. **Proof.** `scripts/test/guards.test.ts` runs every rule both ways, the Claude hook's exit 2, and both git hooks
   for real in a scratch repository (stand-in gitleaks, gh and npm). The CI `secret-scan` job runs
   `scripts/guards/prove-precommit.sh` with the pinned gitleaks: a token made at run time is refused, then the same
   file without it is committed. Planted bugs in `db/test/mutate.ts` break each rule, the hooks and the ruleset check.

## Amendment: the review of slice 6 (`docs/reviews/wave-5a-slice-6.md`)

- **S6-L1.** The wrapped and indirect forms are refused too: a shell flag that ends in `c` (`bash -lc`, `sh -xc`),
  the options of `env`, `sudo`, `nice` and the other prefixes (`env -i`, `sudo -u me`), git configuration set through
  `GIT_CONFIG_*` or `GIT_CONFIG_PARAMETERS` (wherever it is assigned) or `--config-env`, an alias made with
  `git -c alias.*` or `git config alias.*`, a push refspec that starts with `+` (forced) or `:` (delete), and
  `git switch -f` or `--discard-changes` over uncommitted work.
- **S6-L2.** Once it has started, the Claude Code hook fails closed: Claude Code runs a command on any exit but 2, so input
  that is not a tool call and any error while judging (git or gh failing, or answering nonsense) now exit 2 with the reason.
  A guard that could not start still let the command run (corrected below, R-L2). Every
  git and gh call the guards make has a 20-second deadline (`CALL_TIMEOUT_MS`), inside the hook's 60 seconds.
- **S6-L4.** `npm run check` (`scripts/supply-chain.ts`) fails unless each required check of the ruleset is posted by
  exactly one job across all workflows (matrix names expanded; a name it cannot read is refused), so a pull request
  cannot add a second job named like a gate. It runs inside the same pull request, so it is a tripwire, not a wall:
  CODEOWNERS with owner review on `.github/**`, `scripts/guards/**`, `scripts/score-rules.ts` and `db/test/mutate.ts`
  follows once a second reviewer exists (D11-19), and until then the advisor reads every diff under `.github/`.
- **S6-L5.** The scorecard times each mutation shard from the CI run (`shardMetric`) and fails the gate when one takes
  more than 80% of the slow job's `timeout-minutes` (40 of 50), or when its times cannot be read, as Google gives each
  test size a time budget inside the hard limit.
- **Nit n3.** `status --strict` excuses a checkout without hooks only on a GitHub Actions runner (`GITHUB_ACTIONS`,
  `RUNNER_OS` and `GITHUB_RUN_ID` set), not on `CI=true`; it is best effort, not a proof of CI.
- **Nit n6.** `ruleset.ts --check` also fails when the live ruleset skips the checks on branch creation
  (`do_not_enforce_on_create`) or allows a merge method the file does not (`allowed_merge_methods`).

### Amendment: the recheck of slice 6 (2026-12-13)

- **S6R-L2.**
  - The supply-chain checks read `.github/workflows/*.yaml` as well as `*.yml`, because GitHub runs both. That covers
    action pins, no auto-merge, and one job per required check.
  - A job name that holds an expression the check cannot evaluate (`${{ format(...) }}`, or any expression other than
    one matrix value it expands) is refused, not taken literally.
- **Nit 6.** CI runs 16 mutation shards, not 15. The slowest shard took 35.5 of its 40-minute budget, and this round
  adds 18 planted bugs.

### Amendment: recheck 2 of slice 6, and the security scan (2026-12-19)

- **Installed hooks (candidate 16).** `core.hooksPath` used to name the tracked `scripts/hooks`, so checking out another
  branch ran that branch's hooks. `npm run hooks` now copies the hooks and the guard into `<git dir>/echo-hooks` and
  points git there. `npm run check` fails when the copies differ from the tracked files: read the change, then run
  `npm run hooks`.
- **Options as git reads them (candidate 48).** Long options cut short (`--no-ver`) and bundled short ones (`-uf`) are
  judged as git would. A command name built at run time may not carry a judged git command.
- **The judge of a pull request (candidates 42, 43).** The ruleset file gains GitHub's own CodeQL rule, which no file of
  a pull request can change. The guard refuses `gh pr merge --admin` or `--auto` and API writes to rulesets and merges. The live
  ruleset has the rule only once the product owner runs `node scripts/guards/ruleset.ts --apply`; until then `--check`
  says so. A second person's review of workflow files stays with D11-19.
- **The temp sweep (candidates 17, 18, 44)** touches only folders this user owns and nobody else can open.
- **A push from a linked worktree** runs the check without git's own variables (`GIT_DIR` and its kin). With them set, the
  tests' scratch repositories were the real one: a push on 2026-12-19 set `core.bare` and made commits and a branch in it.
- **Job names are read as YAML**, so quoting, anchors and flow style cannot hide a second `scorecard` (S6R2-L2).
- **Shards.** Planted bugs are dealt by measured cost (`db/test/mutation-costs.json`), not round-robin, and there are 20
  shards. The same shard differs by runner: shard 2 took 24.6 and 34.9 minutes in two runs, shard 12 took 28.8 and 36.2.
  So the budget needs headroom beyond the dealing.

### Amendment: the review of slice 7 (2026-12-20)

- **The live ruleset has the CodeQL rule.** The advisor ran `node scripts/guards/ruleset.ts --apply`, reporting the product
  owner's yes; `--check` in the builder's session then said the live ruleset is at least as strict as the file (exit 0).
- **Merges and rules through the API (S7-L6).** The guard allowed what the last amendment said it refused. It now refuses
  `gh api` writes to `pulls/<n>/merge` and `merges`, and a GraphQL call that is a mutation or whose query it cannot read (a
  file, standard input, `--input`, a shell variable).
- **`env -S` inside a cluster of flags** (`env -iS 'git stash'`) was refused already, but no test noticed the rule; one does now.

### Amendment: the recheck of slice 7 (2026-12-20)

- **Ordinary shell forms (R-L1).** The guard now looks past shell keywords (`if`, `while`, `!`, `{`, `function f {`),
  wrappers (`timeout`, `caffeinate`, `setsid`, `ionice`, `watch`) and redirections wherever they stand, and opens what `find -exec`
  runs and what `<<<` hands to a shell. It refuses a `gh api` write whose path is worked out at run time, any write to
  `git/refs`, a percent-encoded or `?`-tailed merge path, `gh alias set` and `import`, and a `curl` or `wget` write to
  `api.github.com`. It refuses shell commands that replace or delete its own files (`.claude/settings.json`,
  `scripts/guards/guards.ts`, the hooks and their installed copy). Those change in an editor, in a reviewed commit.
- **A guard that cannot start (R-L2).** S6-L2 said the hook fails closed. It did not when `node` could not run the file: no
  file, a syntax error or an old Node exits 1, and Claude Code then runs the command. The hook's command is to end in
  `|| exit 2`. It is also to be asked about Monitor, the app's terminal tool and the git tools of MCP servers; a git tool
  that does more than read is refused, because the guard cannot see its command. `CLAUDE_HOOK` in `guards.ts` holds the exact
  matcher and command, and tests run it. `.claude/settings.json` holds exactly that since 2026-12-21, with the product owner's
  yes in the builder's session, and a test fails if the two differ.
- **The limits that remain.** The guard reads text. It does not see into another interpreter's string (`python3 -c`,
  `node -e`), text piped into a shell (`echo … | sh`), a script run from a file, shell functions and aliases defined earlier, a
  file of its own reached after `cd`, a `curl` whose host is a variable, a `gh` extension, or an interpreter that writes a
  file. The ruleset, CI and review are the line behind it.
- **A planted bug is caught only on confirmed evidence (R-M1, R-L4).** The runner runs the named test again on the planted
  code, where it must fail, and on the clean code, where it must pass, and prints both answers. If either is wrong it
  judges afresh, at most three times, and then counts the bug as survived. A failure that came only from a hook is no
  catch, in Vitest, Jest or Playwright. These reruns test a catch; they never turn a failing suite green (ADR 0016).
- **Shards.** The reruns cost 3 to 5 seconds for a unit test and 20 for a browser test on the builder's Mac, about 4 minutes a
  shard. With 62 more planted bugs, CI runs 24 shards instead of 20, to keep the slowest inside its 40-minute budget.

### Amendment: the final review of slice 7 (2026-12-22)

- **What the shell works out at run time (F2, R2-L1).** The guard read `$'stash'` as a variable, and lost a substitution in
  an argument, so `git $'stash'`, `git push origin $'+main'` and `git $(echo stash)` passed. It now reads `$'…'` (with its
  escapes) and `$"…"` as the quotes they are, and keeps a `$()` stand-in where a substitution stood. A `$` or backquote the
  shell takes as it is (single-quoted, escaped, in `$'…'`) is kept apart from one it expands, so the rules below see only
  the second. A git subcommand or option worked out at run time is refused, and for the commands a rule judges (stash,
  add, commit, push, merge, rebase, config, checkout, restore, switch, reset, clean) so is any word: `git add $F` is `git
  add -A` when F is `-A`. Only a commit's message may be worked out, and only in double quotes (`-m "$C"`): outside them
  the shell splits it into words, so `-m $C` could add `--no-verify`. A GraphQL query that holds an expanded
  `$` or backquote anywhere (`query=" $Q"`, `"mut$Q"`) is refused; a GraphQL variable in single quotes passes. The
  amendment of 2026-12-20 said a shell variable in a query was refused; one after a space was not, until now.
- **The tools that write a file (R2-L2).** The guard now refuses Write, Edit, MultiEdit and NotebookEdit on its own files,
  found through links, `..` and, on the Mac, any case. Claude Code asks the guard about a tool only when the matcher in
  `.claude/settings.json` names it, and the matcher does not name these four, so the rule is written and tested but not
  yet asked. The product owner decides whether to add them. Once added, only the product owner can change the guard,
  by hand.
- **Limits named here, for the hardening before launch (R2-L3, F2).** The guard does not open these interpreters and
  wrappers, as it opens `sh -c`: `fish -c`, `busybox sh -c`, `script -q /dev/null git stash`, `awk 'BEGIN{system("…")}'`
  and `osascript -e`. They join `python3 -c` and `node -e` in the list above. A run of the planted-bug runner stopped
  early can leave a test database running and its folder behind, even with no planted bug in the clean-up code, because
  `reaper.test.ts` makes them outside the runner's root. The GitHub ruleset, with no bypass, is the wall behind the guard.
  No more guard parsing is built for these this round; `docs/BACKLOG.md` holds them.
- **More limits, found by final review 2 (N4, 2026-12-24).** These pass the guard, and passed it before slice 7 too: a line
  continuation (`git \` with `stash` on the next line), a substitution in double quotes (`echo "$(git stash)"`),
  `git commit -mm "$X"`, brace expansion (`git s{t,}ash`), some `gh` commands with a word worked out at run time, and
  `git log --output=…` or `git read-tree --reset -u` over files. `docs/BACKLOG.md` holds the list, the line continuation first.

## Consequences

- After the ruleset is applied, the builder, the advisor and Dependabot all land through pull requests; a direct push
  to the default branch is refused. `docs/WORKFLOW.md` says so.
- A push now takes as long as `npm run check` (minutes). That is the presubmit's cost, as at Google.
- A guard is a parser of shell text, not a sandbox: it errs towards finding git, so a command that merely mentions
  `git stash` in a quoted argument passes, and one that starts a heredoc line with it is refused.
- It opens what a shell would run as a command line: `sh -c`, `bash -lc`, `eval`, and `env -S` / `--split-string`
  (slice 6 recheck, nit 1). It cannot see into another interpreter's string (`python3 -c "os.system('git stash')"`,
  `node -e`). That is the limit of any guard that reads text, and the ruleset and review are the line behind it.
- Git has no hook for `stash`, `checkout` or `add`, so for people outside Claude Code those three rules rest on the
  ruleset and review, not on a local hook.
