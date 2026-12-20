# Echo project report

Date: 2026-12-07. Branch: `feat/echo-foundation-wave-1`. **Not ready to launch.**
Wave 1, sprint 1 and Wave 1.5 pass locally and in CI. Wave 2A (hexagonal architecture, ports, storage, telemetry) is green in CI (run 46966458323, 166 of 166 mutations). Wave 2B (web hardening, WebKit, the phone's native layer) is green in CI (run 47113903676 on `8fc0bab`, 189 of 189 mutations). The independent Wave 2B review (2 High, 7 Medium, 8 Low) is fixed in ADR 0010 and green in CI (run 47136139649 on `07da551`, 242 of 242 mutations in eight shards); the scorecard now fails closed and reads 100 from complete evidence. The second independent review (`docs/reviews/wave-2b-fixes.md`, 4 Medium, 7 Low) is fixed in ADR 0011 and green in CI (run 47183935773 on `ca26eae`, 275 of 275 mutations); by the owner's decision an expired session now keeps the person's unsent captures for them. The final Wave 2B review (`docs/reviews/wave-2b-final.md`, 1 High, 3 Medium, 6 Low) is fixed in ADR 0012 and green in CI (run 47226794192 on `9d989c4`, 321 of 321 mutations); offline captures are no longer dropped after a day. Wave 2C (design fidelity to the prototype, ADR 0013; speed budget, ADR 0014) is green in CI (run 47395455814 on `d0dce99`, 379 of 379 mutations, all three engines). The Wave 2C review (`docs/reviews/wave-2c.md`, 2 Medium, 9 Low) is closed except finding 4 (Wave 5B), green in CI (run 47441207242 on `ed21819`, 402 mutations); D03-15 is back to PARTIAL, the matrix then read 39, and the WebKit consent test now measures the sheet at rest (40 of 40 in Linux WebKit). Firefox 159 crashes at random while axe scans the You page; by the owner's decision that one scan is quarantined in Firefox only (ADR 0016), runs non-blocking on every push and expires 2027-03-04. Wave 5 has started: SSRF guard and multi-language safety detection verified. By the owner's decisions (ADR 0015) every wave is built straight through and launch waits only on the owner's accounts and counsel, and feature flags default on as kill switches while consent stays as it was (proven by a flags-on-versus-off consent trace; CI run 47403138588). <!-- score:start -->Matrix score **36 / 100** over 339 controls (100 verified, 36 partial, 188 not started, 15 external), computed by `npm run matrix -- --write`<!-- score:end -->. The score fell from 44 because the owner's monetization decisions (ADR 0017: free launch, cosmetic paid extras later, ten revenue engines) and the closed standards register (`docs/standards/BIG_THREE_PARITY.md`) added 41 controls, the Wave 2C review moved D03-15 back to partial (39), and the owner's daily loop (ADR 0018: draft batches every 3 to 4 hours, the 9 PM summary, a posting score, the Today and All cards wallets, Duo and Trio) added 7, none built yet; nothing verified was lost. Wave 5A slices 1 to 3 (the mutation runner cleans up on every exit path, local demo mode, every prototype screen and sheet the apps have compared in light and dark with one committed test font) are green in CI (run 47532496682 on `f4f5e93`, 432 of 432 mutations, every job); D03-15 is VERIFIED_100 again and the matrix read 38. The independent review of slices 1 to 3 (`docs/reviews/wave-5a-slices-1-3.md`: 0 High, 4 Medium, 9 Low; gates 4 and 6 below 95) is open for the next slices. At the boundary after slice 3 the owner's habit loop (ADR 0020: seventeen mechanics, age assurance as a launch blocker, a per-source data-use matrix), card styles (ADR 0021), the CERT-In security log (ADR 0019) and the verified world law map (`docs/legal/GLOBAL_LAW_MAP.md`) added 24 controls, and the capture sources for young adults (ADR 0022) 9 more ads between drafts (ADR 0023) 3 more and the model system (ADR 0024) 7 more, none built yet, so the matrix reads 34; nothing verified was lost. Wave 5A slice 2 (scanner alerts closed, SW-01 definer owner, the standards import, the seven doors, CodeQL, gitleaks and ZAP gates in CI, the CERT-In security log with detection, paging and a timed drill, the disclosure policy) is green in CI (run 47681026610 on `eca27cc`, 558 of 558 mutations, all 16 jobs); the CodeQL gate is proven both ways (red on open high alerts in run 47637608814, green after the fix). D08-10, D11-14, D11-20 and D11-22 are VERIFIED_100 and the matrix read 36. Dependabot pull requests cannot pass CI yet, because CodeQL does not run on them (D11-21, open). The fixes of the slice 2 review (`docs/reviews/wave-5a-slice-2.md`: M1 to M4, L1 to L8, ADR 0030, migration 0013: aggregated refusals, PUBLIC executes no definer function, the key day judged in UTC and tested in India time, detection that drains a backlog and pages DETECTION_LAG, audited key reads, the optional migrations locked and ordered, a ZAP ratchet, a generated score sentence) are green in CI (run 47716876809 on `d105c9e`, 596 of 596 mutations, all 17 jobs, scorecard 100 / 100); no control changed status. The second fix round for slice 5, from its re-review (one client per IPv6 /64 for limits and log counts, a checked `.gitleaksignore` and an uploaded redacted scan report, a detection claim held back 30 s, at most 4 log writes at once, one DETECTION_LAG page per outage; migration 0014), is green in CI (run 47743453024 on `24d9a95`, 616 of 616 mutations, all 17 jobs, scorecard 100 / 100); no control changed status. Wave 5A slice 7, Part A (the slice 6 recheck and the 48 Claude Security candidates: 39 real and fixed, 5 duplicates, 1 false alarm, 3 owned by slice 9; `docs/reviews/claude-security-triage.md`, ADR 0033) is green in CI (run 50524804580 on `af5fec7`, its "879 of 879 mutations" is void, as is every mutation total since 2026-12-12, slice 6 included: the runner was faulty, review S7-H2, all 29 jobs). Part B (who really sent a forwarded receipt, ADR 0034) and the fixes of the slice 7 review (2 High, 4 Medium, 8 Low, 7 nits) are on pull request 15, not merged. With the runner repaired, CI run 50575660764 on `fb7715d` gave the true first number: 906 of 932 planted bugs caught. The 26 that survived are fixed on the branch; run 50602266178 on `d3aac3f` then caught 1,005 of 1,009, and those 4 are fixed too; a full green CI run and a new review are still owed. The fixed build process is `docs/WORKFLOW.md`. Next: the rest of Wave 5A under the amended frozen prompt, then Wave 6.

The computed scorecard for Wave 2C is `docs/scorecards/wave-2c.md`, built in a clean worktree from run 47395455814's measured artifacts: 100 / 100, 11 of 11 blocking jobs. Its crosswalk section is recomputed from the matrix after the review (`node scripts/wave-score.ts --refresh-crosswalk wave-2c`; the measured lines are unchanged): S3.4 is proven; S3.1 is not, because the review (finding 1) put D03-15 back to PARTIAL (the draft card, tab bar and header are compared with the prototype; every other screen and sheet is scheduled for Wave 5A). The six phone rows stay PARTIAL until a native compile and on-device runs.

The computed scorecard for Wave 2B is `docs/scorecards/wave-2b.md`, regenerated from run 47226794192's measured artifacts (nothing typed in): 100 / 100. It now lists the wave's crosswalk rows: 2 of 7 are proven; the five phone rows stay PARTIAL until a native compile and on-device runs.

## What was verified

| Check | Result |
|---|---|
| Unit, property, database, API, architecture, continuity and port-contract tests (real Postgres 17 and PGlite) | 265 of 265 in CI run 47113903676 (pgvector included); locally 264, 1 skipped |
| Mobile unit, component, offline-store, config-plugin and production-bundle tests (Jest) | 74 of 74 in CI run 47113903676 |
| Browser tests: passkeys, consent, drag, share target, threads, telemetry senders, block, report, recovery, moderation, offline shell, nonce, keyboard, Web Vitals | 46 passed, 1 skipped (screenshot-only) in CI across Chromium, Firefox and WebKit |
| Native config (`scripts/native-check.ts`: expo prebuild, restricted permissions, share targets, SQLCipher) | 16 of 16 in CI; no Xcode or Gradle compile yet |
| Continuity gate (every person table: forced RLS, export, deletion, retention, test) | 25 of 25 tables |
| axe WCAG 2.2 AA, light and dark, 320 px wide | 61 of 61 scans clean in Chromium, Firefox and WebKit |
| Hand-written mutations | Wave 2A: 146 of 165 in the full run; the 19 misses targeted code that migration 0007 or the module split had replaced. Retargeted at the live code, all were caught on a filtered re-run (26 of 26) |
| GitHub Actions, run 46774812632 (before the phone app) | All three jobs passed: checks (112 tests), browser (14 passed in Chromium and Firefox, 1 screenshot-only test skipped), mutations (74 of 74) |
| GitHub Actions, run 46875783023 (phone app) | Checks and mutations passed. Browser job failed: a race in the phone telemetry test |
| GitHub Actions, run 48965879104 (Wave 5A slice 6, `6c74795`) | All nineteen jobs passed: check (Vitest 696, Jest 149), browser (68 passed, 1 skipped), native config, codeql-gate, secret-scan (with the pre-commit hook proved red then green on the real gitleaks), zap, database in IST, quarantine, ten mutation shards (697 of 697), scorecard 100 / 100 (9 of 9 categories). CodeQL advanced setup green in run 48965879050. The runs before it on slice 6: 47918077573 on `b5749bb` red (one shard's baseline over the 5 s test budget, three shards cancelled at 50 minutes; fixed in `1eb1ad8` and `8100b13`), 47928222500 on `8100b13` green (19 of 19). The default branch's ruleset was applied after it: a direct push was refused (GH013), and PR 6 merged on its required checks (pull request run 48970708904 green, 19 of 19) |
| GitHub Actions, run 47681026610 (Wave 5A slice 2, `eca27cc`) | All sixteen jobs passed: check (Vitest 636 incl. pgvector, Jest 149), browser, native config, codeql-gate, secret-scan, zap, quarantine, eight mutation shards (558 of 558), scorecard. The run before it, 47637608814 on `ee3da55`, failed as designed in codeql-gate (alerts #10 and #11 open) and, not as designed, in check, the mutation shards and the scorecard (pgvector permission after SW-01) |
| GitHub Actions, run 47395455814 (Wave 2C with the Firefox axe quarantine, `d0dce99`) | All thirteen jobs passed: check (Vitest 528, Jest 147), browser (three engines), native config, eight mutation shards (379 of 379), the non-blocking quarantine job (20 Firefox runs: 18 passed, 2 known crashes, 0 other errors), scorecard |
| GitHub Actions, run 47226794192 (Wave 2B close-out, `9d989c4`) | All twelve jobs passed: check (Vitest 510 passed, 1 skipped; Jest 130), browser (three engines), native config, eight mutation shards (321 of 321), scorecard (100). The run before it, 47223270647 on `504a839`, failed: six mutations aimed at a function body that migration 0009 replaces |
| GitHub Actions, run 47183935773 (second review's fixes, `ca26eae`) | All twelve jobs passed: check (478 backend tests incl. pgvector, 99 phone), browser (three engines), native config, eight mutation shards (275 of 275), scorecard (100). The run before it, 47180266272 on `8977eea`, failed: one surviving mutation, fixed in `ca26eae` |
| GitHub Actions, run 47136139649 (Wave 2B review fixes, `07da551`) | All twelve jobs passed: check (435 backend tests incl. pgvector, 89 phone), browser (46 passed, 1 screenshot-only skipped, three engines), native config, eight mutation shards (242 of 242), scorecard (100) |
| GitHub Actions, run 47113903676 (Wave 2B) | All eight jobs passed: check, native config, browser (three engines), four mutation shards (189 of 189), scorecard (corrected from "nine", review finding 13) |
| GitHub Actions, run 46966458323 (Wave 2A) | All jobs passed: 257 tests including pgvector, 30 browser tests, 166 of 166 mutations in four shards |
| GitHub Actions, runs 46927197331, 46932709730, 46935626073 (sprint 1 to Wave 1.5) | All jobs passed |
| GitHub Actions, run 46879044727 (test fix and matrix) | **All three jobs passed**: checks (138 and 19 tests, matrix scores match), browser (22 passed in Chromium and Firefox), mutations (86 of 86) |
| Typecheck, lint, `npm audit`, SBOM | Clean |
| Web app JavaScript, gzip | 12.6 KB (budget 15) |
| Core Web Vitals, Fast 3G and 4x slower CPU, in CI | LCP 368 ms, INP 32 ms, CLS 0 |
| Ingest throughput (`scripts/bench-ingest.ts`, Apple M2) | 38,315 events/s durable; 138,100/s with fsync off |
| Query plans at scale (`db/test/plans.test.ts`) | Eight hot queries, tens of thousands of rows: no large sequential scan, each under 50 ms |
| Local page load | LCP about 44 ms, CLS 0, on one laptop with no network |
| Server entry point | Started and answered |

An earlier 74 of 74 was false: the runner picked up a browser test that always failed, so every mutation looked caught.
The runner now refuses to start unless the unmodified code passes.
The first CI run found one surviving mutation: a lock test depended on timing. Three lock tests now force the conflicting order, and each was seen to fail 5 of 5 times with its lock removed. Screenshots also exposed a card showing 3 for 7 shares, now fixed and tested.

## Phone apps (Expo)

`apps/mobile` is one Expo codebase for iOS and Android; `apps/web` stays separate (12.6 KB). Both use the
shared contract and OKLCH tokens in `packages/shared` (ADR 0004). Wave 2B added the native layer (ADR 0009):
`app.config.ts` and `eas.json`; an encrypted SQLite offline store with an outbox that replays with idempotency
keys; a Swift share extension and a Kotlin share receiver (config plugins); biometric step-up before export and
deletion; the 9 PM local reminder and push token registration; a FlashList feed; start-up marks; and seven
Maestro flows in `apps/mobile/.maestro`.

- 74 phone tests (Jest), 11 phone flow tests on the Expo web build against the real API, with accessibility checks.
- CI runs `expo prebuild` and checks the generated projects: no restricted Android permission, both share targets,
  SQLCipher on. Nothing is compiled yet (needs EAS or a Mac with Xcode).

It has run on the product owner's iPhone in Expo Go (work log 12 and 13). Every native feature above needs a
development build, and none has run on a device: they stay partial in the matrix until the Maestro flows pass on
the owner's iPhone and Android phone. Push also needs an EAS project id (an Expo account).

## Not verified

- The extension has not been loaded in a browser. Installed Chrome no longer accepts command-line extensions. Its logic is tested; its selectors on Spotify and Netflix are guesses.
- Firefox and WebKit run only in CI (WebKit through a TLS test host). Real Safari on an iPhone is untested.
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
from the rows. **Platform score 45 of 100** (90 verified, 27 partial, 94 not started, 16 blocked externally). CI run 47113903676 verified 11 more controls in Wave 2B; the phone controls stay partial until they run on a device.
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

Indexed in `docs/adr/README.md`: 0001 to 0018. 0018 records the owner's daily loop (draft batches through the day with one notification each, the 9 PM summary, a posting score that never punishes, unlimited posts kept in Today and All cards wallets, Duo and Trio, notification limits). 0017 records the owner's monetization decisions (free launch, optional cosmetic paid extras later behind `FF_PAID_EXTRAS`, the one flag that ships off). 0015 records the owner's straight-through build order and flags-on decisions. 0013 records Wave 2C (design fidelity), 0014 the owner's speed budget instead of a JavaScript size cap, 0016 the owner's browser-test quarantine rule. 0012 records the Wave 2B close-out. 0009 records Wave 2B: the computed scorecard, the continuity gate, WebKit over TLS and the phone's native layer. 0010 and 0011 record the fixes for the two independent reviews; 0011 holds the owner's decision that an expired session keeps the person's captures.

## Run it

`npm ci`, then `ECHO_DEV_AUTH=1 npm run dev` and open http://localhost:3000. Checks: `npm run check` (ends with the scorecard), `npm run e2e`, `npm run mutate`, `node scripts/native-check.ts`. Postgres 17 is required; set `PG_BIN` if it is not the Homebrew one.
