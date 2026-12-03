# ADR 0009: Wave 2B — computed scorecard, WebKit over TLS, and the phone's native layer

Status: Accepted (2026-12-03). Builds on ADR 0004 (phone app), 0006 (owner decisions) and 0008 (Wave 2A platform).

## 1. The wave scorecard is computed, never typed

`scripts/wave-score.ts` builds `docs/scorecards/<wave>.md` only from files in `reports/` that tools wrote while
measuring: the check runner (`scripts/check.ts`: each step's exit status, Vitest and Jest JSON, ESLint JSON,
`npm audit`), the plan gate, the catalog continuity test, the bundle build, Playwright (JSON, axe scans, Web
Vitals), the mutation runner and the native prebuild check. Each file carries a **source fingerprint** (HEAD plus
every uncommitted change outside `docs/` and Markdown). A result measured on other code is listed as stale and
scores nothing; anything no tool here can measure (real-device speed, screen readers, how the app feels) is
printed as "not measured". The overall score is shown only when all nine categories have measurements.
`npm run check` ends with the scorecard in gate mode; CI uploads every job's `reports/` and a final job builds the
scorecard for the run, reading the run's own job results with `gh`.

## 2. Continuity is read from the database catalog

`db/test/continuity.test.ts` finds every table that is `app.users`, references it, or carries a `user_id` or
`actor_id`, and requires forced RLS, a key in `app.export_me()`, a deletion path (a cascading or nulling foreign
key, directly or through another table), a retention rule (an age-based job, or a stated reason to keep it for the
account's life) and at least one other test that names it. Exceptions live in two lists in that file, each with a
reason, and the test fails if a list names a table that no longer exists. `audit_chain` is the one table kept
after deletion: it stores ids and flags, never content, and rewriting it would break the chain (ADR 0001).
On its first run the gate found three tables no test named (`identities`, `passkeys`, `event_ids`); a new
isolation and erasure test covers them.

## 3. WebKit runs through a TLS terminator

WebKit refuses `Secure` cookies on `http://localhost`. Rather than weaken the cookie, WebKit's tests reach the same
server through `https://localhost:4443`: `e2e/tls.ts` makes a throwaway P-256 certificate with `openssl` and pipes
each TLS connection to the plain test server. Only the WebKit project accepts the certificate. Firefox and WebKit
run the tests tagged `@all` in CI.

## 4. The INP fix: answer a tap in the next frame

A tab tap changed nothing on screen until the new tab's data arrived, so Chrome timed the interaction to that
later frame (about 190 ms on the throttled profile). The tap now marks the new tab and dims the old page at once;
the dim ends when the page is replaced, or in `finally` if loading fails.

## 5. Phone: native layer without native lock-in

- **Configuration** moves to `app.config.ts`. Values that need an account come from the environment
  (`apps/mobile/.env.example`); none is needed to build or test. `eas.json` defines development, preview and
  production profiles.
- **Android permissions.** `plugins/permissions.ts` lists the permissions Echo never ships; `blockedPermissions`
  strips them, and `scripts/native-check.ts` runs `expo prebuild` in CI and fails if any survives, if any
  library adds one that is not removed, or if anything outside the allowed list is requested.
- **Offline store.** SQLite with SQLCipher and WAL. The 256-bit key is random, made on first use and kept in the
  Keychain or Keystore with "when unlocked, this device only". The store **fails closed**: if `cipher_version` is
  empty (Expo Go has no SQLCipher), nothing is stored and changes go straight to the server. Android backups are
  off. Signing out or deleting the account wipes the store.
- **Outbox.** Changes are written locally first and replayed in order, each with the idempotency key it was given
  when queued. Network errors, 401, 408, 409, 425, 429 and 5xx are retried with exponential backoff (up to five
  minutes); other 4xx are dropped and reported. Because the server forgets keys after 24 hours, an item that was
  already tried is given up after 23 hours rather than risk applying it twice; an item never sent waits.
- **Share.** iOS: a Swift share extension (added by `plugins/withShare.ts`) writes one JSON file per share into the
  App Group container and returns at once; the app moves the files into the outbox (`src/shareInbox.ts`) using
  Expo's file system, so no custom native module is needed. Android: a Kotlin activity turns `ACTION_SEND` text
  into an `echo://share` link. Ghost Mode drops shares on the phone.
- **Biometric step-up** before export, new recovery codes and deletion, with the passcode as fallback. A phone with
  no lock at all has nothing to check; the server's own step-up still applies.
- **Notifications.** The 9 PM reminder is a local daily notification at 21:00 in the phone's time zone; turning it
  on is the only place Echo asks for permission. Push tokens are sent only if permission was already given, and
  need an EAS project id (external). Sign-out removes the token from the server.
- **FlashList** for the feed, keyed by entity id.

## Not verified here

Native compilation (Xcode, Gradle) and everything on a real device: the Maestro flows in `apps/mobile/.maestro`
are written for the owner's phones. Swift is syntax-checked with `swiftc -parse` where a Swift compiler exists;
Kotlin is not compiled until a Gradle or EAS build runs.
