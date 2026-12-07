# Re-review: Wave 5A slice 5 (the slice 2 security slice), everything after `ae42705`

Reviewer: a fresh reviewer chat. It is read-only except for this file. Date: 2026-12-07 (IST).
Range: `ae42705..6d197c7`. It holds three commits and 34 files:
- `2fa340d`: the fixes for M1 to M4 and L1 to L8, ADR 0030, migration `0013` and the pgvector run order;
- `d105c9e`: the fix to the flood test after CI run 47704208955;
- `6d197c7`: the CI record and the matrix evidence.

The advisor's `ae42705` (the H1 ignore entry, M5, L9 and L10) is outside the range. It is judged here only where the
task asks: H1 and the `.gitleaksignore` entry.

Bar: Apple, Google and Meta practice and `docs/standards/BIG_THREE_PARITY.md`.
Read first: `CLAUDE.md`, `docs/WORKFLOW.md`, `docs/BIGTECH_MASTER_PROMPT.md`, and `docs/BACKLOG.md` "For the reviewer".

## Summary

**Findings: 0 High, 1 Medium, 6 Low.**

**The fixes are real.** Every finding of `docs/reviews/wave-5a-slice-2.md` that the builder owned is fixed in code,
with a behaviour test and planted bugs. Each fix is proven red without the fix and green with it (§2, §3).

**CI is green at HEAD.** CI run 47721613605 on `6d197c7` passed all 17 jobs:
- 596 of 596 planted bugs caught;
- Vitest 654 tests, pgvector included;
- the new "database in IST" job: 380 tests;
- `secret-scan`: 102 commits, no leaks;
- scorecard 100 / 100.

**What still blocks the next slice is one Medium (N-M1).**
- The M1 fix aggregates refusals per client, and a client is a full IP address, as the rate limiter also keys it.
- One attacker on an IPv6 /64 holds 2^64 client keys. That attacker still gets one security-log row, and one
  `rate_hit` row, per request.
- So ADR 0030's claim that "the rate limiter bounds database writes again" does not hold for IPv6.
- The flaw itself predates this range, in the rate limiter. But the new code copies the same key, and the fix's stated
  goal depends on it.

**Gates below 95: gate 3 (93) and gate 6 (94).** Every other gate is at 95 or better.

## 1. Proofs re-run (real numbers)

