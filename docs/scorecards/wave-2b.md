# Quality scorecard: wave-2b

Computed by `scripts/wave-score.ts` from results measured on this code; nothing here is typed in. Commit `07da551`, source fingerprint `c29e1d73f64d14df`, 2026-12-03 15:28 UTC. CI run: 47136139649.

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
| Backend, database, API and property tests (Vitest, Postgres 17) | 435 passed, 0 failed | all pass | 100 | reports/vitest.json |
| Phone unit and component tests (Jest) | 89 passed, 0 failed | all pass | 100 | reports/jest.json |
| Browser tests (Playwright) | 46 passed, 0 failed, 1 skipped | all pass | 100 | reports/playwright.json |

## Test strength

| Metric | Measured | Target | Score | Source |
|---|---|---|---|---|
| Mutation kill rate (deliberate breakages caught) | 242 of 242 (100%) in 8 shards | 100% | 100 | reports/mutation-*-of-8.json |
| Skipped tests without a stated reason | 1 skipped, 0 without a reason | 0 | 100 | test reports |
| Property-based tests (fast-check assertions) | 8 | informational | — | test files |

## Security

| Metric | Measured | Target | Score | Source |
|---|---|---|---|---|
| Known high or critical vulnerabilities (npm audit) | 0 (20 moderate, 0 low) | 0 high or critical | 100 | reports/audit.json |
| Architecture and commercial-firewall lint violations | 0 | 0 | 100 | reports/eslint*.json |
| Tests named for an attack (IDOR, forgery, injection, SSRF, replayed requests, races, escalation) | 78 passed, 0 failed | all pass | 100 | test reports |
| Person tables with row-level security forced | 25 of 25 | all | 100 | reports/continuity.json |

## Privacy

| Metric | Measured | Target | Score | Source |
|---|---|---|---|---|
| Person tables in the export (app.export_me) | 25 of 25 | all | 100 | reports/continuity.json |
| Person tables erased or unlinked on account deletion | 25 of 25 | all | 100 | reports/continuity.json |
| Person tables with a retention rule (age job or stated reason) | 25 of 25 | all | 100 | reports/continuity.json |
| Person tables named by the isolation and erasure suite (rls.test.ts) | 25 of 25 | all | 100 | reports/continuity.json |
| Tables that hold a person's key briefly (rate limits, sign-in ceremonies): unreadable by people, aged out, tested | 2 of 2 | all, and no table unclassified | 100 | reports/continuity.json |
| Tables kept after deletion by design (reason in continuity.test.ts) | audit_chain | informational | — | reports/continuity.json |
| Consent, Ghost Mode, Sec-GPC, block, mute, export and erasure tests | 85 passed, 0 failed | all pass | 100 | test reports |

## Performance

| Metric | Measured | Target | Score | Source |
|---|---|---|---|---|
| Hot query plans at scale (5000 users, 20000 cards, 40000 captures, 20000 messages, 40000 events) | 8 of 8 under 50 ms with no large sequential scan; slowest 3.43 ms | all under 50 ms | 100 | reports/plans.json |
| Web bundle, gzip | app.js 14.25 KB of 15, app.css 2.43 KB of 8, content.js 3.79 KB of 5 | within budget | 100 | reports/bundle.json |
| Core Web Vitals, Fast 3G, 4x slower CPU | LCP 360 ms, INP 40 ms, CLS 0 | LCP < 1800, INP < 100, CLS < 0.05 | 100 | reports/vitals.json |
| Event ingest throughput | not measured: run node scripts/bench-ingest.ts |  | — |  |
| Speed on a real phone (cold start, scroll smoothness) | not measured: needs a device; Maestro flows are written for the owner's phones |  | — |  |

## Accessibility

| Metric | Measured | Target | Score | Source |
|---|---|---|---|---|
| axe WCAG 2.2 AA scans (chromium, firefox, webkit) | 61 of 61 scans with no violation | all clean | 100 | reports/axe.jsonl |
| Keyboard-only flows | 1 passed, 0 failed | all pass | 100 | reports/playwright.json |
| Phone text at 200% size and dark mode | 3 passed, 0 failed | all pass | 100 | reports/jest.json |
| VoiceOver and TalkBack | not measured: needs a person with a real screen reader |  | — |  |

## Reliability

| Metric | Measured | Target | Score | Source |
|---|---|---|---|---|
| Check steps (matrix, OpenAPI, typecheck, lint, tests, build, audit) | 9 of 9 ok: matrix ok, openapi ok, typecheck ok, lint ok, lint-mobile ok, test ok, test-mobile ok, build ok, audit ok | all ok | 100 | reports/check.json |
| Idempotency, outbox, offline replay, timeouts and retries | 61 passed, 0 failed | all pass | 100 | test reports |
| GitHub Actions run 47136139649 | 11 of 11 expected jobs green (completed, success) | all green, same commit | 100 | gh run view |

## Integration

| Metric | Measured | Target | Score | Source |
|---|---|---|---|---|
| Port contract tests (real and in-memory adapters) | 24 passed, 0 failed | all pass | 100 | reports/vitest.json |
| Browser engines passing | chromium, firefox, webkit | chromium, firefox, webkit | 100 | reports/playwright.json |
| Native projects from expo prebuild (permissions, share targets, SQLCipher) | 16 of 16 checks pass | all pass | 100 | reports/native.json |
| Native compile (Xcode and Gradle builds) | not measured: needs EAS or a macOS runner with Xcode; prebuild output is checked instead |  | — |  |
| Phone app against the real API (web build) | 11 passed, 0 failed | all pass | 100 | reports/playwright.json |
| Native flows on real phones (7 Maestro flows written) | not measured: they run on the owner's iPhone and Android phone | all pass | — |  |

## Code health

| Metric | Measured | Target | Score | Source |
|---|---|---|---|---|
| Typecheck (API, web, extension, phone) | pass | pass | 100 | reports/check.json |
| OpenAPI spec matches the routes | pass | pass | 100 | reports/check.json |
| Mastery matrix scores match its rows | pass | pass | 100 | reports/check.json |
| Lint errors and warnings | 0 errors, 0 warnings | 0 errors | 100 | reports/eslint*.json |
| TODO, FIXME or XXX left in code | 0 | 0 | 100 | source scan |
| How the app feels in the hand | not measured: judged by a person on a device |  | — |  |

## Results not counted

- missing: reports/bench-ingest.json
