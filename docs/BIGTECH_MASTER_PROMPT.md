# Echo, from the first line of code to the person's hand

**The product owner's master brief: how Apple or Google would build Echo, end to end.**
Version 2, 2026-12-04. It replaces version 1 (2026-12-03) and holds everything in the owner's two original
prompts (the benchmark brief and the 10-phase build brief), plus what those prompts left out (marked *Added*).

Every session that works on Echo reads this file, after `CLAUDE.md` and before planning.

---

## Part 0. How to use this document

### 0.1 Read order for every new chat

1. `CLAUDE.md`: house rules, the six 95+ exit gates, the autonomy rule.
2. **This file**: what "done" means across the whole product life.
3. `docs/DOMAIN_MASTERY_MATRIX.md`: every control and its honest status. This is the scoreboard.
4. `docs/adr/` (start at `README.md`): decisions already made. Do not reopen them.
5. The newest entries of `docs/WORK_LOG.md`: where the last session stopped.
6. `docs/ECHO_MASTER_BLUEPRINT.txt`: the long-range product plan, for detail on any single feature.

### 0.2 Which source wins when two disagree

1. The product owner's newest words in chat.
2. Accepted ADRs in `docs/adr/` (a newer ADR wins over an older one).
3. `CLAUDE.md`.
4. This file.
5. `docs/ECHO_MASTER_BLUEPRINT.txt`.

### 0.3 Honesty rules (non-negotiable)

- Never count a design document as working code. A control is `VERIFIED_100` only when an automated test proves it
  and CI is green on that commit.
- Never type a score. Run `npm run matrix -- --write` (matrix) and the wave scorecard script.
- Never claim a check passed without running it. Record failures in the work log too.
- Mark unpublished Big Tech internals (crash ceilings, lab sizes, internal tools) as **unknown**. Do not guess.
- Keep three kinds of claim apart: (a) facts verified in this repository, (b) public standards and official
  platform documentation, (c) assumptions about scale or cost.
- Figures and dates that came from an outside AI report are marked *verify*. Check the official source before code
  or legal text depends on them (Part 11 lists them).
- Exclude standards that do not apply to Echo: HIPAA, PCI-DSS, FedRAMP.

### 0.4 What this file is not

It is not a promise that all of it ships before launch. Part 3 says which tier each item belongs to. Building
10M-user machinery before 1,000 people use the app would stall the product; Big Tech itself grew into it.

---

## Part 1. What Echo is

**Echo is a draft-first social network for real taste.** Echo notices what a person actually watches, hears and
reads, and each evening at 9 PM it offers a private **Draft Inbox** of moments worth sharing. Nothing is public
until the person chooses. Friends see at most one card per person per day, and when several friends love the same
thing within 72 hours their cards stack into a **Friend Collision**.

### 1.1 Locked product decisions

| Decision | Source |
|---|---|
| Adults only (18+) | Blueprint, ADR 0001 |
| Two layers: a clean draft-first public feed for friends, and full first-party telemetry inside Echo behind consent, `Sec-GPC: 1` and the 5-way commercial firewall | Blueprint, ADR 0003 |
| At most 1 published card per person per day; 72 h collisions; Ghost Mode; provenance labels (Verified vs Logged) | Blueprint |
| $0/month free-tier runtime: Postgres 17 primitives instead of paid Redis or Kafka, all behind ports so they can be swapped | Blueprint, ADR 0006 |
| `/v1/*` API; web shell held to a speed budget (throttled Core Web Vitals; ADR 0014 replaced the 15 KB size cap); `apps/mobile` separate from `apps/web` | Blueprint |
| Browser extension data never used for ads (Chrome Web Store Limited Use) | ADR 0003 |
| Topics API and Protected Audience dropped for good | ADR 0003 |
| Telemetry and ads limits in ADR 0003 stay unless the owner says otherwise | `CLAUDE.md` |
| Dev sign-in never enabled in production | ADR 0005 |

### 1.2 Owner decisions made so far (keep them)