| Proof | Result |
|---|---|
| `npm run check`, machine zone (IST), 06:37 IST. The clock fix is in, so no `TZ=UTC` was used. | **Exit 0.** Every step passed: matrix, crosswalk, quarantine, migration lock (16 migrations match: 13 numbered and 3 optional), standards (5 sources, 501 rows), skips (44 files), supply chain (1,299 packages), openapi, typecheck, lint, Vitest **652 passed and 2 skipped** (pgvector is not installed here), Jest **149 of 149**, build, audit. |
| `TZ=Asia/Kolkata ECHO_PG_TIMEZONE=Asia/Kolkata npx vitest run db/test apps/api/test` | **Exit 0**: 378 passed and 2 skipped (pgvector), 15 files, finished at 06:42 IST. It matches CI's 380 with pgvector. |
| `npm run e2e` | **54 of 54 passed** (Chromium, local). It matches the builder's figure. |
| `npm run mutate`, filtered (`MUTATE_FILTER='0013_\|http/securityLog\|domain/securityEvents\|postgres/worker\|domain/detection\|db/test/pg\.ts\|migration-lock\|security-gates\|matrix-score\|identity/auth\.ts\|greatest\(s\.'`) | **88 of 88 caught (filtered), exit 0.** The filter covers every new and retargeted planted bug, plus the older ones in the same files. The first attempt stopped at its baseline: 9 `scripts/test/wave-score.test.ts` tests failed after my `e2e` and IST runs had rewritten files in `reports/`. Those tests read the real `reports/` folder, so they depend on what ran before them. That is pre-existing, outside the range, and noted, not scored. After a fresh `npm run check` (exit 0, 652 passed and 2 skipped, Jest 149), the baseline passed and the run finished. Afterwards `git status` shows only this report. |
| `node scripts/matrix-score.ts` | **36** over 338 controls: 100 verified, 34 partial, 189 not started, 15 external. It agrees with the generated sentence in `PROJECT_REPORT.md` and `docs/BIGTECH_MASTER_PROMPT.md`. No status moved in the range. |
| CI run 47696990413 (`ae42705`) | **Green**, 16 of 16 jobs. H1's `secret-scan` is green. |
| **CI run 47704208955 (`2fa340d`)** | **Red.** `mutation 2 of 8` failed in its baseline, and `scorecard` failed because it needs every job. The log shows the 1,000-refusal flood test receiving `[RATE_LIMITED, UNAUTHENTICATED]` where it expected `[UNAUTHENTICATED, RATE_LIMITED]`. See §4. |
| CI run 47716876809 (`d105c9e`) | **Green**, 17 of 17 jobs. |
| **CI run 47721613605 (`6d197c7`, HEAD)** | **Green**, 17 of 17 jobs, counted from the log: <ul><li>Vitest 654 passed;</li><li>Jest 149;</li><li>database in IST: 380 passed, 15 files;</li><li>browser: 68 passed, 1 skipped;</li><li>quarantine: 20 of 20 passed;</li><li>mutation shards 75+75+75+75+74+74+74+74 = **596 of 596**;</li><li>`secret-scan`: "102 commits scanned … no leaks found";</li><li>zap: "no high finding and no new medium one";</li><li>scorecard **100 / 100 (33 measured, 6 not measured)**.</li></ul> |
| CI runs 47699492256 and 47699497035 (Dependabot `67ea298`) | Red on `codeql-gate` (and so on `scorecard`). This is the known D11-21 gap: CodeQL does not run on Dependabot pull requests. "Option A" in the backlog is scheduled as the next slice's first step. It is not a finding of this range. |

The builder's claims match CI: 17 of 17 jobs, 596 of 596 mutations, Vitest 654, and 380 tests in IST.

## 2. The findings of `wave-5a-slice-2.md`, one by one

Columns:
- **Test that fails without the fix:** a test that fails when the fix is taken out.
- **Planted bug (killed):** the planted bug in `db/test/mutate.ts`, and whether my filtered run (§1) killed it.

