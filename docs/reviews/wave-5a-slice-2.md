# Review: Wave 5A after `8b02314` (slice 1 fixes, slice 2, the slice 2 boundary)

Reviewer: a fresh reviewer chat, read-only except this file. Date: 2026-12-07 (IST).
Range: `8b02314..03fe663`, 18 commits, 174 files. That is:
- the slice 1 fixes of the last review (`cafb733`, `c62705b`);
- slice 2 (`ee3da55`, `eca27cc`, `2c20fdc`);
- the advisor's documents (`605cca1` to `a0a8523`, then `03fe663`, which adds ADRs 0028 and 0029 and the ML and ads register).

Bar: Apple, Google and Meta practice and `docs/standards/BIG_THREE_PARITY.md`. Read first: `CLAUDE.md`, `docs/WORKFLOW.md`,
`docs/BIGTECH_MASTER_PROMPT.md` and the "For the reviewer" list in `docs/BACKLOG.md`.

## Summary

**The findings: 1 High, 5 Medium, 10 Low.**

**The code of slice 2 is good work.**
- The security log is sealed per day and shredded on schedule.
- Its retention floors are CHECKs, and a fast-check property covers both jobs.
- Its key race is forced and tested.
- The seven doors are table-driven over the live route table.
- The CodeQL gate is proven both ways.
- CI ran 558 of 558 mutations.

**The slice 1 fixes are all in, with proofs** (§3, item 5):
- M1 to M4.
- L1 to L9.

**One High blocks everything:** the branch is red at HEAD.
- The boundary commit `03fe663` added a saved Google web page that holds nine Google browser API keys.
- The `secret-scan` job (gitleaks over every commit) fails on CI run 47691163811.
- Because the scan reads the whole history, every later push fails too, until the findings are allowlisted by fingerprint.

**Gates below 95:**
- Gate 1, continuity: a VERIFIED_100 control (D11-14) regressed.
- Gate 3, adversarial security.
- Gate 6, hostile self-audit: CI is not green at HEAD.

## 1. Proofs re-run (real numbers)

| Proof | Result |
|---|---|
| `npm run check` at 01:05 IST (machine time zone) | **Failed** at `test`: Vitest 633 passed, 1 failed, 2 skipped. The failure is `db/test/security-log.test.ts:40` ("refuses ... sealed fields under any key but today's"). This is the known clock bug in the backlog (M3 below); it reproduces between 00:00 and 05:30 IST. |
| `TZ=UTC npm run check` | **Exit 0.** Every step passed: matrix, crosswalk, quarantine, migration-lock, standards (5 sources, 501 rows, all mapped), skips (43 files), supply-chain (1,299 packages), openapi, typecheck, lint, Vitest (634 passed, 2 skipped: pgvector is not installed here), Jest (149 of 149), build and audit (moderate level). |
| `npm run e2e` | **54 of 54 passed** (Chromium, local). This matches the builder's figure. |
| `npm run mutate`, filtered over the new security code (`TZ=UTC`, `MUTATE_FILTER` covering securityLog, securityEvents, 0011, 0012, detection, transport, security-gates, localKms, residency and pagers) | See §1a. |
| `npm run matrix` | **36** over 338 controls: 100 verified, 34 partial, 189 not started, 15 external. It is computed, not typed, and agrees with `PROJECT_REPORT.md`'s last figure and with `2c20fdc`. |
| CI run 47585058203 (`cafb733`, slice 1 fixes) | Green on all 13 jobs. |
| CI run 47637608814 (`ee3da55`) | Red, as the builder recorded. `codeql-gate` failed on #10 and #11, as designed. `check`, the 8 shards and `scorecard` failed on pgvector after SW-01, not as designed. |
| CI run 47681026610 (`eca27cc`) | Green on all 16 jobs. Counted from the log: Vitest 636 passed (pgvector included), Jest 149, browser 68 passed and 1 skipped, mutations 70+70+70+70+70+70+69+69 = **558 of 558**, quarantine 20 runs (19 passed, 1 known crash, rate 0.05), scorecard **100 / 100 (33 measured, 6 not measured), 14 of 14 expected jobs**. |
| CI run 47685659717 (`2c20fdc`) | Green on all 16 jobs. |
| **CI run 47691163811 (`03fe663`, HEAD)** | **`secret-scan` failed**: "97 commits scanned … leaks found: 9". When this report was written, `check`, `browser`, `native config`, `codeql-gate`, `zap` and `quarantine` were green, and the mutation shards were still running. The scorecard needs `secret-scan`, so this run cannot pass. See H1. |
| GitHub alerts now | Code scanning: 0 open. Dependabot: 0 open. |
| gitleaks and ZAP locally | Not installed on this machine, so I did not run them. I read the CI logs instead. I identified the nine leaks myself: the nine unique `AIza…` strings in the file (H1). |

