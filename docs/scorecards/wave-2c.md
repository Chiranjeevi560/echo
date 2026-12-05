# Quality scorecard: wave-2c

Computed by `scripts/wave-score.ts` from results measured on this code; nothing here is typed in. Commit `d0dce99`, source fingerprint `e325eb99ac42b471`, 2026-12-04 18:34 UTC. CI run: 47395455814.

**Overall 100 / 100** (9 of 9 categories, 33 scored metrics, 6 not measured). No measured gate is failing.

| Category | Score |
|---|---|
| Correctness | 100 |
| Test strength | 100 |
| Security | 100 |
| Privacy | 100 |
| Performance | 100 |
| Accessibility | 100 |
| Reliability | 100 |
| Integration | 100 |
| Code health | 100 |

## Correctness

| Metric | Measured | Target | Score | Source |
|---|---|---|---|---|
| Backend, database, API and property tests (Vitest, Postgres 17) | 528 passed, 0 failed | all pass | 100 | reports/vitest.json |
| Phone unit and component tests (Jest) | 147 passed, 0 failed | all pass | 100 | reports/jest.json |
| Browser tests (Playwright) | 60 passed, 0 failed, 1 skipped | all pass | 100 | reports/playwright.json |

## Test strength

| Metric | Measured | Target | Score | Source |
|---|---|---|---|---|
| Mutation kill rate (deliberate breakages caught) | 379 of 379 (100%) in 8 shards | 100% | 100 | reports/mutation-*-of-8.json |
| Skipped tests without a stated reason | 1 skipped, 0 without a reason | 0 | 100 | test reports |
| Property-based tests (fast-check assertions) | 11 | informational | — | test files |

## Security

| Metric | Measured | Target | Score | Source |
|---|---|---|---|---|
| Known high or critical vulnerabilities (npm audit) | 0 (20 moderate, 0 low) | 0 high or critical | 100 | reports/audit.json |
| Architecture and commercial-firewall lint violations | 0 | 0 | 100 | reports/eslint*.json |
| Tests named for an attack (IDOR, forgery, injection, SSRF, replayed requests, races, escalation) | 86 passed, 0 failed | all pass | 100 | test reports |
| Person tables with row-level security forced | 25 of 25 | all | 100 | reports/continuity.json |

## Privacy

| Metric | Measured | Target | Score | Source |
|---|---|---|---|---|
| Person tables in the export (app.export_me) | 25 of 25 | all | 100 | reports/continuity.json |
| Person tables erased or unlinked on account deletion | 25 of 25 | all | 100 | reports/continuity.json |
| Person tables with a retention rule (age job or stated reason) | 25 of 25 | all | 100 | reports/continuity.json |
| Person tables named by the isolation and erasure suite (rls.test.ts) | 25 of 25 | all | 100 | reports/continuity.json |
| Tables that hold a person's key briefly (rate limits, sign-in ceremonies): unreadable by people, aged out, tested | 3 of 3 | all, and no table unclassified | 100 | reports/continuity.json |
| Tables kept after deletion by design (reason in continuity.test.ts) | audit_chain | informational | — | reports/continuity.json |
| Consent, Ghost Mode, Sec-GPC, block, mute, export and erasure tests | 95 passed, 0 failed | all pass | 100 | test reports |

## Performance

| Metric | Measured | Target | Score | Source |
|---|---|---|---|---|
| Hot query plans at scale (5000 users, 20000 cards, 40000 captures, 20000 messages, 40000 events) | 8 of 8 under 50 ms with no large sequential scan; slowest 2.05 ms | all under 50 ms | 100 | reports/plans.json |
| Stylesheet and extension script, gzip | app.css 3.38 KB of 8, content.js 4.24 KB of 5 | within budget | 100 | reports/bundle.json |
| Web JavaScript, gzip (speed budget instead, ADR 0014) | app.js 11.95 KB, guard.js 3.66 KB | informational | — | reports/bundle.json |
| Core Web Vitals, Fast 3G, 4x slower CPU | LCP 228 ms, INP 40 ms, CLS 0 | LCP < 1800, INP < 100, CLS < 0.05 | 100 | reports/vitals.json |
| Event ingest throughput | not measured: run node scripts/bench-ingest.ts |  | — |  |
| Speed on a real phone (cold start, scroll smoothness) | not measured: needs a device; Maestro flows are written for the owner's phones |  | — |  |