| Finding | Fixed? | Test that fails without the fix | Planted bug (killed) |
|---|---|---|---|
| **H1** red secret scan | **Yes, green** (47696990413, 47721613605). One fingerprint in `.gitleaksignore`; the page is kept without its scripts. | The CI job itself: 102 commits, no leaks. | Not applicable (a CI job). **Two parts of the fix were not done: N-L1.** |
| **M1** log flooding | **Yes, for IPv4 and for signed-in people.** Not for IPv6: see **N-M1** (proven by a probe: 200 rows from one /64). | `apps/api/test/security-log.test.ts` "a flood of 1,000 refusals … two rows whose counts add up to 1,000"; "a count still held when the server shuts down is written"; `db/test/security-log.test.ts` "only refusals carry a count above one"; `rls.test.ts` (export `repeats`). | Key without client, no aggregation, no shutdown flush, `count(*)` for `sum(repeats)`, the REPEATS check, the split of large counts, the bound on `perRow`, and `SIGN_IN_FAILED` added to the aggregated set (killed) |
| **M2** PUBLIC EXECUTE | **Yes.** `ALTER DEFAULT PRIVILEGES` as `echo_definer` (0013:10). | `rls.test.ts` "PUBLIC may execute no app function … echo_definer is no exception". It creates a probe function and checks both PUBLIC and `echo_api`. | The removed default (killed) |
| **M3** clock bug | **Yes.** The key day was already UTC in 0012:151; the test used `current_date`. The server zone is now pinned, and CI runs a second pass in IST. | "judges the key day in UTC whatever the session's time zone". It uses +14 and -12, so one zone always differs from UTC, at any hour. It also starts a second server from a host in another zone. | `t::date` for the UTC date; pin removed (killed) |
| **M4** detection skipped a backlog | **Yes.** It claims from `detected_to`, at most an hour at a time, and `detectAll` loops. It pages DETECTION_LAG after 15 minutes. | `db/test` "after 3 hours down … every event is judged exactly once" (windows `[1, 2, 8]`, back to back); API "after 3 hours down, detection pages DETECTION_LAG …"; "a pager that refuses the lag page …"; "the worker runs detection with catch-up". | The old `greatest(…, now - 1 h)`; `t := now_`; one claim a tick; no lag page; `detectOnce` in the worker (killed) |
| **M5** k ≥ 50 in M9 | **Yes**, by the advisor in `ae42705` (outside the range). I confirmed that M9 rows GPT-B04 and GPT-B08 say AMENDED k ≥ 100. | Documents only: there is no importer yet (Wave 3). | — |
| **L1** OAuth outcome | **Yes.** `req.securityOutcome`. | `api.test.ts` OAuth: sign-up callback logs nothing, `finish` logs SIGN_UP, step-up logs STEP_UP, and its four failures (including a 400) log STEP_UP_FAILED. | Each of the three assignments, and the outcome branch in `securityEvent` (killed) |
| **L2** source-text floor test | **Yes.** It is now behaviour: the CHECKs are dropped, both settings are at 100 days, and rows aged 179.5 and 364.9 days are kept. | `db/test/security-log.test.ts` "the jobs take the floor even if a setting were lower". | `greatest(s.identifying_days, 180)` and `greatest(s.row_days, 365)` removed (killed) |
| **L3** no lower bound | **Yes.** The bound is 1 to 2 rows, and the counts add up to 5. | Same test. | (Covered by the M1 planted bugs.) |
| **L4** optional migrations unlocked | **Yes.** `LOCK.json` covers `optional/*.sql`. | `migration-lock.test.ts` "locks the optional migrations too". | Optional files filtered out (killed) |
| **L5** ZAP passes Medium | **Yes**, as a ratchet with an empty `zap-rules.tsv`. The authenticated scan stays in Wave 6, as the review allowed. | `security-gates.test.ts` (Medium fails unless listed; High is never accepted; a reason is required). | Medium check off; reason length 0 (killed) |
| **L6** scores disagree | **Yes.** One generated sentence between markers. | `matrix-score.test.ts` (a typed sentence fails; a missing one fails). | Both checks off (killed) |
| **L7** key reads not audited | **Yes.** A reason, 1 to 31 days, a KEYS entry in the audit chain, and the old form dropped. | `db/test/security-log.test.ts` "reading wrapped keys needs a reason …". | No audit; 3,100 days; old form kept (killed) |
| **L8** lock held across pages | **Yes.** `FOR UPDATE SKIP LOCKED`. The page is still sent inside the transaction, so the second server skips that tick. | "a second server never waits on the first one's claim". With plain `FOR UPDATE`, it hits a 3 s statement timeout. | `FOR UPDATE` without SKIP LOCKED (killed) |
| **L9** documents overstate | **Yes**, by the advisor in `ae42705`. | — | — |
| **L10** procedure slips | **Yes.** The `docs/WORKFLOW.md` line is in, and the builder's log names the two pgvector tests that are skipped locally. The machine guards wait with the industrial guards. | — | — |

## 3. Findings

### Medium

**N-M1. Refusals are aggregated per full IP address, so an IPv6 client still writes one security-log row per request.**

- **Where:**
  - `apps/api/src/infrastructure/http/securityLog.ts:79`, the key `` `${type}|…i${req.ip}` ``;
  - `apps/api/src/infrastructure/http/server.ts:87`, the rate limiter, which keys on `hash(req.ip)`, also the full
    address;
  - ADR 0030 decision 1 and the header comment of `securityLog.ts:9`: "the rate limiter bounds database writes again".
