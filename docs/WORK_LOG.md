# Echo work log

Every working session adds an entry here: what was asked, what was done, what was checked, what went wrong,
and what is still open. Newest entry last. Times are IST.

---

## 2026-12-02, session 1

### 1. Product brief and first answer

**Asked:** build Echo from a one-page product brief (draft-first social network for real taste).

**Done:** no code. Proposed building in slices, starting with the nightly loop, and flagged four
conflicts in the brief:

- A share tap cannot prove "7 replays", so cards are labelled Verified or Logged.
- Workout sponsorships conflict with the health block.
- City trend data conflicts with the GPS block.
- Sponsored 2 AM cards could feel like surveillance.

Also flagged that iPhone Safari cannot put a web app in the Share menu.

### 2. Clickable prototype

**Asked:** a clickable prototype.

**Done:** `prototype/echo.html`, published as a private artifact.
Nightly drafts with drag to post or delete (5-second undo), three card themes, a collision with two
friends, a log that refuses bank, dating, health and podcast shares, Ghost Mode, Taste Twin opt-in.
One ring on a card per repeat.

**Checked:** 20 logic checks in Node.

**Problems:** the built-in browser could not open local files, so the prototype was never seen rendered.

### 3. Engineering charter: audit, ADRs, Wave 1 backend

**Asked:** a long engineering charter (Waves 1 to 5, $0 hosting, RLS, anomaly engine, ads, legal, audits).

**Done:**

- Git repository, branch `feat/echo-foundation-wave-1` (repo was new, so there is no `main`).
- `docs/adr/0001`: 13 corrections to the charter. Its RLS had no policies, its collision stacker lost
  collisions, its privacy guard let unknown categories through, its audit chain could fork, and its
  HyperLogLog size was wrong (12 KB, not 1.5 KB). There were more.
- `docs/adr/0002`: modular monolith, inward-only imports enforced by lint.
- Kernels: anomaly detector (EWMA and CUSUM), collision stacker, privacy guard, time zones.
- Postgres 17 schema with forced RLS, a no-bypass request role, database-enforced one card a day,
  three drafts a day, tamper-evident audit chain, consent, export and erasure.
- API on Fastify.

**Checked:** 60 tests on a throwaway Postgres 17; 30 deliberate code breakages, all caught after
two weak tests were fixed.

**Problems found and fixed:**

- I had left a test-only switch (`skip_9pm`) in production SQL.
- Anyone could set the title shown on everyone's card.
- Deleting a draft freed its slot.
- Expired drafts were kept.
- Withdrawing consent kept some rows.

### 4. Product override: full telemetry and ad tech

**Asked:** Meta-grade first-party telemetry and the full ad stack, behind standard consent; finish Wave 1.

**Done:**

- `docs/adr/0003`: two layers (clean public feed, full internal tracking); retargeting back on the
  Wave 4 roadmap; allowlist replaced by a blocklist (credentials, codes, card numbers, banking, medical
  records, private hosts).
- Limits kept to meet the compliance the request named: extension data and sensitive items never feed
  ads, sensitive items need their own consent, profiling needs consent with an equal "Essential only",
  adults only.
- Sign-in: OAuth with PKCE, passkeys, step-up within 300 seconds, `UNLOGGED` sliding-window rate limits.
- Telemetry pipeline into `app.user_behavior_events`, with devices and coarse region.
- Web app: consent screen, 9 PM inbox with drag, collision feed with threads, log, preferences,
  PWA share target through a service worker.
- Manifest V3 extension for YouTube, YouTube Music, Spotify and Netflix, checking on the device.
- GitHub Actions workflow.

**Checked:** 109 tests, 12 Chrome browser tests with axe accessibility checks in light and dark,
74 mutations, bundle 8.3 KB gzip, real server started.

**Problems found and fixed:**

- Screenshots showed a card saying 3 for 7 shares. Drafts now keep counting.
- My first "74 of 74" was false: Vitest picked up the Playwright file and every run failed, so every
  breakage looked caught. The runner now refuses to start unless the unchanged code passes.
- `npm sbom` needed a package version.

### 5. Private repository and CI

**Asked:** create a private repository and push.

**Done:** secret scan of the full history (clean), CI set to run on every push, private repository
`Chiranjeevi560/echo` created, branch pushed.

**Checked:** first CI run failed: one breakage survived because a lock test relied on timing. Three
lock tests now force the conflicting order; each fails 5 of 5 times without its lock. Second CI run
(46774812632) passed all three jobs: 112 tests, 14 browser tests in Chromium and Firefox, 74 of 74.

### 6. Logging

**Asked:** a report of everything done, and to always log in the echo folder.

**Done:** this file, and a rule in `CLAUDE.md` so every future session adds to it.

### Open at the end of session 1

- No block or report tool (app stores require it).
- Sensitive detection is English keywords only.
- Losing your only passkey loses the account.
- Untested: the extension in a real browser, Safari, real phones, a real OAuth provider.
- No cost matrix, independent audit, deployment, scheduler for retention, or legal review.
- Waves 2 to 5 not started. Readiness 36 of 100 (`PROJECT_REPORT.md`).

## 2026-12-02, session 1, continued

### 7. Native apps: planning

**Asked:** Echo as an Android and iOS app.

**Checked:** this Mac has no Xcode (only command-line tools, so no iOS simulator or iOS build) and no
Android SDK. Java 25 is installed. 28 GB free; Xcode needs roughly 15 to 40 GB with simulators.

**Done:** no code yet. Recommended wrapping the tested web app with Capacitor and adding native pieces
(share sheet, passkeys, 9 PM notification), instead of rewriting in React Native. Waiting for the user
to choose an approach.

**Blockers outside the code:** a hosted HTTPS backend with a real domain (phones cannot reach
localhost, and passkeys need the domain), an Apple Developer account (99 USD a year) and a Google Play
account (25 USD once) to publish, which conflicts with the $0 constraint.
