# Independent review: Wave 2C, its close-out, and ADRs 0015 to 0017 (after `504a839`)

Reviewer: a separate session that did not write this code. Scope: `504a839..7d7df4d` (`9d989c4`, `0123aa8`,
`be11125`, `fc5dc64`, `d0dce99`, `fd8ce04`, `4ffcccd`, `80db721`, `7d7df4d`): the Wave 2B close-out, Wave 2C (design
fidelity, appearance, glass, springs, close buttons, designed states, the speed budget), the Firefox axe quarantine
(ADR 0016), flags default on (ADR 0015, migration 0010), and the advisor's boundary docs (WORKFLOW, standards
register, monetization ADR 0017, 41 new matrix controls). Read against `CLAUDE.md`, `docs/WORKFLOW.md`,
`docs/BIGTECH_MASTER_PROMPT.md`, the matrix, the crosswalk and `docs/scorecards/wave-2c.md`. Nothing but this file
was written. Date: 2026-12-05.

## How findings were checked

- **Local suites on `7d7df4d`, clean tree, Postgres 17 from Homebrew.** `npm run check` passed every step (matrix,
  crosswalk, quarantine, openapi, mutations-fresh, typecheck, lint, lint-mobile, test, test-mobile, build, audit):
  Vitest 528 passed and 1 skipped, Jest 147 passed, `app.js` 12.0 KB, `guard.js` 3.7 KB, `app.css` 3.4 KB,
  `content.js` 4.2 KB gzip. `npm run e2e` passed 46 of 46 in Chromium (Firefox and WebKit run only in CI).
- **Mutations.** `MUTATE_DRY=1 node db/test/mutate.ts`: 389 defined, 0 stale (shadowed SQL bodies included). I ran the
  ADR 0015 mutations myself (migration 0010, `flagState`, and the six "a flag bypasses consent" mutations) with
  `MUTATE_FILTER`: 13 of 13 caught (the nine ADR 0015 mutations plus four older ones on the same consent lines); the tree was clean afterwards. CI run 47403138588 (`4ffcccd`): the eight shard reports sum to 389 of 389 caught, no
  survivors.
- **Scorecard.** In a scratch worktree at `d0dce99` I merged the `reports-*` artifacts of CI run 47395455814 (13 jobs,
  all green) and ran `node scripts/wave-score.ts --ci 47395455814`: 100 / 100, 33 measured, 6 not measured. The
  measured sections match `docs/scorecards/wave-2c.md` line for line. The only difference is the crosswalk section
  (finding 5).
- **CI evidence read directly:** `fidelity.jsonl` (four comparisons, all inside tolerance, negative control 0.99),
  `playwright.json` (which engine ran which test), `quarantine.json` (20 Firefox runs: 18 passed, 2 known crashes, 0
  other), `vitest.json` (528 passed, 0 skipped in CI).
- **CI on HEAD:** run 47416408175 on `7d7df4d`: completed, success; all 13 jobs green (check, browser, native config, eight mutation shards, quarantine, scorecard).
- **Probes** (scratch scripts outside the repo): `handleProblem` on short capitalised handles; grep of the brief,
  ADRs and migrations for "flags off"; the CSP and font loading.
- The ponytail-audit skill was not run; every finding below comes from reading and running the code.

Severity follows the earlier reviews. **High**: real harm to a person's data, or a scorecard that can read 100 over
failing evidence. **Medium**: a wrong result or wrong claim that a reader would rely on, or a gate rule broken.
**Low**: narrow, latent or documentation-only.

## Summary

| # | Severity | Area | File:line | Verified |
|---|---|---|---|---|
| 1 | Medium | Matrix claim (D03-15) | `docs/DOMAIN_MASTERY_MATRIX.md:117`; `docs/BACKLOG.md:26`; `e2e/web.spec.ts:659`; `e2e/mobile.spec.ts:261` | CI artifacts read |
| 2 | Medium | Database, kill switches (migration 0010) | `db/migrations/0010_flags_default_on.sql:6`; `db/migrations/0007_platform.sql:200`; `db/test/upgrade.test.ts:12` | Code and tests read |
| 3 | Low | Inline validation | `packages/shared/src/contracts/api.ts:21`; `packages/shared/test/shared.test.ts:57` | Reproduced |
| 4 | Low | Forward risk, ADR 0017 exception | `apps/api/src/domain/flags.ts:8-9`; `db/migrations/0007_platform.sql:205-210` | Code read |
| 5 | Low | Published scorecard | `docs/scorecards/wave-2c.md` (crosswalk section) | Card rebuilt |
| 6 | Low | Matrix evidence wording | `docs/DOMAIN_MASTERY_MATRIX.md:117-118` | CI `playwright.json` |
| 7 | Low | Brief left behind ADR 0015 | `docs/BIGTECH_MASTER_PROMPT.md:95, 294, 407` | grep |
| 8 | Low | Crosswalk mapping | `docs/BRIEF_CROSSWALK.md:273` (R12), R8 | Matrix read |
| 9 | Low | Design tokens | `apps/web/src/app.css:1`; `apps/api/src/infrastructure/http/server.ts:28` | Code read |
| 10 | Low (nit) | Dead code | `playwright.config.ts:12` | Code read |
| 11 | Low | Quarantine signal | `e2e/quarantine.json`; `scripts/quarantine.ts:67` | CI artifacts |

