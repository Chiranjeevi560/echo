# ADR 0010: Wave 2B review fixes — one way a session ends, and a scorecard that fails closed

Status: Accepted (2026-12-03); section 1 amended by ADR 0011 (an expiry keeps the person's captures for them). Answers the independent review `docs/reviews/wave-2b.md` (2 High, 7 Medium, 8 Low).
Amends ADR 0009 sections 1, 2 and the phone's offline store.

## 1. Every way a session ends does the same wipe (finding 1, High)

Before: only the Sign out button wiped the phone. A 401 (expired session, revoked elsewhere, account deleted on the
web) cleared the token and nothing else, so the next person on the phone had the previous person's queued
captures posted into their account and saw their cached drafts offline.

Now `apps/mobile/src/session.ts` has one `endSession('SIGN_OUT' | 'EXPIRED')`, used by Sign out, account deletion
and every 401 (at start and mid-use). It writes a marker to the keychain first, clears the owner and telemetry,
tells the server (sign-out only), clears the token, wipes the offline store in one SQL transaction, deletes waiting
iOS shares, and removes the marker last. Keychain, SQLite and files cannot share a transaction, so the guarantee
is crash-safety rather than one atomic step: the next start finishes any wipe the marker says was interrupted,
before anything else runs.

Two defences do not depend on the wipe having run:
- **Ownership in the store.** Every outbox row and snapshot carries `owner` (the user id from `/v1/me`). A replay
  sends only the signed-in person's items, re-checked just before each send in the same tick that reads the token,
  and deletes anyone else's unsent. Snapshots are read and written per owner. Schema version 2 drops version-1
  rows, whose owner nobody can know.
- **Push tokens belong to a session** (migration 0008). `register_push_token` takes the session that authenticated
  the request, which must be the caller's own and alive; the token row cascades when that session is deleted, and
  `push_targets` only uses tokens whose session has not expired. A phone that can no longer authenticate a DELETE
  therefore stops receiving pushes anyway. Tokens registered before 0008 are dropped; phones register again.

## 2. The offline store's transactions are real (finding 9)

`expo-sqlite`'s `withExclusiveTransactionAsync` opens a second connection (which never received `PRAGMA key`) and
statements sent to the first ran outside it. The store now goes through `serialize()` (`src/offline/db.ts`): one
connection, every call takes its turn, and `tx(fn)` runs `BEGIN IMMEDIATE … COMMIT` on that connection, passing
`fn` the connection to use. The Node test adapter goes through the same `serialize()`, so the tests prove the code
the phone runs.

## 3. The scorecard fails closed (findings 2 to 8, 10 to 12)

- **Missing is a failure.** Every report a complete run produces is expected. A missing, unreadable, stale,
  filtered (Playwright run with file or grep filters) or incomplete (an engine or spec file without results)
  report scores 0 and fails `--gate`. "Not measured" remains only for things no tool here can measure, each named.
  `npm run check` scores with `--scope check` (only what it writes is expected; it prints no total).
- **`--ci` is tied to the code.** The run's `headSha` must equal `HEAD` (or the run must be the one computing the
  card), and every job in `ci.yml` must be present and green. The metric is a gate.
- **Crashed test files count**: a file that fails without a failing test adds one failed test.
- **Docs are in the fingerprint**: only `reports/` is left out.
- **Mutation shards must add up**: a full run of every defined mutation, or shards 1..n of one n that agree on the
  defined count and sum to it. `mutate.ts` removes reports from other shard counts.
- **The TODO scan** skips the generated `apps/mobile/ios` and `apps/mobile/android` by exact path, so the
  hand-written Swift and Kotlin are read.
- **Attack-test and privacy-test counts** match whole words only, and are labelled as tests named for an attack;
  per-route coverage of gate 3 is checked in the wave review, not claimed by this count.
- **Check steps** are scored against the step list in `scripts/check-steps.ts`; **allowed skips** name the file
  and engine they apply to; **`native-check --no-prebuild`** is recorded and not counted.

The scoring rules live in `scripts/score-rules.ts` with unit tests; `scripts/test/wave-score.test.ts` replays the
reviewer's experiments (each failing report, and its deletion) against the real script.

## 4. Continuity classifies every table (finding 14)

Every table in `app` must be a person table (found by the catalog rule), held briefly (`rate_windows`,
`auth_flows`: unreadable by any signed-in role, aged out by a job, named by the isolation suite) or hold no one's
data (`cultural_entities`, `jobs`). "Named by a test" now means named in `db/test/rls.test.ts`; that found
`idempotency_keys` had no isolation or erasure test, now added.

## 5. Smaller fixes

- CSP drops `'strict-dynamic'` (it removed the `'self'` allowlist); the e2e test now shows a script with the
  response's nonce runs and ones with a wrong or no nonce do not, which the old policy could not pass (finding 15).
- The service worker's cache is named after a hash of the web sources; pages are written back on each good load;
  offline, a public page gets its saved copy and an unknown page an offline page (finding 16).
- The iOS share extension collects results under a lock (finding 17).
- "All nine jobs" corrected to eight in the work log, matrix and report (finding 13).

## 5b. CI speed

Eight mutation shards instead of four. `node_modules` is cached by lockfile hash (warm runs skip `npm ci`),
Postgres 17 and pgvector `.deb` files are cached (`scripts/ci/install-postgres.sh`, falling back to PGDG if a cached
install fails), and Playwright's browsers are cached by lockfile hash.