- **Failure:**
  - An attacker with one IPv6 /64 has 2^64 source addresses. A single Linux host serves a whole /64 with one
    `ip -6 route add local` line.
  - Each new address is a new rate-limit bucket and a new aggregation key. Each request is then the "first refusal of
    the minute" for its key, so it writes:
    - a security-log row (a KMS MAC, two AES-GCM seals, an INSERT into a table kept 365 days);
    - a `rate_hit` row.
  - This is exactly the storage DoS of the old M1, from one machine. The IPv4 and signed-in tests pass because they use
    one address.
  - **Proven by my probe** (a script in my scratchpad, not in the repo; a fresh database at HEAD; `read` limited to 1 an hour;
    no session; `trustProxy`):
    - 200 requests from 200 addresses in `2001:db8:1:2::/64` got 200 responses of 401 and no 429, and wrote
      **200 security-log rows**;
    - 200 requests from one IPv4 address got one 401 and 199 responses of 429, and wrote **2 rows**.
  - The aggregation map's cap (`AGGREGATE_KEYS`, 10,000) then makes it worse. At the cap, `flush(true)` fires every
    held count at once into the shared request pool (N-L3).
- **Pre-existing:** the rate limiter has keyed by full address since Wave 2A. The new code repeats the key, and its
  stated guarantee depends on it, so the M1 fix is incomplete rather than wrong.
- **Big Three practice:** Google Cloud Armor and reCAPTCHA, and Meta's integrity systems, treat an IPv6 /64 (often a
  /56 or /48 as well) as one client. Cloudflare's published rate limiting does the same. RFC 6177 hands an end site a
  /48 to /64. ASVS V11 (business-logic anti-automation) expects limits that one actor cannot multiply.
- **Fix:**
  - One `clientKey(ip)` in the domain: IPv4 as is, IPv6 truncated to its /64. IPv4-mapped IPv6 is normalised to IPv4.
  - Used by the rate limiter and by the security-log aggregation.
  - A test: 1,000 requests from 1,000 addresses in one /64 hit one bucket and write at most 2 rows, with counts adding
    up to 1,000. Another test: two different /64s are two clients.
  - A planted bug that keys on the full address.
  - Correct ADR 0030 decision 1 to state the bound per /64.

### Low

**N-L1. Two parts of H1's fix were not done, and nothing says so.**

- **Where:** `.github/workflows/ci.yml:158`; `.gitleaksignore`.
- **Failure:** the review asked for two more things besides the ignore entry:
  - `secret-scan` uploads a redacted JSON report (`--report-format json --report-path`), so a red run says which file
    broke it. It still prints only a count; the last red run needed a reviewer to find the nine keys by hand.
  - A test that fails on an ignore entry without a reason. Nothing checks `.gitleaksignore`. A bare fingerprint added
    later would pass `npm run check` and silence a real secret.

  The `ae42705` work log entry calls H1 closed, and the builder's entry says only "secret-scan is green".
- **On the entry itself (asked for):** it is as narrow as gitleaks allows.
  - It is one fingerprint, `commit:file:rule:line`, pinned to the immutable commit `03fe663`, the one file, the
    `gcp-api-key` rule and line 3917. All nine keys sit on that line, which is why one entry covers nine findings.
  - Any new key, in any commit or on any other line, still fails the job. A history rewrite would change the commit
    and fail closed.
  - A comment block gives the reason, the source, the CI run and the review.
- **Fix:**
  - Add the JSON report as a CI artifact.
  - Add a `scripts/secrets-ignore.ts --check` step to `npm run check`. It fails on an entry whose fingerprint lacks a
    40-hex commit, or that has no `#` reason directly above it. Add a test and a planted bug.

**N-L2. Detection can miss an event that commits just after the claim that covers its time.**

- **Where:** `db/migrations/0013_security_log_fixes.sql:35-44`; the claim was the same in 0012.
- **Failure:**
  - `app.security_record` stamps `occurred_at = clock_timestamp()` inside the INSERT, and the row commits a moment
    later.
  - A claim taken in that moment sets `detected_to = now_` (when caught up). Its `SELECT` (READ COMMITTED) does not see
    the uncommitted row. The next claim starts at `detected_to`, past the row's time.
  - The row is never judged. For the threshold-1 rules (`SSRF`, `PRIVILEGED_CHANGE`), one missed event is a missed
    page.
  - The window is milliseconds per claim, so the odds per event are small. But ADR 0030 and the test name say
    "exactly once", and the drain test proves only the serial case.
