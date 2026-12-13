# Recheck: Wave 5A slice 6, the fix round (`35d39c7..d577aea`, PR 9)

Reviewer: a new, independent reviewer session with no memory of earlier reviews. I changed only this file. Date:
2026-12-13 (IST).

Range: `35d39c7..d577aea`. It holds two commits and one merge:
- `8cf3849`: the round 1 review, committed unchanged;
- `1358d75`: the fixes;
- `d577aea`: the merge of PR 9 under the ruleset.

In all, 31 files changed (+1,356 / −124).

Bar: Apple, Google and Meta practice, and `docs/standards/BIG_THREE_PARITY.md`.

## Summary

**New findings: 0 High, 1 Medium, 2 Low, 6 nits.**

- **Every round 1 finding is fixed at its cause.** Each fix has a test that fails without it, and planted bugs that
  are caught. That covers S6-H1, S6-M1, S6-L1 to S6-L5 and nits n1 and n3 to n6. Nit n2 is blocked on GitHub's side
  (§2).
- **S6-H1 is closed.** I reproduced the round 1 case myself: 30 server errors with the queue held at 10, against a
  fake database that applies the `REPEATS` rule.
  - Result: 14 rows written, 16 counted in `lost` (`lostBy: { SERVER_ERROR: 16 }`), and 0 refused by the database.
    14 + 16 = 30.
  - I ran four harder probes (mixed, interleaved, shutdown with the database held forever, a flaky database). In every
    one, rows plus `lost` equal the events sent.
- **New Medium, S6R-M1: the /48 log line can be reversed.** This is the new S6-L3 log line. It logs an *unkeyed*
  SHA-256 of the /48 prefix next to the request id. I turned that hash back into the exact /48 in **80 ms** by trying
  all 65,536 /48s of one /32.
  - Request logs leave out IP addresses on purpose (`LOG_SERIALIZERS`), and the security log seals them under day keys
    that are destroyed at 180 days. This line goes around both protections.
- **CI is green on `d577aea`.**
  - ci run 49059741041: 24 of 24 jobs, and **758 of 758** planted bugs across 15 shards.
  - CodeQL run 49059741290: success, with 0 open alerts.
- **Gates 1 and 6 are 93 (§6), so slice 7 must not start yet.** S6R-M1 is a small fix: key the hash, or drop the
  bucket from the line. It needs a test and a planted bug, then a short recheck.

## 1. Proofs re-run (real numbers)

| Proof | Result |
|---|---|
| CI run **49059741041** (push, `d577aea`) | **success, 24 of 24 jobs:** <ul><li>`check`: Vitest 715 passed, which is 713 plus the 2 pgvector tests CI can run; Jest 149 of 149.</li><li>`database in IST`: 401 passed.</li><li>`browser`: 68 passed.</li><li>`quarantine`: 19 passed, plus its crash count.</li><li>mutation 1 to 15 of 15: 51 × 8 + 50 × 7 = **758 of 758 caught**. The slowest shard (6 of 15) took 35.5 min against a budget of 40.</li><li>`secret-scan`: "no leaks found".</li><li>`codeql-gate`, `zap` and `native config`: green.</li><li>`scorecard`: **100 / 100 (34 measured, 6 not measured)**. The 34th measured item is the new shard time budget.</li></ul> |
| CodeQL run **49059741290** (push, `d577aea`) | **success.** Open code-scanning alerts: **0**. Default setup: `not-configured`. |
| PR 9's own runs on `1358d75` | ci 49056364859, CodeQL 49056364849 and dependency review 49056364954: all success. The merge was made under the ruleset. |
| `npm run check`, machine zone (IST, `TZ` unset) | **Exit 0** in 49 s. Vitest **713 passed, 2 skipped** (34 files); Jest **149 of 149**. Also printed: "migration lock: 19 migrations match"; "supply chain: … 4 required checks each posted by one job"; and the matrix, crosswalk and mutations-fresh steps passed. |
| `TZ=Asia/Kolkata npm run check` | **Exit 0** in 47 s, with the same counts. |
| `npm run e2e` | **Exit 0.** Chromium, **54 of 54 passed** (3.5 min). |
| `MUTATE_DRY=1 npm run mutate` | "758 mutations defined; 0 stale". |
| Filtered `npm run mutate` | **75 of 75 caught (filtered), exit 0**, 34.8 min. The filter is built from the exact `[file, text, replacement]` entries that are new or changed between `35d39c7` and `d577aea` (§3.3). |
| `npm run matrix` | 338 controls: 101 verified, 34 partial, 188 not started, 15 external. Overall **36**; D11 = 14 / 5 / 4 / 1 = **67**. This matches the committed table. `matrix --check` passed inside `check`, and CI ran the same check. |
| `node scripts/guards/ruleset.ts --check` (live GitHub) | **Exit 0**: "live and at least as strict as `.github/rulesets/default-branch.json`". |
| Clean-up | `git status` afterwards shows only the owner's `?? echo_card_templates/`. No Postgres server is left running (`pgrep` finds 0). My probes live in the session scratchpad, outside the repo. |

