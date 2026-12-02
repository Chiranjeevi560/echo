# Echo 18-domain, 3-depth roadmap (24 weeks)

The product owner's schedule, saved 2026-12-02. Status lives in `docs/DOMAIN_MASTERY_MATRIX.md`, not here; the
matrix's last section maps these 18 domains to its 15. Where this plan and the matrix disagree on a fact
(for example the minors policy or the Topics API), the matrix's "Decisions" section says what is pending.

Approach: build Depth 1 across every domain first (weeks 1 to 4) so boundaries are fixed early, then Depth 2 to
launch on the App Store and Play Store (weeks 5 to 12), then Depth 3 (weeks 13 to 24), one focused slice a week,
each with green CI, benchmarks and mutation tests.

| Phase | Weeks | Goal | Deliverable |
|---|---|---|---|
| 1 Foundation | 1–4 | Depth 1 in all 18 domains | Monorepo with api, web, mobile, extension and shared; Wave 1 gaps closed; native Expo shell; CI green on three browsers and Postgres 17 |
| 2 Store launch | 5–12 | Depth 2 in core domains, then ship | Offline SQLite, share extensions, 120 Hz motion and haptics, taste graph and Twin, four-stage feed, moment ads, DPDP, IT Rules and DSA, SEO, GEO and ASO, public store release |
| 3 Hyperscale | 13–24 | Depth 3 everywhere | Multi-task ranking, CUPED and mSPRT, ad exchange and Culture Radar API, OLAP sketches, Indic languages, ten-phase security audit, chaos and load drills |

## Phase 1: foundation (weeks 1–4)

**Week 1: safety, auth and Wave 1 closure (#16, #5, #6, #18)**
- #16: block, mute and report through API, RLS and web; blocked people vanish from feeds, stacks, threads and Twin.
- #5: hashed single-use passkey recovery codes.
- #6: `FOR UPDATE SKIP LOCKED` retention worker for expired drafts, old telemetry and withdrawn-consent data.
- #18: WebKit in Playwright CI.

**Week 2: native shell and two clients (#2, #3, #4)**
- #3: `apps/mobile` on Expo CNG and the New Architecture for EAS development builds; `apps/web` stays separate and small.
- #2: shared OKLCH tokens (light, dark, OLED black), system fonts, 44 point targets.
- Screens: consent, 9 PM inbox, collision feed, Ghost Mode, preferences, block and report.

**Week 3: ingestion, realtime, deep links, i18n seams (#7, #11, #12, #17)**
- #7: one parser for share sheet, extension and telemetry.
- #11: LISTEN/NOTIFY to SSE for threads; push token tables.
- #12: `apple-app-site-association`, `assetlinks.json`, `/c/{cardId}`.
- #17: all UI strings in ICU message catalogues.

**Week 4: intelligence, ads, SEO and legal seams (#8, #9, #10, #13, #15)**
- #15: grievance tickets (24 h, 72 h, 15 days), DSA statements of reasons with legal hold, GPC override, adults-only gate.
- #13: `robots.txt`, `llms.txt`, `/trend/*` hubs, sitemaps.
- #8, #9, #10: firewall lint rules, `FF_ADS_*` flags, moment ad slot contracts, affiliate disclosure routing.

Gate: all 18 domains at Depth 1; CI green across API, Postgres RLS, web on three engines with axe, mobile and mutations.

## Phase 2: store launch (weeks 5–12)

| Week | Domains | Deliverables |
|---|---|---|
| 5 | #3 | Encrypted SQLite in WAL mode with an outbox and idempotency keys; Swift share extension and Kotlin `ACTION_SEND` via config plugins; Keychain and Keystore tokens with biometric step-up |
| 6 | #2, #12 | UI-thread swipe and haptics; FlashList; text scaling to 200 percent; VoiceOver and TalkBack audit; 9:16 share cards and deferred deep links |
| 7 | #8 | Bi-temporal taste graph, session Markov model, GraphSAGE, Dinic Sybil trust with a 1,000-bot test, Taste Twin |
| 8 | #6, #8, #9 | Online and offline feature store with AS OF JOIN proofs; four-stage feed; model registry; hashed experiment layers, SRM, CUPED, mSPRT |
| 9 | #10 | FTRL, PAVA (ECE under 0.015), delayed CVR, PID pacing, capped retargeting, look-alikes of at least 100, double-entry ledger, firewall mutation test |
| 10 | #14, #15, #16 | DNSSEC, CAA, SPF, DMARC, HSTS preload, audit chain check on `/ops`; MASVS hardening; take filters, moderation queue, appeals, RoPA endpoint |
| 11 | #4, #11, #13 | Edge caching, OpenGraph images, JSON-LD and GEO summaries, 9 PM push with quiet hours, full ASO pack, privacy labels and Data Safety form |
| 12 | #18 | SLSA provenance, SBOM, rollout rings; TestFlight and App Store review; Play internal, closed (12 testers, 14 days) and staged production |

## Phase 3: hyperscale depth (weeks 13–24)

| Week | Domains | Deliverables |
|---|---|---|
| 13 | #10 | Bidirectional ad exchange behind a flag: OpenRTB 2.6 and SDA, conversions API, ghost-ad holdout (Topics and Protected Audience only if still supported) |
| 14 | #6, #10 | OLAP rollups with HLL++, Count-Min and t-digest; co-occurrence lift; Holt-Winters with conformal intervals; differentially private Culture Radar API; `/owner` |
| 15 | #8, #9 | Position-bias and doubly robust evaluation; AutoTuner; drift monitors; X-learner uplift |
| 16 | #7 | Offline entity resolver with AI quota circuit breaker and regex fallback; image hashing; citation faithfulness checks |
| 17 | #17, #16 | Telugu, Hindi, Tamil and Kannada; RTL; multi-language safety classifiers; CSAM hooks before any media upload |
| 18 | #3, #2 | Cold start under 600 ms, memory and battery audits, jank telemetry, adaptive prefetch, visual regression |
| 19 | #4, #13 | Programmatic trend hubs, custom product pages, screenshot tests, review prompts at delight moments |
| 20 | #12, #11 | Viral cohort tracking, privacy-safe friend finder, referral caps, uplift-gated push |
| 21 | #5, #15 | Risk-based auth, key rotation, jurisdiction policy engine, SDK privacy manifest audit |
| 22 | #6, #18 | k6 load tests, query plan gates, restore drill, replica routing, OpenTelemetry |
| 23 | #14 | Security audit phases 1–6: topology, threat model, independent reviews, exploit checks, report |
| 24 | #14, #18 | Audit phases 7–10: patches, patch review, full validation, clean re-audit; final report |

## Weekly sprint prompt

Use at the start of each week, filling in the target:

> This week's sprint is Week [X] from `docs/ECHO_18_DOMAIN_ROADMAP.md`. Target domains: [...]. Depth: [1 to 2].
> Deliverables: [the week's bullets]. Rules: audit first and write or update an ADR (design, rejected alternatives,
> complexity, failure modes, rollback); stay inside the layer and firewall rules and the $0 free tier; prove each
> control with unit, Postgres RLS, mobile or web, fast-check, benchmark and deliberate mutation tests; keep all
> earlier domains green; commit in small steps, push, update the matrix, the work log and `PROJECT_REPORT.md`.
