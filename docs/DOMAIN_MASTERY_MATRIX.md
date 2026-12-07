# Echo domain mastery matrix

The single list of everything Echo must do to be launch-grade, and its honest state. Mandatory reading before any
sprint (see `CLAUDE.md`). First audit: 2026-12-02, at commit `9c737b4` plus the CI run 46875783023.

## How to read and change it

- Every control has an ID (`D02-07`), a requirement, an acceptance gate, a status and a target phase.
- **Status** means:
  - `VERIFIED_100`: the gate is met and an automated check that runs in CI proves it.
  - `PARTIAL`: some of it is built or tested, but the gate is not fully met. The evidence column says what is missing.
  - `NOT_STARTED`: nothing usable exists.
  - `EXTERNAL_BLOCKED`: needs an account, a domain, money, a lawyer or a decision by the product owner.
- A control moves to `VERIFIED_100` only in the commit that adds its proof, and the evidence column names the test.
  Running locally is not enough: CI must have passed on it.
- **Scores** are computed by `node scripts/matrix-score.ts --write`, never typed: verified counts 1, partial 0.4,
  the others 0. A domain's score is the average over its controls; the platform score is the average of the domains.
  `npm run check` fails if the summary below does not match the rows.
- **Phases** follow `docs/ECHO_18_DOMAIN_ROADMAP.md`: P1 foundation, P2 store launch, P3 hyperscale depth, P4 final hardening and audit.
  The roadmap numbers 18 domains; the map at the end of this file shows where each one lives here.
- Rows are never deleted. A control that is dropped stays, with its reason and status `EXTERNAL_BLOCKED`.

## Scores

<!-- scores:start -->
| Domain | Controls | Verified | Partial | Not started | External | Score |
|---|---|---|---|---|---|---|
| D01 Product core and architecture | 34 | 14 | 0 | 20 | 0 | 41 |
| D02 Native mobile craft and OS integration | 24 | 2 | 15 | 6 | 1 | 33 |
| D03 Web, edge and browser extension | 16 | 12 | 1 | 1 | 2 | 78 |
| D04 Data platform and storage | 15 | 12 | 0 | 3 | 0 | 80 |
| D05 Telemetry, identity graph and feature store | 24 | 9 | 0 | 15 | 0 | 38 |
| D06 ML, taste graph, ranking and experimentation | 33 | 3 | 0 | 30 | 0 | 9 |
| D07 Advertising and commercial intelligence | 39 | 3 | 0 | 35 | 1 | 8 |
| D08 Security and cryptography | 24 | 13 | 1 | 7 | 3 | 56 |
| D09 Privacy engineering and legal compliance | 28 | 7 | 4 | 16 | 1 | 31 |
| D10 Trust, safety and integrity | 18 | 8 | 1 | 8 | 1 | 47 |
| D11 CI/CD, supply chain and quality | 24 | 13 | 5 | 5 | 1 | 63 |
| D12 Reliability and disaster recovery | 15 | 2 | 2 | 9 | 2 | 19 |
| D13 Observability and dashboards | 12 | 2 | 3 | 7 | 0 | 27 |
| D14 Discovery, growth, SEO, GEO and ASO | 15 | 0 | 0 | 15 | 0 | 0 |
| D15 Store release, FinOps, i18n and readiness | 17 | 0 | 2 | 12 | 3 | 5 |
| **All** | 338 | 100 | 34 | 189 | 15 | **36** |
<!-- scores:end -->

## Owner decisions

Recorded in `docs/adr/0006-owner-decisions-and-hexagonal-architecture.md`: adults only (D09-11 was blocked; ADR 0020 makes the age-assurance port a launch blocker to build);
Topics and Protected Audience dropped (D07-15); `/v1` is permanent (D01-06); the web budget is 15 KB gzip (D03-01).
Two conflicts there still need the owner: unavoidable store and domain costs versus "$0 a month", and Android
notification access versus automatic capture (ADR 0007).

## D01 — Product core and architecture

| ID | Requirement | Acceptance gate | Status | Phase | Evidence or gap |
|---|---|---|---|---|---|
| D01-01 | One monorepo with api, web, mobile, extension and shared workspaces | Every workspace typechecks in CI | VERIFIED_100 | P1 | CI step "Typecheck (API, web, extension, mobile)" |
| D01-02 | Shared contracts used by API, web and phone | Clients import types and enums from `packages/shared`; a test checks the database accepts exactly the shared enums | VERIFIED_100 | P1 | `packages/shared/test/shared.test.ts`, ADR 0004 |
| D01-03 | Pure math kernel with no I/O | Lint forbids I/O, `fetch`, `process` and app imports in `packages/shared/src/math` | VERIFIED_100 | P1 | `eslint.config.js` |
| D01-04 | Hexagonal API layers: domain, application, infrastructure | API split into those folders; lint rejects outward imports; a test file shows a forbidden import fails lint | VERIFIED_100 | P1 | CI run 46966458323 on `d5b3f33`, all jobs green. `apps/api/src/{domain,application,infrastructure,modules}`; lint rejects outward imports; `architecture.test.ts` proves each forbidden import fails |
| D01-05 | Ports for every vendor: database, AI, storage, push, OAuth, ads | Each port has an interface, a real adapter and an in-memory fake that pass the same contract tests | VERIFIED_100 | P1 | CI run 46966458323 on `d5b3f33`, all jobs green. `application/ports.ts`; six ports each with a real and an in-memory adapter (database: Postgres and PGlite) passing one suite in `ports.test.ts` |
| D01-06 | Versioned API with deprecation support | All routes under `/v1`; a helper adds `Deprecation` and `Sunset` headers; test checks them | VERIFIED_100 | P1 | CI run 46966458323 on `d5b3f33`, all jobs green. `/v1` permanent (ADR 0006); `addDeprecationHeaders` (RFC 9745, 8594, 8288) and route `config.deprecated`; tested |
| D01-07 | OpenAPI 3.1 contract | Spec generated from the Fastify schemas; CI fails on an unreviewed change | VERIFIED_100 | P2 | CI run 46966458323 on `d5b3f33`, all jobs green. `docs/openapi.v1.json` generated from route schemas; `npm run check` fails when stale |
| D01-08 | Typed error envelope | Every error is `{ error: CODE, message }` with a code from a shared list; a test sweeps routes for it | VERIFIED_100 | P1 | CI run 46966458323 on `d5b3f33`, all jobs green. `packages/shared/src/contracts/errors.ts`; one handler sends `{ error, message }`; a sweep test hits every route |
| D01-09 | Idempotency keys on every mutation | `Idempotency-Key` replays return the first response; a property test replays random requests | VERIFIED_100 | P1 | CI run 46966458323 on `d5b3f33`, all jobs green. `Idempotency-Key` on signed-in mutations (`idempotency.ts`, `app.idempotency_keys`); replay, reuse, race and fast-check property tests; web and phone send keys |
| D01-10 | Transactional outbox for side effects | Side effects written in the same transaction and delivered at least once by a worker; crash test | VERIFIED_100 | P2 | CI run 46966458323 on `d5b3f33`, all jobs green. `app.outbox_events` written by triggers in the same transaction; one event per transaction with SKIP LOCKED; crash, concurrency and partial-failure tests |
| D01-11 | Feature flags | Typed flags, default on as kill switches (ADR 0015), changes audited; an on flag never bypasses consent, proven by a flags-on-versus-off consent trace | VERIFIED_100 | P1 | Redefined by ADR 0015 (owner, 2026-12-04): was default off, VERIFIED_100 on CI run 46966458323. Now migration 0010 and `flagState` make every flag on unless a moderator turns it off (moderator-only, step-up, audited); 0010 reads "set by a moderator" from the FLAGS audit stream, which erasure keeps, and audits every flag it turns on (review of Wave 2C, finding 2; `db/test/upgrade.test.ts` upgrades a database where a moderator turned a flag off and then erased their account); database and API tests; "flags on never bypass consent" in `apps/api/test/api.test.ts` with nine mutations in `db/test/mutate.ts`. Proven by CI run 47403138588 on `4ffcccd` (13 of 13 jobs green; 389 mutations). |
| D01-12 | Every decision recorded | An ADR exists for each architectural choice and an index lists them | VERIFIED_100 | P1 | CI run 46966458323 on `d5b3f33`, all jobs green. `docs/adr/README.md` indexes every ADR (0001 to 0012 at the Wave 2B close-out); `apps/api/test/architecture.test.ts` fails when one is missing |
| D01-13 | No hard-coded vendor in domain code | Lint bans vendor SDK imports outside adapters | VERIFIED_100 | P1 | CI run 46966458323 on `d5b3f33`, all jobs green. Lint bans `pg`, `jose`, WebAuthn, PGlite and other SDKs outside `infrastructure/adapters`; negative tests |
| D01-14 | One request clock | Every request reads time from `app.clock()`, set once per transaction to the request time, so the server and the database agree across midnight | VERIFIED_100 | P1 | CI run 47199487626 on `80de8e3`, all 12 jobs green. `apps/api/test/ports.test.ts` "sets the database clock to the request time"; `apps/api/test/api.test.ts` midnight boundary (23:59 to 00:01 in Kolkata); four mutations replacing `app.clock()` with `now()` caught (`db/test/mutate.ts`). Added at the Wave 2B close-out (final review, finding 6): crosswalk row P1.4a named the ingest clamp D05-05 instead |
| D01-15 | Draft batches through the day | With consent on, new captures become private drafts in batches at the person's local windows (about 12:00, 15:30, 19:00, then 9 PM); a window with nothing new makes no batch; window edges, time zones and daylight saving tested with `app.clock()` | NOT_STARTED | P2 | Added by ADR 0018 (2026-12-05). Gap: Wave 5A. |
| D01-16 | The 9 PM summary | A summary draft of the whole day is built before 9 PM local and offered at 9 PM; private until posted; covers only consented captures and excludes Ghost Mode periods (tests) | NOT_STARTED | P2 | Added by ADR 0018 (2026-12-05). Gap: Wave 5A. |
| D01-17 | Posting score that never punishes | Days with a post add to a score on the You page; one free restore a week; no loss-shaming text; never shown to others or ranked; off for anyone under 18 (Echo is adults only, ADR 0006); removed by `app.delete_me()` and included in `app.export_me()` (tests) | NOT_STARTED | P2 | Added by ADR 0018 (2026-12-05). Gap: Wave 5A. |
| D01-18 | Several posts a day, one feed card | A person may post more than once a day; the Friends feed shows one card per friend per local day with that day's posts stacked; replaces the one-card-a-day database rule (D06-04) in the same commit, with a forced-race test | NOT_STARTED | P2 | Added by ADR 0018 (2026-12-05). Gap: Wave 5A. |
| D01-19 | Today and All cards wallets | Every posted card appears in its owner's Today wallet (that local day only, empty at the next local midnight by `app.clock()`) and All cards wallet (kept until deleted); both private by row-level security (cross-user test); deleting from either removes the card from the Friends feed, collisions and share pages, with the five-second undo; leaving Today at midnight never deletes; included in `app.export_me()` and removed by `app.delete_me()` (tests) | NOT_STARTED | P2 | Added by ADR 0018 decision 9 (2026-12-05). Gap: Wave 5A. |
| D01-20 | Friend streaks | Two friends who both post on the same local day (`app.clock()`) extend a shared streak shown only to the two of them; one free restore a week; no copy shames a loss; ends cleanly on a block or unfriend (tests, including a race where both post at midnight) | NOT_STARTED | P2 | Added by ADR 0020 (2026-12-05). Gap: Wave 5A. |
| D01-21 | Reactions | "Echoed your card": one reaction per person per card, notified under D02-23, removable, gone with `delete_me` and on a block (tests) | NOT_STARTED | P2 | Added by ADR 0020 (2026-12-05). Gap: Wave 5A. |
| D01-22 | The 9 PM collision reveal | Collisions found during the day are held and revealed together in the 9 PM summary (D01-16), with no earlier hint that one exists | NOT_STARTED | P2 | Added by ADR 0020 (2026-12-05). Gap: Wave 5A. |
| D01-23 | Milestones | Posting-score milestones at 7, 30, 100 and 365 days produce a private card the person may share; never shown to others unless shared | NOT_STARTED | P2 | Added by ADR 0020 (2026-12-05). Gap: Wave 5A. |
| D01-24 | Weekly recap and monthly Wrapped | Built only from the person's own All cards wallet (D01-19), private until shared; no ads inside unless D07-25 applies; reproducible from the wallet (test) | NOT_STARTED | P2 | Added by ADR 0020 (2026-12-05). Gap: Wave 5A. |
| D01-25 | Daily rings | Three rings (Post, React, Collide) on the Tonight tab icon fill from the day's real actions and reset at local midnight; the only badge-like element besides the one allowed dot | NOT_STARTED | P2 | Added by ADR 0020 (2026-12-05). Gap: Wave 5A. |
| D01-26 | Rare cards from real data | A special finish earned by a real event in the person's own captures (a first listen to an artist, a 100th play, a 3 AM session); never random, never sold; the rule for each finish is documented and tested | NOT_STARTED | P2 | Added by ADR 0020 (2026-12-05). Gap: Wave 5A. |
| D01-27 | Taste sky | The You header shows one small ring per posted card, drawn from the All cards wallet; deleting a card removes its ring | NOT_STARTED | P2 | Added by ADR 0020 (2026-12-05). Gap: Wave 5A. |
| D01-28 | On this day | A memory card from the All cards wallet on the anniversary of a post; off with one switch; never shows a deleted card | NOT_STARTED | P2 | Added by ADR 0020 (2026-12-05). Gap: Wave 5A. |
| D01-29 | Waves | When three or more friends post the same item within the window, each of them sees a Wave on the Friends feed; block and mute respected between every pair (tests) | NOT_STARTED | P2 | Added by ADR 0020 (2026-12-05). Gap: Wave 5A. |
| D01-30 | The 9 PM guess | Before the reveal, a person may guess a friend's top moment of the day; the result is private to the two of them; no score is shown to others | NOT_STARTED | P2 | Added by ADR 0020 (2026-12-05). Gap: Wave 5A. |
| D01-31 | Festival card frames | Free seasonal frames by the person's locale and calendar; no fake countdown or scarcity copy (D09-24) | NOT_STARTED | P2 | Added by ADR 0020 (2026-12-05). Gap: Wave 5A. |
| D01-32 | The post reward moment | Posting plays a ring pulse, a haptic and a sound on the same frame (audio-haptic causality, harmony, utility); respects silent mode, reduced motion and the haptics switch | NOT_STARTED | P2 | Added by ADR 0020 (2026-12-05). Gap: Wave 5A. |
| D01-33 | Card styles | Filled and Outline in the 28 colours of ADR 0021; a default in Settings and a per-card switch; the choice is stored with the card, exported and deleted with it; every colour passes WCAG 2.2 contrast in both styles and themes (test); matches `docs/design/card-styles.html` | NOT_STARTED | P2 | Added by ADR 0021 (2026-12-05). Gap: Wave 5A. |
| D01-34 | Habit guardrails | Every ADR 0020 mechanic has its own flag (on by default, ADR 0015), an A/B test against D1, D7 and D30 retention with the "worth it?" guardrail and a stop rule; no new tab; at most one badge dot in the whole app; a check fails if a mechanic adds a tab or a second dot | NOT_STARTED | P2 | Added by ADR 0020 (2026-12-05). Gap: Wave 5A. |