**The builder's claims match my runs and CI:**
- Vitest 713 + 2 locally;
- 758 planted bugs and 15 shards;
- D11 at 67, and 101 controls verified;
- 0.052 ms against 0.684 ms per write. I measured 0.046 against 0.601 ms (§3.1).

## 2. The round 1 findings, one by one

| Finding | Fixed at its cause? | Test that fails without the fix | Verdict |
|---|---|---|---|
| **S6-H1** non-refusal events folded, then refused, lost uncounted | **Yes.** <ul><li>There are two queues (`securityLog.ts:106`).</li><li>Only `AGGREGATED` types are folded (`:145`).</li><li>An event that must be one row displaces the newest refusal (`:149-153`).</li><li>When nothing can be displaced, the event is dropped *and counted* (`:150`).</li><li>A refused write is counted (`:134`).</li><li>Shutdown folds only refusals and counts the rest (`:163-176`).</li></ul> | `db/test/security-log.test.ts` "the writer under overload, against the real database". Its five tests run on real Postgres with the real `security_record`, including the round 1 case exactly ("30 server errors with the queue held at 10"). The round-trip throughput test in `apps/api/test/security-log.test.ts` checks that server errors drain before refusals. 22 planted bugs on `SLOG` cover the type check, displacement, drop counting, refused-write counting and the shutdown paths. All were caught in CI, and the 75 changed or new ones also in my run. | **Closed.** My own reproduction gave 14 rows + 16 lost = 30, `shed: 0`, and no `REPEATS` error. Four further probes balanced exactly. In the shutdown probe, 4 events were both written and counted as lost: those writes were still running at the deadline. That is the documented "errs high, never low" behaviour. |
| **S6-M1** overflow and shed counts pinned on the last person | **Yes.** <ul><li>Overflow and shed rows carry `NOBODY` (`:31`, `:122`, `:205`).</li><li>Signed-in refusals skip the first-row budget (`:201`).</li></ul> | The real-database test "signed-in refusals past the first-row budget keep their own person …" checks three things: PROBING pages only the prober (40); each of the 10 other people has exactly 1; and the export shows each person only their own refusals. The `apps/api` /48 test now checks that the overflow row has no subject, address, agent, route or status. Four planted bugs. | **Closed.** One residual: under *queue* overflow, signed-in refusals are still shed into anonymous counts (nit 3). That is counted and attributed to no one, which is correct, but the code comment says "always". |
| **S6-L1** wrapped guard forms | **Yes.** `afterPrefixes`, `-[a-z]*c` shell flags, `CONFIG_ENV`, aliases, `+`/`:` refspecs, and `switch -f`/`--discard-changes`. | `scripts/test/guards.test.ts`, plus 9 planted bugs. | **Closed.** All nine round 1 forms are refused in my probe, along with `bash -o errexit -c`, `xargs -I{}`, `GIT_CONFIG_GLOBAL=` and `(git stash)`. Still allowed: `env -S "git stash"` and interpreter one-liners (nit 1). |
| **S6-L2** hook fails open | **Yes.** `claudeHook()` returns 2 on any error, and every `execFileSync` has a 20 s timeout. | `guards.test.ts`, plus 4 planted bugs (the error code, the two input checks, the timeout). | **Closed.** In my probe, input that is not JSON gives `{ code: 2 }`, and a `gh` that throws on push gives `code: 2`. |
| **S6-L3** /48 factor unmeasured | **Partly.** `ECHO_WIDE_FACTOR` is typed (2 to 1,024) and checked when `main.ts` starts. The launch gate is in `docs/BACKLOG.md`. Refusals are counted and logged. | `security-log.test.ts` "the /48 factor comes from ECHO_WIDE_FACTOR …"; the `api.test.ts` start-up refusal; 8 planted bugs. | **The fix brings in S6R-M1** (a hash in the log that can be reversed). Also, the counter has no reader (S6R-L1). |
| **S6-L4** required checks defined by the PR | **Partly, as a tripwire.** `requiredCheckErrors` checks that each required check is posted by exactly one job. | `supply-chain.test.ts`, plus 5 planted bugs. | It misses `.yaml` workflow files and job names built from expressions (S6R-L2). The CODEOWNERS limit is honestly recorded under D11-19. |
| **S6-L5** shard cap counts bugs, not minutes | **Yes.** `shardMetric` gates the scorecard at 80% of the slow job's `timeout-minutes`, and fails closed on times it cannot read or on no shards at all. | `score-rules.test.ts` covers 40.0 passing, 40.1 failing, a shard with no times, and no shards. 4 planted bugs. | **Closed and live.** The CI scorecard runs it with `--ci $GITHUB_RUN_ID` after `slow`, and it was measured in 49059741041: slowest 35.5 of 40 (nit 6). |
| n1 D11-20 wording | Yes | — | Done |
| n2 dynamic default-setup workflow | **Not possible from the repo.** The workflow `dynamic/github-code-scanning/codeql` (442581098) is still `active`. The builder records that GitHub answered HTTP 422 when asked to disable it. | — | Accepted: default setup is `not-configured`, the workflow has not run since 2026-12-07, and nothing in Echo uses `--workflow CodeQL`. |
| n3 `CI=true` trusted | Yes. `onActions()` needs `GITHUB_ACTIONS`, `RUNNER_OS` and `GITHUB_RUN_ID`. | `guards.test.ts`, plus 2 planted bugs. | Done, and recorded as best effort. |
| n4 `pg_settings` per write | Yes, in the new migration 0016 (§3.4). | `plans.test.ts` (timing) and the unit-parsing test in `db/test/security-log.test.ts`; 5 planted bugs on the unit conversion. | Done; measured in §3.1. |
| n5 D11-21 record stale | Yes | — | See §3.2. |
| n6 `ruleset.ts` gaps | Yes: `do_not_enforce_on_create` and `allowed_merge_methods`. | `guards.test.ts` / ruleset tests, plus 3 planted bugs. | Done. The live `--check` exits 0. |

