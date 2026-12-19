# How Echo is built: the fixed workflow

Owner rule (2026-12-05): "for every iteration we are changing the plan, so the builder chat gets confused and the
goal moves further away." This file fixes the process. Every chat reads it before starting. It changes only by an
owner decision recorded in an ADR, never in the middle of a wave.

## 1. The goal does not move

- **What to build**: `docs/ECHO_MASTER_BLUEPRINT.txt`, `docs/DOMAIN_MASTERY_MATRIX.md` (the scoreboard),
  `docs/BRIEF_CROSSWALK.md` (which wave owns which item) and `docs/standards/BIG_THREE_PARITY.md` (the closed
  register of published standards). Nothing outside these is in scope.
- **Order**: 2C (done), 5A, 6, 3, 4, 5B (ADR 0015). Launch happens when the owner's accounts, domain, counsel and
  testers are ready, whatever wave is running then.
- **The aim of every answer**: what Apple, Google and Meta actually publish and do, proven by a test in CI.

## 2. Who does what

| Role | What it does | What it never does |
|---|---|---|
| Owner | Decides product questions, approves exceptions, does outside tasks (accounts, counsel) | — |
| Advisor (one chat) | Writes the one prompt per wave; answers the builder's questions; keeps the register, backlog and docs (and the scripts that check docs: matrix score, crosswalk); checks every claim against the repo and CI | Edits application code or tests; changes scope during a wave; writes in the folder while a builder runs |
| Builder (one chat at a time) | Builds the wave; passes the six gates in `CLAUDE.md`; pushes; reports | Adds scope; skips, retries or loosens a test; starts the next wave on its own |
| Reviewer (fresh chat) | Reviews everything since the last reviewed commit; read-only | Edits files |

**Only one chat writes in the folder at a time.** The advisor commits docs only between waves, when the builder
has reported "CI green, stopped" and `git status` is clean.

## 3. The life of a wave

1. **Start.** The advisor writes **one** builder prompt from the template in section 5. Its scope is exactly: the
   open findings of the last review, then the crosswalk rows whose Wave column names this wave, then the backlog
   items scheduled for this wave in `docs/BACKLOG.md`. The prompt is frozen once sent.
2. **Build.** The builder works through the scope. Every builder message ends with one status line:
   `STATUS: RUNNING`, `STATUS: QUESTION — <one question>` or `STATUS: CI GREEN, STOPPED`.
   Right before the status line, every builder and reviewer message carries a **STANDARDS block** (owner decision
   2026-12-05: proof, not claims):
   - `Read:` the files read for this message, at a commit sha;
   - `Bar:` the Apple, Google or Meta source (register id, HIG or Material page, ADR) each change follows;
   - `Proof:` the test names and the GitHub CI run number;
   - `Not met:` anything below the bar, or `none`.
   - A test that was skipped or not run locally before a push (for example pgvector without the extension) is named
     under `Not met` as unproven until CI runs it (review 2026-12-07, L10).

   A claim without a test name or a run number counts as not done. The advisor checks every claim on GitHub and in
   the files before relaying it to the owner.
3. **Questions.** When the builder asks, the owner pastes the question to the advisor. The advisor answers **only
   that question** with the smallest decision that unblocks it, and says if it needs an owner decision. Nothing else
   is pasted into a running builder.
4. **New ideas during a wave** (from the owner, research, a reel, another AI, the advisor) go to `docs/BACKLOG.md`,
   or to `docs/standards/REGISTER_GAPS.md` for a standard. They are scheduled at the next boundary, never pushed
   into the running wave.
5. **Close.** The builder passes all six gates, pushes, confirms GitHub Actions is green on every job, recomputes
   the matrix and the wave scorecard, writes the work log, and ends with `STATUS: CI GREEN, STOPPED` and the list of
   changed files.
6. **Boundary.** The advisor checks the claims against the repo and CI, commits its docs (register, backlog
   scheduling, ADRs for owner decisions), and hands the owner the reviewer prompt.
7. **Review.** A fresh reviewer chat reviews everything since the last reviewed commit and writes
   `docs/reviews/<wave>.md`. Its findings open the next wave's prompt (step 1).