- **Order is straight through (ADR 0015):** Wave 2C, then **Wave 5A**, **Wave 6**, **Wave 3**, **Wave 4** and
  **Wave 5B**. Since 2026-12-06 (ADR 0026 decision 8), every wave, ads and ML engines included, and every gap is
  finished before launch. Launch comes after Wave 5B, once the owner's accounts, domain, counsel and beta testers are
  ready. (This replaced ADR 0015's "launch whichever wave is being built", which had replaced the launch-first order.)
- **Feature flags default on (ADR 0015):** every flag is a kill switch a moderator can turn off. A flag never stands
  in for consent: Personalization, Ads and Partner still start off for every person (ADR 0003).
- **Workflow:** one builder chat and one reviewer chat per wave, in the same folder. The next builder fixes the
  reviewer's findings first. Scorecards are computed, never typed.
- **UI foundation:** `prototype/echo.html` is the look of Echo. Match it, with small upgrades. Show only real data.
- **Captures after a session expires** stay with that person and are sent only after the same person signs in
  again (ADR 0011), with a Discard button and automatic removal after 30 days, with a notice 2 days before.
- **iOS shares that arrive before they carry a user id:** known limit, left as is.
- **Public card pages** (`/c/:id`) exist only when the author opts in.
- **Health data** (Apple Health, Health Connect): deferred.
- **Automatic capture:** follow ADR 0007's per-platform table. Only platform-permitted routes.
- **Phone testing:** Expo Go during development; the Android EAS dev build is set up; iOS native builds wait for
  the Apple developer account (or Xcode) later.
- **Repository:** public until launch, then private.

---

## Part 2. Where Echo stands today (from the repository, 2026-12-04)

<!-- score:start -->Matrix score **36 / 100** over 338 controls (101 verified, 35 partial, 187 not started, 15 external), computed by `npm run matrix -- --write`<!-- score:end -->. It was 46 over 227 until the crosswalk (Part 13) added 19 controls for brief items
nothing tracked, 44 over 247 until ADR 0017 and the standards register added 41 more, 39 after the Wave 2C review
moved D03-15 back to partial, 37 once ADR 0018 (the daily loop and the wallets) added 7, 38 when Wave 5A slice 3 verified D03-15 again, and 35 once ADRs
0020 and 0021 (the habit loop, age assurance, card styles) and the world law map added 24, and 34 once ADR 0022 (capture sources) added 9 ADR 0023 (ads between drafts) 3, and still 34 once ADR 0024 (the model system) added 7; each drop from new controls is the
scoreboard becoming complete, not lost work. The domain table below is the pre-crosswalk snapshot. This is *coverage of the whole plan*, not quality. Quality per wave is the wave scorecard
(Wave 2B: 100 on CI run 47226794192 after the close-out, for what CI measures; see Part 13 for which rows that proves). Re-run the matrix for the current number; this table is a snapshot.

| Domain | Score | Domain | Score |
|---|---|---|---|
| D01 Product core and architecture | 100 | D09 Privacy and legal | 46 |
| D02 Native mobile | 38 | D10 Trust and safety | 56 |
| D03 Web, edge, extension | 74 | D11 CI/CD and supply chain | 68 |
| D04 Data platform | 92 | D12 Reliability and DR | 18 |
| D05 Telemetry and feature store | 69 | D13 Observability | 24 |
| D06 ML and ranking | 19 | D14 Discovery, SEO, GEO, ASO | 0 |
| D07 Ads and commerce | 16 | D15 Store release, FinOps, i18n | 3 |
| D08 Security and crypto | 65 | | |

### 2.1 The outside report is out of date

The outside AI report scored Echo 31/100 with 57 verified controls. Several "critical exposures" it listed have
since been built and proven in CI:

| Report said missing | Now |
|---|---|
| Hexagonal layers, raw SQL in `routes.ts` | Built; ESLint inward-dependency and firewall rules with negative tests (ADR 0006) |
| `statement_timeout` | Per-person 3 s, `echo_api` 15 s, JIT off (migration 0007) |
| Nonce CSP unverified | Nonce per HTML response, tested in Playwright |
| No SSRF guard | `safeFetch` guard verified (Wave 5A start) |
| English-only sensitive filter | Multi-language guard verified (Telugu, Hindi, Tamil, Kannada, Romanized) |
| Swift/Kotlin share extensions | Config plugins generate them; real-device proof still pending |
| Encrypted SQLite outbox | Built; runs in the app |

Still genuinely open: native binaries never run in CI or on a range of real devices; App Attest and Play
Integrity; KMS envelope encryption; Access Transparency for staff reads; audit chain anchored outside the
database; SLSA provenance; fuzzing; independent pen test; all of D14; most of D12, D13 and D15.

---

## Part 3. Engineering philosophy

### 3.1 100% is the wrong target

Google SRE sets a target such as 99.9% and treats the remaining 0.1% as an **error budget**. While budget is left,
ship features. When it is spent, stop and fix reliability. Echo adopts this from launch: every user-facing service
gets an SLO, and the release process reads the budget.

### 3.2 Four maturity tiers

| Tier | Meaning | Echo's target |
|---|---|---|
| 1 Prototype | Works on the builder's machine | Done |
| 2 Store-ready production | Passes store review, safe on the public internet, recovers from failure | **Launch target** |
| 3 Big Tech consumer craft | Feels like a first-party app: motion, haptics, accessibility, speed on cheap phones | Before launch (Wave 2C started it; the native device proof wave proves it; ADR 0026) |
| 4 Hyperscale (10M to 1B+) | Fleets, custom silicon, global consensus databases | Only when growth earns it |

### 3.3 The rule for "build now or later"

Build now if it protects people (safety, privacy, security), is required by a store or a law, or is cheap now and
expensive later (architecture seams, data model, IDs, consent records). Build later if it only pays off at scale.

---

## Part 4. The life of Echo, stage by stage ("1 to infinity")

The path Apple or Google would walk for one product. Each stage lists what Big Tech does, what Echo does, and the
gate to pass. Stages overlap; the phases in Part 5 are how Echo walks them.

### Stage 1. Discover (*Added*)

- **Big Tech:** user research (interviews, diary studies), competitive teardown, a short requirements document per
  feature, a privacy review and a "should we build this at all" decision.
- **Echo:** the blueprint is the requirements document. For each new feature write three lines in the ADR or work
  log: the problem, who it is for, and what we will *not* build. The owner is the user researcher until launch;
  testing with real people starts with the closed beta.
- **Gate:** the feature has a written purpose and a measurable success signal.

### Stage 2. Define (*Added*)

- **Big Tech:** design docs reviewed by peers; threat model; privacy impact assessment; data classification;
  success metrics with guardrails.
- **Echo:** for any new table, route or data flow, record in the ADR: data class (public, personal, sensitive),
  retention, who can read it, how it is exported and deleted, and the STRIDE threats with their counters.
- **Metrics:** one north-star metric (people who open the 9 PM Draft Inbox and publish or skip deliberately, per
  week) plus guardrails (blocks, reports, mutes, uninstalls, push opt-outs, crash-free rate).
- **Gate:** threat model and data handling written before code.

### Stage 3. Design (*Added in depth*)

- **Big Tech:** Human Interface Guidelines and Material 3, a design system with tokens, motion and haptic specs,
  accessibility review, content design (every word reviewed), prototypes tested with people.
- **Echo:**
  - `prototype/echo.html` is the visual foundation (owner decision). Tokens (OKLCH colour, type scale, spacing,
    radius, motion) live in one shared place and both apps read them.
  - Light and dark; text contrast at least 4.5:1; Reduce Motion, Reduce Transparency and Increase Contrast honoured.
  - Motion: springs (critically damped by default, a little bounce only after a flick), interruptible, starting
    from the current on-screen value; enter and exit along the same path.
  - Haptics only on meaningful moments (publish, collision join, discard, Ghost Mode, errors), fired on the same
    frame as the visual.
  - **Content design:** every error says what is wrong and how to fix it, next to the field, while the person
    types. Example: the handle rule "3 to 20 characters: lowercase letters, numbers and underscores" is shown
    before typing, and typing `Chiru_18` shows "Use lowercase letters: chiru_18". No dead ends: every sheet and
    modal has a visible close button and supports the system back gesture.
  - Every screen has designed states: loading (skeletons for lists), empty (what to do next), offline (what still
    works), error (with retry), permission denied (how to change it in Settings).
- **Gate:** screenshot comparison against the prototype; accessibility audit; every string in the catalogue.

### Stage 4. Architect

Phase 1 and Phase 4 below: hexagonal monolith, ports and adapters, Postgres 17 with forced row-level security,
outbox, idempotency, OpenAPI. Every decision goes into an ADR.

### Stage 5. Build

Phases 1 to 10 in Part 5. Small commits, each green in CI. No `TODO`, no mocked production logic.

### Stage 6. Verify

The test catalogue in Part 7. Every wave ends with the six exit gates of `CLAUDE.md` at 95 or better.

### Stage 7. Harden

Wave 6: OWASP ASVS 5.0 L2 and MASVS traceability, the multi-agent security audit, fuzzing of every parser, and an
independent pen test (external).

### Stage 8. Beta (*Added*)

- **Big Tech:** dogfood (employees), then wider internal groups, then external beta (TestFlight, Play testing
  tracks), then staged rollout.
- **Echo:**
  - Owner and friends on Expo Go, then EAS internal builds.
  - **TestFlight** internal (no review) then external (needs Beta App Review).
  - **Google Play closed test:** new personal developer accounts must run a closed test with at least 12 testers
    opted in for 14 continuous days before production access (*verify* the current rule in Play Console help).
  - In-app feedback (a Settings row, optionally shake to report) attaching app version, OS and a redacted log.
  - Crash and hang reporting through a `CrashReportingPort` (local fake now; a real service later; PII scrubbed).
- **Gate:** crash-free sessions at least 99.5% over the beta, no open High security finding, feedback triaged.

### Stage 9. Release

- Store packages (Phase 8): App Privacy labels, Play Data Safety form, `PrivacyInfo.xcprivacy`, screenshots,
  descriptions, a reviewer guide with a working demo account, AI disclosures, age rating, account deletion in the
  app and on the web.
- **Version policy (*Added*):** semantic versions; the API sends a minimum supported app version and the app shows
  a friendly "please update" screen below it; server-side kill switches (feature flags) can turn any feature off
  without a release; over-the-air JS updates (EAS Update) only for JS-only fixes, never to change what the store
  reviewed.
- Staged rollout: Apple phased release, Play staged percentages; the API uses the 4-ring rollout governor.
- Release notes written for people, not engineers.

### Stage 10. Operate (*Added*)

- On-call (the owner at first) with paging on SLO burn-rate alerts and a runbook for every alert.
- Incidents: one incident commander, a status note when people are affected, a blameless postmortem within
  5 days, action items tracked to done.
- Support: a help page, an in-app contact form, response targets, and the India grievance process.
- Moderation queue staffed, appeals answered, legal requests handled (Part 8).
- Backups: point-in-time recovery and a quarterly restore drill with measured recovery point and recovery time.

### Stage 11. Learn

- Product analytics from Echo's own events (no third-party analytics SDK), within consent.
- Experiments with orthogonal layers, SRM check, CUPED and always-valid mSPRT (Phase 5).
- Feedback, store reviews, support tickets and postmortems feed the next wave's plan.

### Stage 12. Scale

Part 10's roadmap. Ports make each swap (managed Postgres, Redis, a queue, CDN, vector store) a new adapter, not a
rewrite.

### Stage 13. Evolve and sunset (*Added*)

- API versions are deprecated with `Deprecation` and `Sunset` headers and kept for a stated window.
- Old app versions: raise the minimum version only after a notice period.
- Features are removed with data export first; people can always take their data with them (`export_me`).
- If Echo ever shuts down: notice, an export window, deletion, and a written record.

---

## Part 5. The ten build phases

Each phase lists what to build and the tests that prove it. "Echo today" notes what already exists so no one
rebuilds it.

### Phase 1. Core architecture, hexagonal boundaries, repository governance

**Echo today:** done and verified (D01 at 100).

Build:
1. Hexagonal modular monolith in `apps/api/src/`: `domain/` (pure rules, no I/O), `application/` (use cases and
   ports), `infrastructure/` (adapters plus in-memory or PGlite fakes passing the same contract tests), `modules/`
   bounded contexts (`identity`, `ingestion`, `anomaly`, `feed`, `taste-graph`, `safety`, `privacy`, `mlops`,
   `ads`, `culture-radar`, `release`).
2. Ports: `DatabasePort`, `AiInferencePort`, `ObjectStoragePort`, push, `OAuthProviderPort`, `AdExchangePort`,
   passkeys; *to add*: `AttestationPort`, `CrashReportingPort`, `EmailPort`, `KmsPort`.
3. ESLint fitness rules: inward-only dependencies; vendor SDKs only in adapters; the 5-way social and commercial
   firewall (`anomaly`, `feed`, `taste-graph`, `safety` never import `ads` or `culture-radar`, relative paths
   included).
4. API contracts: one request clock (`app.clock()`); `{ error, message }` envelopes; `Idempotency-Key` on every
   mutation; transactional outbox drained with `FOR UPDATE SKIP LOCKED`; OpenAPI 3.1 generated and drift-checked;
   RFC `Deprecation` and `Sunset` headers; typed feature flags (`FF_ADS_*`, `FF_TASTE_TWIN`, `FF_CULTURE_RADAR`
   on by default as kill switches, never standing in for consent, ADR 0015); ADR index.
5. *Added* repository governance: branch protection on `main` (CI required, no force push), CODEOWNERS for
   migrations and security code, automated dependency updates (Renovate or Dependabot), signed commits once the
   owner sets up keys.

Tests: negative lint tests for every forbidden import; port contract suite on real and fake adapters; `fast-check`
idempotency replay; outbox crash recovery with concurrent workers; OpenAPI drift gate; route sweep for the error
envelope; midnight clock-boundary test.

### Phase 2. Apple-grade and Google-grade native mobile (`apps/mobile`)

**Echo today:** Expo app with an encrypted SQLite outbox, session-bound push token, config plugins for the iOS
Share Extension and Android share receiver, `app.config.ts` and `eas.json`. Not yet: native builds checked in CI,
Liquid Glass, widgets, Live Activities, attestation, MetricKit, Baseline Profiles.

Build:
1. **Runtime:** Expo continuous native generation; React Native New Architecture (JSI, Fabric, TurboModules,
   Hermes); EAS `development`, `preview` and `production` profiles. Expo Go for daily testing until a feature needs
   native code.
2. **Android:** target the currently required API level (API 36 for Android 16, *verify* the Play deadline), R8
   shrinking in release builds, no restricted permissions (`QUERY_ALL_PACKAGES`, `ACCESS_BACKGROUND_LOCATION`; the
   notification listener only if ADR 0007 approves it, with its Play declaration), native libraries compatible
   with 16 KB memory pages (required by Play since Nov 1, 2025 for apps targeting Android 15 or later; checked 2026-12-06).
3. **Apple UI craft:** iOS 26 Liquid Glass only on the floating control layer (tab bar, toolbars, Ghost Mode
   control), never on content, through the `@expo/ui` SwiftUI bridge or a small native view; corner concentricity;
   automatic fallbacks for Reduce Transparency, Increase Contrast and Reduce Motion. Gestures and springs on the UI
   thread (Reanimated worklets plus Gesture Handler); 120 Hz on ProMotion for full-screen gestures, lower rates
   for idle UI. Optional Metal or Skia card finishes with low-power and reduced-motion fallbacks. Haptics with
   `expo-haptics` now, Core Haptics `.ahap` patterns later for publish, collision join, discard and Ghost Mode.
4. **Android UI craft:** Material 3 (and M3 Expressive where it fits) mapped onto Echo's tokens; edge-to-edge with
   correct insets for cutouts and gesture bars; Predictive Back on every stack, sheet and drawer.
5. **Offline engine:** SQLite in WAL mode, encrypted, key in Keychain or Keystore; drafts, feed, threads and an
   outbox; local writes under 16 ms; sync with exponential backoff and jitter; the conflict rule documented.
6. **OS surfaces:** iOS Share Extension (App Group) and Android `ACTION_SEND` receiver writing into the outbox,
   with the on-device sensitive blocklist in under 50 ms; FlashList for long lists; Dynamic Type up to 200%;
   correct VoiceOver and TalkBack order; WidgetKit widget; a Live Activity for the 9 PM drop countdown (`staleDate`,
   `relevanceScore`); App Intents for Shortcuts and Spotlight; APNs and FCM push with quiet hours; Universal Links
   and Android App Links. Android 16 Live Updates are for ongoing activities the person started, so a scheduled
   9 PM drop probably does not qualify (*verify* the policy before building).
7. **Device security:** tokens in Keychain or Keystore; biometric step-up (at most 300 s) for export, deletion and
   privacy changes; App Attest plus DeviceCheck through `AttestationPort` (the server checks the CBOR attestation,
   the counter and the app id, and feeds a risk score, never a hard lock-out, because keys do not survive reinstall
   or restore); Play Integrity standard requests bound to a SHA-256 `requestHash`, verdicts checked on the server.
8. **Performance telemetry:** MetricKit (launch, hangs, hitches, disk writes, diagnostics) on iOS; JankStats,
   Baseline Profiles and Macrobenchmark on Android. Targets: cold start under 1 s (ideally under 600 ms), slow or
   frozen frames under 1%, input latency under 50 ms; stay under Android Vitals' bad-behaviour thresholds
   (user-perceived crash rate 1.09%, ANR rate 0.47%).
9. **Store manifests:** `PrivacyInfo.xcprivacy` (collected data types, tracking domains, Required Reason APIs),
   kept in sync with the event catalogue; an AdAttributionKit / SKAdNetwork seam for later ads.
10. *Added* **App lifecycle:** minimum-version gate and update screen; crash reporting port; in-app feedback;
    session expiry per ADR 0011 (captures kept per person, Discard, 30-day removal with a notice 2 days before).
11. *Added* **Device test matrix:** the owner's Android phone and iPhone now; later a low-end Android (2 to 3 GB
    RAM), the oldest supported iPhone, a tablet, one right-to-left locale, one Indic locale, the largest text size.