## 3. The five verdicts asked for

### 3.1 The security-log speed check takes the median of five: **a fair way to measure, not a loosening under ADR 0016**

- **There was no committed single-measurement version.** The test came in with `1358d75`, already taking the median
  of five. The work log says a wall-clock assertion in the builder's draft was replaced before the commit.
- **ADR 0016 forbids skips, retries and weakened assertions.** The median of five repeated measurements is none of
  them. It is the standard estimator Google Benchmark reports when repetitions are aggregated, and the limit (0.5 ms)
  did not move to make room for it.
- **I measured the separation myself.** I started a fresh Postgres 17, applied every migration, and wrote 500 events
  in one transaction. Then I took five `EXPLAIN ANALYZE` times:

  | Function | Five times (ms) | Median |
  |---|---|---|
  | 0016's function | 0.046, 0.046, 0.046, 0.047, 0.050 | **0.046 ms** |
  | 0015's function, put back | 0.591, 0.595, 0.601, 0.605, 0.605 | **0.601 ms** |

  - Every one of 0015's five times is over the limit. So the median still fails on the regression, and so would the
    fastest or the slowest of the five.
  - The check has about 10 times headroom on the good side and fails clearly on the bad side.
- **A second assertion bounds the round trip:** 500 writes at under 5 ms each.

