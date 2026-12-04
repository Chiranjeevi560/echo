# Backlog

Ideas and checks that arrive while a wave is running. Nothing here goes into a running wave. At each wave boundary
the advisor schedules items into a wave (or the review) and moves them out of "Unscheduled" (`docs/WORKFLOW.md`).
Standards go to `docs/standards/REGISTER_GAPS.md` instead.

## For the reviewer of everything after `504a839` (2B close-out, 2C, ADRs 0015 to 0017)

1. `db/test/vector.test.ts` has one skipped test. Confirm it has a written reason and is not hiding a failure
   (flaky-test policy, D11-22).
2. The scorecard leaves out the non-blocking `quarantine` job. Confirm it leaves out only that job, by name, and
   still requires every other job.
3. D03-15 and D03-16 moved to `VERIFIED_100` citing run 47395455814. Confirm that run's evidence proves them.
4. Migration 0010 turns on every flag a moderator has not set. Confirm a fresh database has every flag on except
   `FF_PAID_EXTRAS` once ADR 0017's exception is built (Wave 5B).

## Scheduled for Wave 5A

- **First:** the mutation runner leaves test database servers and temp folders behind when it stops a test run (29
  were left after one local run and filled the disk to 97%, so the next `npm run check` could not start Postgres).
  Make the runner stop every server it started and remove its temp folders on every exit path, with a test.
- Start the `docs/standards/` files for the Tier 1 sources with Wave 5A (register section 3), with the import
  script and the row-count check (D11-23, D11-24).
- The seven-doors test: `/.env`, `/.env.local`, `/.git/config` return 404; no secrets in web or phone bundles;
  every route refuses a request without a session; id swaps never leak (IDOR); admin routes refuse non-moderators;
  production refuses plain HTTP.
- Static analysis, dependency updates, flaky-test policy (D11-20 to D11-22); full-history secret scan (D11-14); an
  OWASP ZAP baseline scan in CI.
- Prototype fidelity tests, light and dark, for every prototype screen and sheet the app has (Tonight deck states,
  Friends, Log, You, compose, share, capture, thread).
- India launch path: CERT-In readiness (D13-12), dark-pattern audit (D09-24), synthetic media and takedown clocks
  (D10-17), confusable handles (D10-18), outbound messages (D15-17), Postgres advisories (D04-15), Consent Manager
  port (D09-22), notices in Eighth Schedule languages (D09-23).
- **The daily loop (ADR 0018), after the items above:** draft batches through the day (D01-15), the 9 PM summary
  (D01-16), the posting score (D01-17), several posts a day shown as one stacked feed card per friend (D01-18,
  replacing the database rule of D06-04 in the same commit), the notification policy (D02-23, widening D02-15), and the Today and All cards wallets with deletion
  everywhere (D01-19).
  Every new table goes through the six gates of `CLAUDE.md` (row-level security, export, deletion, retention,
  Ghost Mode, `Sec-GPC`, blocks, rate limits, redacted logs, forced races, mutations). Update the Tonight screen of
  `prototype/echo.html` from "Drafts open at 9 PM" to the latest batch in the same commit as the app screen, so the
  fidelity tests compare against the new design. Duo and Trio wait for Wave 3.
- **Local demo mode (owner decision 2026-12-05), with the fidelity tests:** a sample-data mode for the local dev
  server only (`db/dev.ts`), so the owner can see every screen on a phone in Expo Go as in `prototype/echo.html`:
  sample drafts and batches, friends, a collision, Ghost Mode, the posting score, and a "Before 9 PM / At 9 PM"
  switch. Three hard rules, each tested: it runs only on the local dev server; the production server refuses to
  start with it (and the existing test that no prototype sample names ship in the apps stays); every screen it
  fills shows a visible "Demo data" label.

## Unscheduled

- Brand-safety reporting for advertisers (where their ads ran, by aggregate content category, never by person).
  No control covers it yet (review of Wave 2C, finding 8). Decide at the Wave 4 boundary: a new D07 control or
  part of D07-34.
