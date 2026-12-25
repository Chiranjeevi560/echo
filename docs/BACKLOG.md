# Backlog

Ideas and checks that arrive while a wave is running. Nothing here goes into a running wave. At each wave boundary
the advisor schedules items into a wave (or the review) and moves them out of "Unscheduled" (`docs/WORKFLOW.md`).
Standards go to `docs/standards/REGISTER_GAPS.md` instead.

## For the reviewer of the rest of Wave 5A (everything after the commit that adds `docs/reviews/wave-5a-slice-2.md`)

The items of the previous lists were checked in `docs/reviews/wave-5a-slices-1-3.md` §3 and
`docs/reviews/wave-5a-slice-2.md` §3. The list stands for the next review.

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

## Slice 6 of Wave 5A opens with (review `docs/reviews/wave-5a-slice-5-recheck-2.md`, 2026-12-08)

Slice 5 passed every gate (96, 95, 95, 97, 96, 95). Slices are numbered straight through: 1 runner cleanup, 2 demo
mode, 3 prototype fidelity, 4 first review fixes, 5 security, 6 this one, 7 the real-sender rule, 8 KMS and OAuth,
9 session safety. Slice 6 starts with the five Lows and two nits of that review, N2-L2 and N2-L3 first (the builder's
own disclosed residuals): N2-L1 (IPv6 /48 multiplication, NAT64 collapse), N2-L2 (bound the security-log write queue
and count what it sheds), N2-L3 (enforce the 30-second detection hold-back in the database), N2-L4 (check
`gitleaks:allow` comments and `.gitleaks.toml` like `.gitleaksignore`), N2-L5 (guard the premise behind the N-L5
deferral), then the items below. The items marked done in the next section stay as the record.

## Next slice, first step (owner decision 2026-12-07, before anything else in its prompt)

- **The findings of `docs/reviews/wave-5a-slice-2.md` come first.** H1 (the red secret scan), M5 and L9 were closed
  by the advisor in the commit that adds the review: `.gitleaksignore` lists the nine Google page keys of `03fe663`
  with the reason, and the page is kept without its scripts. The builder confirms H1 on the next green run and fixes
  M1 to M4, L1 to L8 and L10 with tests and planted bugs (M3 is the clock bug below).
- **The pgvector optional files have no single run order** (advisor, held back on 2026-12-06 as a blind check of the
  reviewer, which did not report it). `pgvector_definer_grants.sql` must run after `pgvector.sql` and
  `pgvector_definer_owner.sql`, but that order lives only in `db/test/vector.test.ts:47`; no migrate or deploy
  script applies the optional files. A server that runs the owner file without the grant fails `app.similar_entities`
  with "permission denied". Fix: one ordered list that the runner and the test both read, a test that the list
  matches the files, and a planted bug that swaps the order. Medium. Pairs with review L4 (lock `optional/*.sql`).

- **CodeQL on every pull request (Option A, the tougher one).** Replace CodeQL default setup with an advanced-setup
  workflow that runs on push and on every pull request, Dependabot's included (explicit `security-events: write`).
  `codeql-gate` stays unchanged and fail-closed, with no exception for any author (ADR 0016). Prove it both ways on
  one Dependabot pull request (red run and green run on record). Add GitHub dependency review as a required pull
  request check (known vulnerabilities, disallowed licences). Rebase Dependabot PRs 1 to 5 onto the latest commit and
  record their runs against D11-21. Record it in an ADR amending ADR 0016.

- **The security-log test's clock bug** (found 2026-12-07 at 00:51 IST, work log): use the UTC day, as
  `app.security_record` does, not `current_date`; add a test pinned to a time between 00:00 and 05:30 IST and a
  planted bug that swaps UTC for the session date. Then search every test for `current_date` and `now()::date`
  used where the code judges in UTC or IST.

## After slice 2: industrial guards (owner, 2026-12-06: "add all guards and walls")

Words-only rules were broken this week (a `git stash` over uncommitted work; an advisor push that cancelled CI run
47602462395). Each rule becomes a machine guard, recorded in an ADR and in `docs/WORKFLOW.md`:
- Claude Code `PreToolUse` hooks in `.claude/settings.json`: refuse `git stash`, `git checkout -- <file>` over
  uncommitted work, `git add -A` or `git add .`, and a push while a CI run on the branch is in progress.