### 3.2 D11-21 moved to VERIFIED_100: **proven by green CI, per CLAUDE.md**

- **The proof is GitHub's runs, and they predate the commit.** The runs on Dependabot PR 1
  (`dependabot/github_actions/actions/checkout-7.0.1`, head `45d2bb3`) and PR 2 (`…setup-node-7.2.0`, `4ee81c6`) are
  ci 49025045494 and 49025046817, and CodeQL 49025045399 and 49025046914. All were `success` at 2026-12-12 20:54Z,
  more than five hours before `1358d75` (02:25Z on 12-13).
- **None merged on its own.** PRs 1 to 5 are still `OPEN`.
- **The commit that moves the control was itself green in CI:** PR run 49056364859, then push run 49059741041.
- **This meets the rule:** "move a control to VERIFIED_100 only in the commit that adds its proof, after CI passes on
  it". The proof (runs on the update PRs) passed first, and the record commit passed CI.

### 3.3 Planted bugs rewritten, not deleted; 14 to 15 shards; the time budget: **confirmed**

- **The counts reconcile exactly.** I compared the `[file, text, replacement]` sets of `db/test/mutate.ts` at
  `35d39c7` and at `d577aea`, evaluated, not grepped. The result: 705 old, 758 new, 75 added, 22 removed, and
  705 − 22 + 75 = 758.
- **Each of the 22 removed has a replacement aimed at the same rule:**
  - **The three 0015 body bugs and the four `IF cur …` bugs:** the same text on `0016`. 0016 replaces the function, so
    a bug planted in 0015's body would never run. The runner's own stale-body check says so.
  - **`queue.length` to `queued()`:** `while`, `idle` and the release guard.
  - **`if (queue.length >= queueMax)`:** now one bug for the refusal bound and one for the urgent bound.
  - **`fold(type, f, repeats)`:** now `fold(type, repeats)`.
  - **`queue.splice(0)` fold:** now `refusals.drain()`.
  - **`lost = queue.reduce`:** now three bugs, one for each `lose` loop.
  - **The `server.ts` /48 bugs:** `|| …` to `&&` becomes `if (!refused && wide …)` to `false`, and
    `max * WIDE_FACTOR` becomes `max * wideFactor`.
  - **`used >= firstRows`, `budget.set` and `o.more++`:** their `user === null` forms.
  - **`PREFIXES.has(...)`:** `if (PREFIXES.has(w)) { prefix = w;`.
  - **`process.env.CI !== 'true'`:** `!onActions(...)`, plus a new bug on `onActions` itself.
  - **`if (why) …exit(2)`:** `if (v.code === 2) …`.
- **0015 keeps its one bug that still applies:** the `CHECK (commit_within_ms BETWEEN 100 AND 25000)` bug.
- **Shards:** 758 ÷ 15 means at most 51 a shard, within the cap of 52. CI ran 51 × 8 + 50 × 7 = 758.
- **Time:** the slowest shard took 35.5 min of the 40-minute budget (80% of 50). `shardMetric` is wired into the
  required `scorecard` job and passed (34 measured).

### 3.4 Migration 0016: **new, 0015 untouched, its lock line added, 0015's planted bugs moved**

- **Nothing committed was edited.** `git diff 35d39c7..d577aea -- db/migrations/0015_record_commit_bound.sql` is empty,
  and `LOCK.json` gains exactly one line (`0016…: 8b764a5c…`). "migration lock: 19 migrations match" passed locally and
  in CI.
- **0016 re-creates `app.security_record` with the same rules.** It runs as `echo_definer` (owner and grants kept by
  `CREATE OR REPLACE`), with `SECURITY DEFINER` and `search_path = ''`, and every catalog function is qualified with
  `pg_catalog`.