## D02 — Native mobile craft and OS integration

| ID | Requirement | Acceptance gate | Status | Phase | Evidence or gap |
|---|---|---|---|---|---|
| D02-01 | Expo app on the New Architecture with Hermes | Development build reports Fabric and Hermes at runtime | PARTIAL | P1 | Expo SDK 58 app runs in Expo Go and on the web; no development build yet |
| D02-02 | Native builds compile | `expo prebuild` then iOS and Android builds succeed in CI | PARTIAL | P1 | `scripts/native-check.ts` runs `expo prebuild` for both platforms in CI and checks the output; no Xcode or Gradle compile yet. Not external (final review of Wave 2B, finding 4): GitHub-hosted macOS runners can run `xcodebuild` without an Apple account and Gradle runs on Linux; owned by crosswalk row P2.1, still open |
| D02-03 | Runs on a real iPhone and Android phone | Recorded smoke run of sign-in, draft, post, collide, block on both | NOT_STARTED | P1 | Never run on a device |
| D02-04 | Swipe on the UI thread | Gesture Handler and Reanimated worklets; threshold, spring and velocity projection; web e2e drags | PARTIAL | P1 | Built; tested only in the web build |
| D02-05 | 120 Hz smoothness | Under 1 percent dropped frames during a swipe on a ProMotion device and a budget Android phone | NOT_STARTED | P3 | Not measured |
| D02-06 | Haptics at threshold, publish, discard and Ghost Mode | Calls fire at those moments; checked by hand on a device | PARTIAL | P1 | Code exists; never felt on a device. Wave 2C adds the spring sheet and the ring pulse, both off with Reduce Motion (`test/look.test.tsx`, `e2e/web.spec.ts`) |
| D02-07 | Five-second undo on discard | E2E deletes, undoes and deletes for good | VERIFIED_100 | P1 | `e2e/mobile.spec.ts` "drag to delete, undo" |
| D02-08 | Encrypted offline store | SQLite in WAL mode with SQLCipher; drafts and feed readable in airplane mode | PARTIAL | P2 | SQLCipher on in both builds (native check), WAL, random key in Keychain/Keystore, fails closed without SQLCipher (`apps/mobile/test/offline.test.ts`); drafts and feed snapshots tested on Node SQLite; airplane mode on a device not yet run (Maestro 02) |
| D02-09 | Optimistic writes with an outbox | Local write under 16 ms; queued mutations replay with idempotency keys after reconnect | PARTIAL | P2 | Outbox tested on Node SQLite: p95 local write under 16 ms, in-order replay with stable keys, backoff, the 23-hour rule counted from the first answer that proves the server saw the request (`reached_at`; a capture tried while offline is never dropped, and one given up is shown on the Log screen: final review of Wave 2B, finding 1), single flight, fast-check property; an expired session's captures are kept for the same person and never sent under another account (ADR 0011, property-tested); a 401 is not counted as an attempt; all of the owner's waiting captures stop waiting at once when they are back (finding 2); a deleted account removes them (finding 8, migration 0009). Not yet run on a phone (Maestro 02) |
| D02-10 | Tokens in Keychain and Keystore | `expo-secure-store` with device-only access; verified on both platforms | PARTIAL | P1 | Uses SecureStore; never run on a device |
| D02-11 | Biometric step-up | Face ID or fingerprint before export and deletion; test with a mocked authenticator | VERIFIED_100 | P2 | CI run 47113903676 on `8fc0bab`, all eight jobs green. Face ID, fingerprint or passcode before export, recovery codes and deletion; mocked-authenticator tests `apps/mobile/test/device.test.ts`, `test/screens.test.tsx`; two mutations caught. Not yet felt on a device (Maestro 04) |
| D02-12 | iOS share extension | Config plugin creates a Swift share extension with an App Group; shared link captured in under 50 ms | PARTIAL | P2 | Swift share extension added by `plugins/withShare.ts` with the App Group (prebuild check, `swiftc -parse`); app drains shares into the outbox (`test/device.test.ts`). Not compiled; 50 ms not measured on a device |
| D02-13 | Android share receiver | Config plugin registers an `ACTION_SEND` activity; shared link reaches the outbox | PARTIAL | P2 | Kotlin `ShareReceiverActivity` registered for ACTION_SEND text (prebuild check); its echo://share link is confirmed by the person, then queued in the outbox (`test/app.test.tsx`). Kotlin not compiled |
| D02-14 | Virtualized feed | FlashList with stable keys; 500-item feed scrolls without dropped frames | PARTIAL | P2 | Feed uses FlashList keyed by entity id; a 500-card test shows rows are virtualized (`test/screens.test.tsx`); dropped frames not measured on a device |
| D02-15 | Push notifications | APNs and FCM tokens stored; batch, 9 PM summary, collision, Duo and Trio notifications delivered under the policy of D02-23 | PARTIAL | P2 | 9 PM local daily reminder, permission asked only when turned on; push token registration needs an EAS project id (external); tests in `test/device.test.ts`. Widened by ADR 0018: batch, collision, Duo and Trio types not built |
| D02-16 | Universal Links and App Links | `/c/{id}` opens the app; falls back to the web page | EXTERNAL_BLOCKED | P2 | Needs a domain |
| D02-17 | Text scaling and dark mode | No clipping at 200 percent font scale; dark mode readable | PARTIAL | P2 | Dark mode on the web build; Android dark mode via expo-system-ui; structural test that no text on Friends, Log or You is capped, truncated or boxed at 200 percent (`test/screens.test.tsx`); Wave 2C: System, Light and Dark under You in both apps, axe in both schemes (`e2e/web.spec.ts` appearance), phone `test/look.test.tsx`; not seen on a device |
| D02-18 | Screen readers | VoiceOver and TalkBack pass through every flow in order | PARTIAL | P2 | Labels exist and axe passes on the web build; no real screen reader |
| D02-19 | Fast cold start | Under 600 ms to first frame on a mid-range Android phone | PARTIAL | P3 | JavaScript start to first frame and to feed are marked (`src/perf.ts`), shown in development builds; Maestro 06 records a cold start; not measured on a mid-range Android phone |
| D02-20 | Current Play target API level | Android build targets the level Play requires at submission | NOT_STARTED | P2 | Check at submission |
| D02-21 | Platform UI craft | iOS: Liquid Glass only on the floating control layer with Reduce Transparency, Increase Contrast and Reduce Motion fallbacks; Android: edge-to-edge insets and Predictive Back on every stack, sheet and drawer; checked on native builds | PARTIAL | P3 | Wave 2C (ADR 0013 §5, §6): glass only on the tab bar and Ghost Mode with Reduce Transparency and Increase Contrast fallbacks (`apps/mobile/src/look.tsx`, `test/look.test.tsx`; web `e2e/web.spec.ts` checks no other element blurs); Android Predictive Back on, checked by `scripts/native-check.ts`. Not seen on a native build. |
| D02-22 | OS surfaces and native vitals | Widget, 9 PM Live Activity and App Intents on iOS; MetricKit on iOS and JankStats, Baseline Profiles and Macrobenchmark on Android report launch, hang and frame metrics against budgets | NOT_STARTED | P3 | Added from `docs/BIGTECH_MASTER_PROMPT.md` (crosswalk 2026-12-04). Gap: nothing built. |
| D02-23 | Notification policy | One notification per draft batch, never per draft; at most 5 a day across all types (a chosen friend's collision excepted); none in quiet hours (22:30 to 08:00 local by default, editable); after 3 ignored in a row batches stop notifying until Echo is opened; every type switchable in Echo and in system Settings; no sensitive item named in any text; property tests on the cap and quiet hours | NOT_STARTED | P2 | Added by ADR 0018 (2026-12-05). Gap: Wave 5A. |
| D02-24 | Motion and haptics standard | Every animation is an interruptible spring that starts from the on-screen value and carries gesture velocity (WWDC Designing Fluid Interfaces, Material 3 motion); haptics follow Apple HIG and Core Haptics and Android's haptics principles; reduced motion swaps motion for cross-fades; checked by tests on the web build and by hand on devices | NOT_STARTED | P2 | Added by ADR 0020 (2026-12-05). Gap: Wave 5A. |

## D03 — Web, edge and browser extension

| ID | Requirement | Acceptance gate | Status | Phase | Evidence or gap |
|---|---|---|---|---|---|
| D03-01 | Speed budget | On Fast 3G with a 4x slower CPU, LCP under 1.8 s, INP under 100 ms and CLS under 0.05, enforced in CI; gzip size reported, not capped (ADR 0014) | VERIFIED_100 | P1 | `e2e/web.spec.ts` "Core Web Vitals on a throttled phone profile" fails over any of the three; green in CI run 47226794192 (browser job). The size cap was removed by ADR 0014; `reports/bundle.json` still records the gzip size |
| D03-02 | Core Web Vitals | LCP under 1.8 s, INP under 100 ms, CLS under 0.05, on a throttled profile in CI | VERIFIED_100 | P2 | CI run 47113903676 on `8fc0bab`, all eight jobs green. `e2e/web.spec.ts` on Fast 3G with a 4x slower CPU in CI: LCP 368 ms, INP 32 ms, CLS 0 (`reports/vitals.json`) |
| D03-03 | WCAG 2.2 AA | axe finds no violations on every screen, light and dark | VERIFIED_100 | P1 | `e2e/web.spec.ts` in Chromium and Firefox in CI |
| D03-04 | Three browser engines | Playwright runs Chromium, Firefox and WebKit in CI | VERIFIED_100 | P1 | CI run 47113903676 on `8fc0bab`, all eight jobs green. Chromium, Firefox and WebKit; WebKit through the TLS test host `e2e/tls.ts` |
| D03-05 | Shared OKLCH tokens | Web stylesheet matches the shared tokens; contrast checked | VERIFIED_100 | P1 | `packages/shared/test/shared.test.ts` |
| D03-06 | Installable PWA with share target | Manifest with PNG icons; sharing a link captures it | VERIFIED_100 | P1 | CI run 47113903676 on `8fc0bab`, all eight jobs green. PNG icons (192, 512, maskable 512) checked in Chromium, Firefox and WebKit; share target tested |
| D03-07 | Offline shell | Service worker serves the app shell offline; e2e with the network off | VERIFIED_100 | P2 | CI run 47113903676 on `8fc0bab`, all eight jobs green. `e2e/web.spec.ts` opens the app shell with the network off |
| D03-08 | Strict CSP | Nonce or hash-based CSP on every page, no inline script allowed; test reads the header | VERIFIED_100 | P1 | CI run 47113903676 on `8fc0bab`, all eight jobs green. Fresh nonce per response; an injected script without it never runs, in all three engines |
| D03-09 | Public card page | `/c/{id}` server-rendered with OpenGraph tags, only for cards the author made public | NOT_STARTED | P2 | None |
| D03-10 | Edge caching | stale-while-revalidate for public pages | EXTERNAL_BLOCKED | P2 | Needs hosting and a domain |
| D03-11 | MV3 extension captures locally | Loaded in a real browser, counts plays on listed media sites, blocklist runs on the device | PARTIAL | P1 | Logic tested; never loaded; site selectors are guesses |
| D03-12 | Extension data never feeds ads | API and database refuse ad use of extension events | VERIFIED_100 | P1 | `apps/api/test/api.test.ts`, `db/test/rls.test.ts` |
| D03-13 | Keyboard-only use | Every web flow completes with the keyboard alone in e2e | VERIFIED_100 | P2 | CI run 47113903676 on `8fc0bab`, all eight jobs green. Keyboard-only e2e through consent, delete, publish, thread reply and block |
| D03-14 | Extension store listing | Chrome Web Store listing with Limited Use disclosure | EXTERNAL_BLOCKED | P2 | Needs a developer account |
| D03-15 | Design fidelity to the prototype | Web and phone screens match `prototype/echo.html` (owner decision) in light and dark, compared by screenshot tests in CI with a fixed tolerance | VERIFIED_100 | P2 | Wave 2C (ADR 0013 §1) and Wave 5A slice 3: `e2e/web.spec.ts` ("every screen and sheet matches the prototype") and `e2e/mobile.spec.ts` ("phone: every screen and sheet matches the prototype") compare every prototype screen and sheet the apps have with `prototype/echo.html` in light and dark: the header Ghost control and tab bar (Wave 2C tests), Tonight before 9 PM, the draft deck and its Delete and Post, Ghost Mode's Tonight action, the compose preview card, theme choice, take field and Back and Post, a friend's Friends card, a collision card, the thread's message and its message field and Send, the Log list, and (web) a You switch; tolerance 6%, and 0.5% for every card part in both apps (`CARD_PARTS`, `limit()`: the draft deck, compose preview, a friend's card, a collision and the web's draft card; every card at most 0.04% on macOS and in CI's Ubuntu image, a ring half a pixel off scores 0.56%) with a negative control (`e2e/fidelity.ts`). Wave 5A slice 1 (review M1, M2) fixed the two cards behind the top draft in both apps (own depths, 12 and 24 points) and aligned the prototype to the pixel grid only (`docs/design/pixel-alignment-wave-5a/README.md`, before and after, light and dark). `useFont` proves the test font is in use by measuring against a missing font (M3). Where an app keeps a field outline of at least 3:1 (WCAG 1.4.11) and the prototype's is fainter, the inside is compared and the outline ratio is asserted. Prototype parts the apps do not have (share-card sheet, calendar, Taste Twin, sources; the web capture sheet) are listed as not built and checked absent; the phone's switch is the platform's own control by design and is listed, not compared. Browser-caught mutations in `db/test/mutate.ts`. Text is hidden and web fonts blocked on both sides, so typography is not compared; both pages use one committed test font (`e2e/fonts/Inter-Regular.ttf`, OFL 1.1) with no fallback, so text-sized parts measure the same on macOS and Linux (`hideText()` fails if it did not load). Proof green on CI run 47532496682 (`f4f5e93`, every job); the slice 1 card limit and fixes green on CI run 47585058203 (`cafb733`, every job, 470 of 470 mutations caught). |
| D03-16 | Designed screen states and inline validation | Every screen has loading, empty, offline, error and permission-denied states; every input shows what is wrong and how to fix it beside the field while typing; every sheet has a visible close and honours system back; tested in both apps | VERIFIED_100 | P2 | Wave 2C (ADR 0013 §6, §7): web `e2e/web.spec.ts` (every sheet has Close; Escape; designed states; the handle rule); phone `apps/mobile/test/look.test.tsx`, `test/app.test.tsx`, `test/components.test.tsx` (Close, system back, scrim, Pending states, a failed Friends load, notification permission denied, the handle rule in sign-up and recovery); mutations in `db/test/mutate.ts`. Proven by CI run 47395455814 on `d0dce99` (11 of 11 blocking jobs green; card `docs/scorecards/wave-2c.md`). The web tests run in Chromium (they are not tagged `@all`); designed states are checked on Friends, through the `render()` path every web tab shares (the phone's `useLoad` and `Pending` likewise). |

## D04 — Data platform and storage

| ID | Requirement | Acceptance gate | Status | Phase | Evidence or gap |
|---|---|---|---|---|---|
| D04-01 | Ordered SQL migrations | All migrations apply to a fresh Postgres 17 in CI | VERIFIED_100 | P1 | `db/test/pg.ts` in the CI check job |
| D04-02 | Expand-and-contract migrations | CI applies each new migration to a database seeded at the previous version with data and runs the tests | VERIFIED_100 | P2 | CI run 46966458323 on `d5b3f33`, all jobs green. `db/test/upgrade.test.ts` seeds the previous version with data, applies the newest migration, checks every row and behaviour |
| D04-03 | UNLOGGED sliding-window rate tables | Exact counts under concurrency; window overlap correct | VERIFIED_100 | P1 | `db/test/rls.test.ts` rate tests |
| D04-04 | SKIP LOCKED job queue and retention worker | Worker purges expired drafts, old telemetry and withdrawn-consent data on a schedule; two workers never take the same job | VERIFIED_100 | P1 | CI run 46927197331 on `e407d11`, all jobs green. `app.jobs`, `claim_job` with SKIP LOCKED, 10,000-row batches, backoff; worker in `main.ts`; `rls.test.ts` "retention jobs". Withdrawn-consent data is deleted at once on withdrawal (`rls.test.ts`) |
| D04-05 | Live threads | LISTEN/NOTIFY to server-sent events; new message appears without reload | VERIFIED_100 | P2 | CI run 46966458323 on `d5b3f33`, all jobs green. `NOTIFY` trigger plus `GET /v1/threads/:id/stream` (server-sent events) with Last-Event-ID, mutes and a five-stream cap; tested over a real socket |
| D04-06 | Hot tables tuned | `fillfactor = 80` on hot update tables; test shows HOT updates | VERIFIED_100 | P2 | CI run 46966458323 on `d5b3f33`, all jobs green. `fillfactor = 80` on baselines, draft inbox and jobs; test sees HOT updates |
| D04-07 | Query plan gates | Key queries checked with EXPLAIN in CI; a sequential scan on a large table fails | VERIFIED_100 | P3 | CI run 46966458323 on `d5b3f33`, all jobs green. `db/test/plans.test.ts`: tens of thousands of rows; no sequential scan reading over 1,000 rows on eight hot queries, under 50 ms |
| D04-08 | Partitioned event journal | Behavior events partitioned by month; retention drops partitions | VERIFIED_100 | P2 | CI run 46966458323 on `d5b3f33`, all jobs green. Monthly partitions with a dedupe table; partition creation and whole-month drops; (tableoid, ctid) purge tested across partitions |
| D04-09 | Vector search | pgvector HNSW index for embeddings with recall test | VERIFIED_100 | P2 | CI run 46966458323 on `d5b3f33`, all jobs green. Optional pgvector HNSW migration with a 95% recall test, required in CI; seeded LSH fallback with 90% recall locally. Review of slice 2 and the backlog (ADR 0030): one run order for the optional files (`db/migrations/optional/ORDER.json`, applied by `db/test/pg.ts` `migrateOptional`, matched against each file's "after" line by `npm run check`), and the optional files are in `db/migrations/LOCK.json` (`scripts/test/migration-lock.test.ts`). Green in CI run 47716876809 on `d105c9e` (all 17 jobs; 596 of 596 planted bugs). |
| D04-10 | OLAP sketches | HyperLogLog++, Count-Min Sketch and t-digest rollups with error bounds tested | NOT_STARTED | P3 | None |
| D04-11 | Pooler-safe context | Only `SET LOCAL` state; tests pass behind PgBouncer in transaction mode | VERIFIED_100 | P1 | CI run 46966458323 on `d5b3f33`, all jobs green. Only transaction-local settings; a one-connection pool test shows nothing leaks after commit or rollback |
| D04-12 | Query timeouts | `statement_timeout` per role; a slow query is cancelled in a test | VERIFIED_100 | P1 | CI run 46966458323 on `d5b3f33`, all jobs green. 3 s per-person `statement_timeout`, 15 s for the API role; a 5 s query is cancelled and maps to 503 |
| D04-13 | Read-replica seam | Read-only queries can be routed to a replica by configuration | VERIFIED_100 | P3 | CI run 46966458323 on `d5b3f33`, all jobs green. `READ_DATABASE_URL` routes read-only per-person work to a replica; tested with a second pool, and writes refused there |
| D04-14 | Data classification and retention per table | Every table is labelled public, personal or sensitive with its retention and export or erasure path; a test fails if a table has no label | NOT_STARTED | P2 | Added from `docs/BIGTECH_MASTER_PROMPT.md` (crosswalk 2026-12-04). Gap: nothing built. |
| D04-15 | Postgres security patching | Postgres 17 minor releases applied within 7 days of a security release; regression tests for published row-security bypasses (plan reuse after a role change, statistics leaks, TRUNCATE and REFERENCES, DROP OWNED); TRUNCATE revoked from app roles | NOT_STARTED | P2 | Added from `docs/standards/BIG_THREE_PARITY.md` S10 (2026-12-05). Gap: Wave 5A. |

## D05 — Telemetry, identity graph and feature store

| ID | Requirement | Acceptance gate | Status | Phase | Evidence or gap |
|---|---|---|---|---|---|
| D05-01 | Consent-gated event pipeline | Events stored only with Personalization consent; Ghost Mode stops them | VERIFIED_100 | P1 | API, database and both e2e suites |
| D05-02 | Shared event catalogue | Event types come from `packages/shared`; database accepts exactly those | VERIFIED_100 | P1 | `shared.test.ts` |
| D05-03 | Every event type has a sender | Saves, pauses, mutes and profile visits are sent by some screen | VERIFIED_100 | P1 | CI run 46966458323 on `d5b3f33`, all jobs green. Save, pause (extension), mute and profile visit are sent by web, phone and extension; browser tests read them from the database |
| D05-04 | Blocklist at ingest | Passwords, codes, card numbers, banking and medical portals never stored, in every supported language | VERIFIED_100 | P1 | CI run 47183935773 on `ca26eae`, all jobs green. URL and keyword rules plus the multi-language secret detector (E-7 closed): codes, passwords and card numbers in any of the eleven languages and any digit script are refused at ingest; postal PIN wordings ("PIN-code 500001", "Pin no. 500001") are not refused as credentials, a bare PIN and number still is (ADR 0011). Final review of Wave 2B, finding 3 (ADR 0012): a code form is postal only when a postal code or no number follows, and no postal exemption holds beside a bank, card, UPI, ATM or wallet word; new cases and 15 mutations in `packages/shared/test/multilingual.test.ts`, `db/test/mutate.ts`. Owner decision recorded: "pin no. 482913" with no banking word reads as a postal code. Re-proved in CI run 47226794192 on `9d989c4` (Wave 2B close-out), all 12 jobs green |
| D05-05 | Idempotent ingest with clock clamp | Replayed batches store once; future timestamps clamped | VERIFIED_100 | P1 | `db/test/rls.test.ts` |
| D05-06 | Ad eligibility rules | Only consented, app-sourced, non-sensitive events can reach ads | VERIFIED_100 | P1 | `db/test/rls.test.ts` |
| D05-07 | Session stitching | Every event carries a session id; sessions reconstruct in order | VERIFIED_100 | P2 | CI run 46966458323 on `d5b3f33`, all jobs green. Every event carries a client session id; `app.my_sessions` and `GET /v1/sessions` rebuild sessions in order |
| D05-08 | Cross-device identity graph | Signed-in devices linked to one person; unlinking works; export lists them | VERIFIED_100 | P2 | CI run 46966458323 on `d5b3f33`, all jobs green. `GET/DELETE /v1/devices`, unlinking keeps events, devices in the export; owner-only (IDOR) tested |
| D05-09 | Ingest throughput | Benchmark shows events per second on the free-tier database | VERIFIED_100 | P3 | CI run 46966458323 on `d5b3f33`, all jobs green. `scripts/bench-ingest.ts`: 38,315 events/s durable, 138,100/s with fsync off (Apple M2); ADR 0008 |
| D05-10 | Online feature store | Batch lookup under 5 ms at p99 | NOT_STARTED | P2 | None |
| D05-11 | Point-in-time joins | AS OF JOIN uses only features valid before the label time; fast-check proves no leakage | NOT_STARTED | P2 | None |
| D05-12 | Feature registry | Features versioned; a schema change needs a new version | NOT_STARTED | P2 | None |
| D05-13 | Drift monitors | PSI on numeric features and embeddings with alerts | NOT_STARTED | P3 | None |
| D05-14 | Session and device context signals | Session and device context (tiers E and P of `docs/legal/SESSION_SIGNALS.md`), bucketed, consent-gated and included in export | NOT_STARTED | P3 | Added from `docs/legal/SESSION_SIGNALS.md` §5 (2026-12-04). Gap: Wave 3. |
| D05-15 | Fingerprinting and prohibited-pattern guard | A test fails if signals combine into a stable device key or leave Echo raw, if anything is kept about people who are not Echo users, or if anything goes to a partner without partner consent or under `Sec-GPC: 1` | NOT_STARTED | P2 | Added from `docs/legal/SESSION_SIGNALS.md` §5 (2026-12-04). Gap: Wave 3. |
| D05-16 | Full feature catalogue | Every model input (target: Instagram-scale, several hundred named features) is listed in `packages/shared` with source, consent tier, bucket, retention and fingerprint check; a check fails on any feature used but not listed | NOT_STARTED | P2 | Added by owner decision 2026-12-04 (`docs/MONETIZATION_ENGINE.md` §7.1) |
| D05-17 | Share to Echo from the listed apps | Shared links and text from YouTube, Reddit, Letterboxd, BookMyShow, District, Zomato, Swiggy, Blinkit, JioHotstar, Netflix, Prime Video, Steam and music apps become typed drafts by a per-source parser; tested with recorded real share payloads; unknown payloads become a plain link draft; never fetched without the SSRF guard (D08-13) | NOT_STARTED | P2 | Added by ADR 0022 (2026-12-06). Gap: Wave 5A; real accounts and devices wait for the owner. |
| D05-18 | Source registry | Every source lists its ways in, data-use rules (D09-26), ad eligibility (ADR 0003), retention and sensitivity; capture from a source or way not in the registry is refused (test); no sensitive inference from food orders or other items (D05-04) | NOT_STARTED | P2 | Added by ADR 0022 (2026-12-06). Gap: Wave 5A; real accounts and devices wait for the owner. |
| D05-19 | Account linking | OAuth linking through a port with local fakes for YouTube (likes and subscriptions), Apple Music, Spotify, Reddit and Steam; tokens encrypted; one-tap revoke; `delete_me` clears tokens; stops in Ghost Mode; cross-user token access refused (tests) | NOT_STARTED | P2 | Added by ADR 0022 (2026-12-06). Gap: Wave 5A; real accounts and devices wait for the owner. |
| D05-20 | History imports | Google Takeout, Meta "Download your information", Netflix viewing activity, Spotify and Letterboxd exports parsed into private drafts; size and zip-bomb limits; malformed files rejected with `{ error, message }`; raw file deleted after parsing (tests, including fuzzed files) | NOT_STARTED | P2 | Added by ADR 0022 (2026-12-06). Gap: Wave 5A; real accounts and devices wait for the owner. |
| D05-21 | Proven public feeds | A public feed (Letterboxd diary) is read only after the person proves it is theirs with a one-time code in their profile; another person's feed is refused (test) | NOT_STARTED | P2 | Added by ADR 0022 (2026-12-06). Gap: Wave 5A; real accounts and devices wait for the owner. |
| D05-22 | Forwarded receipts | A private, rotatable forwarding address per person; mail accepted only from the listed senders with a DKIM signature aligned to the sender's domain (RFC 7489; SPF alone never enough), an ARC chain (RFC 8617) counted only from an allowlisted sealer whose results show aligned DKIM, manual forwards refused, and safe MIME parsing (depth and size limits, attachments refused, HTML never rendered, remote content never fetched) (ADR 0026 decision 7); only draft fields kept (no address, payment or phone); raw email deleted at once; forwarding confirmation code shown; address and items cleared by `delete_me`; spoofed sender, unaligned DKIM, untrusted ARC sealer, manual forward, other person's address and oversized mail refused (tests, through a mail port with a local fake) | NOT_STARTED | P2 | Added by ADR 0022 decision 7 (2026-12-06). Gap: Wave 5A; real mail and devices wait for the owner. |
| D05-23 | Android notification allowlist | Notifications are read only from allowlisted apps and turned into drafts; every other notification (messages, one-time codes, banking) is dropped on the device and never stored or sent (tests on the parser and a device check by hand); behind the notification-access consent of ADR 0007 | NOT_STARTED | P2 | Added by ADR 0022 decision 7 (2026-12-06). Gap: Wave 5A; real mail and devices wait for the owner. |
| D05-24 | Connect your apps and fun drafts | One screen turns each source on once and shows its way in and how to turn it off; each source has tested fun draft templates that never infer sensitive traits (D05-04, D09-02) and never shame (D09-24); drafts private until posted | NOT_STARTED | P2 | Added by ADR 0022 decision 7 (2026-12-06). Gap: Wave 5A; real mail and devices wait for the owner. |

## D06 — ML, taste graph, ranking and experimentation

| ID | Requirement | Acceptance gate | Status | Phase | Evidence or gap |
|---|---|---|---|---|---|
| D06-01 | O(1) EWMA and CUSUM anomaly engine | Ignores routine, fires once on spikes, detects shifts both ways; property tests | VERIFIED_100 | P1 | `packages/shared/test/kernels.test.ts` |
| D06-02 | Calibrated thresholds | False-positive rate of z ≥ 2.5 and CUSUM h measured on real or realistic data | NOT_STARTED | P2 | Thresholds are untuned defaults |
| D06-03 | Collision stacker | 72-hour window, log boost, order-independent; property tests | VERIFIED_100 | P1 | `kernels.test.ts` |
| D06-04 | One card per friend per day | Database allows one card a day per person under concurrency | VERIFIED_100 | P1 | `db/test/rls.test.ts`. ADR 0018 replaces this rule in Wave 5A with one feed card per friend per day (D01-18) |
| D06-05 | Bi-temporal taste graph | Edges carry valid and transaction times; time-travel queries tested | NOT_STARTED | P2 | None |
| D06-06 | In-session Markov model | First and second-order transitions with decay; next-tap prediction tested | NOT_STARTED | P3 | None |
| D06-07 | GraphSAGE embeddings | Two-layer, Float32Array, deterministic; benchmark on 100k nodes | NOT_STARTED | P2 | None |
| D06-08 | Duo (formerly Taste Twin) | Popularity-debiased match, mutual reveal, block exclusion, 30-day cooldown | NOT_STARTED | P2 | Renamed by ADR 0018; counsel checks the name |
| D06-09 | Four-stage feed cascade | Candidate, pre-rank, multi-task rank, diversity; each stage within its latency budget | NOT_STARTED | P2 | Feed is a simple query |
| D06-10 | Diversity and exploration | MMR or DPP diversity; LinUCB or Thompson sampling for cold start | NOT_STARTED | P2 | None |
| D06-11 | Off-policy evaluation | Position-bias model and clipped doubly robust estimator, validated on simulated logs | NOT_STARTED | P3 | None |
| D06-12 | Model registry | Immutable lineage: data hash, git hash, calibration, shadow and canary gates | NOT_STARTED | P2 | None |
| D06-13 | Experiment assignment | Salted hash layers; SRM chi-squared halt at p < 0.001 | NOT_STARTED | P2 | None |
| D06-14 | Variance reduction and sequential tests | CUPED and always-valid mSPRT keep false positives at or under 5 percent under peeking, by simulation | NOT_STARTED | P3 | None |
| D06-15 | Uplift for notifications | X-learner suppresses nudges with negative lift | NOT_STARTED | P3 | None |
| D06-16 | AutoTuner | Walk-forward ASHA or TPE with no look-ahead | NOT_STARTED | P3 | None |
| D06-17 | Model governance | Every model has a model card, a kill switch flag, training-serving skew checks and a "Why am I seeing this?" explanation | NOT_STARTED | P3 | Added from `docs/BIGTECH_MASTER_PROMPT.md` (crosswalk 2026-12-04). Gap: Wave 3. |
| D06-18 | Content understanding | Every captured item resolves to a canonical entity (song, film, match, book, game) and a topic taxonomy (IAB Content Taxonomy) with an embedding; accuracy measured on a labelled set in English and Indian languages | NOT_STARTED | P2 | Added from `docs/MONETIZATION_ENGINE.md` (2026-12-04) |
| D06-19 | Model catalogue that wakes up with data | Every prediction task in `docs/MONETIZATION_ENGINE.md` §7.1 exists as code with its label, features, training job and tests on simulated data; each sleeps until its data threshold is met, then runs in shadow, then serves only after it beats the current rule in an A/B test | NOT_STARTED | P2 | Added by owner decision 2026-12-04 (`docs/MONETIZATION_ENGINE.md` §7.1) |
| D06-20 | ML security | Poisoning, evasion, membership-inference and model-extraction tests for every serving model, mapped to the OWASP ML Security Top 10 and NIST AI 100-2 | NOT_STARTED | P3 | Added from `docs/standards/BIG_THREE_PARITY.md` E10 (2026-12-05). Gap: Wave 3. |
| D06-21 | Network-effect experiments | Social features are tested with graph cluster randomization; a simulated spillover test shows person-level assignment is biased and cluster assignment is not | NOT_STARTED | P3 | Added from `docs/standards/BIG_THREE_PARITY.md` E12 (2026-12-05). Gap: Wave 3. |
| D06-22 | Trio | Three friends with matching taste found with the same debiasing as Duo; mutual reveal by all three, block exclusion between any pair, 30-day cooldown; one notification type | NOT_STARTED | P2 | Added by ADR 0018 (2026-12-05). Gap: Wave 3. |
| D06-23 | Echoes: influence credit | "Rahul started Prison Break after your card": credited only when a friend saw the card before starting the same item, by a tested heuristic first (Rules of ML #1); visible only to the two people; never for a blocked or muted pair | NOT_STARTED | P2 | Added by ADR 0020 (2026-12-05). Gap: Wave 5A. |
| D06-24 | Taste labels | Monthly labels such as "Night-owl listener" from a documented, tested heuristic over the person's own captures; each label says why (DSA Art. 27 spirit); private unless shared; the person can hide any label | NOT_STARTED | P2 | Added by ADR 0020 (2026-12-05). Gap: Wave 5A. |
| D06-25 | Duo chemistry | A level that grows with a Duo's shared activity over time; needs Duo (D06-08); private to the pair; ends on a block | NOT_STARTED | P2 | Added by ADR 0020 (2026-12-05). Gap: Wave 3, with Duo. |
| D06-26 | Rules of ML discipline | Every model-backed mechanic launches as a heuristic, logs its features, ships a model only after an A/B win, and has training-serving skew checks and a model card (Google Rules of Machine Learning; D06-21) | NOT_STARTED | P2 | Added by ADR 0020 (2026-12-05). Gap: Wave 5A. |
| D06-27 | Draft accuracy | The facts in every draft come from the captured event, never a model; models pick order and the fun line only and drop the line below a confidence floor; a "This is wrong" control on every draft; per-template wrong-rate measured, and a template past its limit turns itself off (tests) | NOT_STARTED | P2 | Added by ADR 0023 (2026-12-06). Gap: Wave 5A, with the daily loop and D05-24. |
| D06-28 | Model registry matches the catalogue | Every variant in `docs/ml/MODEL_CATALOGUE.md` is in the model registry with its measure, data threshold and state (sleeping, shadow, serving); a check fails if they differ; promotion only after offline and A/B wins; automatic rollback when the measure falls (tests) | NOT_STARTED | P2 | Added by ADR 0024 (2026-12-06). Gap: Wave 5A for the platform and the 5A families. |
| D06-29 | The 95% floor on shown guesses | A guess a person sees is shown only when calibrated confidence is at least 0.95 and measured shown-precision is at least 95%; otherwise the plain fact; safety models fail closed; a mutation that lowers the floor is killed | NOT_STARTED | P2 | Added by ADR 0024 (2026-12-06). Gap: Wave 5A for the platform and the 5A families. |
| D06-30 | Pretrained bases | Pinned, licence-checked pretrained encoders for text, music, images and products; on the device where they fit; evaluated on labelled sets in all 13 catalogue languages before use | NOT_STARTED | P2 | Added by ADR 0024 (2026-12-06). Gap: Wave 5A for the platform and the 5A families. |
| D06-31 | Hierarchical fallback | A variant with little data uses its family, then the base, then the rule; property tests show a variant never serves worse than its parent on held-out data | NOT_STARTED | P2 | Added by ADR 0024 (2026-12-06). Gap: Wave 5A for the platform and the 5A families. |
| D06-32 | Bandits for fast learning | Thompson-sampling contextual bandits for draft order, fun line and send time, with an exploration cap and the "worth it?" guardrail (ADR 0020); simulated-regret tests | NOT_STARTED | P2 | Added by ADR 0024 (2026-12-06). Gap: Wave 5A for the platform and the 5A families. |
| D06-33 | Consent and deletion in training data | Training sets include only consented data and never Ghost Mode, sensitive items, Spotify data or receipt details beyond draft fields; a person's deletion reaches every training set and the next retrain within 30 days (tests) | NOT_STARTED | P2 | Added by ADR 0024 (2026-12-06). Gap: Wave 5A for the platform and the 5A families. |

## D07 — Advertising and commercial intelligence

All of D07 sits behind the ADR 0003 limits: consent, GPC, no sensitive, health or extension data.

| ID | Requirement | Acceptance gate | Status | Phase | Evidence or gap |
|---|---|---|---|---|---|
| D07-01 | Firewall by lint | Organic ranking, anomaly, Twin and trust code cannot import ads or commerce | VERIFIED_100 | P1 | CI run 46966458323 on `d5b3f33`, all jobs green. The protected modules exist (`modules/feed`, `taste-graph`, `safety`); lint plus negative tests reject any import of ads or culture radar |
| D07-02 | Firewall by test | Random bids from 0 to 10^6 change organic scores by exactly 0; mutation proves the test bites | NOT_STARTED | P2 | No ad code |
| D07-03 | Ads and partner consent | Ads off by default; `Sec-GPC: 1` forces partner sharing off | VERIFIED_100 | P1 | API, database and web e2e |
| D07-04 | Protected data never used for ads | Sensitive and extension events are never ad-eligible | VERIFIED_100 | P1 | `db/test/rls.test.ts`, `api.test.ts` |
| D07-05 | Sponsored moment cards | Slot contract, "Sponsored" label; spacing as D07-26 (ADR 0028) | NOT_STARTED | P2 | "One per feed page" replaced by ADR 0028 (2026-12-07) |
| D07-06 | CTR and CVR models | FTRL-Proximal with log-loss tests on simulated data | NOT_STARTED | P2 | None |
| D07-07 | Calibration | PAVA isotonic; ECE under 0.015 on held-out data | NOT_STARTED | P2 | None |
| D07-08 | Delayed conversions | Survival-weighted CVR removes recency bias in simulation | NOT_STARTED | P3 | None |
| D07-09 | Budget pacing | Primal-dual PID; daily budgets averaged: one day at most 75% over (confirm Meta's current figure first), a week at most 7x the daily budget, the campaign total and the prepaid wallet never exceeded; disclosed on the budget screen (property tests) | NOT_STARTED | P2 | Daily flex by ADR 0028 decision 17 (2026-12-07) |
| D07-10 | Auction | GSP or VCG with reserve; truthfulness and revenue tests | NOT_STARTED | P2 | None |
| D07-11 | Frequency caps and retargeting | At most 3 a day and 7 a week; purge on consent withdrawal | NOT_STARTED | P2 | None |
| D07-12 | Look-alike audiences | Cohorts of at least 100, enforced in SQL | NOT_STARTED | P3 | None |
| D07-13 | Incrementality | 10 percent ghost-ad holdout; iROAS with 95 percent interval | NOT_STARTED | P3 | None |
| D07-14 | OpenRTB 2.6 outbound | Behind a default-off flag; IP truncated; 60 ms timeout | NOT_STARTED | P3 | None |
| D07-15 | Topics and Protected Audience | Only if Google still supports them | EXTERNAL_BLOCKED | P3 | Dropped by the product owner (ADR 0006): Google is retiring both; never built |
| D07-16 | Conversions API and pixel | Signed, idempotent, deduplicated by conversion id | NOT_STARTED | P3 | None |
| D07-17 | Affiliate links | `rel="sponsored noopener noreferrer"` and a visible disclosure | NOT_STARTED | P2 | None |
| D07-18 | Money ledger | Double-entry ledger for spend and commissions; balances always sum to zero | NOT_STARTED | P2 | None |
| D07-19 | Culture Radar B2B API | Read-only, versioned, cohorts of at least 25, differential privacy (D09-17) | NOT_STARTED | P3 | None |
| D07-20 | Ad review and ad transparency | No ad runs before advertiser verification and review; "Why this ad?" and "Hide ad" work; sensitive categories can never be targeted (test) | NOT_STARTED | P3 | Added from `docs/BIGTECH_MASTER_PROMPT.md` (crosswalk 2026-12-04). Gap: Wave 4. |
| D07-21 | Sponsored card themes | Brand themes beside Rings, Stub and Type; chosen freely, never preselected; labelled Sponsored; the brand sees only totals | NOT_STARTED | P2 | Added by owner decision 2026-12-04 (ADR 0017, `docs/MONETIZATION_ENGINE.md`) |
| D07-22 | Moment auctions for every user | Brands bid on cultural moments; a person without ads consent gets only contextual ads, and a test proves their ad request carries no personal features | NOT_STARTED | P2 | Added by owner decision 2026-12-04 (ADR 0017, `docs/MONETIZATION_ENGINE.md`) |
| D07-23 | Collision commerce | Group offers on friend collisions, only to members who allow offers; the brand never learns who collided | NOT_STARTED | P3 | Added by owner decision 2026-12-04 (ADR 0017, `docs/MONETIZATION_ENGINE.md`) |
| D07-24 | Artist and creator insights | Aggregate spread of a work through friend groups; cohorts of at least 25 with differential privacy, as Culture Radar | NOT_STARTED | P3 | Added by owner decision 2026-12-04 (ADR 0017, `docs/MONETIZATION_ENGINE.md`) |
| D07-25 | Sponsored Echo Wrapped | Yearly recap with one sponsor; the sponsor sees totals only | NOT_STARTED | P3 | Added by owner decision 2026-12-04 (ADR 0017, `docs/MONETIZATION_ENGINE.md`) |
| D07-26 | Ad load and placement limits | One sponsored item per 4 to 5 feed cards (an A/B test picks 4 or 5 per person; rolling window across pages; first ad at card 5 or later; at least 3 organic cards between ads); in the draft deck under D07-37; never in consent, settings, threads, delete or export; tested | NOT_STARTED | P2 | Added by owner decision 2026-12-04 (ADR 0017, `docs/MONETIZATION_ENGINE.md`); draft deck clause changed by ADR 0023 (2026-12-06); spacing changed by ADR 0028 (2026-12-07) |
| D07-27 | Optional paid extras | Cosmetic only, through Apple and Google in-app purchase, off until the owner turns it on; a test proves no core feature needs a purchase | NOT_STARTED | P3 | Added by owner decision 2026-12-04 (ADR 0017, `docs/MONETIZATION_ENGINE.md`) |
| D07-28 | Ad interest model | Per-person interest vector built only from ad-eligible events (D05-06), time-decayed, updated within 60 seconds of a new event; withdrawn consent empties it | NOT_STARTED | P2 | Added from `docs/MONETIZATION_ENGINE.md` (2026-12-04) |
| D07-29 | Ad retrieval | Approximate nearest-neighbour search (pgvector HNSW) narrows every live ad to at most 500 candidates in under 10 ms at p95, recall at least 0.95 against exact search, benchmarked at 100,000 ads | NOT_STARTED | P2 | Added from `docs/MONETIZATION_ENGINE.md` (2026-12-04) |
| D07-30 | Multi-task ad ranking and ad quality | Predicts click, conversion, hide and dwell; an ad quality score from hides and reports enters the auction as total value; log-loss and calibration tested | NOT_STARTED | P2 | Added from `docs/MONETIZATION_ENGINE.md` (2026-12-04) |
| D07-31 | Product catalogue ads | Advertiser and affiliate product feeds; one ad card shows 1, 4 (2x2) or 6 (2x3) products, chosen per person and moment (property: count in {1, 4, 6}); prices and stock refreshed; labelled Sponsored | NOT_STARTED | P2 | Added from `docs/MONETIZATION_ENGINE.md` (2026-12-04); products per card by ADR 0028 (2026-12-07) |
| D07-32 | Exploration for new ads | Thompson sampling with a capped exploration share so new ads learn without lowering revenue more than a set amount, shown in simulation | NOT_STARTED | P3 | Added from `docs/MONETIZATION_ENGINE.md` (2026-12-04) |
| D07-33 | Ad decision latency | Retrieval, ranking, auction and pacing together under 40 ms at p95 inside the feed budget, benchmarked with 100,000 people and 100,000 ads | NOT_STARTED | P2 | Added from `docs/MONETIZATION_ENGINE.md` (2026-12-04) |
| D07-34 | Advertiser console | Self-serve accounts, campaigns, objectives, budgets, moment targeting, creative upload with review (D07-20) and reports from the money ledger (D07-18) | NOT_STARTED | P2 | Added from `docs/MONETIZATION_ENGINE.md` (2026-12-04) |
| D07-35 | Model ladder by data size | Written thresholds for moving from logistic regression to gradient-boosted trees to two-tower and sequence models; each step must win offline log-loss and an online A/B test | NOT_STARTED | P3 | Added from `docs/MONETIZATION_ENGINE.md` (2026-12-04) |
| D07-36 | Invalid-traffic filtration | General and sophisticated invalid traffic (bots, click farms, self-clicks) is filtered before any impression or click is billed, as MRC's invalid-traffic guidelines set out; filtered events are kept a year for audit; tested with simulated bot traffic | NOT_STARTED | P2 | Added from `docs/standards/BIG_THREE_PARITY.md` E13 (2026-12-05). Gap: Wave 4. |
| D07-37 | Ads in the draft deck | One sponsored card per 4 to 5 drafts, none in slots 1 to 4 of a batch or when a batch has fewer than 5, no daily cap per person (the same-ad cap of D07-11 applies); labelled "Sponsored" with a distinct frame; the post gesture does nothing on it and it is never stored as a draft; never chosen from the drafts or captures on screen (no reflection); only for verified adults (D09-11); tests for each | NOT_STARTED | P2 | Added by ADR 0023 (2026-12-06); spacing and cap by ADR 0028 (2026-12-07). Gap: Wave 4, with the ad stack. |
| D07-38 | Three ad formats | Single image or video, 4-image carousel grid and 6-image collection, each with a "Sponsored" label, advertiser name and "Not interested"; rendered in the draft deck and the Friends feed; accessible (WCAG 2.2) and within the speed budget | NOT_STARTED | P2 | Added by ADR 0023 (2026-12-06). Gap: Wave 4, with the ad stack. |
| D07-39 | Ad model measures | Ad models serve only on normalized entropy, calibration error at most 2% after calibrators, and online lift, never accuracy; gates tested | NOT_STARTED | P2 | Added by ADR 0024 (2026-12-06). Gap: Wave 4, with the ad stack. |

## D08 — Security and cryptography

| ID | Requirement | Acceptance gate | Status | Phase | Evidence or gap |
|---|---|---|---|---|---|
| D08-01 | Row-level security everywhere | Every table has FORCE RLS; request roles cannot bypass it; cross-user tests fail closed | VERIFIED_100 | P1 | `db/test/rls.test.ts` Review of slice 2, M2 (ADR 0030): `echo_definer`'s default privileges revoke EXECUTE from PUBLIC (migration 0013); `rls.test.ts` "PUBLIC may execute no app function, and a function a later migration creates as echo_definer is no exception". Green in CI run 47716876809 on `d105c9e` (all 17 jobs; 596 of 596 planted bugs). |
| D08-02 | Identity per transaction | User id set with `SET LOCAL` and gone after the transaction | VERIFIED_100 | P1 | `rls.test.ts` "identity does not outlive the transaction" |
| D08-03 | Passkeys on the web | Register, sign in, forged responses fail | VERIFIED_100 | P1 | API tests and Chrome virtual authenticator e2e |
| D08-04 | OAuth with PKCE | Single-use state, bound to the starting browser | VERIFIED_100 | P1 | `api.test.ts` against a local provider |
| D08-05 | Real sign-in providers | Sign in with Apple (with private relay email) and Google work end to end | EXTERNAL_BLOCKED | P2 | Needs developer accounts and a domain |
| D08-06 | Recovery codes | Hashed, single-use codes restore access when every passkey is lost | VERIFIED_100 | P1 | CI run 46927197331 on `e407d11`, all jobs green. `/v1/auth/recovery*`, add-a-passkey; API, database and web e2e with the passkey wiped; phone e2e |
| D08-07 | Step-up within 300 seconds | Export, deletion and extension tokens need a recent sign-in of the same account | VERIFIED_100 | P1 | `api.test.ts` step-up tests |
| D08-08 | Passkeys on the phone | Native passkey sign-in on iOS and Android | EXTERNAL_BLOCKED | P2 | Needs a domain for associated domains |
| D08-09 | Rate limits | Per class and per person, plus sign-in per address | VERIFIED_100 | P1 | `api.test.ts` limit tests. Re-review of slice 5, N-M1 (ADR 0030 amendment): signed-out limits key on the client, an IPv4 address or an IPv6 /64 (`domain/clientKey.ts`); `security-log.test.ts` "a flood from 1,000 addresses in one IPv6 /64 is one client" and "the client key". Green in CI run 47743453024 on `24d9a95` (all 17 jobs; 616 of 616 planted bugs). |
| D08-10 | Security headers | HSTS with preload, COOP, CORP, CSP, Permissions-Policy, nosniff, and `/.well-known/security.txt` | VERIFIED_100 | P1 | CI green (run 46927197331) for the headers. Slice 2 of Wave 5A: `/.well-known/security.txt` (RFC 9116) is served by every server with Contact (GitHub private vulnerability reporting by default, `ECHO_SECURITY_CONTACT` to change), Expires under a year, Policy and Canonical (`apps/api/src/domain/disclosure.ts`; `api.test.ts` "security.txt (RFC 9116) with a contact and a policy on every server"). Proven in CI run 47681026610 on `eca27cc` (all 16 jobs green). |
| D08-11 | Session cookies and CSRF | `__Host-` cookie, HttpOnly, Secure, Lax; cross-site writes refused | VERIFIED_100 | P1 | `api.test.ts` |
| D08-12 | Title hijack defense | Nobody else chooses the title on my card | VERIFIED_100 | P1 | `api.test.ts` |
| D08-13 | SSRF defense | Any server-side fetch blocks private, local and metadata addresses | VERIFIED_100 | P2 | CI run 47183935773 on `ca26eae`, all jobs green. `safeFetch` (`apps/api/src/infrastructure/adapters/http/safeFetch.ts`): https on 443 only; every resolved address must be public (private, loopback, link-local and metadata, CGNAT, multicast, reserved, IPv4-mapped, IPv4-translated, NAT64, 6to4, Teredo refused); lookup pinned against DNS rebinding, proven on a real TLS socket (a `rebind.test` certificate no DNS answers; that test found the pin broken on Node 24 and it was fixed, ADR 0011); redirects re-checked; one total deadline for the whole fetch, size cap while streaming, type limit. 60 tests in `apps/api/test/ssrf.test.ts` (one property), 14 mutations caught. No production caller yet |
| D08-14 | Tamper-evident audit chain | SHA-256 chain, safe under concurrency, detects tampering | VERIFIED_100 | P1 | `rls.test.ts`; external anchor missing (E-10) |
| D08-15 | Development sign-in locked out of production | Server refuses to start; production bundle lacks the code | VERIFIED_100 | P1 | `devAuth.test.ts`, `production-bundle.test.ts` |
| D08-16 | DNS perimeter | DNSSEC, CAA, SPF `-all`, DMARC reject | EXTERNAL_BLOCKED | P2 | Needs a domain |
| D08-17 | OWASP ASVS 5.0 level 2 | Every requirement mapped to a test or a written exception | NOT_STARTED | P3 | None |
| D08-18 | OWASP MASVS L1 for the phone app | Every requirement mapped to a test or a written exception | NOT_STARTED | P3 | None |
| D08-19 | Independent security audit | Ten-phase multi-agent audit ends with no critical or high findings | NOT_STARTED | P4 | Only a self-review so far |
| D08-20 | Access Transparency for staff | Every staff read of a person's data in `/ops` or `/owner` writes a record the person can see; the most sensitive actions need a second staff approval; tests prove both | NOT_STARTED | P2 | Added from `docs/BIGTECH_MASTER_PROMPT.md` (crosswalk 2026-12-04). Gap: nothing built. |
| D08-21 | Audit chain anchored outside the database | A signed daily hash of the audit chain is published to a write-once store behind a port; a test shows a rewritten chain no longer matches its anchor | NOT_STARTED | P3 | Added from `docs/BIGTECH_MASTER_PROMPT.md` (crosswalk 2026-12-04). Gap: chain exists (D08-14), anchor does not. |
| D08-22 | Envelope encryption through a KMS port | Sensitive tokens and exports are encrypted with data keys wrapped by a key-management port (local fake now); rotation runbook and test | NOT_STARTED | P3 | Added from `docs/BIGTECH_MASTER_PROMPT.md` (crosswalk 2026-12-04). Gap: nothing built. |
| D08-23 | OAuth security practice | Connections to outside services follow RFC 9700: PKCE, exact redirect matching, refresh-token rotation; web tokens never in `localStorage` (backend-for-frontend cookies); a test for each | NOT_STARTED | P2 | Added from `docs/standards/BIG_THREE_PARITY.md` S26 (2026-12-05). Gap: Wave 6. |
| D08-24 | Vulnerability handling | Every dependency and image CVE triaged by CVSS 4.0, EPSS and CISA KEV with written fix deadlines (KEV within 48 hours); a disclosure policy behind `security.txt`; a drill of the EU Cyber Resilience Act 24-hour report before EU launch | PARTIAL | P2 | Disclosure policy with safe harbour, reply and fix times and 90-day coordinated disclosure (`SECURITY.md`, served at `/security-policy`, named by security.txt `Policy:`; PG-01, PG-02; `api.test.ts` "serves the disclosure policy"). Gap: CVE triage by CVSS 4.0, EPSS and KEV with deadlines; the EU 24-hour drill (Wave 6). |

## D09 — Privacy engineering and legal compliance

| ID | Requirement | Acceptance gate | Status | Phase | Evidence or gap |
|---|---|---|---|---|---|
| D09-01 | Symmetric consent | Three equal choices, same size, none preselected, no way past without choosing | VERIFIED_100 | P1 | Web e2e in Chromium and Firefox; phone e2e |
| D09-02 | Sensitive items need their own consent | Accept all excludes sensitive items | VERIFIED_100 | P1 | API and web e2e |
| D09-03 | Withdrawal as easy as consent | One switch; withdrawal deletes what it covered | VERIFIED_100 | P1 | `rls.test.ts` |
| D09-04 | Global Privacy Control | `Sec-GPC: 1` turns partner sharing off and keeps it off; shown to the person; `/.well-known/gpc.json` | VERIFIED_100 | P1 | API, database and web e2e |
| D09-05 | Consent ledger | Every change recorded with the notice version and readable by the person | PARTIAL | P1 | Consents stored; no notice version or ledger endpoint |
| D09-06 | Itemized notice | Notice lists each purpose and data item before consent | PARTIAL | P1 | Purposes listed; wording not reviewed by counsel |
| D09-07 | Complete export | Export includes every table holding the person's data; a test compares it against the schema | VERIFIED_100 | P1 | CI run 46927197331 on `e407d11`, all jobs green. `app.export_me()`; `api.test.ts` compares sections with every table that references a person |
| D09-08 | Full erasure | Deleting an account removes every row of the person | VERIFIED_100 | P1 | `rls.test.ts` erasure test |
| D09-09 | Account deletion in the phone app | Delete Account in the app, with step-up; public web page for deletion requests | PARTIAL | P1 | Correction: the phone app always had Delete Account, but it failed five minutes after sign-in (no step-up). Now works in development builds (e2e) and `/delete-account` is public. Store builds still need phone passkeys (D08-08) |
| D09-10 | Adults only | Database refuses anyone under 18 | VERIFIED_100 | P1 | `rls.test.ts`; age is self-declared (E-15) |
| D09-11 | Verified age (layered age-assurance port) | Adults only (ADR 0006), shown not declared: store signal first (Apple Declared Age Range, Google Play Age Signals), then the 18+ declaration, then stronger checks where a market requires them (ISO/IEC 27566-1); any internal sign of a minor overrides the store signal and stops processing; age data walled off from ML, analytics and ads and deleted after use; a port with a local fake; no ADR 0020 mechanic reaches a person whose adulthood is not established (tests) | NOT_STARTED | P2 | Launch blocker by ADR 0020 decision 6 (2026-12-05), was EXTERNAL_BLOCKED on a decision; the decision stands, the build starts. Gap: Wave 5A first; vendors need the owner. |
| D09-12 | Grievance tickets | `GRV-YYYYMMDD-XXXX` ids; 24 h, 72 h and 15 day timers | NOT_STARTED | P2 | None |
| D09-13 | DSA statements of reasons | Generated on every moderation action with legal hold and a 14-day appeal | NOT_STARTED | P2 | None |
| D09-14 | DMCA notice and action | Sworn notice, takedown, counter-notice | NOT_STARTED | P2 | None |
| D09-15 | Record of processing | RoPA and DPIA documents; endpoint generated from the schema | NOT_STARTED | P2 | None |
| D09-16 | Inactivity erasure | Accounts inactive for 3 years are erased after notice | NOT_STARTED | P3 | None |
| D09-17 | Differential privacy | HMAC-seeded Laplace noise, cohort floors, Rényi budget ledger; averaging attack test | NOT_STARTED | P3 | None |
| D09-18 | Counsel review | Lawyer approves consent text, privacy policy and terms | EXTERNAL_BLOCKED | P2 | Needs a lawyer |
| D09-19 | Breach notification workflow | A breach record drives notices to people and a report to the Data Protection Board within 72 h (CERT-In 6 h for cyber incidents), with a test of the clock and a runbook | PARTIAL | P2 | `app.incidents` (migration 0012): Annexure I type, the CERT-In deadline (noticed + 6 h) and the DPDP one (+72 h) computed by the database; `incident_reported` records whether it was on time; runbook `docs/runbooks/cert-in-incident.md`; automated drill `scripts/incident-drill.ts` (`db/test/drill.test.ts`). Gap: notices to people and the Board report; counsel confirms timings (D09-18). |
| D09-20 | Outside links in the system browser | Outside links open in `SFSafariViewController`, Chrome Custom Tabs or a new web tab; Echo never injects script into other sites and keeps no link history for ads; tested | NOT_STARTED | P2 | Added from `docs/legal/SESSION_SIGNALS.md` §5 (2026-12-04). Gap: Wave 3. |
| D09-21 | Purpose check at the data-access boundary | Every read, write and outbound call names its purpose, and one without the matching consent is refused before any I/O (the pattern of Meta's Policy Zones); mutation-tested | NOT_STARTED | P2 | Added from `docs/legal/SESSION_SIGNALS.md` §5 (2026-12-04). Gap: Wave 3, before ads in Wave 4. |
| D09-22 | DPDP Consent Manager port | Rule 4: a port, a local fake and a signed webhook; a withdrawal through a Consent Manager acts exactly like one made in Echo | NOT_STARTED | P2 | Added from `docs/legal/SESSION_SIGNALS.md` §5 (2026-12-04). Gap: Wave 5A. |
| D09-23 | Notices in Indian languages | Privacy notice and consent text in English and the Eighth Schedule languages (DPDP s. 5(3)), Telugu, Hindi, Tamil and Kannada first; a check fails on a missing language key | NOT_STARTED | P2 | Added from `docs/legal/SESSION_SIGNALS.md` §5 (2026-12-04). Gap: Wave 5A; texts after counsel (D09-18). |
| D09-24 | Dark-pattern audit | Every consent, purchase, subscription and notification flow, the posting score (ADR 0018) and every ADR 0020 mechanic, checked against India's 13 listed dark patterns (CCPA guidelines 2023) and EDPB deceptive-design guidance; refusing is as easy as accepting and nothing is preselected (tests); a yearly self-audit record | NOT_STARTED | P2 | Added from `docs/standards/BIG_THREE_PARITY.md` L4 (2026-12-05). Gap: Wave 5A. |
| D09-25 | Global law map and market entry gate | `docs/legal/GLOBAL_LAW_MAP.md` lists each market's duties; a market opens only when its row's duties are met and its representatives and registrations exist; volatile items refreshed monthly; a check fails if a market is enabled without its row marked ready | NOT_STARTED | P2 | Added by ADR 0020 (2026-12-05). Gap: Wave 5A. |
| D09-26 | Per-source data-use matrix | Every captured item carries its source; the purpose check (D09-21) refuses uses the source forbids: no Spotify data in model training or ad targeting, Apple Music art in playback contexts only; tests per source | NOT_STARTED | P2 | Added by ADR 0020 (2026-12-05). Gap: Wave 5A. |
| D09-27 | Capture within store rules | Now-playing capture never collects which other apps a person uses for analytics or ads (Apple 5.1.2(iv)); capture stays on the local fake until counsel answers law map question 17 | NOT_STARTED | P2 | Added by ADR 0020 (2026-12-05). Gap: Wave 5A. |
| D09-28 | Sources Echo never reads | The registry refuses email inboxes (only receipts the person forwards, D05-22), health and fitness data (Strava, Health apps), SMS, screen reading and lists of installed or used apps; a test fails if any is added | NOT_STARTED | P2 | Added by ADR 0022 (2026-12-06). Location left this list by ADR 0028 decision 10 (2026-12-07): OS permission, its own consent, regions only for ads, no sensitive places, never sold per person. Gap: Wave 5A; real accounts and devices wait for the owner. |

## D10 — Trust, safety and integrity

| ID | Requirement | Acceptance gate | Status | Phase | Evidence or gap |
|---|---|---|---|---|---|
| D10-01 | Block | Ends the connection both ways; no adding back; hides cards and messages | VERIFIED_100 | P1 | `rls.test.ts`, `api.test.ts` |
| D10-02 | Mute | Private; hides a person's cards and messages from me only | VERIFIED_100 | P1 | `rls.test.ts`, `api.test.ts` |
| D10-03 | Report | Cards, messages and people; snapshot; one open report per item; survives deletion | VERIFIED_100 | P1 | `rls.test.ts` |
| D10-04 | Safety controls in both apps | Report, mute and block reachable from the feed on phone and web | VERIFIED_100 | P1 | Web and phone e2e |
| D10-05 | Ids cannot be probed | Strangers cannot be blocked, muted or reported | VERIFIED_100 | P1 | `rls.test.ts` |
| D10-06 | Blocks reach every surface | Blocked people absent from feed, threads, collisions, Duo and Trio | PARTIAL | P1 | Feed and threads done; Duo and Trio not built (renamed by ADR 0018) |
| D10-07 | Moderator console | Role-gated queue; every action audited | VERIFIED_100 | P1 | CI run 46927197331 on `e407d11`, all jobs green. `app.moderators`, `mod_queue`, `mod_resolve`, web queue; API, database and web e2e. No suspension yet |
| D10-08 | Community guidelines and terms at sign-up | Accepted before first use (Apple guideline 1.2) | VERIFIED_100 | P1 | CI run 46927197331 on `e407d11`, all jobs green. Terms version required at sign-up and re-asked when it changes; texts are drafts (D09-18) |
| D10-09 | Filter on takes | Toxicity and personal-data filter on one-line takes, in several languages | NOT_STARTED | P2 | None |
| D10-10 | Multi-language sensitive detection | Sensitive items detected beyond English | VERIFIED_100 | P3 | CI run 47183935773 on `ca26eae`, all jobs green. Secrets and special categories in Hindi, Marathi, Bengali, Telugu, Tamil, Kannada, Malayalam, Spanish, Portuguese, French and German, with native digits; ordinary titles in those languages pass. `packages/shared/test/multilingual.test.ts` (one property), 5 mutations caught |
| D10-11 | Sybil-resistant trust | Dinic max-flow; 1,000-bot attack stays under the cut bound | NOT_STARTED | P2 | None |
| D10-12 | Fraud detection | Click and conversion fraud rules with replay protection | NOT_STARTED | P3 | None |
| D10-13 | Image deduplication | 64-bit dHash or pHash | NOT_STARTED | P3 | No media uploads exist |
| D10-14 | CSAM scanning | PhotoDNA or equivalent before any media upload | EXTERNAL_BLOCKED | P3 | Needs approval; no uploads exist |
| D10-15 | Duo and Trio anti-stalking | 30-day cooldown; no re-match after a block, for Duo and every pair in a Trio | NOT_STARTED | P2 | Widened by ADR 0018 |
| D10-16 | Account integrity | Reserved handles, Unicode lookalike-handle check, rate-limited sign-up and impersonation reports, each with a negative test | NOT_STARTED | P2 | Added from `docs/BIGTECH_MASTER_PROMPT.md` (crosswalk 2026-12-04). Gap: nothing built. |
| D10-17 | Synthetic media and takedown clocks | AI-made or altered media is labelled; C2PA credentials survive the media pipeline; takedown clocks are enforced and tested as India's amended IT Rules set them (exact hours confirmed with counsel) and 48 hours for intimate images under the US TAKE IT DOWN Act before US launch | NOT_STARTED | P2 | Added from `docs/standards/BIG_THREE_PARITY.md` L2, L15, L20 (2026-12-05). Gap: Wave 5A. |
| D10-18 | Confusable handles | Handles and display names are checked with the Unicode UTS #39 confusables skeleton and mixed-script rules; one that looks like an existing handle or a verified name is refused; tested with Indic and Latin lookalikes | NOT_STARTED | P2 | Added from `docs/standards/BIG_THREE_PARITY.md` E5 (2026-12-05). Gap: Wave 5A. |

## D11 — CI/CD, supply chain and quality

| ID | Requirement | Acceptance gate | Status | Phase | Evidence or gap |
|---|---|---|---|---|---|
| D11-01 | Frozen installs | `npm ci --ignore-scripts` in every job | VERIFIED_100 | P1 | `.github/workflows/ci.yml` |
| D11-02 | Pinned actions | Every action pinned to a commit | VERIFIED_100 | P1 | `ci.yml` |
| D11-03 | Typecheck and lint everywhere | API, web, extension and mobile | VERIFIED_100 | P1 | `ci.yml` |
| D11-04 | Real Postgres 17 in CI | Database tests on a fresh cluster | VERIFIED_100 | P1 | `ci.yml` |
| D11-05 | Deterministic concurrency tests | Races forced, not timed; each seen to fail with its lock removed | VERIFIED_100 | P1 | Lock tests in `rls.test.ts` |
| D11-06 | Six charter invariants | fast-check properties for privacy, one card and collisions, firewall, AS OF JOIN, privacy budgets, ad budgets | PARTIAL | P3 | 2 of 6 exist |
| D11-07 | Fail-closed mutation testing | Runner refuses a failing baseline; every mutation caught | VERIFIED_100 | P1 | CI run 47199487626 on `80de8e3`, all 12 jobs green: 287 of 287 in eight shards; the runner prints the failing baseline when it refuses to start |
| D11-08 | Three browser engines | Chromium, Firefox and WebKit with axe | VERIFIED_100 | P1 | CI run 47113903676 on `8fc0bab`, all eight jobs green. 61 of 61 axe scans clean across Chromium, Firefox and WebKit |
| D11-09 | Green CI on the branch head | All jobs pass on the latest commit | VERIFIED_100 | P1 | CI run 47199487626 on `80de8e3`, all 12 jobs green (Wave 2B final review); each wave's close-out names its own run in `docs/WORK_LOG.md` |
| D11-10 | Native end-to-end tests | Maestro flows on iOS and Android | PARTIAL | P2 | Seven Maestro flows in `apps/mobile/.maestro`, written; to be run on the owner's iPhone and Android phone |
| D11-11 | Cloud builds | EAS builds for both platforms in CI | EXTERNAL_BLOCKED | P2 | Needs an Expo account |
| D11-12 | SBOM | CycloneDX SBOM kept as a build artifact | VERIFIED_100 | P1 | CI run 47113903676 on `8fc0bab`, all eight jobs green. CycloneDX SBOM uploaded with the reports artifact (`reports/sbom.cdx.json`) |
| D11-13 | Build provenance | SLSA provenance with SHA-256 digests | NOT_STARTED | P2 | None |
| D11-14 | Secret and licence scanning | Full-history secret scan and licence allowlist in CI | VERIFIED_100 | P1 | Full-history gitleaks 8.30.1 (pinned by SHA-256) over every commit of every branch in the `secret-scan` CI job; licence allowlist and reviewed install scripts on the lockfile (`scripts/supply-chain.ts`, `npm run check`). Local run: 88 commits, no leaks. `secret-scan` green in CI run 47681026610 on `eca27cc` (all 16 jobs green). The scan went red on `03fe663` (Google's own page keys, review of slice 2 H1); one fingerprint with its reason in `.gitleaksignore` (`ae42705`), green again in CI runs 47696990413 and 47716876809. Re-review of slice 5, N-L1: the job uploads its redacted JSON report (`secret-scan-report`), and `npm run check` refuses an ignore entry that is not a full fingerprint or has no reason above it (`scripts/secrets-ignore.ts`, `secrets-ignore.test.ts`). Green in CI run 47743453024 on `24d9a95` (all 17 jobs; 616 of 616 planted bugs). |
| D11-15 | Vulnerability gate | `npm audit` fails on high severity | VERIFIED_100 | P1 | `ci.yml` |
| D11-16 | Progressive rollout | Rings of 1, 5, 25 and 100 percent with automatic rollback on SLO breach | NOT_STARTED | P2 | None |
| D11-17 | Fuzzing | Fuzz targets for every parser (share payloads, URLs, event JSON) run for a fixed time in CI | NOT_STARTED | P4 | Added from `docs/BIGTECH_MASTER_PROMPT.md` (crosswalk 2026-12-04). Gap: nothing built. |
| D11-18 | Real-device test matrix | A written device matrix (low-end Android, oldest supported iPhone, tablet, RTL and Indic locales, largest text) and a record per release of what ran on which device | NOT_STARTED | P2 | Added from `docs/BIGTECH_MASTER_PROMPT.md` (crosswalk 2026-12-04). Gap: only ad hoc checks on the owner's phones. |
| D11-19 | Repository governance | Branch protection on `main` (CI required, no force push), CODEOWNERS for migrations and security code, automated dependency updates | NOT_STARTED | P2 | Added from `docs/BIGTECH_MASTER_PROMPT.md` (crosswalk 2026-12-04). Gap: nothing set up. |
| D11-20 | Static and dynamic security scans | CodeQL or Semgrep and an OWASP ZAP baseline scan on every push, failing on high findings; the seven-doors test (`/.env`, `/.env.local` and `/.git/config` return 404, no secrets in client bundles, every route refuses a request without a session, id swaps never leak, admin routes refuse non-moderators, production refuses plain HTTP) | VERIFIED_100 | P2 | CodeQL default setup plus the `codeql-gate` job (fails on any open high or critical alert of this commit; `scripts/security-gates.ts`); OWASP ZAP 2.16.1 baseline (pinned by digest) in the `zap` job, failing on High and on a report with no scan of the target; the seven doors in `api.test.ts` "the seven doors (D11-20)" plus door 2 in `e2e/web.spec.ts` and `e2e/mobile.spec.ts`. Local ZAP run: 0 High, 0 Medium. Proven both ways: `codeql-gate` failed on open high alerts #10 and #11 in CI run 47637608814 on `ee3da55`, and passed once they were fixed, in CI run 47681026610 on `eca27cc` (all 16 jobs green); `zap` green there too. Review of slice 2, L5 (ADR 0030): the `zap` gate also fails on a Medium alert not accepted with a reason in `.github/zap-rules.tsv` (empty; `scripts/test/security-gates.test.ts`). The authenticated scan is Wave 6. Green in CI run 47716876809 on `d105c9e` (all 17 jobs; 596 of 596 planted bugs). |
| D11-21 | Dependency updates verified | Every automated dependency update runs the full CI, mutation shards included, before merge; never auto-merged; a new transitive package with an install script is flagged for review | PARTIAL | P2 | `.github/dependabot.yml` (npm and Actions, weekly); `scripts/supply-chain.ts` fails `npm run check` if a workflow auto-merges, an action is not pinned to a full SHA, or a package gains an install script not on the reviewed list; every pull request runs the full CI with the mutation shards. Gap: CodeQL does not run on Dependabot pull requests, so `codeql-gate` fails closed on them after 20 minutes (PR 1, run 47637680269); no update can pass the full CI yet. |
| D11-22 | Flaky-test policy | No automatic retries that hide failures; a flake or crash is fixed at its cause; part of a test leaves an engine's blocking set only under ADR 0016 (reproduced outside cause, bug link, 90-day expiry, a non-blocking job that still counts it); every skipped test has a written reason that a check reads | VERIFIED_100 | P2 | The quarantine registry, its expiry check and the non-blocking job (ADR 0016, CI run 47395455814). Slice 2: `scripts/skips.ts` (`npm run check`) refuses `.only`, `.todo`, `.fixme`, `skipIf`, a skip without a written reason and any runner retry. Green in CI run 47681026610 on `eca27cc` (all 16 jobs green). |
| D11-23 | Standards register enforced | Every Tier 1 source of `docs/standards/BIG_THREE_PARITY.md` has its own file with one row per requirement; row counts match the counts recorded at import; a row with no test, control or written exception fails `npm run check` | PARTIAL | P2 | `scripts/standards.ts --check` (`npm run check`): five imported sources, 501 rows, every row mapped to a control or a written exception. Gap: 73 of 78 Tier 1 sources have no file yet. |
| D11-24 | Standards imported, not typed | Sources with an official machine-readable list (ASVS, MASVS, WCAG, CWE, SSDF, OpenSSF Scorecard, SPDX) are imported by a script that records the source version and a hash; the check re-verifies the import | PARTIAL | P2 | ASVS 5.0.0, MASVS 2.1.0, CWE Top 25 2025, OpenSSF Scorecard 5.7.0 and WCAG 2.2 imported by `scripts/standards.ts --import`, raw files hashed in `docs/standards/IMPORTS.json` and re-verified by the check. Gap: SSDF and SPDX. |

## D12 — Reliability and disaster recovery

| ID | Requirement | Acceptance gate | Status | Phase | Evidence or gap |
|---|---|---|---|---|---|
| D12-01 | Health probes | `/healthz` for liveness and `/readyz` checking the database | VERIFIED_100 | P1 | CI run 46927197331 on `e407d11`, all jobs green. `/healthz` without the database, `/readyz` with a 2 s limit |
| D12-02 | Written SLOs | 99.9 percent availability, feed p95 under 150 ms, capture p95 under 50 ms, with error budgets | NOT_STARTED | P2 | None |
| D12-03 | Burn-rate alerts | Fast and slow burn alerts on each SLO | NOT_STARTED | P2 | None |
| D12-04 | Timeouts everywhere | Every outbound call and query has a timeout; tested with a slow fake | NOT_STARTED | P1 | None |
| D12-05 | Retries with backoff | Exponential backoff with jitter in clients and workers | NOT_STARTED | P2 | None |
| D12-06 | Circuit breakers | External providers isolated; AI quota exhaustion falls back without errors | NOT_STARTED | P3 | No external providers yet |
| D12-07 | Load shedding | Overload returns 429 or 503 with `Retry-After` | PARTIAL | P2 | Rate limits return 429; no overload shedding |
| D12-08 | Graceful shutdown | In-flight requests finish on SIGTERM | VERIFIED_100 | P1 | CI run 46927197331 on `e407d11`, all jobs green. Test starts the real server, sends SIGTERM mid-request; request completes, exit 0 |
| D12-09 | Backups and restore drill | Point-in-time restore rehearsed every quarter | EXTERNAL_BLOCKED | P2 | No hosted database |
| D12-10 | Chaos tests | Database loss and slowness injected; API degrades cleanly | NOT_STARTED | P3 | None |
| D12-11 | Load tests | k6 to 10 times target load; capacity ceiling recorded | NOT_STARTED | P3 | None |
| D12-12 | Runbooks | Failover, key rotation, traffic surge and urgent takedown | NOT_STARTED | P2 | None |
| D12-13 | Cold-start masking | Free-tier spin-down hidden by edge cache | EXTERNAL_BLOCKED | P2 | Needs hosting |
| D12-14 | Incident response and on-call | On-call rota and paging, incident roles, status page, blameless postmortem template, tested with one drill | PARTIAL | P2 | On-call rota `docs/runbooks/on-call.json` with `onCall` (a week each); detection rules page through `PagerPort` (webhook or log); incident roles and a blameless postmortem template in `docs/runbooks/cert-in-incident.md`; automated drill on every push (`db/test/drill.test.ts`). Gap: a second person on the rota, a status page, a timed tabletop with a person. Review of slice 2, M4 and L8 (ADR 0030): detection drains a backlog an hour at a time, pages DETECTION_LAG past 15 minutes and claims with SKIP LOCKED (`db/test/security-log.test.ts` "after 3 hours down ...", "a second server never waits ..."; `apps/api/test/security-log.test.ts` "after 3 hours down, detection pages DETECTION_LAG ...", "the worker runs detection with catch-up on every tick"). Green in CI run 47716876809 on `d105c9e` (all 17 jobs; 596 of 596 planted bugs). |
| D12-15 | Certificate automation | Certificates renew automatically by ACME well before expiry, with alerts at 14 and 7 days; no leaf or intermediate pinning in the apps; renewal tested against a local ACME server | NOT_STARTED | P2 | Added from `docs/standards/BIG_THREE_PARITY.md` S24 (2026-12-05). Gap: Wave 6; going live needs a domain. |

## D13 — Observability and dashboards

| ID | Requirement | Acceptance gate | Status | Phase | Evidence or gap |
|---|---|---|---|---|---|
| D13-01 | Structured logs without personal data | JSON logs; a test proves tokens, emails and handles are redacted | VERIFIED_100 | P1 | CI run 46927197331 on `e407d11`, all jobs green. JSON logs with path, status and id only; test checks codes, tokens, cookies and addresses are absent |
| D13-02 | Correlation ids | Every response carries a request id that appears in its log lines | VERIFIED_100 | P1 | CI run 46927197331 on `e407d11`, all jobs green. `x-request-id` on every response; valid incoming ids kept |
| D13-03 | Tracing | OpenTelemetry spans across API and database | NOT_STARTED | P3 | None |
| D13-04 | Metrics | Rate, errors and duration per route | NOT_STARTED | P2 | None |
| D13-05 | Crash reporting | Symbolicated iOS and Android crashes and ANRs | NOT_STARTED | P2 | None |
| D13-06 | Real-user monitoring | Web vitals and dropped frames from consenting clients | NOT_STARTED | P3 | None |
| D13-07 | Operations console | `/ops`: health, moderation queue, audit chain check | NOT_STARTED | P2 | None |
| D13-08 | Owner dashboard | `/owner`: DAU, WAU, MAU, retention, forecasts | NOT_STARTED | P3 | None |
| D13-09 | Audit chain verification | One call verifies the whole chain | PARTIAL | P2 | Verified in tests; no endpoint |
| D13-10 | Log retention and access | Retention period and who may read logs, enforced | PARTIAL | P2 | Security log: rows 1 year, identifying fields 180 days, floors enforced by CHECKs; read only by `echo_security_reader` through `app.security_events_read` with a reason, each read in the audit chain (`db/test/security-log.test.ts`). Gap: retention of the request logs at the host. Review of slice 2, L7 (ADR 0030): reading wrapped keys (`app.security_keys`) needs a reason and at most 31 days and is in the audit chain (`db/test/security-log.test.ts` "reading wrapped keys needs a reason ..."); the retention floors are proven by behaviour with the CHECKs dropped (L2). Green in CI run 47716876809 on `d105c9e` (all 17 jobs; 596 of 596 planted bugs). |
| D13-11 | In-app feedback | A feedback entry in both apps sends app version, OS and a redacted log; test proves no personal data leaves unredacted | NOT_STARTED | P2 | Added from `docs/BIGTECH_MASTER_PROMPT.md` (crosswalk 2026-12-04). Gap: nothing built. |
| D13-12 | CERT-In readiness | Server clocks synced to NIC or NPL time sources; a separate security log in India (ADR 0019): identifying fields crypto-shredded at 180 days, pseudonymous rows kept 1 year (also DPDP Rule 8(3)), both floors enforced by the database; a 6-hour incident report drill (with D09-19); a point of contact recorded | PARTIAL | P2 | `app.security_events` (migration 0012, ADR 0019): closed event list, keyed-hash subject, address and agent sealed under per-day keys that are destroyed at 180 days, rows kept 365, floors in CHECKs, a fast-check property over both jobs; production refuses a non-Indian `SECURITY_LOG_REGION`; drill `scripts/incident-drill.ts`. Gap: clock offset probe (decision 9); the Point of Contact (owner). Review of slice 2 fixes (ADR 0030, migration 0013): repeated refusals aggregated per client and minute with a `repeats` count (`security-log.test.ts` "a flood of 1,000 refusals from one client is two rows ..."); the key day judged in UTC under any session zone and the test server's zone pinned ("judges the key day in UTC whatever the session's time zone"), with a CI job in Asia/Kolkata ("database in IST"); the OAuth callback logs STEP_UP, STEP_UP_FAILED or nothing by its own outcome (`api.test.ts` OAuth PKCE). Green in CI run 47716876809 on `d105c9e` (all 17 jobs; 596 of 596 planted bugs). Re-review of slice 5 (ADR 0030 amendment, migration 0014): refusals counted per IPv4 address or IPv6 /64 (N-M1); a claim ends 30 s before now, so an event committing across a claim is judged once (`db/test/security-log.test.ts` "an event that commits just after a claim", N-L2); at most 4 log writes at once ("a flush of 10,000 held counts", N-L3); one DETECTION_LAG page per outage, at most every 15 minutes ("two servers behind at once", "the lag page repeats at most every 15 minutes", N-L4). Green in CI run 47743453024 on `24d9a95` (all 17 jobs; 616 of 616 planted bugs). |

## D14 — Discovery, growth, SEO, GEO and ASO

| ID | Requirement | Acceptance gate | Status | Phase | Evidence or gap |
|---|---|---|---|---|---|
| D14-01 | Canonical public URLs | `/c/{id}` and `/trend/{region}/{slug}`; private routes `noindex` | NOT_STARTED | P2 | None |
| D14-02 | robots.txt | Search and AI-search crawlers allowed on public pages only; private paths disallowed; test | NOT_STARTED | P2 | None |
| D14-03 | llms.txt | Index of public, anonymized pages | NOT_STARTED | P2 | None |
| D14-04 | Structured data | Schema.org JSON-LD that validates | NOT_STARTED | P2 | None |
| D14-05 | Sitemaps | Per-category XML sitemaps updated incrementally | NOT_STARTED | P2 | None |
| D14-06 | Link previews | Dynamic OpenGraph images for WhatsApp, iMessage and X | NOT_STARTED | P2 | None |
| D14-07 | Share cards | 9:16 and 1:1 images at high resolution | NOT_STARTED | P2 | None |
| D14-08 | Deferred deep links | New installs land in the shared thread | NOT_STARTED | P2 | None |
| D14-09 | Citation-ready summaries | Trend pages show a dated summary with cohort counts of at least 25 | NOT_STARTED | P3 | None |
| D14-10 | Store metadata | Name, subtitle, keywords and descriptions within length limits | NOT_STARTED | P2 | None |
| D14-11 | Store screenshots and video | From real devices | NOT_STARTED | P2 | None |
| D14-12 | Review prompt | Only at a delight moment, never at launch or after an error | NOT_STARTED | P3 | None |
| D14-13 | Gated push | Push throttled by measured uplift | NOT_STARTED | P3 | None |
| D14-14 | Referrals | Referral attribution with abuse caps | NOT_STARTED | P3 | None |
| D14-15 | Contact-based invites | At sign-up, after a prominent disclosure (Apple 5.1.1, Play User Data policy), contacts are hashed on the device and matched; numbers of people who are not users are never stored; unmatched hashes deleted at once (tests) | NOT_STARTED | P2 | Added by ADR 0020 (2026-12-05). Gap: Wave 5A. |

## D15 — Store release, FinOps, i18n and readiness

| ID | Requirement | Acceptance gate | Status | Phase | Evidence or gap |
|---|---|---|---|---|---|
| D15-01 | App Store privacy labels | Generated from the event catalogue; reviewed against runtime | NOT_STARTED | P2 | None |
| D15-02 | Play Data Safety form | Generated from the same catalogue | NOT_STARTED | P2 | None |
| D15-03 | App Tracking Transparency | Prompt before any cross-app identifier is read | NOT_STARTED | P2 | Needs a native build |
| D15-04 | Reviewer access | Demo account and review notes that show block, report and deletion | NOT_STARTED | P2 | None |
| D15-05 | No restricted Android permissions | CI reads the built manifest and fails on restricted permissions | NOT_STARTED | P2 | None |
| D15-06 | App integrity | Play Integrity and App Attest checked on sensitive calls | NOT_STARTED | P3 | None |
| D15-07 | Beta tracks | TestFlight and Play closed testing (12 testers for 14 days for new personal accounts) | EXTERNAL_BLOCKED | P2 | Needs developer accounts |
| D15-08 | Strings in catalogues | All UI text in ICU message files; lint rejects literal copy in components | NOT_STARTED | P1 | All copy is inline |
| D15-09 | Indic and RTL scripts | Telugu, Hindi, Tamil, Kannada and RTL render without clipping | NOT_STARTED | P3 | None |
| D15-10 | Cost model | Measured cost per million requests; 1k to 10M user table | NOT_STARTED | P3 | Nothing deployed |
| D15-11 | Vendor exit | Runs on plain Postgres 17 and a plain Node host with no vendor code | PARTIAL | P2 | Tests run on plain Postgres; no hosting chosen |
| D15-12 | Legal entity and officers | Company, Grievance Officer, privacy policy and terms published | EXTERNAL_BLOCKED | P2 | Product owner |
| D15-13 | SOC 2 and bug bounty | Readiness checklist and programme | EXTERNAL_BLOCKED | P4 | Product owner |
| D15-14 | AI disclosures | Store disclosure of any AI features and data they use | NOT_STARTED | P3 | No AI features yet |
| D15-15 | Apple privacy manifest | `PrivacyInfo.xcprivacy` declares collected data, tracking domains and Required Reason APIs, and a CI check keeps it equal to the event catalogue | PARTIAL | P2 | Added from `docs/BIGTECH_MASTER_PROMPT.md` (crosswalk 2026-12-04). Built: `privacyManifests` in `apps/mobile/app.config.ts`. Gap: no check against the event catalogue. |
| D15-16 | Release policy | The API sends a minimum supported app version and the app shows an update screen below it; kill switches turn features off without a release; over-the-air updates only for JS fixes; phased store rollout | NOT_STARTED | P2 | Added from `docs/BIGTECH_MASTER_PROMPT.md` (crosswalk 2026-12-04). Gap: nothing built (flags exist, D01-11). |
| D15-17 | Outbound messages | Email from Echo passes SPF, DKIM and DMARC alignment, with RFC 8058 one-click unsubscribe on digests; if Echo sends SMS in India, headers and templates are DLT-registered (TRAI); tested against a local mail sink | NOT_STARTED | P2 | Added from `docs/standards/BIG_THREE_PARITY.md` E6, L7 (2026-12-05). Gap: Wave 5A; live sending needs a domain. |

## Map from the 18-domain roadmap

The roadmap numbers its domains without naming all of them; these names are inferred from its weekly plans.

| Roadmap domain | Here |
|---|---|
| #1 Product core | D01 |
| #2 Design system and motion | D02-04 to D02-06, D02-17, D03-05 |
| #3 Native mobile | D02 |
| #4 Web and edge | D03 |
| #5 Identity and auth | D08-03 to D08-08 |
| #6 Data platform and lifecycle | D04 |
| #7 Ingestion | D05-01 to D05-06, D03-11, D02-12, D02-13 |
| #8 ML and taste graph | D06 |
| #9 Experimentation | D06-11 to D06-16 |
| #10 Monetization | D07 |
| #11 Notifications and realtime | D02-15, D02-23, D04-05, D14-13 |
| #12 Deep links and growth | D02-16, D14-06 to D14-08, D14-14 |
| #13 SEO, GEO and ASO | D14 |
| #14 Security | D08 |
| #15 Privacy and legal | D09 |
| #16 Trust and safety | D10 |
| #17 Internationalization | D15-08, D15-09 |
| #18 CI/CD and release | D11, D15-01 to D15-07 |

## Recommended first sprint

The store blockers and open findings that need no account: D09-09 (phone account deletion), D08-06 (recovery codes),
D04-04 (retention worker), D10-07 and D10-08 (moderation queue, guidelines at sign-up), D09-07 (complete export),
D12-01, D12-08 and D13-01 to D13-02 (probes, shutdown, safe logs), D08-10 (HSTS preload, security.txt).
