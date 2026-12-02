# Echo project report

Date: 2026-12-02. Branch: `feat/echo-foundation-wave-1`. **Not ready to launch.**
Wave 1, sprint 1 and Wave 1.5 pass locally and in CI. Wave 2A (hexagonal architecture, ports, storage, telemetry) is green in CI (run 46966458323, 166 of 166 mutations). Waves 2B to 6 follow.

## What was verified

| Check | Result |
|---|---|
| Unit, property, database, API, architecture and port-contract tests (real Postgres 17 and PGlite) | 256 of 256 locally, 1 skipped (pgvector, required in CI) |
| Mobile unit, component and production-bundle tests (Jest) | 23 of 23 locally |
| Browser tests in Chrome: passkeys, consent, drag, share target, threads, telemetry senders, block, report, recovery, moderation, sign-up messages | 30 of 30 locally |
| axe WCAG 2.2 AA, light and dark, 320 px wide | No violations on the screens tested |
| Hand-written mutations | Wave 2A: 146 of 165 in the full run; the 19 misses targeted code that migration 0007 or the module split had replaced. Retargeted at the live code, all were caught on a filtered re-run (26 of 26) |
| GitHub Actions, run 46774812632 (before the phone app) | All three jobs passed: checks (112 tests), browser (14 passed in Chromium and Firefox, 1 screenshot-only test skipped), mutations (74 of 74) |
| GitHub Actions, run 46875783023 (phone app) | Checks and mutations passed. Browser job failed: a race in the phone telemetry test |
| GitHub Actions, run 46966458323 (Wave 2A) | All jobs passed: 257 tests including pgvector, 30 browser tests, 166 of 166 mutations in four shards |
| GitHub Actions, runs 46927197331, 46932709730, 46935626073 (sprint 1 to Wave 1.5) | All jobs passed |
| GitHub Actions, run 46879044727 (test fix and matrix) | **All three jobs passed**: checks (138 and 19 tests, matrix scores match), browser (22 passed in Chromium and Firefox), mutations (86 of 86) |
| Typecheck, lint, `npm audit`, SBOM | Clean |
| Web app JavaScript, gzip | 12.5 KB (budget 15) |
| Ingest throughput (`scripts/bench-ingest.ts`, Apple M2) | 38,315 events/s durable; 138,100/s with fsync off |
| Query plans at scale (`db/test/plans.test.ts`) | Eight hot queries, tens of thousands of rows: no large sequential scan, each under 50 ms |
| Local page load | LCP about 44 ms, CLS 0, on one laptop with no network |
| Server entry point | Started and answered |

An earlier 74 of 74 was false: the runner picked up a browser test that always failed, so every mutation looked caught.
The runner now refuses to start unless the unmodified code passes.
The first CI run found one surviving mutation: a lock test depended on timing. Three lock tests now force the conflicting order, and each was seen to fail 5 of 5 times with its lock removed. Screenshots also exposed a card showing 3 for 7 shares, now fixed and tested.

## Phone apps (Expo)

`apps/mobile` is one Expo codebase for iOS and Android; `apps/web` stays separate (9.1 KB). Both use the
shared contract and OKLCH tokens in `packages/shared` (ADR 0004).

- 19 mobile unit and component tests, including a check that the production bundle has no development sign-in.
- 7 phone flow tests on the Expo web build against the real API, with accessibility checks.
- Block, Mute and Report work on phone and web, backed by the database.

It has run on the product owner's iPhone in Expo Go (work log 12 and 13): sign-up, sheets and handle messages
were tried there and three bugs found and fixed. No development build exists yet, so the keychain, haptics and
native gestures are untested on a device. Passkeys, the share sheet and notifications need a development build
and a real domain.

## Not verified

- The extension has not been loaded in a browser. Installed Chrome no longer accepts command-line extensions. Its logic is tested; its selectors on Spotify and Netflix are guesses.
- Firefox runs only in CI. Safari is untested: WebKit needs a TLS test host.
- OAuth was tested against a local provider, not Google or Apple.
- Passkeys were tested with Chrome's virtual authenticator, not a phone.
- Actions are pinned to commits, but there is no secret scanner in CI.
- No load test, secret scan, screen-reader test or real Android share.

## Wave 1 items