- **It fails closed:** a form of the setting it cannot read becomes `NULL`, and the bound is applied.
- **Unit parsing:** `ms`, `s`, `min`, `h` and `d` are the units PostgreSQL shows for a millisecond setting. More than
  12 digits is treated as unreadable.
- **The test covers each unit,** including `1000ms` shown as `1s`, `1001ms`, `0` and none.

### 3.5 The new /48 refusal counter and log line (S6-L3): **memory is bounded; the log holds an address prefix that can be reversed**

- **Memory is bounded.** `wideRefusals` is one number. `wideSeen` holds at most `WIDE_SEEN_MAX` = 10,000 entries and
  is cleared past that (`server.ts:7`, `:109`).
- **The log line is rate-bounded.** It appears at most once per /48 and window while the map does not wrap. An attacker
  with more than 10,000 /48s that each reach the tier can make it repeat, but never more than once per refusal.
- **Personal data: not met (S6R-M1, below).** The bucket is `sha256(prefix)` with no key, and the test checks only that
  the literal prefix text is absent.

## 4. New findings

### Medium

**S6R-M1. The /48 log line holds an unkeyed hash of the network prefix. Anyone who can read the logs can reverse it in
milliseconds and join it to the request.**

- **Where:**
  - `apps/api/src/infrastructure/http/server.ts:101`: `w = \`${cls}:w${hash(wide)…}\``, where `hash` is plain SHA-256
    (`context.ts:55`);
  - `:110`: `req.log.warn({ bucket: w, … })`, on the request's child logger, so the line carries `reqId`.
- **Failure:**
  - The address space of IPv6 /48s is small and public. A carrier /32 holds 65,536 /48s, and Jio's /29 holds 524,288.
  - My probe (`scratchpad/probe/rev48.ts`, outside the repo) took the logged `read:w610ae0345e0c2f3931f82875` back to
    `2405:201:abcd::/48` in **80 ms**.
  - Fixed broadband in India often delegates a /48 or a /56 to one household. There, the line names a household
    network, tied by `reqId` to the request line (method, path, time).
  - Echo removes `ip` from request logs on purpose (`LOG_SERIALIZERS`, `server.ts:44`). The security log seals
    addresses under day keys destroyed at 180 days (ADR 0019). Host logs have no retention control yet (the D13-10
    gap). So this line is a long-lived network identifier outside every one of those protections.
  - Under GDPR Recital 26 and the DPDP Act, a pseudonym that can be reversed by "means reasonably likely to be used"
    is still personal data. The gate 1 rule "PII-redacted logs" regresses.
- **Big Three practice:** Google's and Meta's logging guidelines keep only keyed or truncated network identifiers in
  operational logs. The keys rotate, so an identifier cannot be reversed by trying every value or joined across days.
- **Fix:**
  - Log the bucket as a keyed MAC under a rotating key. `kms.mac` with the day's key works, as `subjectOf` already
    does. Alternatively, log no bucket at all, only `{ limit, secs }` and the count.
  - Make the test prove that the bucket cannot be recomputed from the prefix: compute `sha256(prefix)` in the test
    and assert it is absent.
  - Add a planted bug that puts the unkeyed hash back.
  - Note the same unkeyed form exists in the `app.rate_hit` keys (pre-existing, database-side, short-lived). Judge it
    in the same fix.

### Low

**S6R-L1. The new loss and refusal counters have no reader, and a refused write is logged once per event.**

- **Where:**
  - `securityLog.ts:214`: `stats()`;
  - `server.ts:69`: `rateStats()`. Neither is read anywhere in `apps/api/src`; only tests call them.
  - `securityLog.ts:116`: `lose` logs only the *first* loss of each type for the life of the process.
  - `:133`: a refused write logs one error per event.