No High finding.

## Findings

### 1. Medium: D03-15 is VERIFIED_100, but CI compares three parts of one screen, and the backlog says the rest is not built

The control reads "Web and phone screens match `prototype/echo.html` ... in light and dark, compared by screenshot
tests in CI". What CI compares (run 47395455814, `fidelity.jsonl`) is the Tonight draft card, the tab bar and the
header on the web (`e2e/web.spec.ts:659`), and the draft card and tab bar in the phone's web build
(`e2e/mobile.spec.ts:261`). Text is made invisible and web fonts are blocked on both sides (`e2e/fidelity.ts`), so
typography is not compared at all. Friends, Log, You, compose, share, capture and thread are not compared.

The advisor's own backlog agrees: `docs/BACKLOG.md:26` schedules "Prototype fidelity tests, light and dark, for every
prototype screen and sheet the app has (Tonight deck states, Friends, Log, You, compose, share, capture, thread)" for
Wave 5A. A control cannot be both VERIFIED_100 and have its main body scheduled for a later wave. The brief's Part 13
("Proven: S3.1 and S3.4") and `PROJECT_REPORT.md` repeat the claim, so the matrix score (D03 at 78) and crosswalk row
S3.1 are overstated by one control.

The tests that exist are good: the measure has a negative control (the tab bar against the other scheme scores 0.99,
so the 6% tolerance is not vacuous) and browser-caught mutations change the deck height, padding and ring geometry and
are killed. The problem is the claim, not the tests.

**Fix:** put D03-15 back to PARTIAL with the evidence as it stands ("draft card, tab bar and header"), or split it
into a verified "core surfaces" control and an open "every screen and sheet" control owned by Wave 5A. Recompute the
matrix and Part 13.

### 2. Medium: migration 0010's "a moderator's off stays off" has no test and no mutation, and the flip is not audited

`0010_flags_default_on.sql:6` turns on every flag `WHERE updated_by IS NULL`, so that a flag a moderator turned off
stays off. Three problems:

- **Untested rule.** The upgrade gate (`db/test/upgrade.test.ts:12`) seeds users, events, cards and threads before
  the newest migration, but never a moderator-set off flag. The only 0010 mutations remove the `UPDATE` or change the
  default, which fresh-database tests catch. Deleting `WHERE updated_by IS NULL` (re-enabling a kill switch a
  moderator pulled) survives every test. CLAUDE.md gate 4 asks for a mutation with a 100% kill on every new critical
  rule; this is the one rule 0010 adds.
- **The marker is not stable.** `feature_flags.updated_by` is `REFERENCES app.users ON DELETE SET NULL`
  (`0007_platform.sql:200`). If the moderator who turned a flag off later erases their account, the row looks
  "never set", and this migration (or any later "follow the default" step written the same way) turns it back on.
- **No audit record.** `app.set_flag` writes an `ENABLE`/`DISABLE` entry to the `FLAGS` audit stream for every change
  (`0007_platform.sql:210`). The migration flips up to six flags with no entry, so on any database older than 0010 the
  stream no longer explains the flags' state. D01-11's definition is "changes audited".

All three are latent today (no production database exists), which is why this is Medium and not High.

**Fix:** in the upgrade test, have a moderator turn a flag off before 0010 and assert it is still off after; add the
mutation that drops the `WHERE`. Append one `FLAGS` audit entry per flag the migration changes (actor: migration).
For later default changes, mark "set by a moderator" with a column that erasure does not clear (or read the audit
stream), not the nullable foreign key.

### 3. Low: the handle message can suggest a handle that is itself refused, and the property test's name says otherwise

`handleProblem('AB', true)` returns "Use lowercase letters: ab", and "ab" then fails with "Use at least 3 characters.
You have 2." (reproduced). The capital check (`api.ts:21`) runs before the length check, so the suggested fix is not
always acceptable. The property test is named "... and the suggested fix is accepted"
(`shared.test.ts:57`), but it only asserts that the suggestion equals `v.toLowerCase().slice(0, 20)`; it never checks
the suggestion against `HANDLE_PATTERN`. Over 20 characters, the suggestion is also silently truncated.