Tests: `expo prebuild --clean` in CI checking the generated Swift and Kotlin, `PrivacyInfo.xcprivacy`, the target
SDK and the absence of restricted permissions; component tests at 200% text, right-to-left, dark mode and with
mocked biometrics; outbox write benchmark; 500-item list render; server-side attestation and integrity replay
tests; Maestro flows (sign-up, 9 PM draft swipe with undo, collision and block, offline replay); Macrobenchmark and
XCTest metric templates; MASVS checks.

### Phase 3. Web, edge and browser extension (`apps/web`, `apps/extension`)

**Echo today:** a small shell under a speed budget (ADR 0014), nonce CSP, offline service worker, PNG icons, keyboard-only and Core Web Vitals tests,
WebKit over TLS. Not yet: public `/c/:id` and `/trend/...` pages, OG images, Web Share Target.

Build: a shell that meets LCP < 1.8 s, INP < 100 ms and CLS < 0.05 on Fast 3G and a 4x slower CPU (ADR 0014; gzip size reported only); OKLCH tokens; system fonts; installable PWA with maskable icons and Web Share
Target; nonce CSP per response with no inline script; public server-rendered `/c/:id` (author opt-in) and
`/trend/:region/:slug` with edge caching (`stale-while-revalidate`); Manifest V3 extension reading playback titles
(YouTube, YouTube Music, Spotify, Netflix, Prime Video per ADR 0007) with the on-device sensitive blocklist,
isolated from ads in the API and the database.