- **Failure:**
  - The database flaps for an hour under a sign-in flood. The first `SIGN_IN_FAILED` drop is logged once. Every later
    drop of that type is counted only in memory that no dashboard, metric or alert reads, until the shutdown line.
  - Meanwhile each refused write prints its own error line. That is thousands a second while the database fails fast,
    which contradicts the comment at `:114` ("a flood cannot flood the server's own log too").
  - S6-H1 asked for loss to be *counted*. It is counted, but not observable, and Google SRE practice exports such
    counters as monitored metrics.
- **Fix:**
  - Expose `stats()` and `rateStats()` through the metrics port, or a once-a-minute summary log line by type.
  - Rate-limit the write-failure log the same way `lose` is limited.
  - Add an alert on a `lost` count above zero (D13).

**S6R-L2. The one-job-per-required-check tripwire (S6-L4) misses `.yaml` workflows and job names built from
expressions.**

- **Where:** `scripts/supply-chain.ts:100` (`globSync('.github/workflows/*.yml')`) and `jobNames` (`:57-84`). Only
  `${{ matrix.* }}` names are expanded or refused.
- **Failure:**
  - GitHub runs `.github/workflows/*.yaml` too. A pull request that adds `x.yaml` with a job named `scorecard` is
    never read.
  - The same file also escapes the action-pinning and no-auto-merge checks. That part is pre-existing under D11-21.
  - In my probe (`scratchpad/probe/req.ts`), a `.yml` job named `${{ format('score{0}', 'card') }}` came back as the
    literal expression, and `requiredCheckErrors` returned `[]`. On GitHub that job posts `scorecard`.
  - The docstring promises that "a job whose name this cannot read is refused".
- **Why only Low:** it is a tripwire inside the same pull request, and the advisor reads every `.github/` diff
  (ADR 0031 amendment).
- **Fix:**
  - Glob `*.{yml,yaml}` for both checks.
  - Refuse any job name that contains `${{` other than a matrix value it can expand.
  - Add tests and planted bugs for both.

### Nits

1. **`env -S "git stash"` passes the guard.** `-S` is a valued option of `env`, so its argument (the command string)
   is skipped, not opened as `sh -c` is. One-liners through other interpreters (`python3 -c "os.system('git stash')"`,
   `node -e`) also pass. That is a limit of any string guard, and ADR 0031 should say so in one line.
2. **The `shed` statistic can count the same events twice.** When an urgent event displaces a released count row
   (`refusals.newest()` returns a `NOBODY` row made by `release()`), its `repeats` are added to `shedTotal` again
   (`securityLog.ts:151`, `:142`). There is no loss, but `shed` errs high.
3. **The comment at `securityLog.ts:196`** says a signed-in person's refusals "always get their own rows". Under queue
   overflow they are shed into anonymous counts. That behaviour is correct, but the comment should say "unless the
   queue is full".
4. **Missing punctuation in the records:**
   - D11-07's evidence lacks a full stop before "Slice 6 review, S6-L5" ("…when it refuses to start Slice 6 review").
   - The ADR index reads "Accepted Amended by …" for 0030 and 0031. It needs "Accepted. Amended by …".
5. **`wideSeen`'s window uses `Date.now()`** (`server.ts:106`), not the injected clock (`opts.now`) or the database
   time that `app.rate_hit` uses. The "once per window" test therefore depends on the wall clock not crossing a window
   during the test.
6. **Shard headroom is thin.** The slowest shard took 35.5 of the 40-minute budget. About 30 more planted bugs on the
   slowest kinds would trip the gate. Plan a 16th shard, or deal planted bugs by measured cost, before slice 7 adds
   its own.

## 5. Four-angle review of the full diff

- **Security:**
  - S6-H1 and S6-M1 are closed, and the guard is much harder to step round.
  - The hook fails closed, and the ruleset check is stricter.
  - New: S6R-M1 (the hash that can be reversed) and S6R-L2 (the tripwire gaps).
  - No new route, so no IDOR, SSRF, XSS or SQL surface. `0016` takes no data-built SQL.