- **Big Three practice:** Google's MillWheel and Dataflow watermarks hold back by the allowed lateness. A consumer of
  a log ordered by time never reads up to "now".
- **Fix:** end a claim at `least(f + 1 hour, now_ - interval '30 seconds')`, or claim by commit order. Add a forced
  race test: open a transaction that has recorded an event, claim, commit, claim again, and expect the event to be
  counted once. Add a planted bug that removes the hold-back.

**N-L3. Aggregated counts are flushed in a burst into the request pool.**

- **Where:** `securityLog.ts:63-66` (`settle`, `flush`) and `:81`; `server.ts:290` (the same `db` as requests).
- **Failure:**
  - The 15-second sweep, the cap flush (10,000 keys) and the shutdown flush each start one write per held key at once,
    with no concurrency bound.
  - With many keys (N-M1, or simply many clients being refused in a minute), thousands of INSERTs queue on the request
    pool. They delay real requests by the length of that queue.
  - Before M1, writes were paced by the requests themselves.
- **Big Three practice:** Google's SRE book (handling overload). Background work gets its own bounded queue and pool,
  and never starves serving.
- **Fix:** a bounded writer (for example, at most 4 concurrent security-log writes, on a small dedicated pool), and a
  test that a 10,000-key flush never holds more than that many connections.

**N-L4. Every server pages DETECTION_LAG on every tick while it is behind.**

- **Where:** `apps/api/src/infrastructure/adapters/postgres/worker.ts:111-118`.
- **Failure:**
  - The lag page is sent before, and outside, the claim lock.
  - With N servers, one outage gives N pages per tick.
  - If rule pages keep failing (so the claim keeps rolling back), every server repeats DETECTION_LAG every minute
    until it recovers.
- **Big Three practice:** the SRE book. Alerts are deduplicated and grouped, and one incident is one page.
- **Fix:** record the last lag page in `app.security_detection` (`lag_paged_at`) and page from the server that holds
  the claim, at most once per 15 minutes. Add a test with two workers and a planted bug.

**N-L5. Optional migrations have an order among themselves, but not against later numbered ones on an upgraded
database, and nothing records that they ran.**

- **Where:** `db/migrations/optional/ORDER.json` ("after every numbered migration"); `db/test/pg.ts` (`migrate` and
  `migrateOptional` run SQL with no record table).
- **Failure:**
  - On a fresh database the order is 0001 to 0013, then the optional files.
  - On a database that applied pgvector at 0012 and then receives 0013, the order is 0001 to 0012, the optional files,
    then 0013. The two orders differ.
  - Nothing tests that they give the same schema.
  - There is no production runner yet, and none records applied migrations, so a re-run of `pgvector.sql` fails on
    `CREATE TABLE`.
  - Harmless today: 0013 touches no pgvector object, and `similar_entities` revokes PUBLIC itself. It becomes real with
    the first deployment.
- **Big Three practice:** Flyway, Rails and Google's schema change process record every applied migration, optional
  ones included, in one ordered history.
- **Fix:** schedule for the Wave 6 deploy runner. It needs a `schema_migrations` record that covers the optional
  files, and an upgrade test that applies 0001 to 0012, the optional files, then 0013, and compares the schema with a
  fresh install.

**N-L6. Small accuracy slips in the evidence.**

- `docs/DOMAIN_MASTERY_MATRIX.md` D04-09: "…locally Review of slice 2…" is missing a full stop between the old
  evidence and the new.
- ADR 0030 Consequences says "A crash loses at most one minute's count". It does not say that the
  15-second sweep only writes minutes that are over. So a count can wait up to about 75 seconds, and its row's
  `occurred_at` is the flush time, not the refusals' time. Detection still sees the count in the next window.
- Fix: the full stop, and one sentence in ADR 0030.

### Checked and found sound