Tests: Playwright on Chromium, Firefox and WebKit; axe-core with zero violations in light and dark; consent buttons
of equal size (at least 44 px) and contrast; keyboard-only journey; offline journey; throttled Core Web Vitals
(CPU 4x, Fast 3G: LCP under 1.8 s, INP under 100 ms, CLS under 0.05); bundle-size gate; CSP nonce test; extension
ad-isolation negative test.

### Phase 4. PostgreSQL 17 data platform

**Echo today:** nearly complete (D04 at 92): forced RLS with non-bypass roles, `SET LOCAL`, monthly partitions,
outbox, SKIP LOCKED workers, LISTEN/NOTIFY to SSE, statement timeouts, replica seam, pgvector HNSW with LSH
fallback, plan gate, expand-and-contract upgrade test, ingest benchmark (durable 38,315 events/s).

Build what remains: OLAP rollups with HyperLogLog++ (14-bit), Count-Min Sketch and t-digest in
`packages/shared/src/math/sketches.ts`; an `UNLOGGED` online feature table; *Added*: a backup and point-in-time
recovery runbook with a restore drill; data classification noted on every table; retention per table documented
and enforced.

Tests: fresh migration; N-1 upgrade with seeded rows; `EXPLAIN (ANALYZE, BUFFERS)` gate at 10,000+ rows; forced
races failing 5 of 5 without their lock; pooler transaction-mode test; timeout cancellation; vector recall at least
0.90; sketch error bounds; ingest benchmark with `fsync` on and off; *Added*: a restore drill script that restores a
backup into a throwaway cluster and checks row counts.

### Phase 5. Telemetry, feature store, taste graph, feed, experimentation (Wave 3)

Build: every client sender (`impression`, `dwell_ms`, `scroll_depth`, `replay`, `pause`, `save`, `share`, `mute`,
`search`, `profile_visit`, `session_id`), the cross-device graph with export; an on-device classifier seam (Core ML
on iOS) for sensitive categories before upload; a dual feature store (online under 5 ms p99, offline bitemporal
`AS OF` join, versioned schema, PSI and embedding drift monitors); pure math kernels in `packages/shared/src/math`:
O(1) EWMA plus CUSUM anomaly detector calibrated on 10,000 synthetic user-days, O(N) 72 h collision stacker with
`UNIQUE (user_id, publish_day)`, bitemporal taste graph, session Markov model, 2-layer GraphSAGE on typed arrays,
Dinic max-flow Sybil trust, log-Q debiased Taste Twin (mutual reveal, blocks excluded, 30-day cooldown), 4-stage
feed (candidates under 15 ms, pre-rank under 8 ms, multi-task ranking under 20 ms, MMR/DPP diversity plus LinUCB
or Thompson sampling under 5 ms); position-bias model and clipped doubly robust off-policy evaluation; immutable
model registry; walk-forward tuning; MurmurHash3 orthogonal experiment layers, SRM chi-squared halt (p < 0.001),
CUPED, always-valid mSPRT, X-learner uplift for push.

*Added:* a model card per model (purpose, data, known limits, fairness checks across languages and regions); "Why
am I seeing this?" explanations; a kill switch per model; training-serving skew checks.

Tests: `fast-check` proof that no feature is newer than its label; 1,000-bot Sybil attack; 100,000-node GraphSAGE
benchmark; online lookup benchmark; 1,000-trial A/A peeking simulation with false positives at most 0.05;
mutations on every rule.

### Phase 6. Monetization, ads and Culture Radar (Wave 4; flags on by default as kill switches, each person's ads consent decides, ADR 0015)

Build: FTRL-Proximal CTR/CVR; PAVA isotonic calibration (ECE under 0.015); delayed-feedback CVR; PID budget pacing;
GSP or VCG auction with reserve prices; at most one Sponsored card per page; frequency caps (3 a day, 7 a week,
purged at once on consent withdrawal); look-alike audiences only for groups of 100+ consenting people; 10%
ghost-ad holdout for true incrementality; OpenRTB 2.6 outbound with truncated IPs and a 60 ms bulkhead; signed
server-to-server conversions with dedupe and fraud checks; affiliate links with `rel="sponsored noopener
noreferrer"` and disclosures (FTC, ASCI); a double-entry money ledger that always sums to zero; Culture Radar B2B
API with k at least 25, discrete (not floating-point) DP noise, and a daily privacy budget ledger.

*Added:* advertiser verification and an ad review queue before any ad runs; an ads policy page; "Why this ad?" and
"Hide ad" controls; never ads based on sensitive categories.

Tests: firewall proof (ad bids from 0 to 1,000,000 change organic results by exactly 0); ECE test; budget
conservation under concurrent clicks; ledger zero-sum; look-alike rejection below 100; DP averaging attack.