- **Concurrency and database:**
  - The writer is single-threaded with at most `WRITERS` = 4 writes in flight.
  - I traced the shutdown flag (`closed`): a write that fails after the final count is not counted twice, and one that
    lands late errs high (documented).
  - `idle()` cannot resolve with unwritten shed counts. `pump` releases them before the queue reads as empty.
  - `0016` keeps 0015's `transaction_timeout` rule, proven on real Postgres per unit.
- **Performance:**
  - Each queue take is O(1).
  - 50,000 events drain in exactly ⌈50,000 / 4⌉ round trips, on a fake clock.
  - One write costs 0.046 ms (§3.1).
  - Shard minutes are now gated. The /48 path adds no new round trip.
- **Cross-phase continuity:**
  - No new table and no user-owned record.
  - Export, deletion, retention, RLS, GPC and Ghost Mode are unchanged and green: `database in IST` 401, Vitest 715 in
    CI.
  - The export now shows each person exactly their own refusals (S6-M1 test).
  - Regression: "PII-redacted logs" (S6R-M1).
  - ADR 0025 and ADR 0016 are respected. ADR 0020 does not apply: no streak, badge or tab code, and nothing under
    `apps/mobile`, `apps/web` or `packages`.
  - No paid AI API: nothing in the range calls a model.

## 6. The six gates

| Gate | Score | Why |
|---|---|---|
| 1 Continuity, zero broken wiring | **93** | Strengths: S6-M1 is fixed and proven on real Postgres (PROBING and the export are per person); there is no new table; `database in IST` 401 and Vitest 715 are green; and the security log's contract "one row per sign-in, always, or counted as lost" is restored. Below 95: S6R-M1 breaks the "PII-redacted logs" item of this gate with a network identifier that can be reversed. |
| 2 Performance and scale | **96** | Strengths: n4 measured and gated (0.046 against 0.601 ms, the latter reproduced); throughput proven by exact round-trip count at 50,000 events; the queue take is O(1); the shard time budget is live in CI. Nit 6 (35.5 of 40 minutes) is the only pressure. |
| 3 Adversarial security and concurrency | **95** | Strengths: S6-H1 closed and reproduced on the round 1 case plus four harder probes; the shutdown and refused-write paths counted; S6-L1 and S6-L2 closed, with 13 of 15 wrapped forms refused in my probe; the CodeQL gate is green with 0 open alerts. Held at 95, not higher: S6R-L2 lets a gate twin through the tripwire, and S6R-M1 has a privacy side too. |
| 4 Mutations and invariants | **97** | 758 of 758 caught in CI over 15 shards, and 75 of 75 new or changed caught locally, 0 stale. Every removed bug has a replacement aimed at the same rule. The round 1 gap (no test of "every event is a row or lost") is now closed by real-database tests and planted bugs. Missing: a test or planted bug that the log bucket is keyed (S6R-M1). |
| 5 Clean code and architecture | **96** | Pure domain function (`wideFactorDecision`); typed environment value in `.env.example`; new migration only; amendments to ADRs 0030 and 0031 match the code; no TODO; no route change, so the OpenAPI spec is unchanged. Nits 3 and 4. |
| 6 Hostile self-audit and clean diff | **93** | Strengths: honest records, including the KMS test fault, the removed wall-clock assertion, the `time -p` guard slip caught before the PR, and GitHub's 422 on n2. Below 95: the self-audit did not catch that the new log line can be reversed, a Medium, nor that the S6-L4 tripwire skips `.yaml` files. |

**Gates 1 and 6 are below 95, so slice 7 must not start** (`CLAUDE.md`, 95+ phase exit gate).

Next prompt:
1. **S6R-M1:** a keyed or absent bucket, a test that recomputes the unkeyed hash and finds it absent, and a planted
   bug.
2. **S6R-L1 and S6R-L2**, then the nits.
3. A short recheck by a fresh reviewer.

## 7. Considered and not raised

- **"The shutdown counts writes still in flight as lost even if they land later."** This is documented as erring high,
  never low. Correct for an audit trail.
- **"Signed-in refusals skipping the first-row budget let fake accounts flood the log."** No. They are bounded by
  account creation and per-person limits, `AGGREGATE_KEYS` and `QUEUE_MAX`, and under queue overflow they are shed
  and counted.
