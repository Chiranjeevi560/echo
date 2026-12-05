# Backlog

Ideas and checks that arrive while a wave is running. Nothing here goes into a running wave. At each wave boundary
the advisor schedules items into a wave (or the review) and moves them out of "Unscheduled" (`docs/WORKFLOW.md`).
Standards go to `docs/standards/REGISTER_GAPS.md` instead.

## For the reviewer of the rest of Wave 5A (everything after `8b02314`)

The items of the previous list were checked in `docs/reviews/wave-5a-slices-1-3.md` §3.

1. **Test quality (owner decision 2026-12-05).** For each new test, ask whether it would fail if the behaviour broke.
   Flag tests that assert nothing real, snapshot-only tests, tests that mock the thing under test, tests that match
   source text instead of behaviour, skips or retries without an ADR 0016 reason, and any test loosened to pass.
2. **The Big Three bar.** Judge every line of code, animation, haptic, algorithm, query and test against published
   Apple, Google and Meta practice and `docs/standards/BIG_THREE_PARITY.md`; anything below it is a finding.
3. **ADR 0020's lines.** Confirm no mechanic adds a tab or a second badge dot, uses random or paid rewards, shames a
   loss, shows a public rank, or reaches a person whose adulthood is not established (D09-11); each has its own flag
   and A/B test with the "worth it?" guardrail.
4. **Per-source data use.** Confirm no Spotify-sourced data reaches model training or ad targeting, and that the
   purpose check refuses it (D09-26).
5. **The review findings M1 to M4 and L1 to L9** of `docs/reviews/wave-5a-slices-1-3.md` are fixed with proofs, and
   gates 4 and 6 are back at 95 or better.

## Scheduled for Wave 5A

- **First:** the open findings of `docs/reviews/wave-5a-slices-1-3.md` (M1 to M4, then L1 to L9). M4 (a hard kill
  leaves a mutant in the working tree) before any other change to `db/test/mutate.ts`.
- Start the `docs/standards/` files for the Tier 1 sources with Wave 5A (register section 3), with the import
  script and the row-count check (D11-23, D11-24).
- The seven-doors test: `/.env`, `/.env.local`, `/.git/config` return 404; no secrets in web or phone bundles;
  every route refuses a request without a session; id swaps never leak (IDOR); admin routes refuse non-moderators;
  production refuses plain HTTP.
- Static analysis, dependency updates, flaky-test policy (D11-20 to D11-22); full-history secret scan (D11-14); an
  OWASP ZAP baseline scan in CI.
- India launch path: CERT-In readiness (D13-12, with D13-10 and D09-19, as designed in ADR 0019), dark-pattern audit (D09-24), synthetic media and takedown clocks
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
- **Age assurance before the habit loop (ADR 0020 decision 6):** the layered age-assurance port with a local fake
  (D09-11), the global law map's market entry gate (D09-25), the per-source data-use matrix (D09-26) and capture
  within store rules (D09-27).
- **The habit loop (ADR 0020), after the daily loop:** D01-20 to D01-32 and D01-34; Echoes and taste labels as tested
  heuristics (D06-23, D06-24) under the Rules of ML (D06-26); contact invites (D14-15); motion and haptics to
  D02-24. Duo chemistry (D06-25) waits for Duo in Wave 3. Each mechanic: its own flag, an A/B test with the "worth
  it?" guardrail, no new tab, at most one badge dot, the dark-pattern audit (D09-24), and the prototype updated in the
  same commit as the screen.
- **Card styles (ADR 0021):** Filled and Outline in 28 colours (D01-33), built to `docs/design/card-styles.html`, with
  WCAG contrast tests in both styles and themes; fidelity tests cover both styles once the prototype shows them.

- **Capture sources for young adults (ADR 0022), after card styles:** Share to Echo parsers for the listed apps
  (D05-17), the source registry (D05-18), account linking (D05-19) and history imports (D05-20) behind ports with
  local fakes, proven public feeds (D05-21), the never-read list (D09-28), forwarded receipts (D05-22), the Android notification
  allowlist (D05-23) and the "Connect your apps" screen with fun drafts (D05-24). Instagram is not a source. Draft
  accuracy (D06-27, ADR 0023 decision 6) is built with the fun drafts. Real accounts and devices wait for the
  owner (ADR 0007 step 1).

- **The Echo model system (ADR 0024), after the capture sources:** the registry matching `docs/ml/MODEL_CATALOGUE.md`
  (D06-28), the 95% floor (D06-29), pretrained bases (D06-30), hierarchical fallback (D06-31), bandits (D06-32),
  consent and deletion in training data (D06-33), and the families Wave 5A features need (A01 to A12, B06, C03, E01 to
  E03). Every other family exists as code with simulated-data tests (D06-19) and sleeps until its wave.

## Scheduled for Wave 4 (ads)

- Ads between drafts (D07-37) and the three ad formats (D07-38), under ADR 0023, with the rest of the ad stack; ad
  model measures (D07-39) and the ad families F01 to F17 of `docs/ml/MODEL_CATALOGUE.md`.

## Unscheduled

- Brand-safety reporting for advertisers (where their ads ran, by aggregate content category, never by person).
  No control covers it yet (review of Wave 2C, finding 8). Decide at the Wave 4 boundary: a new D07 control or
  part of D07-34.