### Phase 7. Security, legal compliance, trust and safety, languages (Waves 5A and 6)

Build:
1. **Perimeter:** DNSSEC, CAA, SPF `-all`, DMARC `p=reject`, HTTPS/SVCB records, HSTS preload, COOP, CORP,
   `Permissions-Policy`, and the `/.well-known/` files (`security.txt`, `gpc.json`, Apple app site association,
   `assetlinks.json`), `robots.txt`, `llms.txt`. The DNS zone lives as a file in `infra/dns/` until a domain exists.
2. **Auth:** OAuth 2.1 with PKCE; Sign in with Apple and Google (Apple's Guideline 4.8 requires an equivalent
   privacy-focused login option when third-party logins are offered); passkeys; single-use hashed recovery codes;
   step-up within 300 s; SSRF guard; shared-title hijack defence; serialized SHA-256 audit chain.
3. *Added* **Account integrity:** reserved handles (brands, staff, offensive words), lookalike-handle check
   (Unicode confusables), rate-limited sign-up, disposable-email signals, impersonation reports.
4. **Insider controls:** every staff read of a person's data in `/ops` or `/owner` writes an Access Transparency
   record the person can see; two-person approval for the most sensitive actions; the audit chain anchored daily
   outside the database (a signed hash published to a write-once store).
5. **Keys:** envelope encryption through `KmsPort` (AES-256-GCM data keys wrapped by a managed key) and a key
   rotation runbook; local fake now.
6. **Privacy law engineering:** consent modal with equal buttons; consent ledger with notice versions; `Sec-GPC: 1`
   honoured; `export_me()` covers every table; `delete_me()` cascades, plus a public delete-account page; 18+ age
   gate. India DPDP: itemized notice; withdrawal as easy as consent; breach workflow (report to the Data Protection
   Board within 72 h; CERT-In expects cyber incidents within 6 h); security logs kept 1 year; inactivity erasure
   with a 48 h advance notice (counsel sets the period, so it is a setting, not a constant); a Consent Manager
   seam. India IT Rules 2021: grievance tickets (acknowledge within 24 h, intimate-image removal within 24 h,
   resolve within 15 days, keep records 180 days after takedown). EU DSA: statement of reasons, legal hold,
   appeals. US DMCA: notice and counter-notice. Records of processing and DPIA generated from the code.
7. **Trust and safety:** block, mute and report honoured everywhere (feed, collisions, threads, push, Taste Twin);
   multi-language toxicity, PII and sensitive filter; perceptual-hash dedupe; adapters ready for PhotoDNA, StopNCII
   and NCMEC reporting. **No user image or video uploads until those are onboarded.**
8. **Languages:** ICU message catalogues (`en`, `te`, `hi`, `ta`, `kn`, and `ar` for right-to-left); a lint ban on
   literal UI strings; pseudo-locales in CI (`en-XA` long text, `en-XB` mirrored) to catch clipping; Indic shaping
   checked so vowel signs are not cut off; bidi isolation of user text and a block on bidi-override characters
   (Trojan Source); dates, numbers and plurals formatted per locale; time zones and daylight saving tested.

Tests: cross-tenant RLS suite; export completeness; SSRF, XSS, CSRF, replay and IDOR exploits; Access Transparency
logging; breach and inactivity notice tests; multi-language filter; right-to-left and Indic layout tests in
Playwright; confusable-handle tests.

### Phase 8. Discovery, share cards, store release (Wave 5A)

Build: canonical public pages with Schema.org JSON-LD, sitemaps, `noindex` on private routes; GEO (`llms.txt`,
`robots.txt` allowing named AI search bots only on public pages, dated k-anonymous summaries); dynamic OG images,
9:16 and 1:1 share cards; deferred deep links; review prompts only at delightful moments (`SKStoreReviewController`,
Play In-App Review); push only when the uplift model says it helps; referral abuse caps.