- Git `pre-commit` and `pre-push` hooks: the same rules for people, plus `npm run check` before a push.
- A GitHub ruleset with required checks, through pull requests and a merge queue, as Google's submit queue and Meta's
  land-blocking checks do.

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

## Pre-launch hardening (ADR 0026, owner decisions 2026-12-06)

Every gap in `docs/reviews/security-gaps-2026-12-06.md` (IDs AB, ID, IF, IN, KD, LR, MO, PG, SC, ST, SW) and
`docs/reviews/ai-panel-gaps-2026-12-06.md` (themes 1 to 11, tests T1 to T20) is fixed before launch, Critical first.
A gap with no matrix control becomes one in the commit that starts its wave; each is closed only with its proof
under the six gates. Law items go to counsel before code. Launch is blocked while any of them is open, and launch
comes only after Wave 5B (ADR 0026 decision 8): ads, ML engines and their gaps are all finished before launch.

**Launch gate from the slice 6 review (S6-L3), blocking launch like the gaps above:** measure how India's mobile carriers
(Jio, Airtel, Vi, BSNL) hand out IPv6 /64s inside a /48 before launch, from real sign-in traffic in a closed beta: how
many distinct subscribers share one /48 at the busiest minute of a busy cell. Set `ECHO_WIDE_FACTOR` (default 16;
`.env.example`) from that number with headroom, and watch the `rate limit: a /48 reached its shared limit` log line
(log-based metric) after launch. Google and Cloudflare tune such tiers from data, never from a guess.

### Wave 5A, the remaining slices (before D05-19 and D05-22 are built)

1. **The definer owner (SW-01).** Every `SECURITY DEFINER` function (77 today) gets a dedicated owner that is
   neither superuser nor login, through a new migration (ADR 0025). Add a test that fails when any definer function
   is owned by a superuser, plus its mutation.
2. **The real-sender rule for forwarded receipts (IN-01 to IN-03).** D05-22 is built to ADR 0026 decision 7:
   aligned DKIM, no SPF-only pass, no ARC seal counted (ADR 0034, amended 2026-12-22), manual forwards refused, safe
   MIME parsing. There is a negative test for each refusal, including a spoofed `zomato.com` mail signed by another
   domain. The rest of the inbound gaps (IN-04 to IN-09) are built with their features. **Built in slice 7 (ADR 0034).**
3. **Keys and OAuth before any linked-account token is stored (KD-01, IN-04).** KMS envelope encryption through a
   port with a local fake (D08-22, from P3), and RFC 9700 for account linking (D08-23, from Wave 6).
4. **The session-safety bundle (ID-01 to ID-04).** Slice 9; matrix row D08-25.
   - A list of signed-in devices, with "sign out everywhere".
   - Using a recovery code ends every other session and issues a fresh code.
   - A screen to list and remove passkeys.
   - Security alerts sent through the stored push tokens.