- **"The median of five hides a slowdown."** No (§3.1). All five readings on 0015 fail the limit.
- **"D11-21 promoted before its CI."** No (§3.2).

## 8. Files changed in the range (for the independent audit)

- **Configuration and records:** `.env.example`, `.github/workflows/ci.yml`, `PROJECT_REPORT.md`.
- **API source:** `apps/api/src/domain/clientKey.ts`, `apps/api/src/infrastructure/http/{context,securityLog,server}.ts`,
  `apps/api/src/main.ts`.
- **API tests:** `apps/api/test/{api,security-log}.test.ts`.
- **Database:** `db/migrations/0016_record_timeout_cheap.sql` (new), `db/migrations/LOCK.json`, `db/test/mutate.ts`,
  `db/test/{plans,security-log}.test.ts`.
- **Docs:** `docs/{BACKLOG,BIGTECH_MASTER_PROMPT,DOMAIN_MASTERY_MATRIX,WORK_LOG}.md`,
  `docs/adr/{0030-…,0031-industrial-guards,README}.md`, `docs/reviews/wave-5a-slice-6.md` (new, the round 1 review).
- **Scripts:** `scripts/guards/{guards,ruleset}.ts`, `scripts/{score-rules,supply-chain,wave-score}.ts`.
- **Script tests:** `scripts/test/{guards,score-rules,supply-chain}.test.ts`.

## STANDARDS

- **Read:**
  - `CLAUDE.md`; `docs/WORKFLOW.md`; `docs/BIGTECH_MASTER_PROMPT.md` Part 0;
  - `docs/DOMAIN_MASTERY_MATRIX.md` (D11-07, D11-19 to D11-21, D13-12); `docs/BACKLOG.md`; `docs/adr/README.md`;
  - ADRs 0016 and 0025, and ADRs 0030, 0031 and 0032 with their amendments;
  - the work log entry of 2026-12-13; `docs/reviews/wave-5a-slice-6.md`;
  - the full diff `35d39c7..d577aea`.
- **Bar:**
  - Google SRE book, "Handling Overload": shedding by importance, counters exported as metrics.
  - Meta's Scribe: drop only with accounting.
  - Google Benchmark's repetitions and median aggregates.
  - Google and Meta logging practice of keyed, rotating network identifiers.
  - GDPR Recital 26 and the DPDP Act on pseudonymous data.
  - GitHub's documentation for rulesets and workflow files.
  - `docs/standards/BIG_THREE_PARITY.md`.
- **Proof:**
  - CI 49059741041: 24 of 24 jobs, 758 of 758 planted bugs (15 shards; slowest 35.5 min), Vitest 715, IST 401,
    browser 68, scorecard 100 / 100 (34 measured).
  - CodeQL 49059741290: success, 0 open alerts.
  - `npm run check`, exit 0 twice (machine zone and `TZ=Asia/Kolkata`): Vitest 713 + 2 skipped, Jest 149.
  - `npm run e2e`: 54 of 54.
  - Filtered `npm run mutate`: 75 of 75; the dry run shows 758 defined and 0 stale.
  - `npm run matrix`: 36 overall, D11 67, 101 verified.
  - `ruleset.ts --check`: exit 0.
  - Probes:
    - S6-H1 balance: 30 sent = 14 written + 16 lost, and four more scenarios balanced exactly;
    - n4: 0.046 against 0.601 ms on real Postgres 17;
    - the /48 hash reversed in 80 ms;
    - the tripwire bypassed by a job name built from an expression;
    - 30 guard forms tried.
- **Not met:**
  - S6R-M1, S6R-L1 and S6R-L2 are open, so gates 1 and 6 are at 93.
  - I ran e2e on Chromium only (CI ran all three engines, 68).
  - I did not run pgvector, ZAP or gitleaks locally; I read their CI results.
  - I ran nothing on a real phone.

STATUS: REVIEW DONE — docs/reviews/wave-5a-slice-6-recheck.md
