# Architecture decisions

| ADR | Decision | Status |
|---|---|---|
| [0001](0001-charter-audit-and-corrections.md) | Charter audit and corrections | Accepted |
| [0002](0002-architecture-and-wave-1-scope.md) | Architecture and Wave 1 scope | Accepted |
| [0003](0003-telemetry-and-commercial-data.md) | Telemetry and commercial data: purposes and hard limits | Accepted by the product owner |
| [0004](0004-mobile-app-and-shared-contracts.md) | Expo phone app, shared contracts, safety tools | Accepted |
| [0005](0005-sprint-1-store-blockers.md) | Sprint 1: jobs, recovery codes, terms, moderation, export, operations | Accepted |
| [0006](0006-owner-decisions-and-hexagonal-architecture.md) | Owner decisions (adults only, Topics dropped, `/v1`, 15 KB) and the hexagonal plan; two open conflicts | Accepted; conflicts open |
| [0007](0007-automatic-capture-sources.md) | What automatic capture each platform allows, and the build order | Proposed |
| [0008](0008-wave-2a-platform.md) | Wave 2A: ports and adapters, partitions, idempotency, outbox, flags, live threads | Accepted |
| [0009](0009-wave-2b-scorecard-webkit-phone.md) | Wave 2B: computed scorecard, catalog continuity gate, WebKit over TLS, phone offline store, outbox, share targets, step-up, notifications | Accepted |
| [0010](0010-wave-2b-review-fixes.md) | Wave 2B review fixes: one way a session ends (wipe, store ownership, session-bound push tokens), real store transactions, a scorecard that fails closed, every table classified | Accepted |
| [0011](0011-expired-sessions-keep-captures.md) | Expired sessions keep the person's captures for them (owner decision); two-stage session-end marker; complete-report, no-bypass, no-round-up scorecard; SSRF total deadline and real-socket tests | Accepted |
| [0012](0012-wave-2b-close-out.md) | Wave 2B close-out: the 23-hour rule starts only when the server may have applied a request; one waiting clock per person; postal PIN wordings never shelter a banking PIN; deleted accounts told apart from expiry; honest crosswalk claims | Accepted |
| [0014](0014-speed-budget-not-size-budget.md) | A speed budget, not a size budget: no fixed web JavaScript size; throttled Core Web Vitals (LCP < 1.8 s, INP < 100 ms, CLS < 0.05) are the limit; gzip size reported only. Supersedes ADR 0006 decision 4 | Accepted |
| [0013](0013-wave-2c-design-fidelity.md) | Wave 2C: the prototype as the measured reference for both apps, only real data, light and dark, spring motion and the ring pulse, glass only on the floating controls, every sheet closable, handles never rewritten, the guard split from the first load, browser-caught mutations | Accepted |
| [0015](0015-straight-through-and-flags-on.md) | Owner decisions: every wave built straight through (2C, 5A, 6, 3, 4, 5B), launch when the owner's accounts and counsel are ready; feature flags default on as kill switches, consent unchanged, proven by a flags-on-versus-off consent trace and mutations; 8 KB CSS and 5 KB extension budgets kept | Accepted |
| [0016](0016-browser-test-quarantine.md) | Browser-test quarantine (owner decision): only the part of a test that fails for an outside cause leaves that engine's blocking project, by tag; registry with bug link and 90-day expiry checked by npm run check; non-blocking CI job counts known crashes, fails on any other error, says when to remove it. First entry: Firefox 159 axe crash | Accepted |
| [0017](0017-monetization-and-paid-extras.md) | Monetization (owner decision): launch free; cosmetic paid extras later through store purchase; `FF_PAID_EXTRAS` is the one flag that ships off (exception to ADR 0015, tested); ten revenue engines and their models built behind kill switches with consent unchanged; rules that never bend | Accepted |
| [0018](0018-daily-loop-duo-trio.md) | The daily loop (owner decision): draft batches every 3 to 4 hours with one notification each, the 9 PM summary, a posting score that never punishes, collision, Duo (Taste Twin renamed) and Trio notifications; at most 5 a day, quiet hours, back-off; no limit on posts a day, shown as one stacked feed card per friend; Today and All cards wallets, every card deletable | Accepted |
| [0019](0019-cert-in-security-log.md) | CERT-In readiness (owner decision on retention): a separate security log kept in India, purges unchanged; IP and device fields crypto-shredded at 180 days, pseudonymous rows kept 1 year, both floors enforced by the database; clock sync, the 6-hour incident record; Point of Contact open until before India launch | Accepted |
| [0020](0020-habit-loop-and-age-assurance.md) | The habit loop (owner decision): seventeen small mechanics in existing surfaces (no new tab, at most one badge dot); lines that never bend (no endless feed, fake alerts, shaming, public ranks or random paid rewards); each behind a flag and A/B tested with a "worth it?" guardrail; Big Three motion, haptic and ML standards; age assurance becomes a launch blocker; a per-source data-use matrix for capture | Accepted |
| [0021](0021-card-styles.md) | Card styles (owner decision): Filled and Outline, 28 soft colours in five families, all free; a default in Settings and a per-card switch; WCAG contrast tested in both styles and themes | Accepted |

A test (`apps/api/test/architecture.test.ts`) fails when an ADR file is missing from this index.
