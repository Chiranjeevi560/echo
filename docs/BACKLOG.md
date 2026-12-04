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

- **First, before anything else:** CI run 47420344536 on `ea77b7e` (a docs-only commit) failed one browser test in
  WebKit: `e2e/web.spec.ts:93`, "consent choices are equal and unselected". The middle consent button's top edge was
  718 px against 719 px for the others; every other test passed, and the same code passed on `7d7df4d` (run
  47416408175). Find the cause (a real half-pixel misalignment in the consent sheet's layout, or rounding in the
  test) by `docs/WORKFLOW.md` section 4. Equal choices are a legal requirement (no dark patterns, D09-24), so fix a
  real misalignment in the app; never loosen the equality, never add retries (D11-22).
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

## Unscheduled

- Brand-safety reporting for advertisers (where their ads ran, by aggregate content category, never by person).
  No control covers it yet (review of Wave 2C, finding 8). Decide at the Wave 4 boundary: a new D07 control or
  part of D07-34.
