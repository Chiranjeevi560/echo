# Review: Wave 5A slice 6 (`212eb48..35d39c7`)

Reviewer: a fresh, independent reviewer session. It is read-only except for this file. Date: 2026-12-13 (IST).

Range: `212eb48..35d39c7`, 18 commits and 43 files (+1,589 / −73). It holds:
- the slice 5 Lows N2-L1 to N2-L5 and the nits;
- CodeQL advanced setup on every pull request (Dependabot's included), and dependency review (ADR 0032);
- the industrial guards: the Claude Code hook, the git hooks and the ruleset as code (ADR 0031);
- the 10-shard and then 14-shard mutation split;
- PRs 6, 7 and 8, merged under the GitHub ruleset.

Bar: Apple, Google and Meta practice and `docs/standards/BIG_THREE_PARITY.md`.

Read first: `CLAUDE.md`, `docs/WORKFLOW.md`, `docs/BIGTECH_MASTER_PROMPT.md` Part 0, `docs/DOMAIN_MASTERY_MATRIX.md`,
`docs/BACKLOG.md`, `docs/adr/README.md`, ADRs 0016, 0025, 0030, 0031 and 0032, the slice 6 entries of
`docs/WORK_LOG.md`, and `docs/reviews/wave-5a-slice-5-recheck-2.md`.

## Summary

**Findings: 1 High, 1 Medium, 5 Low, 6 nits.**

- **High, S6-H1: the N2-L2 fix silently drops the most important security events.** This is the fix for the
  unbounded write queue. When the queue is full, or at a shutdown past its deadline, *every* event type is folded
  into one count per type. That includes sign-in failures, step-up failures, recovery codes used, SSRF blocks and
  server errors. Migration `0015` (like `0013`) refuses a count above 1 for anything but the five refusal types. So
  the whole folded count is rejected and lost, and `stats()` still reports `lost: 0`. I reproduced it: 30 server
  errors with the queue held at 10 gave 14 rows, 16 events lost, `{ shed: 16, lost: 0 }` and one `REPEATS` error line.
- **Medium, S6-M1: overflow and shed counts are attributed to whichever person or address came last.**
  - An innocent account can be paged as "probing for other people's data".
  - Its export (`app.export_me`) shows refusals that were never its own.
  - A real prober whose events land past the budget never gets a row of its own, so PROBING misses them.
- **The rest is strong work.**
  - The codeql-gate deadline logic is fail-closed in every branch I traced (§3.4).
  - CodeQL alert #12 was fixed at its cause.
  - The ruleset is live, active, with no bypass actors; its red and green proofs are on GitHub.
  - `.gitleaksignore` is clean, and the 14-shard split holds.
  - Both judged test changes (`1eb1ad8` and `90545e1`) are fair, not loosenings.
- **CI is green at HEAD.** Run 49034693150 on `35d39c7`: 23 of 23 jobs, 705 of 705 planted bugs (14 shards),
  Vitest 700, database in IST 392, browser 68, scorecard 100 / 100.
- **Gates: 1, 3, 4 and 6 are below 95** (§6), so **slice 7 must not start**. Fix S6-H1 and S6-M1 first. Each needs
  a real-database test and planted bugs. Then come back for a recheck.

## 1. Proofs re-run (real numbers)

| Proof | Result |
|---|---|
| `npm run check`, machine zone (IST, `TZ` unset), 05:10 IST | **Exit 0**, 48.0 s wall time. Every step passed: matrix, crosswalk, quarantine, migration lock, standards, skips, secrets-ignore, guards (hooks on), supply chain, openapi, mutations-fresh, typecheck, lint, lint-mobile, Vitest **698 passed and 2 skipped** (34 files; pgvector is not installed here), Jest **149 of 149** (10 suites), build, audit. Scorecard scope check: 100 in all 9 categories. |
| `TZ=Asia/Kolkata npm run check` | **Exit 0**, 46.6 s. The same counts: Vitest 698 + 2 skipped, Jest 149. |
| `npm run e2e` | **Exit 0.** Build, phone web export, then Playwright: **54 of 54 passed** (3.8 min, Chromium; CI runs the 68 across all three engines). No server left running. |
| Filtered `npm run mutate` over every planted bug that is new or changed in the range | **90 of 90 caught (filtered), exit 0**, 41.7 min. The filter covered every planted bug on `security-gates.ts`, `0015`, `clientKey.ts`, `pool.ts`, `securityLog.ts`, `secrets-ignore.ts`, `migration-lock.ts`, the git hooks, `guards.ts`, `ruleset.ts`, the ruleset file, `codeql.yml`, `dependency-review.yml`, and the slice 6 lines of `main.ts`, `server.ts` and `ci.yml`. None stale; every file was restored (`git status` clean afterwards). |
| `npm run matrix` | 338 controls; 100 verified, 35 partial, 188 not started, 15 external; overall **36**. D11 reads 13 / 6 / 4 / 1 = **64**. This equals the committed table, and `matrix --check` passed inside `npm run check`. |
| `node scripts/guards/ruleset.ts --check` (live GitHub) | **Exit 0**: "live and at least as strict as `.github/rulesets/default-branch.json`". |
| **CI run 49024852042** (push, `f0df17f`, PR 7's merge) | **Green, 23 of 23 jobs:** `check`, `native config`, browser, database in IST, mutation 1 to 14 of 14, quarantine, `codeql-gate`, `secret-scan`, zap, scorecard. |
| **CI run 49034693150** (push, `35d39c7`, HEAD) | **Green, 23 of 23 jobs.** Counted from its log: <ul><li>Vitest 700 passed (34 files);</li><li>Jest 149;</li><li>database in IST 392 passed (15 files);</li><li>browser 68 passed;</li><li>quarantine 20 of 20 passed, 0 known crashes;</li><li>mutation shards 51 × 5 + 50 × 9 = **705 of 705**; the slowest, shard 1, took 34.6 min (22:31:46 to 23:06:21) of its 50;</li><li>`secret-scan`: "127 commits scanned … no leaks found", then "pre-commit proof: red, the staged token was refused" and "green, the same file without the token was committed";</li><li>the check log prints "1 entry, each pinned to a commit with a reason; no other allow channel";</li><li>scorecard **100 / 100 (33 measured, 6 not measured)**.</li></ul> |
| CodeQL (`codeql.yml`) runs | <ul><li>49034693141 (push, `35d39c7`) and 49024851952 (push, `f0df17f`): success.</li><li>Pull request runs 49028916106 (PR 8) and 48987848402 (PR 7): success.</li><li>Dependabot runs 49025045399 (PR 1) and 49025046914 (PR 2): success.</li><li>Analyses stored for `35d39c7` in both categories, `/language:actions` and `/language:javascript-typescript`.</li><li>**0 open alerts.** Default setup is `not-configured`.</li></ul> |
| PRs 6, 7, 8 | Each was merged after its required checks passed: <ul><li>PR 6 as `add3764`: scorecard 12:42:20Z, merged 12:43:04Z;</li><li>PR 7 as `f0df17f`;</li><li>PR 8 as `35d39c7`.</li></ul> The rule-suites API shows each merge push as `pass`. |

**The builder's claims match CI and my runs:**
- 23 jobs green;
- 705 planted bugs defined, 0 stale, all caught;
- Vitest 698 + 2 locally and 700 in CI;
- the ruleset live with no bypass.

One record in the work log is stale (nit n5).

## 2. The slice 5 findings (N2-L1 to N2-L5), one by one

| Finding | Fixed? | Test that fails without the fix | Verdict |
|---|---|---|---|
| **N2-L1** /48 and NAT64 | **Yes.** <ul><li>NAT64 (64:ff9b::/96), SIIT and IPv4-compatible addresses unwrap to IPv4.</li><li>A signed-out IPv6 client is also limited per /48 at `WIDE_FACTOR` = 16 times its own limit.</li><li>Each refusal type gets at most `FIRST_ROWS` = 1,000 first rows a minute per server; the rest go into one overflow count.</li></ul> | `apps/api/test/security-log.test.ts` "1,500 /64s of one /48 share a bucket…": 16 pass and 1,484 are refused; then exactly 1,001 RATE_LIMITED rows summing to 1,484. The client-key tests are unit tests. Planted bugs in `clientKey.ts`, `server.ts` and `securityLog.ts`. | Closed as asked. **It introduces S6-M1** (overflow attribution). **S6-L3:** the /48 factor is unmeasured for India's mobile carriers. |
| **N2-L2** unbounded queue | **Partly.** <ul><li>`QUEUE_MAX` = 50,000.</li><li>Shed into one count per type.</li><li>`CLOSE_DEADLINE_MS` = 10 s.</li><li>`DATABASE_POOL_MAX` is checked (from 2 × WRITERS to 200; default 20).</li></ul> | "a stalled database fills the queue only to QUEUE_MAX…" (60,000 events at the real bound) and "shutdown waits at most its deadline…". `api.test.ts` starts `main.ts` with `DATABASE_POOL_MAX=5` and sees it refused. | **S6-H1:** the shed and shutdown paths fold non-refusal types, which the database then refuses, and the loss is not counted. The tests feed only 401 and 429 to a fake database that does not apply 0015's rule. |
| **N2-L3** 30 s hold-back assumed | **Yes, at the database.** `0015` sets PostgreSQL 17's `transaction_timeout` to `commit_within_ms` (20 s) from the stamp, unless a stricter one is already running. | `db/test/security-log.test.ts` "a transaction that writes a security event commits within the bound…", against real Postgres. Five concurrent transactions: <ul><li>held past the bound → `25P04` and no row;</li><li>`SET LOCAL '1h'` → restarted at the bound;</li><li>a stricter 500 ms kept;</li><li>in time → committed;</li><li>autocommit leaves the pooled connection's setting at `0`.</li></ul> Five planted bugs on `IF cur = 0 OR cur > bound` and the CHECK. | Sound. `transaction_timeout` ends the *session*, not just the transaction. That is fail-closed, and the migration's comment says so (25P04). See nit n4 on its cost per write. |
| **N2-L4** gitleaks allow channels | **Yes.** <ul><li>`--ignore-gitleaks-allow` in CI and in the hook.</li><li>No config of its own; `GITLEAKS_CONFIG` is unset.</li><li>A tracked `.gitleaks.toml` is refused.</li><li>`secrets-ignore.ts --check` checks every scanner file.</li></ul> | `scripts/test/secrets-ignore.test.ts` and the hook's scratch-repo test ("red … with a gitleaks config"). Planted bugs on each channel. | Closed. |
| **N2-L5** optional migrations vs later ones | **Yes.** `migration-lock.ts` fails when a numbered migration after 0012 names an object created in `optional/*.sql`. Since `bc3a09d` it compares identifiers exactly, with no pattern built from data. | `scripts/test/migration-lock.test.ts`, 10 tests; 11 planted bugs. | Closed. A name built in dynamic SQL would pass, but no migration does that. |
| Nits of round 2 | Yes | — | D08-09's full stop is in place. |

## 3. Verdicts on the ten items asked

### 3.1 `1eb1ad8`, the queue test's timeout raised to 30 s: **fair, not a loosening**

- ADR 0016 forbids a skip, a retry or a weakened assertion. This changes none of them.
- Vitest's 5 s default is a runner safety net, not a budget the test asserts. Every assertion is unchanged, and the
  test still drives 60,000 events at the real `QUEUE_MAX`. It took 1.9 s here; the commit records 5.2 s on a loaded
  CI shard.
- A 30 s ceiling still turns a hang into a red test.
- The one thing it never was is a throughput check. If the queue's speed matters (it does under S6-H1's load), that
  needs its own assertion on a fixed fake. It belongs in the S6-H1 fix, not in this timeout.

### 3.2 `90545e1`, an optional timing note in the gate test: **fair, not a loosening**

- The verdict is still asserted exactly: `^CodeQL did not analyse abc in \d+ minutes`. Only a suffix is allowed,
  ` (last request: …)`, and the gate itself writes that suffix when its final poll was aborted under load.
- The suffix (`[^)]*`, anchored with `$`) cannot hide a pass, an empty error list or another verdict.
- The hang, 5xx, 403 and unreadable-alerts cases are each still pinned by their own assertions. Their five planted
  bugs were caught in CI and in my run.

### 3.3 `a303a6e`, push-triggered CI and CodeQL on the default branch only: **no path lands code without a full CI run**

The paths into the default branch, each checked on GitHub:
- **A direct push:** refused. Rule-suite 5769127545 for `97d0511`, 2026-12-12 17:18 IST: `pull_request` fail
  ("Changes must be made through a pull request") and `required_status_checks` fail ("4 of 4 required status
  checks are expected").
- **A pull request, Dependabot's included:** `ci.yml`, `codeql.yml` and `dependency-review.yml` all run on
  `pull_request` with no branch or path filter. The four required checks must come from GitHub Actions (integration
  15368), on a branch up to date with the base (strict).
- **The merge commit:** gets the postsubmit push run (49024852042 and 49034693150 above).
- **A head commit carrying `[skip ci]`:** its required checks never report, so the pull request stays blocked
  (fail-closed).

Two caveats:
- **S6-L4.** The meaning of "scorecard" comes from the pull request's own workflow files. With 0 approvals, a pull
  request that edits `ci.yml` changes its own gate.
- `cancel-in-progress` on the default branch can cancel the postsubmit of a merge followed quickly by another. The
  later run then covers both commits, so nothing lands untested.

### 3.4 The codeql-gate request deadline (`scripts/security-gates.ts:57-91`): **no timeout, 5xx or empty answer can pass**

Traced branch by branch:
- **Timeout (`AbortSignal.timeout`, which also covers reading the body):** caught as a plain `Error`. That is one
  more poll; at the deadline the gate fails.
- **5xx:** thrown as a plain `Error`, so one more poll.
- **401, 403, 404, or a 304:** `Refused`, which fails at once.
- **200 with `[]`:** `analysed` is false, so the gate polls until the deadline and then fails.
- **200 with a non-array, or a body that is not JSON:** `analyses.some` or `r.json()` throws. That is one more poll,
  then the deadline fails it.
- **The alerts phase:** any error fails the gate. That covers a timeout, a 5xx, a refusal, and a non-iterable body
  (spreading `{}` or `null` throws).
- **When it passes:** only after both categories were seen for this exact `sha`, and only on an alert list that was
  really read. An empty list there means "no open alerts", which is correct.

Residual: each alerts page has its own 30 s deadline that is not bounded by the gate's own deadline. The worst case
is 20 min plus 30 s per page, which is inside the 25-minute job limit for up to 9 pages. Not a finding.

### 3.5 CodeQL alert #12 (`js/incomplete-sanitization`): **fixed at its cause**

- **The cause:** `bc3a09d` removes the regular expression built from the branch name. The test now compares plain
  text and asserts exactly one `on:` line, which is stricter than the old pattern.
- **The other instance:** the one other pattern built from data in the slice (`migration-lock.ts`) now compares
  identifiers exactly.
- **On GitHub:** the alert's only instance (`refs/pull/7/merge`) is `fixed`. It never reached the default branch.
  It was not dismissed. There are 0 open alerts.

### 3.6 The ruleset: **active, no bypass actors; red and green proven on GitHub**

- **The live ruleset:** id 28844409 matches `.github/rulesets/default-branch.json`.
  - `enforcement: active`, `bypass_actors: []`, `current_user_can_bypass: never`.
  - Deletion and non-fast-forward are refused.
  - A pull request is required, with 0 approvals, stale reviews dismissed, threads resolved and merge only.
  - The four required checks come from integration 15368 under the strict policy.
  - GitHub added `require_extra_approval_for_unattributed_changes: true`, which is stricter.
- **Red:** rule-suite 5769127545 (§3.3).
- **Green:** PR 6 waited for its scorecard (12:42:20Z), merged at 12:43:04Z, and rule-suite 5769655246 shows the
  merge push as `pass`. PRs 7 and 8 followed the same path.
- **Gap (nit n6):** `ruleset.ts --check` does not compare `do_not_enforce_on_create` or `allowed_merge_methods`.

### 3.7 ADR 0031's proposed `.claude/settings.json`: **only adds a check; weakens nothing**

- **What the file holds:** one `PreToolUse` hook on `Bash`. It sets no `permissions`, no `allow` or `deny` list, no
  `defaultMode` and no `env`.
- **What the hook can do:** the script writes only to stderr and exits 2 or 0, so it can block a call but never
  change one. It returns no JSON, so it cannot rewrite a tool's input.
- **Two limits:**
  - **The file does not exist yet.** There is no `.claude` folder, so the Claude door is off until the owner adds it.
    Until then the stash, checkout, add and switch rules are not enforced anywhere.
  - **It fails open (S6-L2).** Claude Code blocks only on exit 2, so a crash or a timeout lets the command run.

### 3.8 `.gitleaksignore`: **one entry; a real third-party public key set; nothing of Echo's hidden**

- **The entry:** one fingerprint, `03fe663…:docs/standards/proposed/ml-ads/sources/rules-of-ml.html:gcp-api-key:3917`,
  with a seven-line reason directly above it.
- **What the line holds:** I read line 3917 at `03fe663` (8,986 bytes). It is the DevSite loader configuration of the
  saved `developers.google.com` page. It holds nine distinct `AIza…` keys, all Google's browser keys, served to
  every visitor.
- **Nothing else hides there:** `git log --all -S AIza` finds only that commit, the detector pattern in `ee3da55`
  and the review text in `ae42705`.
- **No other channel:** the CI check line confirms "1 entry … no other allow channel".

### 3.9 The 14-shard split and its cap test: **sound; the cap measures count, not time (S6-L5)**

- **The numbers:** 705 planted bugs over 14 shards is 51 per shard at most, within the cap of 52. CI ran 51 × 5 +
  50 × 9 = 705.
- **The slowest shard:** 34.6 of its 50 minutes (69%).
- **What the test asserts:** exactly the 14 shard names and the cap. It reads the defined count from `MUTATE_DRY`,
  and it reads the job list from `ci.yml`, which also holds the scorecard's set.
- **What the cap does not see:** shards are dealt round-robin, and a planted bug judged by a browser test costs
  several times one judged by Vitest. So the cap bounds the count, not the minutes.

### 3.10 Test quality: **strong, with two blind spots that hid S6-H1 and S6-M1**

- **The tests are real behaviour tests.**
  - The git hooks run in a scratch repository, with stand-ins for gitleaks, gh and npm.
  - The CI job proves the pre-commit hook with the real gitleaks, red then green.
  - The gate runs against a stand-in GitHub API on the machine.
  - `0015` is tested on real Postgres with five concurrent transactions.
  - The ruleset check is tested against weaker and stricter live shapes.
  - There is no snapshot-only test, no mock of the unit under test, no skip and no retry.
- **Each new test fails when its planted bug is put in:** my filtered run caught 90 of 90 (§1).
- **Blind spot 1:** every queue and shutdown test sends only 401 and 429, the refusal types, to a fake database that
  does not apply `0015`'s `REPEATS` rule. A non-refusal type is never shed (S6-H1).
- **Blind spot 2:** the overflow test asserts the total and the row count, never who a row is attributed to (S6-M1).
- **No planted bug covers either.** The planted bugs cover the code as written, not the invariant "every event is
  written or counted as lost".

## 4. Findings

### High

**S6-H1. A full queue or a late shutdown folds non-refusal security events into counts the database refuses. They
are lost, and `stats()` says `lost: 0`.**

- **Where:**
  - `apps/api/src/infrastructure/http/securityLog.ts:107-111` (`send` sheds any type);
  - `:103-106` (`fold`);
  - `:88-90` (`release`);
  - `:125` (`close` folds every queued job);
  - `:98` (a refused write is only logged);
  - `db/migrations/0015_record_commit_bound.sql:29-31`: a count other than 1 is refused (`REPEATS`, 22023) for any
    type outside `RATE_LIMITED`, `UNAUTHENTICATED`, `FORBIDDEN`, `BAD_ORIGIN` and `PLAIN_HTTP_REFUSED`.
- **Failure:**
  - Postgres slows down, or a botnet outpaces the 4 writers. Credential stuffing from 10,000 IPv4 addresses at the
    `auth` limit of 20 a minute is about 3,300 sign-in failures a second.
  - The queue reaches 50,000.
  - From then on every `SIGN_IN_FAILED`, `STEP_UP_FAILED`, `RECOVERY_USED`, `SSRF_BLOCKED`, `SERVER_ERROR`, sign-in
    and account-change event is folded into one count per type.
  - When the queue drains, each count over 1 is written with `p_repeats = n`. `security_record` raises `REPEATS`,
    and `send` logs one "security log write failed" line.
  - All n events are gone. `stats()` reports them as `shed`, which the code calls "counted", and `lost` stays 0.
  - A shutdown past its deadline does the same to every waiting job.
- **Reproduced:** `/private/tmp/claude-501/s/865000176151/scratchpad/probe/shed.ts` (outside the repo).
  - Setup: the real `securityLog`, `queueMax: 10`, a held fake database that applies 0015's rule as written, and 30
    responses with status 500.
  - Result: **14 rows written, 16 events lost**, `stats() = { shed: 16, lost: 0 }`, and one logged error:
    `security log write failed: REPEATS`.
- **Why it matters:**
  - These are exactly the events of the detection rules `SIGN_IN_FAILURES`, `STEP_UP_FAILURES`, `RECOVERY_BURST`,
    `SSRF` and `SERVER_ERRORS`, and of CERT-In's logging duty (D13-12).
  - They are lost in the overload and attack conditions the bound was built for, while the metric meant to reveal
    loss says none happened.
  - It breaks the slice's own invariant (`securityLog.ts:36-38`, `QUEUE_MAX`: "nothing is dropped without being counted") and
    0015's comment: "a sign-in or an account change is one row per event, always".
- **Big Three practice:**
  - Google SRE's overload chapter sheds the lowest-criticality work first and never the audit path.
  - Meta's Scribe drops only with exact accounting.
  - Neither turns a high-value event into a value the sink rejects.
- **Fix:**
  - Fold only `AGGREGATED` types.
  - Give the other types priority, so refusal counts are shed first. Keep headroom in the queue, or a small bounded
    list of their own; past that bound, count every dropped event in `lost` and log it at error level by type.
  - Count every write the database refuses in `lost` (or a `failed` counter), not only in a log line.
  - Add a `db/test` test on real Postgres that fills the queue with `SIGN_IN_FAILED` and `SERVER_ERROR` and checks
    that every event is either a row or in `lost`. Do the same for the shutdown path.
  - Add planted bugs for the type check, and for leaving a refused write out of `lost`.

### Medium

**S6-M1. Overflow and shed counts carry the last event's person and address, so they are pinned on someone who did
not cause them.**

- **Where:**
  - `securityLog.ts:151-157`: the overflow key `${type}|*` holds `o.last = f`, the last request's `user`, `ip` and
    `agent`.
  - `:105`: a shed count's `s.f = f`.
  - The row is written with that user's `subject` and that client's sealed IP and agent (`write`, `:63-71`).
- **Failure:**
  - **A false page.** Say more than 1,000 different signed-in people get `FORBIDDEN` in one minute on one server: a
    permission bug in a deploy, or a swarm of fake accounts. Then one row with the last person's subject carries the
    whole overflow count. `PROBING` (per subject, threshold 30, `detection.ts:16`) pages on-call that *this account*
    is "probing for other people's data".
  - **A wrong export.** That person's `app.export_me()` shows thousands of refusals that are not theirs. That breaks
    the accuracy principle of DPDP and GDPR, and it is cross-phase continuity: the export was `VERIFIED_100`.
  - **A missed prober.** A real prober whose events fall past the first-row budget never gets a row of its own, so the
    per-subject rule misses them.
- **Reproduced:** `/private/tmp/claude-501/s/865000176151/scratchpad/probe/overflow.ts`. With `firstRows: 3`, ten
  users were refused once each, then user 99 once. Rows: three with `repeats=1`, then **`FORBIDDEN subject=USER99
  repeats=8`**. User 99 was refused once.
- **Big Three practice:** an aggregate sample in Google's and Meta's abuse logs is marked as an aggregate. It is
  never given one member's identity.
- **Fix:**
  - Write overflow and shed rows with `subject` NULL and no sealed fields, or with a distinct overflow marker.
  - Keep signed-in refusals out of the per-type first-row budget, or give them their own budget. They are already
    bounded by the number of accounts and by the per-person limits.
  - Add a database test asserting per-subject detection and the export under overflow, with planted bugs.

### Low

**S6-L1. The Claude guard lets wrapped and indirect forms of its refused commands through.**

- **Where:** `scripts/guards/guards.ts:68` (only an exact `-c` word is opened), `:75` (prefix options are not
  skipped), `:110`, `:126`.
- **Failure:** each of these passed `refusal()` in my probe, with a context that has dirty and untracked files:
  - `bash -lc "git stash"`, `env -i git stash` and `sudo -u me git stash`;
  - `GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0=core.hooksPath GIT_CONFIG_VALUE_0=/dev/null git commit -m x`, which turns the
    hooks off;
  - `git -c alias.s=stash s`;
  - `git push origin +HEAD:feat/x` (a forced push) and `git push origin :feat/x` (a delete);
  - `git switch --discard-changes main`, which throws away work like `checkout -f`.
- ADR 0031 says wrapped forms are refused (`sh -c`, `eval`, `-C`, env prefixes).
- **Why only Low:** the ruleset blocks forced and delete pushes to the default branch, and the pre-commit and
  pre-push hooks still run. But for stash, switch and the hooks-off config, this guard is the only door.
- **Fix:**
  - Open any combined flag that ends in `c` (`-lc`, `-xc`).
  - Skip the options of `env` and `sudo`.
  - Refuse `GIT_CONFIG_*` and `GIT_CONFIG_PARAMETERS` assignments, and `-c alias.*`.
  - Refuse refspecs that start with `+` or `:`.
  - Treat `switch -f` and `--discard-changes` like `checkout -f`.
  - Add tests and planted bugs for each.

**S6-L2. The Claude hook fails open on a crash or a timeout.**

- **Where:** `scripts/guards/guards.ts`, the `claude` branch of the main block, and `realCtx`.
- **Failure:**
  - Claude Code blocks a tool call only on exit 2.
  - Any exception in `refusal` exits 1, and the command runs. That includes `git status` failing in an odd working
    folder, and `gh` printing something that is not JSON.
  - So does a `gh run list` that hangs past the hook's 60 s, because `execFileSync` has no timeout.
- The git pre-push hook still fails closed, so pushes are covered; stash, checkout and add are not.
- **Fix:** wrap the hook in `try`/`catch` and exit 2 with the reason. Give each `execFileSync` a timeout of 20 s. Add
  a test that a throwing context gives exit 2.

**S6-L3. The /48 tier (16 times the limit) is not measured against how India's mobile carriers hand out /64s.**

- **Where:** `apps/api/src/infrastructure/http/server.ts:91-93`; `apps/api/src/domain/clientKey.ts:59`.
- **Failure:**
  - Mobile carriers often hand neighbouring /64s inside one /48 to different subscribers.
  - With `auth` at 20 a minute, a /48 allows 320 signed-out auth requests a minute in all. A busy city cell or a
    launch campaign can pass that, and then unrelated people get 429 on sign-in.
  - It also adds a second database round trip to every signed-out IPv6 request.
- The round 2 review asked for this tier, but no number was measured.
- **Fix:**
  - Make `WIDE_FACTOR` a typed environment value.
  - Count /48 refusals separately, as a metric or an event, so they show up.
  - Add a launch-gate item to measure how widely real carrier prefixes are shared before launch. Google and
    Cloudflare tune such tiers from data.

**S6-L4. The required checks are defined by the pull request's own workflow files.**

- **Where:** `.github/rulesets/default-branch.json:13-20`.
- **Failure:**
  - A `pull_request` run uses the pull request's version of `ci.yml`. With 0 approvals, a pull request that weakens
    the `scorecard` job, or adds another workflow with a job named `scorecard`, satisfies the ruleset with its own
    rules.
  - Builders, advisors and Dependabot all open pull requests.
  - `supply-chain.test.ts` guards some of this (no `if:` and no `continue-on-error` on the gate), but it runs inside
    the same pull request.
- **Why only Low:** this is the single-maintainer limit already recorded under D11-19 (CODEOWNERS needs a second
  reviewer).
- **Fix:**
  - Now: a check that fails when any workflow other than `ci.yml` has a job whose name is a required check.
  - Later: CODEOWNERS with owner review on `.github/**`, `scripts/guards/**`, `scripts/score-rules.ts` and
    `db/test/mutate.ts`, once a second reviewer exists.
  - Meanwhile: the advisor reads every diff under `.github/` before merging.

**S6-L5. The shard cap bounds the number of planted bugs, not the minutes.**

- **Where:** `scripts/test/score-rules.test.ts:60-63`.
- **Failure:**
  - Shards are dealt round-robin.
  - A planted bug judged by a browser test costs several times one judged by Vitest.
  - So a shard that draws several of them can near the 50-minute limit while still holding 52 or fewer. Job
    timeouts caused red runs twice in this slice (47918077573 and 48965879104).
- **Fix:** have the scorecard or a check read each shard's duration from the CI run and fail above 40 minutes (80%),
  as Google's test sizes give each run a time budget. Or deal the planted bugs by measured cost.

### Nits

1. **D11-20's requirement text** still says "on every push". The evidence now says both "every push and pull
   request" and "push runs only on the default branch". Reword the requirement to "every pull request and every push
   to the default branch".
2. **The old default-setup workflow** `dynamic/github-code-scanning/codeql` (id 442581098) is still listed as
   `active`, although default setup is `not-configured`; its last run was a `startup_failure` on 2026-12-07. Because
   of it, `gh run list --workflow CodeQL` answers "could not resolve to a unique workflow". Disable it.
3. **`guards.ts status --strict` trusts `CI=true` from the environment**, so `CI=true npm run check` passes on a
   checkout with the hooks off. Accept only `GITHUB_ACTIONS=true` with `RUNNER_OS` set, and document it as best effort.
4. **`app.security_record` reads `pg_catalog.pg_settings` on every write** (`0015`). That view builds every setting
   for each call. `current_setting('transaction_timeout')` is cheaper, though it returns units. The cost per write
   was not benchmarked (gate 2); measure it in `plans.test.ts` or the benchmark.
5. **The work log's "still open: Dependabot rebases for D11-21" is stale for PRs 1 and 2.** They are green end to
   end: ci 49025045494 and 49025046817, CodeQL 49025045399 and 49025046914, dependency review, and codeql-gate. PRs 3
   to 5 still carry red runs from before the rebase. Record PRs 1 and 2 against D11-21 and rebase 3 to 5.
6. **`ruleset.ts --check` does not compare `do_not_enforce_on_create` or `allowed_merge_methods`**, so a live ruleset
   weakened on either still passes. Add both, with planted bugs.

## 5. The "For the reviewer" list (`docs/BACKLOG.md`)

1. **Test quality:** §3.10. It is strong, but it has the two blind spots behind S6-H1 and S6-M1.
2. **The Big Three bar:** it drove S6-H1 (SRE overload and Scribe accounting), S6-M1, S6-L2 (fail closed) and S6-L5
   (time budgets per test size).
3. **ADR 0020's lines:** the range touches no streak, badge, reward, rank or tab code. `git diff --stat` shows no
   file under `apps/mobile`, `apps/web` or `packages`.
4. **Per-source data use (D09-26):** nothing in the range reads Spotify data or touches training or ad targeting.
5. **No paid AI APIs (owner rule):** nothing in the range calls an AI model or API.
6. **ADR 0025:** `0015` is new, and `LOCK.json` changed by one added line only. ADR 0016: no skip, retry or
   quarantine was added. §3.1 and §3.2 judge the two timing changes as fair.

## 6. The six gates

| Gate | Score | Why |
|---|---|---|
| 1 Continuity, zero broken wiring | **91** | The new column (`commit_within_ms`) is system state with no personal data. Export, deletion, retention, RLS, GPC and Ghost Mode stay green in CI (database in IST: 392). **But** S6-M1 puts other people's refusals into a person's export and per-subject detection, and S6-H1 breaks the "one row per sign-in or account change, always" contract of the security log (D13-12). |
| 2 Performance and scale | **94** | Strengths: the queue and the shutdown are bounded; the pool is sized on purpose and checked at start; the slowest shard uses 69% of its limit; the 0015 bound costs nothing on the autocommit path. Below 95: the extra round trip per signed-out IPv6 request and `pg_settings` on every `security_record` call were not measured (nit 4, S6-L3), and the shard budget counts planted bugs, not minutes (S6-L5). |
| 3 Adversarial security and concurrency | **88** | Strengths: the 0015 race is proven with five concurrent transactions on real Postgres; the CodeQL gate is fail-closed against hang, 5xx and 403; the ruleset is proven red and green on GitHub; the gitleaks channels are closed. Against it: S6-H1, the loss of the audit trail that an attacker can cause; S6-M1, misattribution and a way to slip past PROBING; S6-L1 and S6-L2, guard bypasses and a guard that fails open. |
| 4 Mutations and invariants | **93** | 705 of 705 in CI. My filtered run killed all 90 of the range's planted bugs. Below 95 because the central invariant of N2-L2, "every event is written or counted as lost", has no test and no planted bug, and S6-H1 lives in that gap. |
| 5 Clean code and architecture | **96** | Pure domain functions (`clientKey`, `poolDecision`); a new migration with nothing committed edited; ADRs 0031 and 0032 and the 0030 amendment match the code; `DATABASE_POOL_MAX` is in `.env.example`; actions are pinned by SHA; no TODO; no route changed, so the OpenAPI spec is unchanged. Nits 1, 2 and 6. |
| 6 Hostile self-audit and clean diff | **90** | Honest records: three red runs explained and fixed at their causes (alert #12, the hung gate, the shard timeouts), and the open items listed. Below 95: the self-audit missed S6-H1, a High in the slice's own fix, and S6-M1. Both appear the moment a non-refusal type, or the subject, is put through the new paths. |

**Gates 1, 3, 4 and 6 are below 95. Slice 7 must not start** (`CLAUDE.md`, 95+ phase exit gate).

The next prompt should open with:
1. **S6-H1**, with a real-database test and planted bugs;
2. **S6-M1**, likewise;
3. then **S6-L1 to S6-L5** and the nits, in that order;
4. then a recheck by a fresh reviewer.

## 7. Findings rejected

- **"`transaction_timeout` kills the session, so a request transaction that calls `security_record` loses its
  connection."** Rejected as a finding. That is the intended fail-closed result, and no caller does it today.
- **"Push CI on feature branches should come back for early signal."** Rejected. It created the duplicate required
  checks that hung PR 7 (run 48975754238). Pull request runs give the same signal once.
- **"The 30 s queue-test budget hides a slowdown."** Rejected (§3.1). It never asserted speed. A throughput check
  belongs with the S6-H1 fix.
- **"Key IPv6 by /48 only."** Rejected, as in round 2. The /48 is correctly a second, coarser tier (see S6-L3 for
  its number).

## 8. Files changed in the range (for the independent audit)

- `.env.example`, `.github/rulesets/default-branch.json` (new),
  `.github/workflows/{ci,codeql,dependency-review}.yml` (`codeql` and `dependency-review` are new).
- `PROJECT_REPORT.md`, `package.json`.
- `apps/api/src/domain/{clientKey,pool}.ts` (`pool` is new), `apps/api/src/infrastructure/http/{securityLog,server}.ts`,
  `apps/api/src/main.ts`.
- `apps/api/test/{api,architecture,security-log}.test.ts`.
- `db/migrations/0015_record_commit_bound.sql` (new), `db/migrations/LOCK.json`.
- `db/test/{mutate,plans,security-log}.test.ts`; note that `mutate.ts` is not a test file.
- `docs/{BIGTECH_MASTER_PROMPT,DOMAIN_MASTERY_MATRIX,WORKFLOW,WORK_LOG}.md`.
- `docs/adr/{0030-…,0031-industrial-guards,0032-codeql-on-every-pull-request,README}.md`.
- `scripts/check-steps.ts`, `scripts/guards/{guards,ruleset}.ts`, `scripts/guards/prove-precommit.sh`,
  `scripts/hooks/{pre-commit,pre-push}`, `scripts/{migration-lock,secrets-ignore,security-gates}.ts`.
- `scripts/test/{guards,migration-lock,score-rules,secrets-ignore,security-gates,supply-chain}.test.ts`.

## STANDARDS

- **Read:** `CLAUDE.md`; `docs/WORKFLOW.md`; `docs/BIGTECH_MASTER_PROMPT.md` Part 0; `docs/DOMAIN_MASTERY_MATRIX.md`
  (D08-09, D11-14, D11-19 to D11-21); `docs/BACKLOG.md`; `docs/adr/README.md`; ADRs 0016, 0025, 0030, 0031 and 0032;
  the slice 6 work log entries; `docs/reviews/wave-5a-slice-5-recheck-2.md`; and the full diff `212eb48..35d39c7`.
- **Bar:**
  - Google SRE book, "Handling Overload" and "Addressing Cascading Failures": criticality-based shedding, a deadline
    on every remote call, and bounded queues.
  - Meta's Scribe: drop only with accounting.
  - Google's presubmit and postsubmit (TAP) with test-size time budgets.
  - GitHub's documentation for rulesets and CodeQL advanced setup.
  - `docs/standards/BIG_THREE_PARITY.md`.
- **Proof:**
  - `npm run check`, exit 0 twice: in the machine zone and under `TZ=Asia/Kolkata`. Each time Vitest 698 + 2
    skipped, Jest 149.
  - `npm run e2e`: exit 0, 54 of 54 (Chromium).
  - Filtered `npm run mutate`: my filtered run caught 90 of 90.
  - `npm run matrix`: 36 overall, D11 64.
  - `ruleset.ts --check`: exit 0.
  - CI 49024852042 and 49034693150: 23 of 23 jobs each, 705 of 705 planted bugs, Vitest 700, IST 392, browser 68,
    scorecard 100.
  - CodeQL runs 49034693141 and 49024851952: green, with 0 open alerts.
  - Rule-suites 5769127545 (fail) and 5769655246 (pass).
  - Two probes reproducing S6-H1 (16 of 30 events lost, `lost: 0`) and S6-M1 (one person's row carrying 8).
- **Not met:** S6-H1, S6-M1 and S6-L1 to S6-L5 are open. The Claude hook is not installed (no
  `.claude/settings.json`). I did not run pgvector, ZAP or gitleaks locally (they run in CI, and I read their logs),
  and I ran nothing on a real phone.

STATUS: REVIEW DONE — docs/reviews/wave-5a-slice-6.md