5. **With slice 2's scope:**
   - Close the first alerts from GitHub's scanners. The advisor triaged them on 2026-12-06 and dismissed 3 with
     their proof: #7 and #8 are in test code only, and #9 is the session cookie, proved by "cookies are host-only,
     HttpOnly, Secure and Lax", with only the token's hash stored. Still open, for the builder:
     - **CodeQL #1 to #6, `js/missing-rate-limiting`, `apps/api/src/modules/identity/auth.ts`.**
       - Every route is limited by the `onRequest` hook (`server.ts`, `app.rate_hit`), but only `login/options` is
         tested.
       - Add a table test: every route with `rate: 'auth'` returns 429 after its limit.
       - Add a mutation that drops `rate` from one route.
       - Dismiss each alert as "false positive", naming the test.
     - **CodeQL #10 and #11, `js/incomplete-sanitization`, `cell()` in `scripts/wave-score.ts` and
       `scripts/score-rules.ts`.**
       - This is a real bug: `|` is escaped but `\` is not, so a cell ending in a backslash breaks the table.
       - Escape backslashes first, then pipes.
       - Add a test and a mutation.
     - **Dependabot #1 to #5 (`glob`, `minimatch`, medium).**
       - They are reached only through Jest and Expo's build fingerprint, never the app bundle or the server.
       - `jest`, `jest-expo` and `@types/jest` sit in `apps/mobile` `dependencies`; move them to
         `devDependencies`.
       - Update to the patched versions, or use `overrides` where a parent pins them.
       - Dependabot's alerts close on their own when the fix lands.
     - Secret scanning found nothing.
   - Repository and supply-chain items, in CI: SC-02 to SC-06 and SC-09 onwards, alongside D11-14 and D11-19 to
     D11-21.
   - The CERT-In chain (LR-01 to LR-04): the `app.security_events` log of ADR 0019, detection rules that page,
     an on-call rota, and a timed 6-hour drill.
   - A disclosure policy now (PG-01, PG-02): `SECURITY.md`, a `security.txt` `Policy:` field and safe-harbour
     text. D15-13's disclosure half is built behind ports; it is not blocked on the owner.

### Native device proof (owner priority one), after Wave 5A and before Wave 6

Prove every planned factor on iPhone and Android, not only in the Expo web build that `e2e/mobile.spec.ts` drives.

- **Simulator half (no account needed), first:**
  - Run the seven Maestro flows of D11-10 on an iOS simulator and an Android emulator in CI on every push.
  - Run native accessibility audits at the largest text size, light and dark (T1), and check drag-alternative
    parity (T2).
  - Run the native visual regression for Indic, RTL, 200% text and forced colours (T17).
  - Check 16 KB ELF alignment and download size (T4).
  - Run the multi-device offline state-machine property test (T13).
- **Real-device half (needs the Apple Developer account and the test phones):**
  - The D11-18 device matrix: a low-end 2 to 4 GB Android, the oldest supported iPhone, the largest text,
    Telugu and Hindi, dark mode.
  - Keychain and Keystore, recording that D02-10's `WHEN_UNLOCKED` must become device-only.
  - Face ID and fingerprint step-up, haptics, real native swipes, push and passkeys.
  - Macrobenchmark and XCTest metrics (T3), and the wake-lock and alarm torture test (T5).
  - The PII leak sniffer (T9).
  - Every D02 control marked "web build only" gets a device proof.
- **Mobile hardening (MO-01 to MO-13):**
  - App attestation (D15-06, raised from P3 to P2, shadow mode first), with D10-16 and D10-11.
  - MASVS L2 plus resilience in place of L1 (D08-18).
  - Panel themes 1 (accessibility and the deck), 2 (India language craft), 3 (Android platform blockers) and
    9 (onboarding and notifications).

### Wave 6

- The rest of the server and database work: SW-02 onwards.
- The staff plane (ST-01 to ST-03): time-limited moderator grants, step-up before reading reports, staff reads
  visible to the person, and break-glass database access.
- Abuse defences (AB-01 to AB-07); keys and identity (KD-02 onwards, ID-05 onwards); the edge (IF-01 to IF-05);
  detection and logging (LR-05 onwards); the programme items (PG-03 onwards), including the threat-model gate.
- Panel themes 4 (reliability at 9 PM), 5 (privacy), 7 (safety), 8 (search, store and AI search) and 11 (release
  engineering).
- Tests T6 to T8, T10 to T12, T16, T18 and T20, with fuzzing (D11-17) raised from P4.
- **The deploy migration runner (re-review of slice 5, N-L5).** A `schema_migrations` record of every applied
  migration, the optional files included, in one ordered history (as Flyway, Rails and Google's schema change process
  keep), so a re-run never re-applies `optional/pgvector.sql`. With it, an upgrade test: apply 0001 to 0012, the
  optional files, then 0013 onwards, and compare the schema with a fresh install (0001 to the last, then the optional
  files). Harmless until the first deployment: no numbered migration after 0012 touches a pgvector object.

### Waves 3 and 4 (both before launch)

- **Wave 3:** panel theme 10 (ML and experiments), with T15 and T19, and ML security (D06-20) before the Wave 5A
  models serve.
- **Wave 4:** ads, with T14 (no sensitive category reaches ads).

### Five Big Three practices the plan did not have (owner, 2026-12-06, before launch)

These were found by asking what would still be missing if every control were built. Each becomes a matrix control
in the commit that starts its wave. On-device AI changes where models run, so it gets its own ADR at the Wave 3
boundary before any code.

1. **On-device AI (Wave 3, with ADR 0024).**
   - Like Core ML and Apple Intelligence, and LiteRT and Gemini Nano: models that read private signals run on
     the phone, and only what the person posts or consents to leaves it.
   - For each family in `docs/ml/MODEL_CATALOGUE.md`, record whether it runs on the device or the server.
   - Prove on device that private inputs never reach the network (with T9's leak sniffer), and that the models
     fit the size, memory and battery budgets on the low-end Android of D11-18.
2. **User research (native device proof wave, then every wave with a new screen).**
   - Moderated usability sessions with real people on real phones for each core flow: sign-up, the first
     draft, swipe, post, privacy, deletion. Five people per round, with Telugu and Hindi speakers included.
   - Findings are recorded under `docs/research/`, fixed and re-tested.
   - The software half is built now: a research build flag, consented session notes, and a task script per
     flow. The participants wait for the owner.
3. **A standing red team (Wave 6, then every wave).**
   - An adversarial suite that attacks Echo on every release, not once: automated attack agents for IDOR,
     auth, injection, SSRF, abuse and ML prompt or model attacks, run in CI against a staging build.
   - A fresh hostile audit at each wave boundary, as well as the one pen test before launch.
   - Every finding gets a regression test.
4. **Apple Watch and Wear OS (Wave 5B).**
   - A small companion: tonight's draft count, approve or skip a draft, and the 9 PM summary.
   - It is built to Apple's watchOS and Google's Wear OS guidelines, with the same privacy rules, Ghost Mode and
     deletion as the phone.
5. **Dynamic Island and App Clips (Dynamic Island with D02-22; App Clips in Wave 6).**
   - D02-22's 9 PM Live Activity also designs its Dynamic Island states: compact, minimal and expanded.
   - An App Clip opens a shared card without installing Echo.
   - The Android counterpart is chosen when its wave starts. Google Play Instant's status is *verify*: it may be
     retired, in which case verified app links (D02-16) are the fallback.

### Before launch (owner tasks, each listed in ADR 0026)

- GitHub protections now, at no cost.
- Hardware keys on every owner account.
- The domain.
- DigitalOcean Bangalore.
- The Apple and Play accounts.
- Counsel, including theme 6 law items such as the claimed February 2026 IT Rules amendment.
- The CERT-In Point of Contact and the security contact mailbox.
- An independent penetration test from three quotes (D08-19 raised from P4).
- Making the repository private on a paid plan.
- **The app's public name.** "Echo" is taken, so it stays the code name. Bucket list so far: Hodi (the owner's
  favourite). Before choosing: the price of the .com, IP India and WIPO trademark searches in classes 9, 38, 42 and
  45, a native-speaker meaning check, and saying it aloud to about ten young adults. The rename is one ADR and one
  slice before the domain, store accounts and bundle IDs.

## Scheduled for the Wave 3 boundary (ADR 0029)

- The builder writes one importer per source of `docs/standards/proposed/ml-ads/` in `scripts/standards.ts`, moves
  the files into `docs/standards/` as M1 to M11 and L, and adds them to `IMPORTS.json`, before any model code.
- The reviewer checks every row's `Echo control` mapping; wrong ones are corrected, never deleted.
- *Rules of ML* is added to `docs/standards/BIG_THREE_PARITY.md`.
- Paper parity datasets (owner downloads, kept outside the repository; licence checked first): saved on
  the owner's Mac on 2026-12-07: KuaiRand-Pure and KuaiRec 2.0 (CC BY-SA 4.0 in their licence files: share-alike
  binds, so counsel checks before anything trained on them ships), MovieLens 25M (research only), Taobao User Behavior
  (CC BY-NC-SA, tests only), Avazu x1 (no timestamps, so no drift tests). Still to get: Criteo Display Advertising
  and the Open Bandit Dataset.

## Scheduled for Wave 4 (ads)

- Ads between drafts (D07-37) and the three ad formats (D07-38), under ADR 0023 as amended by ADR 0028, with the
  rest of the ad stack; ad model measures (D07-39) and the ad families F01 to F17 of `docs/ml/MODEL_CATALOGUE.md`.
- **ADR 0028, all of it.** In the commit that starts Wave 4, the 161 mapped rows and NEW-AD-01 to 18
  (`docs/standards/proposed/ml-ads/M9`) become matrix controls; the planted bugs M-01 to M-122 and M-AD-01 to 64 are
  deduplicated by target and bug, keeping every distinct one (M10); the 45 properties go in with their owner
  amendments (M11).
- The research's build order (`docs/research/ads-money/merged-report-1.md` section 4) and its top 25 (section 5) set
  the order inside Wave 4. Its user-count "waves" become switches, not build dates: everything is built before
  launch (ADR 0026 decision 8), and crypto ads and the outside exchange turn on at 1 million users, creator payouts
  when creators are ready, and Tier 2 of the data panel after counsel.
- Counsel questions before the code that needs them: `merged-report-1.md` section 7, plus Tier 2 of the data panel,
  lead ads, location and the AI-label rule (ADR 0028 consequences).
- Brand-safety reporting for advertisers is NEW-AD-12 (Echo Brand Suitability Policy), moved here from Unscheduled.

## Scheduled for Wave 5B (owner's fixed decisions, 2026-12-06 and 07: built before launch)

Each gets its own matrix control in the commit that starts Wave 5B, its own flag (on by default, ADR 0015) and an ADR
line; Ghost Mode, blocks, mutes, export and delete are wired to each.

1. **Post a card privately to selected friends**, with a zero-friction picker like Apple's share sheet.
2. **Public accounts and global cards**: cards anyone can see, with the age gate (D09-11) and moderation in place.
3. **Snapchat**: no tracking (Snapchat does not allow it). Share-out through Snap Kit's Creative Kit, "Share to Echo"
   from the share sheet into an automatic private draft (on-device understanding, D06-18), and the data-export
   import (counsel first).

## Unscheduled

From the recheck of slice 7 (2026-12-20), for the next boundary:

- **Older tests that import the number they check**, so the number can change and the test still passes. Each needs a plain
  number and a planted bug. The security-log tests (`AGGREGATE_KEYS`, `FIRST_ROWS`, `MAX_REPEATS`, `POOL_DEFAULT`,
  `POOL_LIMIT`, `QUEUE_MAX`, `WIDE_*`, `WRITERS`, `CLOSE_DEADLINE_MS`, `LOSS_PAGE_EVERY_MS`); `offline.test.ts`
  (`HELD_LIMIT_MS`, `HELD_WARN_MS`, `KEY_LIFETIME_MS`); `kernels.test.ts` (`COLLISION_WINDOW_MS`); the browser tests
  (`TOLERANCE`, `CARD_TOLERANCE`); `score-rules.test.ts` (`SHARD_BUDGET`).
- **`reaper.test.ts` makes its folders straight in `/tmp`** (`privateTemp`), outside the mutation runner's own root. When a planted
  bug breaks the clean-up code, or a run is stopped early (R2-L3, final review of slice 7), the test's databases and folders
  stay behind. The runner should reach and remove them. Pre-launch hardening.
- **The guard's other interpreters (F2, final review of slice 7):** `fish -c`, `busybox sh -c`, `script -q /dev/null …`,
  `awk 'BEGIN{system(…)}'` and `osascript -e` are not opened as `sh -c` is (ADR 0031, limits). Pre-launch hardening, with
  `python3 -c` and `node -e`.
- **The guard's bypasses from final review 2 of slice 7 (N4).** Pre-launch hardening, in this order; each needs a test and a
  planted bug. None is new in slice 7, and none gets past GitHub's ruleset.
  1. A line continuation: `git \` with `stash` on the next line. An ordinary way to write a command, so it comes first.
  2. A substitution in double quotes: `echo "$(git stash)"`, `git commit -m "$(git stash)"`.
  3. `git commit -mm "$X"` and `git commit -m -m "$X"`: git takes `$X` as an option, the guard as a message.
  4. Brace expansion: `git s{t,}ash`, `git {stash,push}`.
  5. `gh pr merge 15 $F`, `gh $X merge --admin`, `gh api $ARGS …/rulesets/1`.
  6. Git commands that write files: `git log --output=scripts/guards/guards.ts`, `git read-tree --reset -u HEAD`.
- **Drop the `plist` and `parse5` overrides in `package.json`** (GHSA-rwwr-mcmf-whxp, GHSA-wp8c-jm64-5g84; 2026-12-22) once
  Expo's tooling and jsdom depend on patched versions themselves; `npm audit` must stay at 0 without them.
- **Before launch, count real forwarded receipts whose sender's signature broke on the way** (ADR 0034, 2026-12-22). They are
  refused now that an ARC seal does not count. If there are many, a narrower rule goes to a new ADR with the product owner.
  First tell a broken signature apart from no signature: both are `UNSIGNED` today (final review 2 of slice 7, nit 3).
- **Decode encoded words in a receipt's subject** (RFC 2047, `=?UTF-8?Q?…?=`). `readMail` keeps them as they are, so a draft
  would show the code, not the words (ADR 0034, Consequences). Build it with the draft fields (D05-22), under these rules
  (final review 3 of slice 7, R3-4): clean after decoding, as the words are; refuse an unknown charset or a broken encoding,
  as the body does; never let a decoded line break make a new line or field; keep signature checks on the raw bytes.