### Machine guards (ADR 0031)

The rules above that a machine can check are checked: no `git stash`, no sweeping `git add`, no checkout over
uncommitted work, no `--no-verify`, no push while a CI run on the branch is unfinished, a gitleaks scan of every
commit and `npm run check` before every push (`scripts/guards/guards.ts`, the Claude Code hook and `scripts/hooks/`).
Git runs an installed copy of the hooks that no branch can change: after a change to `scripts/hooks/` or the guard, read
it, then run `npm run hooks` (ADR 0031, amendment of 2026-12-19).
Once the ruleset of ADR 0031 is applied, every chat lands its work through a pull request whose required checks are
green; nobody pushes to the default branch.

## 4. When something is stuck (a "hunt")

A failure with an unknown cause (like the Firefox crash of 2026-12-04, which took seven rounds) follows a fixed path,
so the builder is not given new directions each round:

1. Reproduce it where CI runs, and record the failure rate.
2. Split the problem (subtract one step at a time from the failing case) for at most **three rounds**.
3. If the cause is in Echo: fix it in the app, prove it over at least 20 runs, never by changing the test.
4. If the cause is outside Echo (a browser, a tool, a service): write the smallest repro and a bug draft in the work
   log, then quarantine only the affected part under ADR 0016 (tag, bug link, 90-day expiry, non-blocking job that
   still counts the failure).
5. After three rounds with no cause: stop, write what is known in the work log, and ask the owner with
   `STATUS: QUESTION`. Every long command has a time limit, and background loops are stopped at the end.

## 5. Templates

**Builder prompt (one per wave):**

> Continue Echo in /Users/Chiranjeevi/echo. Read CLAUDE.md, docs/WORKFLOW.md, docs/BIGTECH_MASTER_PROMPT.md,
> docs/DOMAIN_MASTERY_MATRIX.md, docs/adr/README.md, docs/BACKLOG.md and the newest docs/WORK_LOG.md entries.
> Wave <N>. Scope, in this order and nothing else: (1) the open findings in docs/reviews/<last>.md; (2) the
> crosswalk rows with Wave <N>; (3) the backlog items scheduled for Wave <N>. For each item, update its matrix
> control in the commit that proves it. Pass the six gates at 95 or better, push only when CI is green, recompute
> the matrix and the scorecard, log the work, and end every message with the STANDARDS block and a STATUS line as docs/WORKFLOW.md says.
> If something is stuck, follow section 4 of docs/WORKFLOW.md.
> Echo's default bar is Apple, Google and Meta practice: every line of code, animation, haptic, algorithm, query and test is judged against what those three publish and against docs/standards/BIG_THREE_PARITY.md; anything below it is a finding to fix, never an accepted trade-off.

**Reviewer prompt:**

> Review Echo in /Users/Chiranjeevi/echo: everything after commit <sha>. Read CLAUDE.md, docs/WORKFLOW.md and
> docs/BIGTECH_MASTER_PROMPT.md first. Do not edit any file except your report, docs/reviews/<wave>.md. Check the
> diff from four angles (security, concurrency and database, performance, cross-phase continuity); run every
> claimed proof; check the matrix, scorecard and crosswalk against CI; check each item in the "for the reviewer"
> list of docs/BACKLOG.md. Report findings by severity (High, Medium, Low) with file and line, and say which of the
> six gates fail. Optionally run the ponytail-audit skill once as extra input; reject any finding that would remove
> something an ADR, the matrix or the register requires. Check every test for quality: would it fail if the behaviour
> broke? (the "for the reviewer" list of docs/BACKLOG.md).
> Echo's default bar is Apple, Google and Meta practice: every line of code, animation, haptic, algorithm, query and test is judged against what those three publish and against docs/standards/BIG_THREE_PARITY.md; anything below it is a finding to fix, never an accepted trade-off.

**Advisor answer to a builder question:**

> Answer to "<question>": <the decision>. <One line of why, naming the Big Three practice it follows.> Nothing else
> changes in the wave.
