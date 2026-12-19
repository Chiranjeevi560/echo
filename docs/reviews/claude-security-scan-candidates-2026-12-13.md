# Claude Security scan: unverified candidates (2026-12-13)

Scan of `f2f7a30` (whole repo, high effort) stopped at the usage limit after the research phase.
These are **candidates, not verified findings**: the plugin's own vote step barely started (10 votes) and its `findings.json` is empty.
Several are duplicates (session revocation appears four times). Each must be reproduced with a failing test before it counts, like any review finding.

| # | Severity | Candidate | File |
|---|---|---|---|
| 1 | MEDIUM | The security-event purge takes its 365-day cut from a caller-set clock, so echo_api can delete every security event and drop every monthly partition | `db/migrations/0012_security_log.sql:300` |
| 2 | MEDIUM | With ECHO_TRUST_PROXY=1 the server trusts X-Forwarded-For from any directly connected peer, so clients can pick their own req.ip and get a fresh rate bucket per request | `apps/api/src/infrastructure/http/server.ts:58` |
| 3 | MEDIUM | Public sign-up and sign-in routes are rate-limited per account, not per IP, when the caller attaches their own session | `apps/api/src/infrastructure/http/server.ts:122` |
| 4 | MEDIUM | Each anonymous sign-in start scans the whole auth_flows table, so the database's cost grows with the square of the attack rate | `db/migrations/0002_identity_telemetry.sql:108` |
| 5 | MEDIUM | Signed-up accounts can stall security detection for good: there is no cap on per-subject pages, and they are all sent inside the open claim transaction | `apps/api/src/infrastructure/adapters/postgres/worker.ts:95` |
| 6 | MEDIUM | Unlinking a 'signed-in device' revokes no session and is logged as SESSION_REVOKED; a stolen session cannot be ended | `apps/api/src/modules/privacy/http.ts:24` |
| 7 | MEDIUM | A HEAD request to the OIDC callback signs a person in and writes no SIGN_IN or SIGN_IN_FAILED security event | `apps/api/src/domain/securityEvents.ts:57` |
| 8 | MEDIUM | The key shred takes its 180-day cut from a clock the caller sets, so echo_api can destroy every day key and empty all sealed IP and agent fields | `db/migrations/0012_security_log.sql:290` |
| 9 | MEDIUM | Live-thread SSE fan-out has no global/per-entity cap: each message costs one DB transaction per open stream, letting Sybil accounts exhaust the shared pool | `apps/api/src/modules/feed/http.ts:101` |
| 10 | MEDIUM | Security events are written only from onResponse, so a client that resets the connection mid-request leaves no row and no 'lost' count while the handler's change still commits | `apps/api/src/infrastructure/http/securityLog.ts:217` |
| 11 | MEDIUM | Push outbox drains at most 50 events a minute per server, so a few signed-up accounts can stall everyone's push notifications | `apps/api/src/infrastructure/adapters/postgres/worker.ts:44` |
| 12 | MEDIUM | Shared LISTEN hub adds a 'notification' handler on every pooled-client acquisition and never removes it, so handlers pile up and multiply each NOTIFY | `apps/api/src/infrastructure/adapters/postgres/database.ts:55` |
| 13 | MEDIUM | rate_hit full-scans app.rate_windows on 1% of all requests, and a signed-out IPv6 client can grow that table with no bound | `db/migrations/0002_identity_telemetry.sql:130` |
| 14 | MEDIUM | Passkeys can be added but never removed, so a passkey an attacker plants keeps permanent access the owner cannot revoke | `db/migrations/0002_identity_telemetry.sql:117` |
| 15 | MEDIUM | Uncapped outbox retry backoff overflows the interval after 41 failures and permanently halts the worker, so security detection and all push delivery stop | `db/migrations/0007_platform.sql:161` |
| 16 | MEDIUM | core.hooksPath points at a tracked, branch-controlled directory, so checking out someone else's branch runs their hook | `scripts/guards/guards.ts:237` |
| 17 | MEDIUM | Stale-root sweep follows a planted '.root' link in a foreign er-* folder in the shared temp directory and recursively deletes any path the developer can write | `db/test/reaper.ts:74` |
| 18 | MEDIUM | Stale-root sweep 'restores' an attacker-written journal from a foreign er-* folder, overwriting any developer-writable file with attacker content (code execution as the developer) | `db/test/reaper.ts:128` |
| 19 | MEDIUM | Resetting credentials never ends other sessions, and no API can list or revoke sessions or passkeys | `apps/api/src/modules/identity/auth.ts:85` |
| 20 | MEDIUM | SSE send loop checks 'aborted' before the DB await and writes after res.end(), which can raise an unhandled write-after-end 'error' and crash the process | `apps/api/src/modules/feed/http.ts:92` |
| 21 | MEDIUM | One push token registered by a user fails delivery for a whole chunk, and the outbox retries it forever with no cap, so pushes for every user can be held back | `apps/api/src/infrastructure/adapters/push/expoPush.ts:16` |
| 22 | LOW | Silent OIDC sign-in mints a 'fresh' session that satisfies step-up without the forced re-login the step-up path demands | `apps/api/src/modules/identity/auth.ts:149` |
| 23 | LOW | Adding a person to your circle reveals whether that person has blocked you | `db/migrations/0004_safety.sql:98` |
| 24 | LOW | Any user can mark arbitrary captures as 'Captured automatically' (VERIFIED) by posting through their own extension token | `apps/api/src/modules/ingestion/http.ts:20` |
| 25 | LOW | Length is checked before NFKC normalisation, so a signed-in user can force 500s at will and fire the SERVER_ERRORS page | `apps/api/src/modules/ingestion/http.ts:59` |
| 26 | LOW | Requests on an extension token use up the owner's per-person rate buckets for every route before the EXTENSION scope check refuses them | `apps/api/src/infrastructure/http/server.ts:126` |
| 27 | LOW | No way to revoke a stolen session: logout ends only the caller's token, extension tokens cannot reach it, and device unlink revokes nothing | `apps/api/src/modules/identity/auth.ts:68` |
| 28 | LOW | Replayed idempotent responses are written to the security log as real security events (STEP_UP, SIGN_OUT, STAFF_ACTION, FLAG_CHANGED, ...) | `apps/api/src/infrastructure/http/idempotency.ts:43` |
| 29 | LOW | Calendar-invalid occurred_at passes the JS check but fails in Postgres, giving a user-triggerable 500 and SERVER_ERRORS page | `apps/api/src/modules/ingestion/http.ts:60` |
| 30 | LOW | POST /v1/capture adds rows to the shared catalogue that nothing ever deletes, and puts no per-person cap on captures | `apps/api/src/modules/ingestion/http.ts:26` |
| 31 | LOW | Open live-thread streams keep delivering private messages for up to 15 minutes after the session is signed out or expires | `apps/api/src/modules/feed/http.ts:90` |
| 32 | LOW | Thread message length is checked before NFKC normalization, so any signed-in poster can trigger 500s and the SERVER_ERRORS page at will | `apps/api/src/modules/feed/http.ts:104` |
| 33 | LOW | Cross-site top-level GET navigations write FORBIDDEN refusals under the victim's subject and can raise a PROBING page against them | `apps/api/src/infrastructure/http/securityLog.ts:220` |
| 34 | LOW | kmsDecision silently uses a random per-process KMS key unless NODE_ENV is exactly 'production'; after any restart the security log cannot be written until UTC midnight | `apps/api/src/infrastructure/adapters/kms/localKms.ts:44` |
| 35 | LOW | Stolen sessions and extension tokens cannot be revoked by the owner and survive account recovery for up to 30 days | `db/migrations/0002_identity_telemetry.sql:106` |
| 36 | LOW | Block check in add_to_circle races with block_user, so a blocked person can stay in the blocker's circle | `db/migrations/0004_safety.sql:100` |
| 37 | LOW | The audit entry for each security-log read is written in the reader's own transaction, so the reader can roll it back after receiving the rows | `db/migrations/0012_security_log.sql:189` |
| 38 | LOW | Reads of the wrapped day keys are audited in the reader's own transaction, so the reader can roll the audit back and unseal IPs unrecorded | `db/migrations/0013_security_log_fixes.sql:64` |
| 39 | LOW | Extension sends the user's Echo bearer token and play history over plain HTTP to a hard-coded http://localhost:3000, so any local process on that port receives them | `apps/extension/src/worker.ts:19` |
| 40 | LOW | Phone sign-out deletes the token even when the server logout fails, so the session and its push registration stay alive for up to 30 days | `apps/mobile/src/session.ts:49` |
| 41 | LOW | iOS shares made while nobody is signed in are saved into the next person's account without asking | `apps/mobile/src/shareInbox.ts:39` |
| 42 | LOW | The required merge checks are produced by workflow files that the pull request itself supplies, and no human review is required | `.github/rulesets/default-branch.json:11` |
| 43 | LOW | Required merge gate 'scorecard' (and the CodeQL alert gate behind it) is decided by scripts taken from the pull request's own head | `.github/workflows/ci.yml:237` |
| 44 | LOW | Stale-root sweep SIGKILLs process groups named in a foreign children.json planted in the shared temp directory | `db/test/reaper.ts:161` |
| 45 | LOW | No per-person cap on stored behaviour events: one account can write about 4.3 million rows a day, kept 13 months | `apps/api/src/modules/ingestion/http.ts:69` |
| 46 | LOW | One push token that keeps failing makes an outbox event retry forever, re-sending it to every recipient and holding up delivery of newer events | `apps/api/src/infrastructure/adapters/postgres/worker.ts:59` |
| 47 | LOW | A failed telemetry batch is re-queued into whichever account is signed in when it fails, so one person's events can be stored under the next account | `apps/mobile/src/api.ts:71` |
| 48 | LOW | Hook guard misses abbreviated --no-verify, bundled -f and a git name built at run time, so commits can skip the gitleaks pre-commit scan and pushes can force | `scripts/guards/guards.ts:134` |