### 1a. Filtered local mutation run

**65 of 65 mutations caught (filtered), exit 0**, on a passing baseline under `TZ=UTC`. Afterwards the tree is clean
(`git status` shows only this report), and no `er-*` or `echopg-*` folder and no Echo Postgres server is left. CI run
47691163811 on HEAD finished **failure** (H1).

## 2. Findings

### High

**H1. HEAD is red: the full-history secret scan fails on a saved Google page, and it will fail on every later push.**

- **Where:**
  - `docs/standards/proposed/ml-ads/sources/rules-of-ml.html:3917`, added in `03fe663`.
  - `.github/workflows/ci.yml:155`: `gitleaks git --log-opts=--all`.
- **Failure:**
  - The saved developers.google.com page of *Rules of ML* embeds Google's DevSite loader configuration, which holds nine `AIza…` browser API keys. gitleaks' `gcp-api-key` rule flags each one.
  - CI run 47691163811 reports "leaks found: 9". The `--redact` and `--no-banner` flags, with no report artifact, mean the log names none of them. I matched the count to the nine unique keys in the file.
  - The keys belong to Google and are public in its own page, so nothing of Echo's has leaked. But:
    - the job that proves D11-14 (VERIFIED_100) is red at HEAD;
    - `scorecard` needs that job;
    - the scan reads `--all` history, so deleting the file in a new commit does not clear it.
  - Every future push, every wave and every Dependabot PR is red until this is fixed. CLAUDE.md gate 1 ("no regression in any control already VERIFIED_100") and gate 6 ("confirm GitHub Actions is fully green") both fail.
- **Process:** the boundary entry in `docs/WORK_LOG.md` records `npm run check` failing at 00:51 IST. The push went ahead without a CI result for the commit and without a local secret scan of the new 61k lines.
- **Big Three practice:**
  - Google, GitHub and GitLab handle a known false positive with a reviewed allowlist entry keyed by fingerprint (gitleaks: `.gitleaksignore`, one fingerprint per finding, with a reason). They never widen the rule or rewrite history.
  - Google's own presubmit runs on the change before it lands.
- **Fix:**
  - Add `.gitleaksignore` with the nine fingerprints (`file:rule:line@commit`) and a one-line reason each.
  - Store the source as text extracted from the page (no `<script>` blocks), recording its new SHA-256 in `M2`/`COUNTS.md`. Keep the original URL so the importer can re-fetch it.
  - Make `secret-scan` upload a JSON report (`--report-format json --report-path`, still redacted), so a red run says which file broke it.
  - Add a test that fails on an ignore entry without a reason.

### Medium

**M1. Every 429 and 401 writes a security-log row, so the rate limiter no longer bounds database writes, and the log can be grown at will.**

- **Where:**
  - `apps/api/src/infrastructure/http/securityLog.ts:42-51`.
  - `apps/api/src/domain/securityEvents.ts:47,53`.
  - `apps/api/src/infrastructure/http/server.ts:87-89`.
- **Failure:**
  - The builder's own self-audit found this for plain-HTTP refusals and capped them at one row per client per minute (line 45). It left the same flaw in the other refusals:
    - every `RATE_LIMITED` (429) response writes a row;
    - so does every `UNAUTHENTICATED` (401) and `FORBIDDEN` (403) response.
  - Each row costs a KMS MAC, two AES-GCM seals, a `security_day_key` read and an INSERT into a table kept 365 days. That is on top of the `rate_hit` write the 429 already costs.
  - The test at `apps/api/test/security-log.test.ts:193` proves it: the RATE_LIMITED row count equals the number of 429s.
  - Example: one client at 1,000 requests a second against a limited route writes 86.4 million rows a day. At roughly 300 bytes a row with indexes, that is about 25 GB a day, kept a year, inside a ₹20,000 a month plan (ADR 0026).
  - Detection does not need per-request rows. `RATE_FLOOD` fires at 500 in a window.
- **Big Three practice:** Google Cloud Audit Logs and Meta's integrity logging sample or aggregate repeated denials. They keep the first event per principal per window plus a count, so an attacker cannot turn the audit log into a storage DoS.
- **Fix:**
  - Apply the plain-HTTP throttle to `RATE_LIMITED`, `UNAUTHENTICATED`, `FORBIDDEN` and `BAD_ORIGIN`: one row per (client or subject, event type, minute), carrying a `count` column that the row's next write raises.
  - Keep the closed list and every first event (CERT-In FAQ Q37 asks for unsuccessful events; it does not ask for one row per packet).
  - Add a test (a flood of 1,000 429s writes at most 2 rows, and the count says 1,000), plus a mutation that removes the throttle.