**Fix:** offer the lowercase form only when it would pass (otherwise show the length message with the lowercase
hint), and make the property assert `handleProblem(fix, true) === null` whenever a fix is offered.

### 4. Low: nothing yet stops `FF_PAID_EXTRAS` from starting on

Reviewer item 4 holds today (finding table below), but the mechanism ADR 0017 relies on is fragile: `flagState`
reads a flag with no row as on (`flags.ts:8-9`), so adding `FF_PAID_EXTRAS` to `FLAGS` before (or without) a
migration that inserts its off row turns paid extras on. ADR 0017 also says "Only the owner turns it on", while
`app.set_flag` lets any moderator (`0007_platform.sql:205-210`).

**Fix (Wave 5B, when the flag is built):** the same migration that adds the name inserts the off row with a non-null
setter; a test asserts a fresh database has it off and that a non-owner moderator cannot enable it; a mutation drops
the row.

### 5. Low: the published Wave 2C card contradicts the matrix

`docs/scorecards/wave-2c.md` was computed before the close-out flipped D03-15 and D03-16, so its crosswalk section
lists both as PARTIAL and "0 of 8 rows are proven", while the matrix and Part 13 say S3.1 and S3.4 are proven.
`PROJECT_REPORT.md` explains the lag, but the card is the document a reader opens. Rebuilding the card from the same
artifacts reproduces every measured line exactly, so only that section is stale. (With finding 1, S3.1 should read
"no" anyway.)

**Fix:** regenerate the card's crosswalk section after the matrix changes (the card script can read the matrix at
HEAD while keeping the measured results of the cited run).

### 6. Low: "all three engines" in D03-15 and D03-16 evidence

Both rows say "Proven by CI run 47395455814 ... all three engines". The run did use three engines, but the fidelity
tests, "every sheet has a visible Close that works the same as Escape" (`e2e/web.spec.ts:526`) and "designed states"
(`e2e/web.spec.ts:621`) are not tagged `@all`, so they ran only in Chromium (CI `playwright.json`). The states are
also checked on one tab per app (Friends), through a code path the other tabs share (`render()` on the web,
`useLoad`/`Pending` on the phone), which is reasonable but should be said.

**Fix:** say "Chromium" for these tests, or tag the Close and designed-states tests `@all`.

### 7. Low: the brief still says flags are off by default

ADR 0015 says it supersedes "flags default off" and updates the brief's Part 1.2, Part 10 and Part 13, but Phase 1
item 4 (`BIGTECH_MASTER_PROMPT.md:294`, "typed feature flags (...) off by default") and the Phase 6 heading
(`:407`, "Wave 4, flags off by default") were not changed. Part 2 (`:95`) still gives 43 / 100 over 246 controls; the
matrix now reads 40 over 288. The brief is the second document every chat reads, so the contradiction matters more
than its size. (The comment in `0007_platform.sql:197` is historical and should stay.)

### 8. Low: two crosswalk rows name controls that do not cover them

R12, "Purchases in the privacy policy and store labels; consent records for revenue features"
(`BRIEF_CROSSWALK.md:273`), names D09-21 (purpose check) and D09-20 (outside links in the system browser). Neither is
about the privacy policy or store labels listing purchases. R8, "advertiser measurement and brand-safety reporting",
names D07-34 (advertiser console) and D07-36 (invalid-traffic filtering); brand-safety reporting has no control.
`scripts/crosswalk-check.ts` checks that a named control exists, not that it fits, so neither row will ever be
flagged. **Fix:** point R12 at the store-pack and policy controls (or add one), and add a brand-safety control or drop
it from R8.

### 9. Low: the brand fonts are named but never shipped

`app.css:1` sets `--display: "Bricolage Grotesque"` and `--body: "Instrument Sans"`, but nothing loads them: there is
no `@font-face`, and the page CSP (`server.ts:28`, `default-src 'none'`, no `font-src`) would block a download. The
fonts appear only on a device that happens to have them installed; everyone else gets `system-ui`. The brief asks for
system fonts (Phase 3), and the fidelity test hides text, so the difference is never measured. **Fix:** either drop
the names and keep system fonts, or self-host both with `font-src 'self'` and compare text in one fidelity check.

### 10. Low (nit): a duplicated, message-less throw

`playwright.config.ts:12` repeats the check on line 11 with `throw new Error()`; it can never run. Remove it.

### 11. Low: the quarantine counts any "Page crashed" as the known Firefox bug, and the crash rate is rising

`summarize` counts a failure as the known crash when its message contains `Page crashed`, which a crash Echo itself
caused on the You page would also contain. The rate went from 2 of 20 (run 47395455814) to 7 of 20 (run
47403138588) with no code change on that page, and nothing reports the trend. The 90-day expiry bounds the risk.
**Fix:** record the crash rate per run in `reports/quarantine.json` history and print a warning when it rises past the
rate recorded in the bug entry.