Store pack (generated and checked against the event catalogue): `docs/store/APP_STORE_PRIVACY_LABELS.json`,
`GOOGLE_PLAY_DATA_SAFETY.json`, `ASO_METADATA.md` (30-character name and subtitle, 100-character iOS keywords, Play
descriptions, screenshot and preview specs), `REVIEWER_GUIDE.md` (demo account; Guideline 1.2 user-content
controls, 4.8 login, 5.1.1(v) account deletion), `AI_DISCLOSURES.md`, the Play closed-test runbook, and
`docs/FINOPS_COST_AND_CAPACITY.md` (cost per million requests, 1k to 10M people). *Added:* privacy policy, terms of
service and community guidelines drafted in plain language for counsel to review; age-rating answers;
Accessibility Nutrition Labels answers (*verify* Apple's current requirement); custom product pages later.

Tests: JSON-LD and sitemap validators; `robots.txt` and `llms.txt` routes; OG image render; store files in sync
with the telemetry enums.

### Phase 9. SRE, observability, supply chain, rollouts (Waves 5A and 5B)

Build: `/healthz`, `/readyz`, graceful SIGTERM; OpenTelemetry traces; PII-redacted JSON logs with `x-request-id`;
RED metrics per route; an `/ops` console and an `/owner` dashboard (DAU/WAU/MAU by HyperLogLog, retention cohorts,
experiment results, drift, SLO burn); SLOs (99.9% availability, feed p95 under 150 ms, capture p95 under 50 ms);
timeouts, backoff with jitter, circuit breakers, load shedding (`503` with `Retry-After`); fallbacks when a free-tier
cap is hit; 4-ring rollout (1%, 5%, 25%, 100%) with statistical canary comparison and automatic rollback; SLSA
provenance, a kept CycloneDX SBOM, a full-history secret scan, a licence allowlist; a k6 load test at 10x; chaos
tests for database faults; runbooks (restore, key rotation, traffic surge, breach, urgent takedown).

*Added:* on-call rota and paging; a status page; a postmortem template; continuous fuzzing of parsers (share
payloads, URLs, JSON events) in CI.

Tests: SIGTERM drain; slow-dependency timeout; database-outage degradation; canary rollback simulation; log
redaction; secret, licence and audit gates; fuzz targets run for a fixed time on each CI run.

### Phase 10. OWASP traceability, mutation gate, security audit (Wave 6)

1. `docs/security/OWASP_ASVS_5_L2_MAP.md` and `OWASP_MASVS_L1_MAP.md`: every requirement points to a test or a
   written exception.
2. Six `fast-check` charter invariants: privacy non-leakage; 1 card a day and collision conservation; firewall
   delta exactly 0; no future leakage in features; k-anonymity and DP non-leakage; ad budget conservation and an
   experiment false-positive rate of at most 0.05.
3. Mutation testing at a 100% kill rate on every critical rule.
4. Multi-agent security audit (`docs/security/SECURITY_AUDIT_REPORT.md`): map the system, threat-model it, audit
   each area (auth, RLS, backend, web/CSP, mobile, crypto, privacy/DP, ads, supply chain, performance), prove
   exploits, patch minimally, review patches independently, run full CI, re-audit to 0 Critical and 0 High.
5. Finish: `npm run matrix -- --write`, `docs/WORK_LOG.md`, `PROJECT_REPORT.md`, and the owner's checklist of
   `EXTERNAL_BLOCKED` items.

---

## Part 6. Cross-cutting reference

### 6.1 The eight security layers: now, later, never

| Layer | Big Tech | Echo now | Echo later | Not possible for Echo |
|---|---|---|---|---|
| 1 Silicon roots of trust | Secure Enclave, Titan M2, StrongBox, verified boot | Uses them through Keychain and Keystore | Hardware-backed keys required for step-up | Owning the silicon |
| 2 Memory safety | PAC, MIE/MTE, Rust in Android, hardened allocators | TypeScript, Swift and Kotlin only; no custom C | Fuzz any native module | OS-level mitigations belong to Apple and Google |
| 3 App and device attestation | App Attest, DeviceCheck, Play Integrity | Port and server checks (Phase 2) | Risk scoring tied to abuse signals | Attestation on unsupported devices (needs a fallback) |
| 4 Zero-trust staff access | BeyondCorp, ALTS | Passkey sign-in for `/ops`, Access Transparency | Device posture checks for staff | A company-wide proxy fleet (not needed) |
| 5 Keys and confidential compute | Cloud KMS/HSM, Tink, Private Cloud Compute, ML-KEM/ML-DSA | `KmsPort` with a local fake | Managed KMS; post-quantum TLS when the host offers it | Building PCC-style hardware |
| 6 Differential privacy | Discrete noise, Renyi accounting, budget ledgers | Not used yet | Discrete Laplace or Gaussian, never naive floating point (Mironov 2012) | - |
| 7 Supply chain | SLSA L3, Binary Authorization, transparency logs, OSS-Fuzz | Pinned actions, `npm ci --ignore-scripts`, SBOM generated | SLSA L2/L3 provenance, Sigstore signing, fuzzing | Borg-level binary authorization (not needed) |
| 8 Security operations | Project Zero, red teams, large bounties, multi-party approval | Self-audit, `security.txt` | Independent pen test; a disclosure or small bounty programme | Multi-million-dollar bounties |

### 6.2 Client physics checklist (Tier 3)

- Batch network work: the cellular radio stays powered for seconds after each request, so group uploads, prefer
  background tasks (`BGTaskScheduler`, WorkManager), and mark non-urgent iOS transfers discretionary.
- Watch memory: iOS kills apps that exceed their memory limit without a normal crash report (read
  `MXDiagnosticPayload`); Android reports exits in `ApplicationExitInfo`. Downsample images; virtualize lists.
- Respect thermal state and Low Power Mode: lower frame rates and skip effects.
- Write little to flash: batch SQLite writes, use WAL, avoid rewriting large files.
- Keep the download small (app bundles, R8, asset slicing); Apple asks before large cellular downloads (*verify*
  the current size limit).

### 6.3 First-party versus third-party limits (why capture has friction)

Apple's `MediaRemote` and Google's `MEDIA_CONTENT_CONTROL` let the OS makers read what plays on the device; third
parties may not (App Store Guideline 2.5.1 forbids private APIs; the Android permission is signature-level).
Echo therefore uses only permitted routes: share extensions, the browser extension, official account APIs
(MusicKit, Spotify, YouTube where allowed), history imports, and on Android the routes ADR 0007 lists with their
Play declarations. Each source shows people exactly what it collects.

### 6.4 Global compliance calendar (*verify every date with counsel*)

| Where | Rule | Dates given in the outside report | What it means for Echo |
|---|---|---|---|
| India | DPDP Act 2023 and Rules 2025 | Board from Nov 2025; Consent Managers Nov 2026; full duties May 2027 | Notice, consent, withdrawal, breach reports, log retention, inactivity erasure |
| India | IT Rules 2021 | In force | Grievance officer, takedown timelines, record keeping; extra officers at 5M Indian users |
| EU | DSA and GDPR | In force; Apple trader status Feb 2025; Google Play trader status Feb 2027 | Statement of reasons, transparency database, trader details if monetized in the EU |
| US | DMCA 512(c) | Agent registration renews every 3 years | Register an agent, notice and counter-notice, repeat-infringer policy |
| US | 18 U.S.C. 2258A (REPORT Act) | In force | Report CSAM to NCMEC and preserve evidence 1 year, the moment uploads exist |
| US | COPPA 2025 rule | April 2026 | Echo is 18+, but the age gate and deletion must be real |
| Apple | Required SDK, age ratings, privacy manifests | Yearly | Build with the required Xcode and SDK; keep manifests correct |
| Google Play | Target API level, 16 KB pages, closed test | Yearly | Keep the target SDK current; test on 16 KB devices |

### 6.5 Accessibility (*Added in depth*)

WCAG 2.2 AA on the web; VoiceOver, Voice Control, TalkBack and Switch Access walked through by a person before each
release; Dynamic Type at the largest size without clipping; touch targets at least 44 pt (iOS) and 48 dp (Android);
captions and alternative text for any media; no meaning carried by colour alone; reduced motion respected;
accessibility labels translated in every language.

---

## Part 7. Test catalogue (what "tested" means)

| Kind | What it proves | Tool in Echo | Required from |
|---|---|---|---|
| Unit | One function is right | Vitest | Every phase |
| Property | A rule holds for all inputs | fast-check | Every invariant |
| Contract | Real and fake adapters behave alike | Shared port suites | Phase 1 on |
| Integration | API plus real Postgres 17 | Vitest with a throwaway cluster | Every route |
| Security negative | Attacks fail (IDOR, escalation, SSRF, XSS, SQL injection, replay) | Vitest, Playwright | Every new route or table |
| Concurrency | Locks hold (each race fails 5 of 5 without its lock) | Forced-interleaving tests | Every lock |
| Upgrade | A migration keeps data (N-1 to N) | `db/test/upgrade.test.ts` | Every migration |
| Query plan | No large sequential scan; page and time budgets | `db/test/plans.test.ts` | Every hot query |
| Mutation | Tests catch deliberate bugs (100% kill) | `db/test/mutate.ts` | Every critical rule |
| End to end (web) | Real journeys in 3 engines | Playwright | Phase 3 on |
| End to end (mobile) | Real journeys on devices | Jest now, Maestro on native builds | Phase 2 on |
| Visual regression | Screens match the prototype | Playwright and device screenshots | Wave 2C on |
| Accessibility | Zero automated violations, plus a manual pass | axe-core, screen readers | Every UI change |
| Performance | Budgets hold | Core Web Vitals, bundle gate, Macrobenchmark, MetricKit, bench scripts | Every phase |
| Load | 10x expected traffic | k6 | Before launch |
| Chaos | Degrades gracefully | Fault-injection suite | Before launch |
| Fuzz | Parsers survive random input | Fuzz targets in CI | Wave 6 |
| Localization | No clipping, correct direction | Pseudo-locales, right-to-left and Indic tests | Phase 7 |
| Store parity | Labels match real data use | Store file checks | Phase 8 |
| Restore | Backups actually restore | Restore drill | Before launch, then quarterly |

---

## Part 8. Outside software: what code cannot do

These need the owner, a company, a lawyer, an auditor or real people. Keep them in the matrix as `EXTERNAL_BLOCKED`
with the exact owner action. Build the code side behind ports now (autonomy rule).

| Item | Who | When |
|---|---|---|
| Company registration, D-U-N-S number, business address (for store trader status) | Owner | Before store submission |
| Apple Developer Program and Google Play Console accounts | Owner | Before beta |
| Domain, DNS, hosting accounts, email sending | Owner | Before beta |
| Privacy policy, terms, community guidelines reviewed; DPDP inactivity period confirmed | Lawyer | Before launch |
| Grievance officer named and published (India) | Owner | Before launch in India |
| DMCA agent registration | Owner | Before launch in the US |
| PhotoDNA, NCMEC and StopNCII onboarding | Owner with providers | Before any image upload |
| Human moderators and their wellbeing support | Owner | Grows with users |
| Law-enforcement request process | Owner with counsel | Before launch |
| Independent penetration test | Security firm | Before or right after launch |
| Real-device testing on a range of phones | Owner and testers | Every release |
| Accessibility testing with people who use assistive tech | Testers | Before launch |
| ISO 27001, then SOC 2 Type II | Auditors | Only when selling Culture Radar to businesses |
| Bug bounty | Owner | After launch |
| Trademark search and filing for the name "Echo" (first: it decides the store name and domain) | Owner with counsel | Before any public name |
| Company type, D-U-N-S, CERT-In point of contact | Owner with counsel | Before store submission |
| TRAI DLT registration, only if Echo sends SMS | Owner | Before the first SMS |
| Session-signal and monetization questions (`docs/legal/SESSION_SIGNALS.md` §6, `docs/MONETIZATION_ENGINE.md` §15) | Counsel | Before Wave 3 serves signals |
| The 19 questions of the world law map (`docs/legal/GLOBAL_LAW_MAP.md`), first: now-playing capture under Apple 5.1.2(iv) and Spotify's terms (Q17), whether an 18+ app with working age assurance is outside the minors' codes (Q7), age-verification methods without storing ID (Q5), ECHO and DUO trademarks (Q18); plus ADR 0019's security-log points and ADR 0020's streaks under the EU KIDS Act | Counsel | Before capture ships beyond the local fake; the rest before 13 May 2027 |

---

## Part 9. The four-bucket gap summary

| Bucket | Meaning | Examples |
|---|---|---|
| A Already matched | Echo's design equals Big Tech practice at app level | Forced RLS with per-request roles, passkeys, step-up, outbox, idempotency, plan gates, mutation testing, hexagonal boundaries |
| B Build now (software) | Needed for a safe, store-ready launch | Native builds in CI, attestation ports, Access Transparency, KMS port, anchored audit chain, SEO and store pack, observability, SLOs, runbooks, backups, languages, version gate, crash reporting |
| C Wait for scale | Wrong to build before about 10M daily users | Global consensus databases, cluster schedulers, fleet profilers, custom accelerators, own CDN, fleet-scale canary analysis, multi-region active-active |
| D Not software | Needs people or institutions | Part 8 |

---

## Part 10. Roadmap by size

| When | Software | Infrastructure | Operations, legal, people |
|---|---|---|---|
| Done (Wave 2C) | Design fidelity to the prototype; clear validation errors; designed screen states | - | - |
| Now (Wave 5A) | Legal workflows, opt-in public cards, SEO, store pack, observability, version gate, crash port | Domain and hosting when the owner is ready | Legal drafts for counsel |
| Before launch (Waves 6, 3, 4, 5B) | OWASP maps, audit, fuzzing, attestation, Access Transparency, restore drill | Managed Postgres with PITR, CDN | Pen test, counsel review, store accounts, beta with 12+ testers |
| 100k people | Wave 3 ranking and experiments (built before launch) tuned on real traffic; anchored audit chain; KMS live | Read replica; Redis adapter if needed | On-call rota, part-time moderators, support inbox; ISO 27001 (ADR 0026) |
| 1M people | Wave 4 ads (built before launch; flags on by default, each person's ads consent decides) at scale; DP Culture Radar | Partitioning review, queue adapter, multiple zones | Moderation team, transparency reports; India officers at 5M |
| 10M people | Statistical canaries, continuous profiling | Multi-region, dedicated vector store | SOC 2 only if selling to US enterprises (ADR 0026); paid bug bounty |
| 100M people | Custom infrastructure where it pays | Fleet-level systems | Large trust and safety and legal teams |

---

## Part 11. Outside-report claims to verify before use

These came from another AI. Some are likely right; none are checked. Do not put them into code or legal text until
checked against the official source:

- Apple: "Secure Exclaves (Nov 2026)"; Memory Integrity Enforcement dates; a macOS 27.2.1 App Attest regression;
  Apple Security Bounty amounts; an IEEE S&P 2026 audit of `DifferentialPrivacy.framework` and its figures; the
  Accessibility Nutrition Labels requirement date; the Xcode 26 / iOS 26 SDK deadline (April 28, 2026).
- Google: 2025 VRP payout totals; Android memory-safety percentages; an Android 17 memory limiter; Play deadlines
  (API 36 by Aug 31, 2026; memory vitals by Feb 1, 2027). Checked 2026-12-06 and corrected: 16 KB page support is not a 2027 deadline; Play has required it since Nov 1, 2025 for new apps and updates targeting Android 15 or later; the Play trader-status date.
- Law: DPDP dates and penalty amounts; the 1-year versus 3-year inactivity period (counsel decides); REPORT Act
  penalty amounts; the COPPA 2025 compliance date; DSA dates.
- Cost: SOC 2 and ISO 27001 prices and durations; Echo's own cost projections per user count.

---

## Part 12. How each chat starts (templates)

**Current templates and the fixed process live in `docs/WORKFLOW.md`** (one frozen prompt per wave, STATUS lines,
backlog for new ideas, the three-round hunt rule). The two below are the older short forms; where they differ,
`docs/WORKFLOW.md` wins.

**Builder:**

> Continue Echo in /Users/Chiranjeevi/echo. Read CLAUDE.md, docs/BIGTECH_MASTER_PROMPT.md,
> docs/DOMAIN_MASTERY_MATRIX.md, docs/adr/README.md and the newest docs/WORK_LOG.md entries. Fix every open finding
> from the last review first. Then build Wave <N>: <scope>. For every item, add or update its matrix control with
> honest status and evidence. Pass all six exit gates at 95 or better, push only when CI is green, recompute the
> matrix and the wave scorecard, log the work, and end with the list of changed files for the reviewer.

**Reviewer:**

> Review Echo in /Users/Chiranjeevi/echo: everything after commit <sha>. Read CLAUDE.md and
> docs/BIGTECH_MASTER_PROMPT.md first. Do not edit code. Check the diff from four angles (security, concurrency and
> database, performance, cross-phase continuity), check every claimed proof by running it, and check the matrix and
> scorecard against CI. Report findings by severity with file and line, and say which exit gates fail.

---

## Part 13. How every wave connects to this brief (continuity)

This brief was written down on 2026-12-03/04, after Waves 1 to 2B were built. Those waves were built from the same
sources it collects (the blueprint, the matrix, `CLAUDE.md` and the owner's charter pasted in chat), so their work
is part of these phases, not separate from them:

| Wave | Brief phases it served | State |
|---|---|---|
| Wave 1, Sprint 1, Wave 1.5 | Phase 1 (foundation), Phase 3 (web shell), Phase 4 (RLS, drafts), Phase 7 (auth, consent, deletion) | Done, verified |
| Wave 2A | Phase 1 (hexagonal, ports, outbox, idempotency, OpenAPI), Phase 4 (partitions, timeouts, replica, pgvector, plan and upgrade gates) | Done, verified |
| Wave 2B and its fixes | Phase 2 (Expo app, encrypted outbox, share plugins, push), Phase 3 (WebKit, CWV), Phase 9/10 (computed scorecard, mutation sharding) | Web rows proven in CI (P3.T1, P3.T2). Phone rows built and unit-tested, not proven: PARTIAL until native compile and on-device runs (D02-01, D02-02, D02-08, D02-09, D02-12, D02-13, D02-15). The scorecard's 100 covers what CI measures, not the phone on a device |
| Wave 2C | Part 4 Stage 3 (design), Phase 2 items 3 and 4 (UI craft) | Closed on CI run 47395455814 (card 100 / 100); review findings closed 2026-12-05 (`docs/reviews/wave-2c.md`). Proven: S3.4 (D03-16). S3.1 is not: D03-15 is PARTIAL (the draft card, tab bar and header are compared; every other screen and sheet is Wave 5A, review finding 1). Phone motion, haptics, Material 3 and screen-reader rows (S3.2, S3.3, P2.3b, P2.3c, P2.4, P2.6b) stay PARTIAL until native compile and on-device runs |
| Wave 5A | Phases 7, 8, 9 (launch-critical parts) | Started (SSRF and language guards) |
| Wave 6 | Phase 10, Phase 7 hardening, Stage 7 | Before launch |
| Waves 3, 4, 5B | Phases 5, 6, rest of 9 | Before launch (ADR 0026 decision 8) |

The one gap: brief items that never got a matrix control were never tracked, so no wave could be held to them.
Closing that gap is a fixed step:

1. **Crosswalk (written 2026-12-04):** `docs/BRIEF_CROSSWALK.md` lists every item of Part 4 and Part 5 with its matrix control
   id, or an ADR that defers or excludes it. Items with neither get a new control. Done items from Waves 1 to 2B
   are marked with their control and evidence; anything the brief asks for that those waves missed becomes an
   open control in the wave that owns that phase.
2. **Every builder** picks its scope from the crosswalk, not from memory, and updates the crosswalk row and the
   matrix control in the same commit as the proof.
3. **Every reviewer** checks the wave against its crosswalk rows: anything claimed but unproven, or in scope but
   missing, is a finding.
4. `npm run check` runs `scripts/crosswalk-check.ts`: it fails if a row names no control and no ADR, names one
   that does not exist, or if a stage of Part 4 or a numbered build item of Part 5 has no row. Status lives only in
   the matrix, so the two cannot disagree.
5. **This table says "proven" only where a CI test proves every control of the row** (final review of Wave 2B,
   finding 4). Each wave's published scorecard lists its crosswalk rows with that status, computed from the matrix.

---

## Part 14. Standards coverage: nothing depends on someone happening to know

Owner rule (2026-12-04): coverage must not depend on what the owner, or any chat, happens to have seen. Apple and
Google work from published standards, line by line, plus independent attackers who find what no list contains.
Echo does the same. The closed register is `docs/standards/BIG_THREE_PARITY.md`: every source, its tier and the wave that maps it. Each
Tier 1 source gets a file in `docs/standards/` that lists **every requirement**, imported from the publisher (never
typed), each mapped to a test, a matrix control or a written exception. From Wave 5A, `npm run check` fails on an
unmapped row or a row count that differs from the publisher's (D11-23, D11-24). New standards found later go to
`docs/standards/REGISTER_GAPS.md` and are scheduled at a wave boundary, never mid-wave.

| Area | Standards mapped line by line | Starts | Done by |
|---|---|---|---|
| Web and API security | OWASP ASVS 5.0 level 2 (all requirements); OWASP Top 10; OWASP API Security Top 10 (2023); CWE Top 25 | 5A | 6 |
| Phone app security | OWASP MASVS v2 with its MASTG tests; OWASP Mobile Top 10 (2024) | 5A | 6 |
| Common web attacks as permanent tests | "Seven doors": exposed `.env` and `.git` paths, secrets in client bundles, client-only auth, id swapping (IDOR), missing RLS, unlocked admin routes, plain HTTP; plus an automated OWASP ZAP baseline scan in CI | 5A | 5A |
| Secrets and supply chain | Full-history secret scan; SLSA build levels; OpenSSF Scorecard checks; dependency and licence scanning | 5A | 6 |
| Database and hosting hardening | CIS PostgreSQL benchmark (the parts that apply to managed Postgres); the hosting provider's security checklist | 6 | Launch |
| Privacy law | India DPDP Act 2023 and Rules 2025 (every section and rule that applies); GDPR articles for EU users; ePrivacy Art. 5(3) | 5A | 5A, then counsel |
| Store rules | Apple App Review Guidelines (every section); Google Play Developer Policy (every policy that applies); Chrome Web Store policies | 5A | Launch |
| Accessibility | WCAG 2.2, every success criterion at levels A and AA; Apple and Android accessibility guidance | 2C | 6 |
| Design | Apple Human Interface Guidelines and Material 3 for the components Echo uses | 2C | 6 |
| Reliability | Google SRE production readiness review checklist | 5A | Launch |
| Performance | Core Web Vitals; Android vitals; Apple launch and hang guidance | 2C | 6 |
| Trust and safety | India IT Rules 2021; EU DSA obligations that apply at Echo's size | 5A | Launch |
| AI features (only if Echo adds language models) | OWASP Top 10 for LLM applications; Apple guideline 5.1.2(i): tell the person and ask before sending personal data to an outside AI | When added | When added |

**For what no list contains:** fuzzing (Wave 6), an automated attack scan on every CI run (ZAP baseline, 5A), the
multi-agent security audit (6), an independent penetration test (before launch, external), and a public
responsible-disclosure address plus, later, a bug bounty. These exist precisely because checklists miss things.

**Rule for every chat:** when a builder or reviewer meets a risk that no standard above covers, it adds a row to
the right `docs/standards/` file and a test, in the same commit. Owner-found items (like the seven doors from a
reel) are added the same way, but the goal is that the standards found them first.

**CI additions (from the owner's CI/CD research, 2026-12-04):** matrix rows, Wave 5A:
- D11-20 Static security analysis: CodeQL (or Semgrep) on every pull request and every push to the default branch, failing on high findings.
- D11-21 Automated dependency updates: Dependabot or Renovate pull requests, each passing full CI before merge.
- D11-22 Flaky-test policy: no automatic retries that hide failures; a crash or flake is tracked and fixed at its cause, and a test is quarantined only under ADR 0016 (tag, bug link, 90-day expiry, non-blocking job that still reports).