**M2. A function a future migration creates as `echo_definer` is executable by PUBLIC: migration 0001's default revoke covers only the migration role.**

- **Where:**
  - `db/migrations/0001_core.sql:5`: `ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC`, with no `FOR ROLE`, so it applies to the role that ran it.
  - `db/migrations/0012_security_log.sql:33` (`SET ROLE echo_definer`) and `:326` (a one-off `REVOKE ALL ON ALL FUNCTIONS … FROM PUBLIC`).
- **Failure, proven on a fresh database migrated to HEAD** (my probe, in the scratchpad, not in the repo):
  - Today 0 `app` functions are executable by PUBLIC. 0012's one-off revoke covers the functions that exist now.
  - `pg_default_acl` holds one entry, for `owner`.
  - `SET ROLE echo_definer; CREATE FUNCTION app.probe_new() … SECURITY DEFINER` gives a function that PUBLIC can execute, and `echo_api` called it successfully.
  - 0012's header establishes "everything below is created as echo_definer" as the pattern. The next migration that follows the pattern and forgets the trailing revoke ships a definer function any role can call. No test fails: `rls.test.ts` checks owners, not EXECUTE grants.
- **Big Three practice:** CIS PostgreSQL 4.x and Google Cloud SQL guidance: least privilege by default (`ALTER DEFAULT PRIVILEGES FOR ROLE <owner>`), checked by a catalog test rather than by remembering.
- **Fix:**
  - A new migration (ADR 0025): `ALTER DEFAULT PRIVILEGES FOR ROLE echo_definer IN SCHEMA app REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC`.
  - A test that lists every `app` function where `has_function_privilege('public', oid, 'EXECUTE')` is true and expects none.
  - A mutation that deletes the new default.

**M3. A committed test fails for 5.5 hours of every Indian day, and the suite's time zone differs between this Mac and CI.**

- **Where:** `db/test/security-log.test.ts:40,42`: `current_date - 1` for "yesterday's key". `startPg` (`db/test/pg.ts:22`) runs `initdb` with the machine's zone.
- **Failure:**
  - Reproduced at 01:05 IST: `npm run check` fails at `test`.
  - It passes with `TZ=UTC`, and CI runs in UTC, so CI never sees it.
  - It is in the backlog for the next slice. It stays a finding because it is in this range and unfixed. It also means the builder's "`npm run check` exit 0" claims hold only for the hours they were run in.
- **Big Three practice:** Google's hermetic testing: a test's result does not depend on the wall clock or the host's zone. Inject the clock and pin the zone.
- **Fix:**
  - The backlog item (use `(clock_timestamp() AT TIME ZONE 'UTC')::date - 1`, a test pinned between 00:00 and 05:30 IST, and a planted bug).
  - Pin `timezone` in `startPg` (`-c timezone=UTC`).
  - Add one CI shard that runs the database tests with `TZ=Asia/Kolkata` and `-c timezone=Asia/Kolkata`, so both zones are proven.

**M4. Detection silently skips events after an outage of more than an hour, including a pager outage.**

- **Where:**
  - `db/migrations/0012_security_log.sql:174`: `greatest(d.detected_to, t - interval '1 hour')`.
  - `apps/api/src/infrastructure/adapters/postgres/worker.ts:89-95`.
  - The test at `db/test/security-log.test.ts:174` ("at most an hour is judged") pins the behaviour.
- **Failure:**
  - If the workers are down for 3 hours, the next claim judges only the last hour. The first two hours of events are never evaluated and nothing records that they were skipped.
  - The same happens with no server down at all: a failing pager rolls the claim back each tick (by design, at least once), the window grows, and once it passes an hour the oldest events fall out.
  - An attacker who first knocks out paging gets an unwatched hour. ADR 0019's Implementation section does not mention the cap.
  - CERT-In's 6-hour clock starts when Echo notices. This is the gap that delays noticing.
- **Big Three practice:** Google's SRE book, monitoring chapter: alerting pipelines must not lose data silently. A backlog is drained in bounded chunks and a gap is itself an alert.
- **Fix:**
  - Claim `[detected_to, least(detected_to + 1 hour, now))` and loop until caught up. Work stays bounded per claim and nothing is skipped.
  - Page `DETECTION_LAG` when `now - detected_to` exceeds 15 minutes.
  - Replace the test with "after 3 hours down, every event is judged once" and add a mutation that restores `greatest(…, t - 1 hour)`.

**M5. The proposed ad register still carries a k ≥ 50 floor for advertiser-visible totals. That is below the committed k ≥ 100, and ADR 0028 itself says it must not be.**