- **Migration 0013.**
  - It is created as `echo_definer`, and 0012 is untouched (its lock hash is unchanged).
  - `security_record` keeps the KEY_DAY check and adds the REPEATS check. Only the five refusal types may carry a count
    above 1, and the column CHECK keeps it between 1 and 1,000,000.
  - The new `export_me` holds the same 26 keys as 0012's and adds `repeats` (I diffed them).
  - Grants are explicit: `security_record` and `security_detection_lag` to `echo_api`, `security_keys` to
    `echo_security_reader`.
  - PUBLIC gets nothing: the new default is set before the functions are created.
- **Continuity.**
  - `repeats` is on the partitioned table, so retention and partition drops are unaffected.
  - `delete_me` still keeps the log (legal duty, tested in `rls.test.ts` for both rows).
  - Ghost Mode and `Sec-GPC` still log, now counted by `repeats` (tested).
  - The incident drill passes a reason for its key read.
- **The pgvector run order (backlog).**
  - There is one list. `npm run check` matches it against the files and each file's "after" line.
  - The one runner reads it, and a test proves the order without pgvector.
  - The two pgvector tests are skipped locally and passed in CI (47721613605, Vitest 654 against 652 here).
  - The order is real for the files. See N-L5 for upgrades.
- **ADR 0030.**
  - It is indexed in `docs/adr/README.md`, and amends ADRs 0019 and 0027 with back-links.
  - Its decisions match the code, except the IPv6 claim (N-M1) and the "exactly once" wording (N-L2).
  - It removes nothing that ADR 0003, 0019 or 0025 requires.
- **No TODO, FIXME, skip, `.only` or retry** is added in the range (`scripts/skips.ts` passes over 44 files).
  Envelopes are unchanged, and no new route was added.
- **Matrix.** No status moved. The five evidence cells cite run 47716876809, which is real and green. The score
  sentence is generated and checked.

## 4. The red run 47704208955 and its fix `d105c9e`

- **What failed:**
  - Only the baseline of mutation shard 2 failed: the unmodified code, before any planted bug.
  - The flood test expected `[[UNAUTHENTICATED, 1], [RATE_LIMITED, 1]]` in insertion order and received the
    reverse.
  - The 9 other test jobs on the same commit passed the same test.
- **Is the order a promise of the code? No.**
  - `send()` starts each write without awaiting it (`securityLog.ts:53-58`).
  - Each write awaits a KMS MAC and a day-key fetch before its INSERT. So two writes started by back-to-back
    responses can commit in either order.
  - No caller, ADR or detection rule depends on the order. Detection groups by type and subject.
- **Is the new assertion as strong? Yes.**
  - It still pins the exact multiset of (type, count) pairs: two rows, one of each type, each counting 1.
  - Any wrong count, missing row or extra row still fails.
  - Only the order, which the code never promised, is dropped. The test's own next assertion was already
    order-free.
  - The M1 planted bugs still kill it (killed in my run) (§2).
- **Under ADR 0016** this is a fix of a wrong test, not a quarantine, a retry or a loosened value.
  - The work log records it under "Went wrong", with the run number and a 20 of 20 local re-run.
  - The same change in the shutdown test is also correct: its three rows come from the first write and two count rows
    started together.
