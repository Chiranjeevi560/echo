# Re-review, round 2: Wave 5A slice 5 (the slice 2 security slice), everything after `fc79824`

Reviewer: a fresh reviewer session. It is read-only except for this file. Date: 2026-12-07 (IST).
Range: `fc79824..3d217b3`. It holds three commits and 20 files:
- `c8d4cc8`: the fixes for N-M1 and N-L1 to N-L6, migration `0014`, the ADR 0030 amendment;
- `24d9a95`: the scorecard test fix after the red CI run 47737439044;
- `3d217b3`: the CI record and the matrix evidence.

Bar: Apple, Google and Meta practice and `docs/standards/BIG_THREE_PARITY.md`.
Read first: `CLAUDE.md`, `docs/WORKFLOW.md`, `docs/BIGTECH_MASTER_PROMPT.md` (Part 0), `docs/BACKLOG.md` ("For the
reviewer") and `docs/reviews/wave-5a-slice-5-recheck.md`.

## Summary

**Findings: 0 High, 0 Medium, 5 Low, 2 nits.**

- **Every finding of round 1 is fixed or soundly scheduled.** N-M1, N-L1, N-L2, N-L3, N-L4 and N-L6 are fixed in
  code. Each has a behaviour test and planted bugs, and my filtered mutation run killed every planted bug (§1, §2).
  N-L5 is scheduled with the Wave 6 deploy runner. That deferral is acceptable (§3), but its safety premise should be
  guarded by a check (N2-L5).
- **CI is green at HEAD.** Run 47749511930 on `3d217b3`: 17 of 17 jobs, 616 of 616 planted bugs (8 × 77), Vitest 664,
  database in IST 386, browser 68, `secret-scan` 106 commits with no leaks, the `secret-scan-report` artifact
  uploaded, and scorecard 100 / 100.
- **The red run 47737439044 was a weak test, and the fix makes it stricter** (§4).
- **All six gates are at 95 or better** (§7). Slice 6 may start. The five Lows can go in its first fix pass. None
  blocks it.

## 1. Proofs re-run (real numbers)

| Proof | Result |
|---|---|
| `npm run check`, machine zone (IST), started 10:49 IST | **Exit 0.** Every step passed: matrix, crosswalk, quarantine (1 entry), migration lock (**17 migrations match**), standards (5 sources, 501 rows), skips (45 files), **secrets-ignore (1 entry, pinned, with a reason)**, supply chain (1,299 packages), openapi, mutations-fresh, typecheck, lint, Vitest **662 passed and 2 skipped** (pgvector is not installed here), Jest **149 of 149**, build, audit. |
| `TZ=Asia/Kolkata ECHO_PG_TIMEZONE=Asia/Kolkata npx vitest run db/test apps/api/test` | **Exit 0: 384 passed and 2 skipped** (pgvector), 15 files. This matches CI's 386 with pgvector. |
| `MUTATE_FILTER='clientKey\|secrets-ignore\|0014_\|http/securityLog\|postgres/worker\|check-steps\|wave-score\|hash\(clientKey\|score: pct' npm run mutate` | **58 of 58 caught (filtered), exit 0**, 00:02 to 00:30 IST on 2026-12-08. The filter covers every new and retargeted planted bug of the range, plus the older ones in the same files (the scorecard survivor of run 47737439044 included). Afterwards `git status` shows only this report. |
| `npm run e2e` | **54 of 54 passed** (Chromium, local, 3.3 minutes), exit 0. It matches the builder's figure. |
| `node scripts/matrix-score.ts` | **36** over 338 controls: 100 verified, 34 partial, 189 not started, 15 external. It matches the generated sentence in `PROJECT_REPORT.md`. No status moved in the range. |
| `clientKey` edge probe (a scratch script outside the repo, calling the real function) | `::1.2.3.4` and `::ffff:0:a.b.c.d` give `0:0:0:0::/64`. `64:ff9b::a.b.c.d` (NAT64, RFC 6052) gives `64:ff9b:0:0::/64`. `[2001:db8::1]` and a 9-group string are kept whole. See N2-L1. |
| **CI run 47737439044 (`c8d4cc8`)** | **Red.** `mutation 6 of 8`: "SURVIVED scripts/wave-score.ts :: score: pct(ok, STEPS.length)" (76 of 77). `scorecard` then failed: "99.7 / 100 … failing: Mutation kill rate". Every other job was green. See §4. |
| CI run 47743453024 (`24d9a95`) | **Green**, 17 of 17 jobs. Artifacts include `secret-scan-report`. |
| **CI run 47749511930 (`3d217b3`, HEAD)** | **Green**, 17 of 17 jobs, counted from the log: <ul><li>Vitest 664 passed (33 files);</li><li>Jest 149;</li><li>database in IST: 386 passed, 15 files;</li><li>browser: 68 passed;</li><li>quarantine: 17 of 20 passed, 3 known Firefox crashes, within its ADR 0016 rate;</li><li>mutation shards 8 × 77 = **616 of 616**;</li><li>`secret-scan`: "106 commits scanned … no leaks found", report uploaded;</li><li>the check log prints "secret scan ignore list: 1 entry, each pinned to a commit with a reason";</li><li>scorecard **100 / 100 (33 measured, 6 not measured)**.</li></ul> |
| `actions/upload-artifact@cf430e0…` (the new `secret-scan` step) | `gh api …/git/ref/tags/v7.0.2` resolves to that exact commit. The pin is real and matches the other three uses in `ci.yml`. |

The builder's claims match CI and my local runs: 17 of 17 jobs, 616 of 616 planted bugs, Vitest 662 + 2 locally and
664 in CI, and 384 + 2 in IST locally (386 in CI).

## 2. The findings of `wave-5a-slice-5-recheck.md`, one by one

Columns:
- **Test that fails without the fix:** the test, and how I know it goes red without the fix (the planted bug it kills).
- **Planted bug (killed):** the planted bugs in `db/test/mutate.ts` for the fix. "Killed" means my filtered run in §1
  caught it.

| Finding | Fixed? | Test that fails without the fix | Planted bug (killed) |
|---|---|---|---|
| **N-M1** IPv6 client per address | **Yes.** `apps/api/src/domain/clientKey.ts`: IPv4 as is, IPv6 as its /64, IPv4-mapped as IPv4, anything else whole. Both the rate limiter (`server.ts:88`) and the aggregation (`securityLog.ts:93`) use it. The sealed address is still the full address. ADR 0030 decision 1 and its amendment state the bound per /64. | `apps/api/test/security-log.test.ts` "a flood from 1,000 addresses in one IPv6 /64 is one client": 1 response of 401 and 999 of 429, **2 rows**, counts adding up to 1,000. It also checks that a second /64 is a new client and that `::ffff:a.b.c.d` is its IPv4 address. "the client key" covers 9 valid and 7 invalid forms. | Log keyed on the full address; rate limiter on `hash(req.ip)`; no /64 cut; no mapped-IPv4 rule; zone id kept; octet > 255 accepted; group validation off; a second `::` accepted. All killed (in the 58 of 58). |
| **N-L1** H1's dropped parts | **Yes.** `secret-scan` writes a redacted JSON report and uploads it with `if: always()` (present in both green runs). `scripts/secrets-ignore.ts --check` is a step of `npm run check`. It refuses an entry that is not a full 40-hex fingerprint, or has no `#` reason of at least 10 characters on the line directly above. | `scripts/test/secrets-ignore.test.ts`: 4 tests. They cover a good entry, no reason, a blank line between, an empty comment, two entries under one reason, a short commit and a pattern. They also check the real file and that the check step is registered. | Reason check off; commit made optional; reason length 0; the step removed from `check-steps.ts`. All killed (in the 58 of 58). **Gap: N2-L4** (other ways to silence gitleaks). |
| **N-L2** commit racing a claim | **Yes.** `0014`: `t := least(f + 1 hour, now_ - 30 s)`. | `db/test/security-log.test.ts` "an event that commits just after a claim covering its time is still judged, once". It holds a recording transaction open, claims, commits, then claims again, and expects `[0, 1]`. With `t := now_` the second claim starts past the row, so the result is `[0, 0]`. | `now_ - interval '30 seconds'` → `now_`, plus the six retargeted 0013 claim bugs. All killed (in the 58 of 58). **Residual: N2-L3** (the 30 s is assumed, not enforced). |
| **N-L3** flush burst into the request pool | **Yes.** One queue, at most `WRITERS` = 4 writes running at once. `idle()` and `onClose` wait for the whole queue. | "a flush of 10,000 held counts never runs more than WRITERS writes" (20,000 writes, `most` = 4 exactly; shutdown drains 200 more). It uses a fake database port, which is not the unit under test. | No bound; `idle` resolving at once. All killed (in the 58 of 58). **Residual: N2-L2** (the queue has no length bound). |
| **N-L4** a lag page from every server | **Yes.** `app.security_lag_claim(interval)`, using `SKIP LOCKED` on the detection row, plus `lag_paged_at`. `worker.ts` `pageLag` pages inside the transaction that records the time, so a failed page rolls the record back. | "two servers behind at once send one DETECTION_LAG page" (the first holds its page open; the second finishes within 3 s and sends nothing). "while detection stays behind, the lag page repeats at most every 15 minutes, and a lag page that failed is sent on the next tick" (refused → 0, then 1, still 1, 2 after 16 minutes; `BAD_EVERY` for 10 s). "a pager that refuses the lag page" now also asserts the rule page went out, which closes my round 1 test-quality note. | The 15-minute repeat check off; the record not written; the lag threshold off; `SKIP LOCKED` removed; `pageLag` not called; `COMMIT` in place of `ROLLBACK` on failure. All killed (in the 58 of 58). |
| **N-L5** optional migrations vs later numbered ones | **Scheduled, not fixed:** `docs/BACKLOG.md` → Wave 6, "The deploy migration runner". | — | — See §3 and N2-L5. |
| **N-L6** evidence slips | **Yes.** D04-09 has its full stop. ADR 0030 Consequences now says a count can wait about 75 seconds and that its row carries the write time. | — (documents) | — **The same slip recurs in D08-09: nit 1.** |

## 3. Is the N-L5 deferral acceptable under the 95+ gate rule?

**Yes, as a scheduled Low, not as an accepted trade-off.** My reasons:

1. **The gate rule scores gates. It does not require zero open Lows.** `CLAUDE.md` asks that "anything below [the bar]
   is a finding to fix, never an accepted trade-off". N-L5 is still recorded as a finding to fix. It has an owner
   wave (Wave 6, "release engineering"), a concrete design (a `schema_migrations` record covering the optional files,
   plus an upgrade test against a fresh install) and a named trigger: the first deployment. The same pattern was
   accepted for round 1's L5 (the authenticated ZAP scan in Wave 6).
2. **No code can show the defect yet.** There is no deploy runner and no deployed database. On a fresh database, the
   only one that exists, the order is fixed and tested. Building a runner record inside a security fix slice would
   be scope creep against `docs/WORKFLOW.md` §1.
3. **Round 1 recommended exactly this schedule.**
4. **The "harmless today" premise holds at HEAD.** I grepped `0013` and `0014` for any pgvector object
   (`vector`, `entity_embeddings`, `entity_embeddings_hnsw`, `similar_entities`): none. `similar_entities` revokes
   PUBLIC itself, so 0013's new default privileges do not change it on either order.

**One condition (N2-L5):** the premise in point 4 is a sentence in the backlog. No check enforces it. Every numbered
migration after 0012 widens the window, and the next one could break the premise without anyone noticing. A small
`npm run check` guard makes the deferral fail closed until Wave 6. The guard fails when a numbered migration after
0012 names an object created in `optional/*.sql`.

## 4. The red run 47737439044 and its fix `24d9a95`

- **What failed:** one planted bug in `scripts/wave-score.ts`, `score: pct(ok, STEPS.length)` →
  `pct(ran.filter(ok).length, 9)`, survived in shard 6 (76 of 77). The scorecard then read 99.7 and failed its gate.
  No product code and no other test failed.
- **Why it survived:** N-L1 added a 17th check step. The test adds one extra step, so the mutant scores 18 / 9 =
  **200.0**. The old assertion, `expect(card).not.toMatch(/\| 1\d\d\.\d/)`, only sees 100.0 to 199.9. At 16 steps the
  mutant read 188.9 and was caught. The code was never wrong. The test was a fixed-band text match that broke as soon
  as the count moved.
- **Is the fix stricter or looser? Stricter.**
  - The new test parses every score on the card: each metric row, each category row, and the overall line. It
    requires more than 30 scores to be found, so a pattern that silently matches nothing fails. It requires the
    largest score to be at most 100, and it keeps the "17 of 17 ok" assertion.
  - It catches any value above 100, not only the 100s. Nothing that the old test caught can pass the new one: 100.0
    to 199.9 is still caught, because each is above 100.
  - My filtered run killed the planted bug again (§1).
- **Process:** the builder's filtered run before the push covered only the files it changed. A new check step
  changed the outcome of a test in another file. The work log records this honestly, with the lesson: a new check
  step must be followed by a run over `wave-score.ts`'s planted bugs. That lesson should become a rule, not a habit.
  `mutate.ts` could select the `WSC` planted bugs whenever `check-steps.ts` changes. This is already part of the
  industrial guards in the backlog, so I do not raise it as a new finding.

## 5. Migration `0014_detection_hold_back.sql`

- **Sound:**
  - Created as `echo_definer` (ADR 0027).
  - 0012 and 0013 are untouched; their `LOCK.json` hashes are unchanged, and the new hash is added (17 match).
  - `CREATE OR REPLACE` keeps the claim's signature and its grant.
  - `security_lag_claim` is `SECURITY DEFINER` with `search_path = ''`. It has an explicit grant to `echo_api` only,
    and PUBLIC is excluded by 0013's default; `rls.test.ts`'s all-functions PUBLIC probe covers it.
  - The input is checked (`BAD_EVERY` below 1 minute, tested).
  - `lag_paged_at` is a column on the single-row system table `app.security_detection`. It holds no personal data, so
    export, deletion, retention, Ghost Mode and GPC do not apply. This is gate 1 continuity by design, not an
    omission.
- **Lock behaviour:**
  - Both functions take the detection row with `FOR UPDATE SKIP LOCKED`, so no server waits on another.
  - `pageLag` holds the row while it pages. That is bounded by the webhook pager's 5 s timeout (`pagers.ts:10`),
    well under `echo_api`'s `idle_in_transaction_session_timeout` of 30 s (0007:304). So a slow page cannot kill the
    session after the page is sent and cause a duplicate.
- **Steady state:** with the 30 s hold-back and the 5-minute minimum window, detection runs 0.5 to about 6 minutes
  behind. That is far below the 15-minute `DETECTION_LAG` threshold, so the hold-back never pages on its own.
- **See N2-L3** for the one assumption it rests on.

## 6. Findings

### High

None.

### Medium

None.

### Low

**N2-L1. The /64 bound leaves address-count multiplication at /48 scale, and NAT64 addresses collapse into one
client.**

- **Where:** `apps/api/src/domain/clientKey.ts:34-41`; `securityLog.ts:93`; `server.ts:88`.
- **Failure:**
  - One /64 is now one client. That meets round 1's stated bar: Cloudflare's rate limiting groups IPv6 by /64, and
    RFC 6177 is the source.
  - But RFC 6177 itself hands end sites up to a /48. Free tunnel brokers and many hosts give a routed /48 to anyone:
    65,536 /64s.
  - Each /64 is a fresh rate bucket and a fresh aggregation key, so one actor still writes about 2 security-log rows
    and 1 `rate_hit` row per /64 per minute. That is about 130,000 log rows a minute, each kept 365 days.
  - The builder's own test proves the per-/64 behaviour: "Another /64 is another client" gets a fresh 401 row.
  - The aggregation map's 10,000-key cap is then reached every few seconds, and each time `flush(true)` empties it.
  - Separately, `64:ff9b::a.b.c.d` (NAT64, RFC 6052) and `::a.b.c.d` (IPv4-compatible) are not unwrapped. Behind a
    translating front end, every IPv4 user would share one bucket and lock each other out.
- **Big Three practice:**
  - Google's SRE book (handling overload) bounds the cost of a request class globally, not only per client.
  - Defence in depth here is a second, coarser level: a /48 bucket at a higher limit, and a global per-type write
    budget per minute whose overflow goes into one count row.
- **Fix:**
  - Add a /48 tier to the signed-out rate limit, at, for example, 16 times the /64 limit.
  - Add a global per-type cap on first-of-minute rows (overflow counted into a single `repeats` row), so the log's
    write rate is bounded whatever the address count.
  - Unwrap `64:ff9b::/96` and `::/96`-embedded IPv4 in `clientKey`.
  - Tests: 1,000 /64s in one /48 stay under the cap, plus a planted bug for each.

**N2-L2. The security-log write queue has no length bound and nothing sheds or counts overflow.**

- **Where:** `apps/api/src/infrastructure/http/securityLog.ts:65-77` (`queue`, `pump`); `main.ts:38` (the pool uses
  pg's default `max` of 10).
- **Failure:**
  - Writes are fire-and-forget after the response, so nothing pushes back on the client.
  - At most 4 run at once, so when refusals arrive faster than 4 connections can write them (N2-L1, or any large
    address pool), the queue grows without limit in the API process's memory.
  - `onClose` then waits for all of it with no deadline. A rolling deploy can hang on shutdown, and a crash loses the
    whole backlog with no record that it existed.
  - The 4 writers are also 40% of an unconfigured default pool of 10, shared with requests and the worker.
  - The builder lists "the write queue has no length bound" under "Open" in the work log. It is not in
    `docs/BACKLOG.md`.
- **Big Three practice:** the SRE book's overload chapter calls for bounded queues and explicit load shedding with a
  counter. Meta's logging pipelines (Scribe) drop with accounting rather than grow without limit.
- **Fix:**
  - Cap the queue (for example at 50,000 entries). When it is full, fold new events into an in-memory overflow count
    per type, written as one `repeats` row, and log a metric.
  - Give `onClose` a deadline that writes the remaining count as one row.
  - Size the pool explicitly through a typed environment variable in `.env.example`.
  - Add a test and a planted bug.

**N2-L3. The 30-second hold-back is assumed, not enforced.**

- **Where:** `db/migrations/0014_detection_hold_back.sql:7-11,20`; `0013` `app.security_record`.
- **Failure:**
  - The hold-back is correct only if a `security_record` row commits within 30 s of its `clock_timestamp()` stamp.
  - Today that holds: the only caller (`securityLog.ts:53`) runs it as one autocommitted statement under `echo_api`'s
    15 s `statement_timeout`. The builder checked this by grep.
  - But `echo_api` may call `security_record` inside any transaction, for example through `tx()`. Its idle timeout is
    per idle gap, not per transaction, so such a transaction can stay open far longer than 30 s.
  - A future caller inside a request transaction would bring N-L2 back silently, and no test would notice.
  - The builder lists "a commit stalled more than 30 seconds after its stamp would still be missed" under "Open". It
    is not in the backlog.
- **Big Three practice:** Dataflow's watermark is a heuristic too, but late data is counted and surfaced (dropped-late
  metrics), never lost silently.
- **Fix:**
  - Make the premise a database rule. `security_record` refuses to run unless it is the first statement of its own
    transaction (`statement_timestamp() = transaction_timestamp()`, error `NOT_ALONE`).
  - Or stamp `occurred_at` at commit through a deferred constraint trigger.
  - Add a test calling it inside `BEGIN … SELECT 1; SELECT app.security_record(…)`, plus a planted bug.

**N2-L4. `.gitleaksignore` is checked, but gitleaks has two other silent allow channels that are not.**

- **Where:** `.github/workflows/ci.yml:158`; `scripts/secrets-ignore.ts`.
- **Failure:**
  - gitleaks 8 skips any line holding the text `gitleaks:allow`.
  - It also loads a `.gitleaks.toml` from the scanned directory when no `--config` is given, and that file's
    `[allowlist]` can exclude whole paths or patterns.
  - Neither is present today: `git grep gitleaks:allow` finds nothing, and there is no `.gitleaks.toml`.
  - But either would silence a real secret with no reason and no review, which is exactly what N-L1 closed for the
    ignore file. Because the scan reads full history, one commit carrying `gitleaks:allow` next to a key is enough.
- **Fix:**
  - Pass `--ignore-gitleaks-allow` in the CI job.
  - Make `secrets-ignore.ts --check` fail on a tracked `.gitleaks.toml` (or on any `--config` other than a reviewed,
    committed one).
  - Add a test and a planted bug for each.

**N2-L5. The N-L5 deferral rests on an unguarded premise.**

- **Where:** `docs/BACKLOG.md:193-197`; `db/migrations/optional/*.sql`.
- **Failure:** "no numbered migration after 0012 touches a pgvector object" is true at HEAD (§3) but checked by
  nobody. A future `0015` that alters `app.entity_embeddings` or `similar_entities` would apply in different orders on
  fresh and upgraded databases, and `npm run check` would stay green.
- **Fix:**
  - A `migration-lock` (or `migrations`) check that collects the objects each optional file creates and fails when a
    numbered migration after 0012 names one, until the Wave 6 runner lands.
  - A test and a planted bug.

### Nits

1. **D08-09 repeats the N-L6 slip.** `docs/DOMAIN_MASTERY_MATRIX.md` D08-09: "`api.test.ts` limit tests Re-review of
   slice 5…" has no full stop between the old evidence and the new.
2. **The builder's "Open" list and the backlog disagree.** The work log's "Open" line names two residuals (N2-L2 and
   N2-L3), but `docs/BACKLOG.md` schedules neither. Under `docs/WORKFLOW.md` §3.4 an open item belongs in the backlog
   with a wave. The advisor can schedule both with this review.

### Checked and found sound

- **`clientKey`.** Two survivors from the builder's first filtered run (`halves.length > 2`, and the 5-minute rule)
  were found and their tests strengthened; both are killed now. Invalid input is kept whole, so two odd strings
  never merge (fail-safe for the limiter's fairness). A zone id is stripped. Case is folded.
- **The writer queue.**
  - `pump` and `idle` have no lost wake-up: `drained` is resolved in the `finally` of the last write, after
    `running--`.
  - `send` keeps the error log per write.
  - The fake database in the writer test is the port, not the unit under test.
- **`pageLag`.** The lag is computed by the database clock, and the page carries the minutes behind. A lag page that
  fails does not block the rule windows (`lagFailed` is thrown at the end, as before).
- **Drill and per-window tests.** They now move events a minute into the past instead of waiting, which keeps them
  hermetic and fast. This is the right fix for the hold-back. The drill's claim still proves SIGN_IN_FAILURES pages.
- **No TODO, FIXME, skip, `.only` or retry** in the range (`skips` passes over 45 files). No route, envelope or
  OpenAPI change.
- **Matrix.** No status moved. The evidence cells of D08-09, D11-14 and D13-12 cite run 47743453024, which is real
  and green on 17 of 17 jobs. The score sentence is generated (36).

## 7. The "For the reviewer" list (`docs/BACKLOG.md`)

1. **Test quality.**
   - Every new test would fail if its behaviour broke. §2 names the planted bug each one kills.
   - There is no snapshot-only test, no mock of the unit under test and no source-text assertion. One test,
     `secrets-ignore` "npm run check runs it", asserts the registered step, which is configuration and not behaviour,
     but it is paired with real-file and negative behaviour tests.
   - There is no skip or retry. The new concurrency tests were run 20 times before the push (work log), which follows
     round 1's deflake note.
   - The only changed assertion in an old test (`wave-score`) is stricter (§4).
2. **The Big Three bar.** It drove N2-L1 to N2-L4.
3. **ADR 0020's lines.** The range touches only the API's security path, CI, scripts and docs. No streak, badge,
   reward, rank or tab code was added (`git diff --stat`: no `apps/mobile`, `apps/web` or `packages` file).
4. **Per-source data use (D09-26).** Nothing in the range reads Spotify data or touches training or ad targeting.
   D09-26 is still NOT_STARTED.
5. **The findings of `wave-5a-slices-1-3.md`** were confirmed fixed earlier. None regressed: CI is green, 616 of 616
   planted bugs are caught, and the browser job passes 68.

## 8. The six gates

| Gate | Score | Why |
|---|---|---|
| 1 Continuity, zero broken wiring | **96** | `clientKey` is one key for both the limiter and the log, with the full address still sealed. `lag_paged_at` is system state with no personal data. Export, deletion, retention, RLS, Ghost Mode and GPC are unchanged and green in CI. No VERIFIED_100 control regressed. The secret scan's ignore list is now checked, and its report is uploaded. |
| 2 Performance and scale | **95** | Log writes no longer burst into the request pool (4 at most, proven at 10,000 keys). The steady-state detection lag is 0.5 to 6 minutes. N2-L2: the queue has no length bound and the pool size is a default. The 1,000,000-row benchmark is still open and named. |
| 3 Adversarial security and concurrency | **95** | N-M1 is closed to the stated /64 bar with a 1,000-address proof. The N-L2 race is forced and proven. N-L4 is proven with two servers. N2-L1 (/48 and NAT64), N2-L3 (an unenforced 30 s premise) and N2-L4 (gitleaks allow channels) are defence-in-depth gaps, none exploitable as a Medium today. |
| 4 Mutations and invariants | **97** | 616 of 616 in CI. My filtered run killed every planted bug of the range (§1). Two survivors were found by the builder and fixed before the push, and the CI survivor was fixed with a stricter test. |
| 5 Clean code and architecture | **96** | A pure domain function for the key, a migration that edits nothing committed, an ADR 0030 amendment that matches the code, no TODO, and the action pin verified. Nit 1 repeats a fixed slip. |
| 6 Hostile self-audit and clean diff | **95** | Every round 1 finding was addressed, and the builder disclosed its own residuals (N2-L2, N2-L3) and the red run honestly, with a correct fix. Below 97 because `c8d4cc8` was pushed red (the filtered mutation run was too narrow), the residuals were logged but not scheduled, and the audit missed the other gitleaks allow channels (N2-L4). |

**No gate is below 95. Slice 6 may start.** The five Lows and two nits should open its prompt, as `docs/WORKFLOW.md`
§3.1 says, with N2-L2 and N2-L3 first, because they are the builder's own disclosed residuals.

## 9. Findings rejected

- **"Key IPv6 by /56 or /48 instead of /64."** Rejected as the main key. It would merge unrelated households on
  carriers that hand out /56s or /48s per region; Cloudflare and most published limiters use /64. N2-L1 asks for a
  coarser second tier, not a coarser single key.
- **"The 30 s hold-back delays detection, so remove it."** Rejected. It costs 30 s against a 15-minute lag alert and
  a 5-minute window, and it closes N-L2.
- **"Run the writer queue on a dedicated pool."** Not required. The bound alone stops pool starvation (N-L3's
  failure). N2-L2 asks for a length bound and explicit pool sizing.
- I did not run the optional ponytail-audit skill.

## 10. Files changed in the range (for the next audit)

- `.github/workflows/ci.yml`.
- `apps/api/src/domain/clientKey.ts` (new).
- `apps/api/src/infrastructure/adapters/postgres/worker.ts`.
- `apps/api/src/infrastructure/http/{securityLog,server}.ts`.
- `apps/api/test/security-log.test.ts`.
- `db/migrations/0014_detection_hold_back.sql` (new), `db/migrations/LOCK.json`.
- `db/test/{mutate.ts,security-log.test.ts}`.
- `scripts/{check-steps,incident-drill,secrets-ignore}.ts` (`secrets-ignore` is new).
- `scripts/test/{secrets-ignore,wave-score}.test.ts` (`secrets-ignore` is new).
- `PROJECT_REPORT.md`; `docs/{BACKLOG,DOMAIN_MASTERY_MATRIX,WORK_LOG}.md`.
- `docs/adr/0030-security-log-fixes-from-the-review-of-slice-2.md`.

## STANDARDS

- **Read:** at `3d217b3`:
  - `CLAUDE.md`, `docs/WORKFLOW.md`, `docs/BIGTECH_MASTER_PROMPT.md` (Part 0) and `docs/BACKLOG.md` ("For the
    reviewer", Wave 6);
  - `docs/reviews/wave-5a-slice-5-recheck.md`, and the work log entry of the round 2 fixes;
  - the full diff `fc79824..HEAD` (20 files), `0014`, and `0013`'s claim and `security_record`;
  - `db/test/upgrade.test.ts` and `db/test/pg.ts`, `database.ts`, `pagers.ts`, `main.ts` (the pool), 0007's role
    timeouts and `.gitleaksignore`.
- **Bar:**
  - RFC 6177 and RFC 6052, and Cloudflare's per-/64 rate limiting;
  - the Google SRE book (handling overload, alerting);
  - Dataflow and MillWheel watermarks with late-data accounting;
  - Meta's Scribe accounting for dropped logs;
  - gitleaks 8 allow semantics;
  - Google's deflake-before-submit practice;
  - ADRs 0016, 0025, 0027 and 0030;
  - `docs/standards/BIG_THREE_PARITY.md`.
- **Proof** (commands run):
  - `gh api rate_limit` (4,966 of 5,000 left).
  - `npm run check` (IST, 10:49): exit 0, Vitest 662 passed and 2 skipped, Jest 149 of 149, migration lock 17,
    secrets-ignore 1 entry.
  - `TZ=Asia/Kolkata ECHO_PG_TIMEZONE=Asia/Kolkata npx vitest run db/test apps/api/test`: exit 0, 384 passed and 2
    skipped.
  - `MUTATE_FILTER=… npm run mutate`: 58 of 58 caught (filtered), exit 0.
  - `npm run e2e`: 54 of 54 passed, exit 0.
  - `node scripts/matrix-score.ts`: 36 over 338.
  - The `clientKey` probe: 12 inputs (§1).
  - `gh run list`; `gh run view` of 47737439044 (red: shard 6 survivor, scorecard 99.7), 47743453024 (green, 17 of
    17) and 47749511930 (green, 17 of 17; 8 × 77 = 616; Vitest 664; IST 386; browser 68; gitleaks 106 commits, no
    leaks; scorecard 100 / 100, 33 measured).
  - The artifact listings of both green runs (`secret-scan-report` present).
  - `gh api repos/actions/upload-artifact/git/ref/tags/v7.0.2` (the pin matches).
  - `git grep gitleaks:allow` (none).
  - A grep of 0013 and 0014 for pgvector objects (none).
- **Not met:**
  - N2-L1 to N2-L5 and the two nits are open.
  - pgvector is not installed here, so its two tests are proven only in CI (664 against 662).
  - I did not run gitleaks or ZAP locally (neither is installed); I read their CI logs.
  - I did not build an upgrade-order schema comparison (it needs pgvector).

STATUS: REVIEW DONE — docs/reviews/wave-5a-slice-5-recheck-2.md