| Item | State |
|---|---|
| OAuth PKCE, passkeys, step-up, `UNLOGGED` sliding-window limits | Built, tested |
| Telemetry pipeline | Built, tested; saves, pauses, mutes and profile visits are accepted but no screen sends them yet |
| Web app, share target, consent, inbox, feed, threads, preferences | Built, tested; PNG icons still needed for some installers |
| Extension | Built, logic tested; server address is localhost until there is a domain |
| CI | Runs on every push to the private repository; run 46927197331 on `e407d11` green (sprint 1 and its CI fix) |

## Charter invariants

| # | Invariant | State |
|---|---|---|
| 1 | Blocked categories and draft privacy | Tested, within the limits of keyword matching |
| 2 | One card a day, clean collisions | Tested, including concurrency |
| 3 | Commercial firewall | Lint rule only; no ad code exists |
| 4, 5, 6 | Point-in-time features, privacy budgets, ad budgets | Not built |

## Security and privacy review

One reviewer, the author. This is not the independent multi-agent audit.

| ID | Severity | Finding | State |
|---|---|---|---|
| E-1 to E-4 | High to medium | Title hijack, draft cap, expiry, retention after withdrawal | Fixed, tested |
| E-5, E-6 | High | No sign-in; no rate limits | Fixed, tested |
| E-7 | Medium | Sensitive and blocked checks use English keywords and URLs, so some sensitive items will be stored as ordinary and could reach ads | Open |
| E-8 | Medium | In the web app, blocked links reach the server before being dropped | Fixed (Wave 1.5): the web app runs the same guard first; a browser test proves no request is sent |
| E-9 | High | No block or report tool. App stores require both for social apps | Fixed: block, mute and report on phone and web; moderator queue (sprint 1) |
| E-10 | Low | Audit chain has no external anchor | Open |
| E-11 | Low | Withdrawing and re-granting consent resets the draft cap | Accepted |
| E-12 | Medium | Losing the only passkey means losing the account | Fixed: recovery codes (sprint 1, CI green) |
| E-13 | Low | Every request does a rate-limit write, static files included | Fixed (Wave 1.5): static pages skip the database; every sensitive write has its own class |
| E-14 | Medium | Event retention has a 13-month function but no scheduler | Fixed: SKIP LOCKED job worker (sprint 1, CI green) |
| E-15 | Medium | Age is self-declared | Open; legal review |

## Domain mastery matrix

`docs/DOMAIN_MASTERY_MATRIX.md` is now the authoritative list: 15 domains, 227 controls, scored by a script
from the rows. **Platform score 41 of 100** (81 verified, 26 partial, 104 not started, 16 blocked externally). CI run 46966458323 verified the 24 Wave 2A controls.
It is lower than the 37 below because it covers more ground, not because anything regressed. The table below is
kept for history and will be retired once the matrix has been through a sprint.

## Readiness scores

Judgement, not measurement. Unbuilt work scores 0. Phone apps are a new, sixteenth row.

| Subsystem | Score |
|---|---|
| Domain and DNS perimeter | 10 |
| Legal and consent | 40 |
| Authentication | 65 |
| Authorization and RLS | 78 |
| Ingestion and privacy guard | 50 |
| Anomaly engine | 50 |
| Draft inbox and publishing | 75 |
| Feed and collisions | 65 |
| Taste graph and Twin | 0 |
| Feature store and MLOps | 0 |
| Experimentation | 0 |
| Monetization | 5 |
| Culture Radar and analytics | 5 |
| Web client and accessibility | 65 |
| Phone apps | 50 |
| CI, supply chain and rollout | 40 |

Mean: **37 of 100** (22 before this wave's work).

## Cost and capacity

Not produced: nothing is deployed and no traffic has been measured. Telemetry is likely to use up a free database first.

## Production checklist

Missing: hosting, domain, OAuth provider, backups, monitoring, legal review, store accounts (`docs/runbooks/step-1-accounts-and-hosting.md`). Done since: scheduler, moderator queue, account recovery, phone deletion in development builds.

## Decisions

Indexed in `docs/adr/README.md`: 0001 to 0008. 0008 records the Wave 2A platform choices and measurements.

## Run it

`npm ci`, then `ECHO_DEV_AUTH=1 npm run dev` and open http://localhost:3000. Checks: `npm run check`, `npm run e2e`, `npm run mutate`. Postgres 17 is required; set `PG_BIN` if it is not the Homebrew one.