## The four angles

- **Security.** No new route or table. The client privacy guard moved to a lazily loaded `/guard.js`; a load failure
  aborts the save (fail closed), the service worker precaches it, and the server re-checks. Closing the consent sheet
  records Essential only (refusal), closing updated terms signs out; both tested on web and phone. The consent trace
  ("flags on never bypass consent") is a sound design: identical traces with every flag off and on, pinned to
  expected values. The quarantine job runs with the read-only token and pinned actions. Nothing above Low here.
- **Concurrency and database.** One migration (finding 2). No lock, queue or query changed. The mutation runner now
  builds and runs browser tests; it checks the unmodified code passes first and restores sources and builds after.
- **Performance.** Throttled Core Web Vitals in CI: LCP 228 ms, INP 40 ms, CLS 0 (budget 1800 / 100 / 0.05). The 15 KB
  cap was removed by owner decision (ADR 0014); the CSS (8 KB) and extension (5 KB) caps stay and are enforced in
  `build.ts`. Plans 8 of 8 under 50 ms. Nothing to report.
- **Cross-phase continuity.** No control lost its proof: D01-11 was redefined, held PARTIAL in `4ffcccd`, and moved
  back to VERIFIED_100 in `80db721` after run 47403138588, as CLAUDE.md requires. D03-01 was redefined to the speed
  budget with an ADR. Continuity report: 25 of 25 person tables in RLS, export, erasure, retention and the RLS suite.
  Findings 1, 5, 6 and 7 are the continuity problems: claims that run ahead of the evidence or behind the ADRs.

## The "for the reviewer" list (`docs/BACKLOG.md`)

| # | Item | Result |
|---|---|---|
| 1 | `db/test/vector.test.ts` skip has a reason, hides no failure | **Confirmed.** The test skips only when the `vector` extension is missing (`vector.test.ts:40-61`), and `beforeAll` throws if it is missing under `CI`. CI's `vitest.json` (run 47395455814): 528 passed, 0 skipped. The local skip is this machine's Homebrew Postgres without pgvector. The scorecard's skip allowlist names the file and the reason. |
| 2 | Scorecard leaves out only the `quarantine` job, by name | **Confirmed.** `scripts/score-rules.ts` `ciJobs` drops a job only if its key is `quarantine` and it is marked `continue-on-error: true`; `score-rules.test.ts` proves another job marked that way stays on the card, and three mutations cover it. Run 47395455814: 11 of 11 blocking jobs counted, quarantine and scorecard not counted. |
| 3 | D03-15 and D03-16 are proven by run 47395455814 | **Partly.** D03-16: confirmed (web Close, Escape and designed states; phone Close, back, scrim, Pending, permission denied, handle rule; all green in that run), with the wording caveat of finding 6. D03-15: the tests that ran are green and sound, but they prove three surfaces of one screen, not "screens" (finding 1). |
| 4 | A fresh database has every flag on, except `FF_PAID_EXTRAS` once built | **Confirmed for today.** `rls.test.ts:648` asserts every flag in a freshly migrated database is on, and a later-added row defaults on; it passed locally and in CI. `FF_PAID_EXTRAS` is not in `FLAGS` yet (Wave 5B, D07-27). Finding 4 lists what 5B must add so the exception holds. |

## The six gates

| Gate | Result | Why |
|---|---|---|
| 1 Continuity | Pass, with finding 2 | No new table; every person table still covered; the 0010 data step lacks an upgrade test |
| 2 Performance and scale | Pass | Speed budget and plan gate green in CI |
| 3 Adversarial security | Pass | No new route or table; consent trace with flags on and off; quarantine wiring tested |
| 4 Fail-closed mutations | **Fail** | 389 of 389 caught, but 0010's one new rule (a moderator's off stays off) has no mutation (finding 2) |
| 5 Clean code | Pass | No TODO or FIXME, lint clean, OpenAPI unchanged and checked; nit in finding 10 |
| 6 Hostile self-audit | **Fail** | The close-out's self-audit moved D03-15 to VERIFIED_100 while the backlog schedules most of it for 5A (finding 1); stale card and brief (5, 7) |

## For the next builder (Wave 5A prompt, section 1)

Findings 1 and 2 first (they reopen gates 6 and 4), then 3, 5, 6, 7, 8, 10 and 11. Finding 4 belongs to Wave 5B with
D07-27; finding 9 needs an owner word on fonts only if self-hosting is chosen (the brief already says system fonts).

STATUS: CI GREEN, STOPPED. Report: `docs/reviews/wave-2c.md`.