## Accessibility

| Metric | Measured | Target | Score | Source |
|---|---|---|---|---|
| axe WCAG 2.2 AA scans (chromium, firefox, webkit) | 66 of 66 scans with no violation | all clean | 100 | reports/axe.jsonl |
| Keyboard-only flows | 1 passed, 0 failed | all pass | 100 | reports/playwright.json |
| Phone text at 200% size and dark mode | 3 passed, 0 failed | all pass | 100 | reports/jest.json |
| VoiceOver and TalkBack | not measured: needs a person with a real screen reader |  | — |  |

## Reliability

| Metric | Measured | Target | Score | Source |
|---|---|---|---|---|
| Check steps (matrix, OpenAPI, typecheck, lint, tests, build, audit) | 12 of 12 ok: matrix ok, crosswalk ok, quarantine ok, openapi ok, mutations-fresh ok, typecheck ok, lint ok, lint-mobile ok, test ok, test-mobile ok, build ok, audit ok | all ok | 100 | reports/check.json |
| Idempotency, outbox, offline replay, timeouts and retries | 93 passed, 0 failed | all pass | 100 | test reports |
| GitHub Actions run 47395455814 | 11 of 11 expected jobs green (completed, success) | all green, same commit | 100 | gh run view |

## Integration

| Metric | Measured | Target | Score | Source |
|---|---|---|---|---|
| Port contract tests (real and in-memory adapters) | 24 passed, 0 failed | all pass | 100 | reports/vitest.json |
| Browser engines passing | chromium, firefox, webkit | chromium, firefox, webkit | 100 | reports/playwright.json |
| Native projects from expo prebuild (permissions, share targets, SQLCipher) | 17 of 17 checks pass | all pass | 100 | reports/native.json |
| Native compile (Xcode and Gradle builds) | not measured: needs EAS or a macOS runner with Xcode; prebuild output is checked instead |  | — |  |
| Phone app against the real API (web build) | 13 passed, 0 failed | all pass | 100 | reports/playwright.json |
| Native flows on real phones (7 Maestro flows written) | not measured: they run on the owner's iPhone and Android phone | all pass | — |  |

## Code health

| Metric | Measured | Target | Score | Source |
|---|---|---|---|---|
| Typecheck (API, web, extension, phone) | pass | pass | 100 | reports/check.json |
| OpenAPI spec matches the routes | pass | pass | 100 | reports/check.json |
| Mastery matrix scores match its rows | pass | pass | 100 | reports/check.json |
| Lint errors and warnings | 0 errors, 0 warnings | 0 errors | 100 | reports/eslint*.json |
| TODO, FIXME, XXX left in code | 0 | 0 | 100 | source scan |
| How the app feels in the hand | not measured: judged by a person on a device |  | — |  |

## What this card covers: the wave's crosswalk rows

The score above measures the code in CI. A brief item is **proven** only when every matrix control its crosswalk row names is VERIFIED_100. 2 of 8 rows are proven. Recomputed from the matrix at commit `eebf6cb` on 2026-12-05 (`--refresh-crosswalk`); the measured sections above are unchanged.

| Ref | Brief item | Controls (matrix status) | Proven |
|---|---|---|---|
| S3.1 | Prototype as the visual foundation, tokens shared by both apps | D03-15 VERIFIED_100, D03-05 VERIFIED_100 | yes |
| S3.2 | Light and dark, contrast, reduced motion and transparency | D02-17 PARTIAL, D03-03 VERIFIED_100, D02-21 PARTIAL | no |
| S3.3 | Spring motion and haptics on meaningful moments | D02-04 PARTIAL, D02-05 NOT_STARTED, D02-06 PARTIAL | no |
| S3.4 | Inline validation, no dead-end sheets, designed screen states | D03-16 VERIFIED_100 | yes |
| P2.3b | Gestures and springs on the UI thread, 120 Hz | D02-04 PARTIAL, D02-05 NOT_STARTED | no |
| P2.3c | Haptics | D02-06 PARTIAL | no |
| P2.4 | Material 3, edge-to-edge, Predictive Back | D02-21 PARTIAL | no |
| P2.6b | Virtualized lists, text scaling, screen readers | D02-14 PARTIAL, D02-17 PARTIAL, D02-18 PARTIAL | no |

## Results not counted

- missing: reports/bench-ingest.json