- **Verdict: a real fix.**
- **One process note:** `2fa340d` was pushed while that test was new, and the order dependence would have shown up in
  repeated local runs (`--repeat`). Running a new concurrency-touching test 20 times before the push, not after, is
  the cheaper habit (Google's flakiness practice: deflake before submit).

## 5. The "For the reviewer" list (`docs/BACKLOG.md`)

1. **Test quality.** See §6. No snapshot-only test, no mock of the unit under test, no source-text assertion (L2's
   test was replaced), no skip or retry, and no loosened value (§4). Weak spots:
   - "a pager that refuses the lag page" collects the pages of the other rules but never asserts them. It proves
     catch-up only through the lag.
   - No test covers IPv6 (N-M1) or a commit racing a claim (N-L2).
2. **The Big Three bar.** It drove N-M1 to N-L5.
3. **ADR 0020's lines.** No habit mechanic is in the range: `git diff` over `apps` and `packages` adds no streak,
   badge, reward or rank code.
4. **Per-source data use (D09-26).** Nothing in the range touches Spotify data, training or ad targeting. D09-26 is
   still NOT_STARTED.
5. **The findings of `wave-5a-slices-1-3.md`** were confirmed fixed in the last review. None regressed: CI is green
   and 596 of 596 planted bugs are caught.

## 6. Test quality: would each new test fail if the behaviour broke?

| Test | Verdict |
|---|---|
| `apps/api/test/security-log.test.ts`: the 1,000 flood, the shutdown count, the count split, plain HTTP with a lower bound, consent with `repeats` | Yes. It unseals the count row (`open`) to prove it names the client. |
| `apps/api/test/security-log.test.ts`: detection after 3 h, refused lag page, worker catch-up | Yes for the first and third. The second is weaker (above). |
| `apps/api/test/api.test.ts` OAuth outcomes | Yes. Every branch is asserted with the logged type. |
| `db/test/security-log.test.ts`: UTC key day across four zones, pinned server zone, REPEATS, floors by behaviour, key-read audit, drain exactly once, SKIP LOCKED | Yes. The zone test cannot pass by the hour of the run, which was the old defect. |
| `db/test/rls.test.ts`: PUBLIC EXECUTE probe, export `repeats` | Yes. |
| `db/test/vector.test.ts`: optional order without pgvector | Yes (reversed-order planted bug). |
| `scripts/test/{migration-lock,security-gates,matrix-score}.test.ts` | Yes. Each has negative cases and a real-file case. |

## 7. The six gates

| Gate | Score | Why |
|---|---|---|
| 1 Continuity, zero broken wiring | **96** | D11-14 green again. `repeats` is wired to the export (tested), deletion (kept, tested), retention (unchanged) and RLS. Ghost Mode and GPC are tested. No VERIFIED_100 control regressed. N-L1: the secret scan's ignore file is unchecked. |
| 2 Performance and scale | **95** | No new hot query. Detection is bounded at an hour per claim and 48 claims per tick. The 120,000-row plan test still passes. N-L3 (flush bursts into the request pool) is a serving risk. The 1,000,000-row benchmark is still open and named. |
| 3 Adversarial security and concurrency | **93** | N-M1: the IPv6 /64 defeats the M1 bound. N-L2: a commit racing a claim. N-L4: duplicate lag pages. M2, M4, L7 and L8 are closed with forced tests. |
| 4 Mutations and invariants | **96** | 596 of 596 in CI. The filtered local run is in §1. No planted bug guards IPv6 keying or the claim hold-back yet, because neither exists. |
| 5 Clean code and architecture | **96** | Ports, ADR 0030 indexed and cross-linked, envelopes unchanged, no TODO, no new route (OpenAPI unchanged and checked). N-L6 wording. |
| 6 Hostile self-audit and clean diff | **94** | CI green at HEAD, and the red run was handled honestly with a correct test fix. The self-audit missed N-M1, which is the same shape of attack as the finding it fixed. Two parts of H1's fix were dropped without a note (N-L1). The order-dependent test was pushed before repeated local runs. |

**Gates failing (below 95): 3 and 6.** Fixing N-M1 alone (with a test and a planted bug) and N-L1 would bring both
to 95 or better. N-L2 to N-L5 can be fixed in the same pass or scheduled. N-L5 belongs with the Wave 6 deploy
runner.

## 8. Findings rejected

- **"Aggregation loses up to a minute of counts on a crash, so write every refusal."** Rejected. ADR 0030 accepts this
  and states it, the first event of each minute is always written, and CERT-In asks for unsuccessful events, not one
  row per request.
- **"Drop the `--all` history scan, now that one commit is ignored."** Rejected: D11-14 requires the full history.
- **"`SKIP LOCKED` should be replaced by an outbox for pages."** Not needed for L8. The review offered either, and
  SKIP LOCKED removes the wait. N-L4 covers the duplicate-page side.
- I did not run the optional ponytail-audit skill.

## 9. Files changed in the range (for the next audit)

- `.github/workflows/ci.yml`, `.github/zap-rules.tsv`.
- `apps/api/src/domain/{detection,securityEvents}.ts`.
- `apps/api/src/infrastructure/adapters/postgres/worker.ts`.
- `apps/api/src/infrastructure/http/{context,securityLog,server}.ts`.
- `apps/api/src/modules/identity/auth.ts`.
- `apps/api/test/{api,security-log}.test.ts`.
- `db/migrations/0013_security_log_fixes.sql`, `db/migrations/LOCK.json`, `db/migrations/optional/ORDER.json`.
- `db/test/{mutate.ts,pg.ts,rls.test.ts,security-log.test.ts,vector.test.ts}`.
- `scripts/{incident-drill,matrix-score,migration-lock,security-gates}.ts`.
- `scripts/test/{matrix-score,migration-lock,security-gates}.test.ts`.
- `PROJECT_REPORT.md`; `docs/{BIGTECH_MASTER_PROMPT,DOMAIN_MASTERY_MATRIX,WORK_LOG}.md`.
- `docs/adr/{0019,0027,0030,README}.md`.

## STANDARDS

- **Read:** at `6d197c7`:
  - `CLAUDE.md`, `docs/WORKFLOW.md`, `docs/BIGTECH_MASTER_PROMPT.md` (Parts 0 to 2) and `docs/BACKLOG.md` ("For the
    reviewer");
  - `docs/reviews/wave-5a-slice-2.md`, and the work log entries of `ae42705` and the slice 2 fixes;
  - the full diff `ae42705..HEAD` (34 files);
  - 0012's `security_record` and `export_me`, and the three optional migrations;
  - `.gitleaksignore`, ADR 0030 and the ADR index.
- **Bar:**
  - Google Cloud Armor, reCAPTCHA and Cloudflare per-/64 IPv6 limiting, and RFC 6177;
  - MillWheel and Dataflow watermarks;
  - the SRE book chapters on monitoring, alerting and handling overload;
  - Google's hermetic testing and deflake-before-submit practice;
  - gitleaks fingerprint allowlisting;
  - CIS PostgreSQL least privilege;
  - ADRs 0016, 0019, 0025, 0027 and 0030;
  - `docs/standards/BIG_THREE_PARITY.md`.
- **Proof** (commands run):
  - `npm run check` (IST machine zone, 06:37 IST, no `TZ=UTC` because the clock fix is in): exit 0, Vitest 652 passed
    and 2 skipped, Jest 149 of 149.
  - `npm run check` again, before the mutation run: exit 0, 652 passed and 2 skipped, Jest 149.
  - `TZ=Asia/Kolkata ECHO_PG_TIMEZONE=Asia/Kolkata npx vitest run db/test apps/api/test`: 378 passed and 2 skipped.
  - `npm run e2e`: 54 of 54.
  - `MUTATE_FILTER=… npm run mutate`: a first attempt stopped at its baseline (reports/ state; see §1), then 88 of 88 after `npm run check` was run again (exit 0).
  - `node scripts/matrix-score.ts`: 36 over 338.
  - `gh run view` of 47696990413 (green, 16 jobs), 47704208955 (red: the mutation 2 baseline, the order of two rows),
    47716876809 (green, 17) and 47721613605 (green, 17; 596 of 596; Vitest 654; IST 380; browser 68 + 1 skipped;
    gitleaks 102 commits, no leaks; scorecard 100 / 100, 33 measured).
  - `gh run list`: Dependabot 47699492256 and 47699497035 are red on `codeql-gate` (the known D11-21 gap).
  - The IPv6 probe (fresh database at HEAD): 200 addresses in one /64 gave 200 rows and no 429; one IPv4 address gave 2 rows and 199 responses of 429.
  - The `export_me` key diff between 0012 and 0013: same 26 keys plus `repeats`.
- **Not met:**
  - N-M1 and N-L1 to N-L6;
  - gates 3 (93) and 6 (94) are below 95.
  - I did not run gitleaks or ZAP locally (neither is installed); I read their CI logs.
  - pgvector is not installed here, so its two tests are proven only in CI.

STATUS: REVIEW DONE — docs/reviews/wave-5a-slice-5-recheck.md