- **Where:**
  - `docs/standards/proposed/ml-ads/M9-ads-controls.md:36` (GPT-B04 Sponsored themes: "totals with k>=50 … Property test: totals query refuses k<50").
  - `:40` (GPT-B08 Sponsored Wrapped: "totals k>=50").
- **Failure:**
  - ADR 0028 decision 15 and `MONETIZATION_ENGINE.md:251` say any advertiser breakdown needs at least 100 people per cell. The merge sheet (section 1) says lowering it "would be a reduction".
  - The advisor amended P-44 and NEW-AD-11 to 100 but missed these two rows, which are unmarked.
  - At the Wave 3 boundary these rows become importer-checked GATE rows. In Wave 4 their planted bugs would enforce 50 as correct, so a sponsor would see totals over 50 to 99 people.
  - (GPT-B05's "surge detector (k>=50)" is a trigger threshold, not a report, so it is not a finding.)
- **Big Three practice:** Google Ads Data Hub and Meta's aggregated reporting hold one floor in one place, and every surface reads it. ADR 0028 section H says the same ("one k-floor table in configuration that every report reads").
- **Fix:** mark both rows `AMENDED: k at least 100 (ADR 0028 decision 15)` and make their planted bug "totals shown at k = 99". At the Wave 3 boundary, add an importer check that no row of M9 to M11 states a report floor below the configured one.

### Low

**L1. The OAuth callback logs a step-up and an unfinished sign-up as `SIGN_IN`.**

- **Where:** `apps/api/src/domain/securityEvents.ts:25`; `apps/api/src/modules/identity/auth.ts:138,142`.
- **Failure:** every 3xx from `GET /v1/auth/oauth/callback` counts as success, so:
  - a successful step-up (redirect to `/#you`) is logged `SIGN_IN`, not `STEP_UP`;
  - a 403 `STEP_UP_FAILED` is logged `SIGN_IN_FAILED`;
  - a first-time identity sent to `/#finish`, with no session made, is logged `SIGN_IN`.
- **Why it matters:** CERT-In logs and the person's activity page say the wrong thing, and `STEP_UP_FAILURES` (per subject, threshold 5) never sees OAuth step-up failures.
- **Fix:** classify by the route's own outcome (set `req.securityEvent` in the handler) and add tests for both redirects.

**L2. One retention test reads source text instead of behaviour.**

- **Where:** `db/test/security-log.test.ts:103`: "the jobs take the floor even if a setting were lower" asserts that `prosrc` contains `greatest(s.identifying_days, 180)`.
- **Failure:** a rewrite such as `GREATEST(…)` or a CTE fails the test while staying correct, and a different wrong floor passes. Backlog item 1 calls this out.
- **Fix:** in a rolled-back transaction, drop the CHECK, set the setting to 100, run the jobs, and assert that nothing under 180 or 365 days is touched.

**L3. The plain-HTTP flood test has no lower bound.**

- **Where:** `apps/api/test/security-log.test.ts:191`: `toBeLessThanOrEqual(2)`.
- **Failure:** the assertion passes when the flood writes 0 rows, so the "once a minute" path is not proven to log at all for that client.
- **Fix:** assert between 1 and 2.

**L4. The migration lock does not cover `db/migrations/optional/`.**

- **Where:** `scripts/migration-lock.ts:13` (`/^\d{4}_.*\.sql$/`, top folder only).
- **Failure:** the builder treats `pgvector_definer_owner.sql` as immutable (ADR 0025), but an edit to any of the three optional files passes `npm run check`.
- **Fix:** lock `optional/*.sql` too, with a test.

**L5. The ZAP gate passes Medium alerts and scans only the signed-out surface.**

- **Where:** `scripts/security-gates.ts:29` (`riskcode >= 3`); `.github/workflows/ci.yml:187` (baseline, no authentication, dev server without sign-in).
- **Failure:** today's 0 Medium is not held. A regression that drops a header or adds a Medium finding stays green. Every signed-in route goes unscanned. D11-20's text ("failing on high findings") is met.
- **Big Three practice:** Google's own DAST practice is a ratchet: known findings sit in a reviewed rules file, and anything new fails.
- **Fix:** fail on any Medium not listed in a committed `zap-rules.tsv` with a reason, and add an authenticated scan with a dev session in Wave 6.

**L6. The scores in the project documents disagree.**

- **Where:** `PROJECT_REPORT.md:4`; `docs/BIGTECH_MASTER_PROMPT.md:96`.
- **Failure:**
  - `PROJECT_REPORT.md:4` says "Matrix score 34 of 338 controls (computed)" and, in the same paragraph, "the matrix reads 36". This repeats last review's L1 (37 and 38).
  - Its header still says "Date: 2026-12-05".
  - `BIGTECH_MASTER_PROMPT.md:96` says 34 with 96, 28, 199 and 15, but `npm run matrix` gives 36 with 100, 34, 189 and 15.
- **Fix:** generate the one sentence that carries the score (`matrix-score.ts --write` already writes the matrix; let it write a marked span in both files), and have the crosswalk check fail on a mismatch.

**L7. Reading wrapped keys is not audited, though ADR 0019 says every read is.**

- **Where:** `db/migrations/0012_security_log.sql:142` (`app.security_keys`).
- **Failure:** `echo_security_reader` fetches any day's wrapped keys with no reason and no audit-chain entry. ADR 0019's Implementation section 7 says "every read is audited". Event reads are audited, so this is defence in depth, not a leak.
- **Fix:** take a reason and append to the audit chain, as `security_events_read` does. Add a test.

**L8. The detection transaction holds a lock across network calls.**

- **Where:** `worker.ts:89-95`; `0012_security_log.sql:174`.
- **Failure:** `security_detect_claim` takes a `FOR UPDATE` row lock, and the transaction stays open while `pager.page` makes up to one 5-second HTTPS call per firing. Every other server's worker blocks on that row for the whole time (no `SKIP LOCKED`, no `NOWAIT`), holding a pool connection.
- **Fix:**
  - Claim with `SKIP LOCKED` (another server simply skips this tick).
  - Or record the firings in an outbox in the claim's transaction and page after commit, at least once, as the push outbox already does.

**L9. The ADR 0028 and 0029 documents overstate a few facts.**

- `docs/adr/0028-…md` decision 17 says the daily flex "follows Meta's published rule", but the ADR's own Consequences and the merge sheet (section 4) say Meta's 75% is only partly verified (its older page says 25%).
- The merge sheet's section 6 says 20 of the 29 owner answers are in an "Echo Default Decisions (Final)" list that is not in the repository. ADR 0028 decisions 1 to 29 are now the record, but their source is not traceable.
- `M10-planted-bugs.md` rows M-05, M-06, M-12 to M-14 and M-48 to M-53 (11 rows, lines 11 to 59) say "named in the report". `merged-report-1.md` never names them. "186 planted bugs" (ADR 0029 decision 1) is really 175 defined and 11 empty.
- `M1` and `M8` say "Kept as `sources/…`" for two files the README (section "Sources not kept in the repo") says are not kept.
- `merge-sheet-gpt-gemini.md:3` still says "This is not in the repo yet".
- **Fix:** correct the words. Mark the 11 rows `MISSING` (the generator's own column) until they are defined. Commit the default-decisions list or state that ADR 0028 replaces it.

**L10. Two procedure slips the builder recorded honestly.**

- CodeQL #1 to #6 were dismissed on GitHub before the test that justified the dismissal was pushed (`docs/WORK_LOG.md`, slice 2).
- The pgvector definer grant was pushed untested locally, which made CI run 47637608814 red.
- **Fix:** the industrial guards already in the backlog (pre-push `npm run check`; no push while CI runs). Add "a test that skips locally is named as unproven in the STANDARDS block before a push" to `docs/WORKFLOW.md`.

### Checked and found sound

- **SW-01 (migration 0011, ADR 0027).** Every definer function and table is owned by `echo_definer`: NOLOGIN, not a superuser, not BYPASSRLS, NOINHERIT.
  - The migrator holds it only as `SET TRUE, INHERIT FALSE`.
  - The `definer` policy reproduces the pre-SW-01 reach without a superuser.
  - `rls.test.ts` fails on any other owner, any member with INHERIT, and `SET ROLE` from `echo_api`.
- **The security log's crypto.**
  - AES-256-GCM with 12-byte random nonces and the field name as associated data, so a value cannot move between columns.
  - HKDF-separated MAC keys.
  - The key-day CHECK ties every sealed field to the day it was sealed under, so the shred date is exact.
  - The day-key race (`ON CONFLICT DO NOTHING`, then read the kept key) is forced both in SQL (`untilBlocked`) and through two servers with a KMS that holds both offers.
  - The midnight retry happens once.
- **Retention.** CHECK floors (180 days and 365 days, identifying ≤ rows); the jobs use `greatest(setting, floor)`; the fast-check property runs 40 cases over 2027 to 2029. The keys are shredded before the sealed columns are emptied.
- **The seven doors** (`api.test.ts:896-980`):
  - door 1 includes `/%2eenv` and `/.ENV`;
  - door 3 iterates the live route table (more than 40 routes);
  - door 4 pins the exact set of id-taking routes, so a new one fails until it is classified;
  - door 6 proves the header is ignored without a trusted proxy.
- **The CodeQL gate.** It waits for both categories of this SHA, fails closed after 20 minutes, ignores nothing, and is proven red (run 47637608814) and green (47681026610).
- **Supply chain.** Every action is pinned to a full SHA (checked by a script); the gitleaks binary is pinned by SHA-256; the ZAP image by digest; `npm audit` is now at `moderate`; the licence parser handles OR, AND and parentheses.
- **Envelopes, idempotency and OpenAPI.**
  - The new failures use `{ error, message }`. The demo 503 adds a `demo` cause field.
  - No new mutating route lacks idempotency: the two new routes are GETs.
  - `openapi --check` passes, and `/v1/me/security-activity` is in `docs/openapi.v1.json`.
- **No TODO, FIXME, HACK or XXX** in the added code. Envelopes are unchanged elsewhere.
- **The register counts** (`COUNTS.md`) match the files row for row (1,109 = 763 + 64 + 236 + 7 + 39).
  - AISVS: 213 rows, because the source's 214th requirement, 10.2.6, is marked "Requirement removed".
  - ATLAS: 235 techniques and 44 mitigations, unique IDs in the YAML.
  - NIST AI RMF: 72.
  - The report's mapping tables hold exactly 161 rows. Gemini's NEW-AD IDs number 18 and its M-AD IDs 64.

## 3. The "For the reviewer" list (`docs/BACKLOG.md`)

1. **Test quality.** See §4. Weak spots: L2 (source text), L3 (no lower bound) and M3 (clock-dependent). I found no snapshot-only test, no test that mocks the unit under test, no new skip or retry (`scripts/skips.ts` passes), and no loosened tolerance. `CARD_TOLERANCE` went from 1% to 0.5%.
2. **The Big Three bar.** It drove H1 and M1 to M5. The detection rules, KMS port and disclosure policy cite and follow published practice (SRE book paging, RFC 9116, NIST SP 800-38D, RFC 5869).
3. **ADR 0020's lines.** No habit mechanic is built in this range: no streak, badge, tab or rank code; `grep` finds none in `apps/`.
   - ADR 0028 decision 1 replaces one ADR 0020 line ("no endless feed and no autoplay") by owner decision and keeps the rest. It also makes age assurance (D09-11, still NOT_STARTED) a launch blocker.
   - Nothing reaches a person whose adulthood is unproven, because the habit loop is not built. This can only be checked when it is.
4. **Per-source data use (D09-26).** NOT_STARTED in the matrix, so the purpose check that should refuse Spotify data does not exist yet.
   - Today Spotify plays enter only through the extension (`apps/extension/src/plays.ts`) and the sensitive-category guard. No model training or ad targeting exists to receive them, and `api.test.ts` "an extension token … never feeds ads" holds.
   - No violation exists today, but nothing is proven yet either. Keep it scheduled before D05-18 and D06.
5. **The findings of `wave-5a-slices-1-3.md`.** All fixed with proofs in `cafb733`, green in CI run 47585058203 (470 of 470 mutations):
   - **M4:** owner and current journals plus `sweepStale`. Proven by 14 tests in `reaper.test.ts`, including the SIGKILL cases: "leaves the mutant … the next runner … restores and removes them all", "never overwrites a file that was edited after the kill", and "never touches a runner that is still alive".
   - **M3:** `useFont` measures against a missing family.
   - **M1 and M2:** every card is held to `CARD_TOLERANCE` 0.5% in both apps (`limit()`, `CARD_PARTS`), and the tests require every card to be compared.
   - **L1 to L9:** each addressed as the work log says. I re-read L5 to L8 in the code.
   - **Gates 4 and 6** were back at 95 or better after slice 1. They fall again now for the new reasons in §5.

## 4. Test quality: would each new test fail if the behaviour broke?

| Test (file) | Verdict |
|---|---|
| `db/test/security-log.test.ts`: access, the closed list, retention floors, the reader and audit, incident deadlines, the key race, the detection claim | Yes, except the floor test (L2) and the "at most an hour" test, which pins a defect (M4). Line 40 depends on the clock (M3). |
| `apps/api/test/security-log.test.ts`: classification, sealing, KMS contract, residency, rules, rota, pagers, server writes, consent independence, own activity, deletion, write failure, midnight retry, two-server race, detection | Yes. Strong: it unseals real rows and races two servers. Weak: L3. |
| `apps/api/test/api.test.ts`: the seven doors and the auth rate-limit table | Yes. They are driven by the live route table, so a new route fails until it is classified. |
| `db/test/rls.test.ts`: the SW-01 owner and the security-log access | Yes for owners. It does not check EXECUTE grants (M2). |
| `db/test/plans.test.ts`: 120,000 security events, partition pruning | Yes: it checks the plan shape. A 1,000,000-row benchmark is still open (ADR 0019, Implementation section 7). |
| `db/test/drill.test.ts`: the timed incident drill | Yes: 60 events, unsealing, on time. |
| `db/test/reaper.test.ts` and the guarded fixture | Yes: real SIGKILL of child processes. |
| `scripts/test/{security-gates,skips,supply-chain,standards,migration-lock,secrets,score-rules}.test.ts` | Yes. `security-gates` covers the closed, dismissed and wrong-SHA cases. The `mdCell` test parses with a GFM cell splitter and a fast-check property. |
| `e2e/fidelity.ts` `useFont`, and the web and phone card limits | Yes. The broken and missing font both fail, and a half-pixel ring fails at 0.56%. |
| `apps/api/test/demo.test.ts`, L5 and L6 | Yes. The forced race failed 5 of 5 on its mutant, according to the work log. |

## 5. The six gates

| Gate | Score | Why |
|---|---|---|
| 1 Continuity, zero broken wiring | **88** | A VERIFIED_100 control's CI job (D11-14 `secret-scan`) is red at HEAD (H1). The new tables are otherwise wired: FORCE RLS with NOBYPASSRLS roles, the export, deletion (kept by legal duty, tested), retention jobs with floors, `app.clock()` in the jobs, Ghost Mode and `Sec-GPC` recorded regardless (tested), and redacted logs. But the security log's writes bypass the rate limiter's bound (M1), and definer EXECUTE grants rely on memory (M2). |
| 2 Performance and scale | **95** | Plans at 120,000 rows with partition pruning and no sequential scan. The 1M-row benchmark is open and named. M1's storage growth is scored under gate 3. |
| 3 Adversarial security and concurrency | **92** | Forced races, seven doors and IDOR tables are strong. M1 (log amplification), M2 (latent PUBLIC EXECUTE), M4 (an attacker can blind detection by breaking paging for an hour) and L8 (a lock held across a network call). |
| 4 Mutations and invariants | **95** | 558 of 558 in CI. The filtered local run is in §1a. No mutation guards M2's rule or M4's catch-up, and L2's rule is guarded only by source text. |
| 5 Clean code and architecture | **95** | Ports and adapters with local fakes (KMS, pager), envelopes, OpenAPI and ADRs updated, no TODO. Documentation drift: L6, L9. |
| 6 Hostile self-audit and clean diff | **84** | GitHub Actions is not green at HEAD (H1). A pushed commit with a known-failing local check. The self-audit found the plain-HTTP flood but not the same flaw in 429 and 401 (M1). L10. |

**Gates failing (below 95): 1, 3 and 6.** H1 alone fails gates 1 and 6.

## 6. Findings rejected (they would remove something required)

- **"Stop logging 401 and 429."** Rejected: CERT-In FAQ Q37 and ADR 0019 require unsuccessful events. M1 aggregates them; it does not remove them.
- **"Make the secret scan tip-only, or drop `--all`, to get green."** Rejected: D11-14 requires a full-history scan. H1 uses a fingerprint allowlist.
- **"Delete `rules-of-ml.html`."** Rejected as worded: ADR 0029 requires hashed, kept sources. Replace it with an extracted, re-hashed text copy instead.
- **"The event list is duplicated in TypeScript and SQL."** Rejected: the database CHECK is required (ADR 0019), and `security-log.test.ts` "the closed list matches the database CHECK" ties the two.
- **"The `definer USING (true)` policies weaken RLS."** Rejected: ADR 0027 needs them so FORCE RLS can stay on for the owner. They give `echo_definer` exactly the reach the superuser had, and no login can use it.
- **"Detection could just be removed until Wave 6."** Rejected: LR-03 and ADR 0019 schedule it now. M4 fixes the gap instead.
- I did not run the ponytail-audit skill (it is optional); none of the above came from it.

## 7. Files changed in the range (for the next audit)

Code and tests:
- `.github/dependabot.yml` and `.github/workflows/ci.yml`; `.env.example`; `SECURITY.md`; `package.json` and `package-lock.json`;
- `apps/api/src/{application/ports.ts, domain/{demo,detection,disclosure,residency,securityEvents,transport}.ts, infrastructure/{adapters/kms/localKms.ts, adapters/pager/pagers.ts, adapters/postgres/worker.ts, http/{context,securityLog,server}.ts}, main.ts, modules/{demo/http,identity/auth,privacy/http}.ts}`;
- `apps/api/test/{api,demo,security-log}.test.ts`;
- `apps/mobile/{App.tsx, package.json, src/{screens,ui}.tsx, test/app.test.tsx}`; `apps/web/src/{app.css,app.ts}`;
- `db/demo.ts`; `db/migrations/{0011_definer_owner.sql, 0012_security_log.sql, LOCK.json, optional/pgvector_definer_{grants,owner}.sql}`;
- `db/test/{continuity,drill,plans,reaper,rls,security-log,vector}.test.ts`, `db/test/{reaper,mutate}.ts` and `db/test/fixtures/guarded.ts`;
- `e2e/{fidelity,secrets}.ts` and `e2e/{web,mobile}.spec.ts`; `prototype/echo.html`;
- `scripts/{check-steps,incident-drill,migration-lock,score-rules,security-gates,skips,standards,supply-chain,wave-score}.ts`;
- `scripts/test/{migration-lock,mutation-targets,score-rules,secrets,security-gates,skips,standards,supply-chain}.test.ts`.

Documents:
- `CLAUDE.md`, `PROJECT_REPORT.md`;
- `docs/{BACKLOG,BIGTECH_MASTER_PROMPT,BRIEF_CROSSWALK,DOMAIN_MASTERY_MATRIX,MONETIZATION_ENGINE,WORKFLOW,WORK_LOG}.md`;
- `docs/adr/0015`, `0017` and `0019` to `0029`, and `docs/adr/README.md`;
- `docs/design/{card-styles.html, pixel-alignment-wave-5a/*}`, `docs/legal/GLOBAL_LAW_MAP.md`, `docs/ml/MODEL_CATALOGUE.md`, `docs/openapi.v1.json`;
- `docs/research/ads-money/*`;
- `docs/reviews/{ai-panel-gaps-2026-12-06,security-gaps-2026-12-06,wave-5a-slices-1-3}.md`;
- `docs/runbooks/{cert-in-incident.md, on-call.json, drills/2026-12-06-automated.md}`; `docs/scorecards/wave-2c.md`;
- `docs/standards/{E1-wcag,G6-scorecard,REGISTER_GAPS,S1-asvs,S2-masvs,S4-cwe-top25}.md`, `docs/standards/IMPORTS.json`, `docs/standards/sources/*`, `docs/standards/proposed/ml-ads/**`;
- `docs/supply-chain/policy.json`.

## STANDARDS

- **Read:** at `03fe663`:
  - `CLAUDE.md`, `docs/WORKFLOW.md`, `docs/BIGTECH_MASTER_PROMPT.md` and `docs/BACKLOG.md`;
  - the work log entries for the range;
  - every changed code and test file in §7;
  - ADRs 0019 (Implementation), 0027, 0028 and 0029;
  - `docs/research/ads-money/merge-sheet-gpt-gemini.md`, and `merged-report-1.md` (its section headings and the mapping tables A to G);
  - `docs/standards/proposed/ml-ads/` (COUNTS, M1, M4, M8, M9, M10, M11, README, `tools/gen_gates.py`) and its sources (AISVS, ATLAS, NIST, `rules-of-ml.html`).
- **Bar:**
  - Google's hermetic testing and SRE book monitoring chapter;
  - CIS PostgreSQL least privilege;
  - gitleaks fingerprint allowlisting, as GitHub and GitLab practise it;
  - Google Ads Data Hub and Meta aggregation floors;
  - Google Cloud Audit Logs aggregation;
  - CERT-In FAQ Q37;
  - ADRs 0019, 0025, 0027 and 0028;
  - `docs/standards/BIG_THREE_PARITY.md`.
- **Proof** (commands run):
  - `npm run check` at 01:05 IST: failed at test, Vitest 633 passed, 1 failed, 2 skipped.
  - `TZ=UTC npm run check`: exit 0, Vitest 634 passed and 2 skipped, Jest 149 of 149.
  - `npm run e2e`: 54 of 54.
  - `TZ=UTC MUTATE_FILTER=… node db/test/mutate.ts`: 65 of 65.
  - `npm run matrix`: 36, over 338 controls.
  - The ACL probe (fresh database migrated to HEAD): a definer function created as `echo_definer` is executable by PUBLIC.
  - `gh run view` of 47585058203, 47637608814, 47681026610 (558 of 558 mutations, Vitest 636, Jest 149, browser 68 passed and 1 skipped, scorecard 100 with 14 of 14 jobs), 47685659717 and **47691163811 (failure: `secret-scan`, 9 leaks)**.
  - The code-scanning and Dependabot alert APIs: 0 open.
- **Not met:**
  - H1 (CI red at HEAD);
  - M1 to M5 and L1 to L10;
  - gates 1 (88), 3 (92) and 6 (84) are below 95.
  - I did not run gitleaks or ZAP locally (neither is installed), and did not run the optional ponytail-audit skill.

STATUS: REVIEW DONE — docs/reviews/wave-5a-slice-2.md
