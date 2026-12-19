# ADR 0030: Security log fixes from the review of slice 2

Status: Accepted, 2026-12-07. Recorded in Wave 5A for the findings M1 to M4, L1, L2, L4, L5, L7 and L8 of
`docs/reviews/wave-5a-slice-2.md`, with the pgvector run order from `docs/BACKLOG.md`. Amends the Implementation
section of ADR 0019 and decision 5 of ADR 0027. Built in migration `0013_security_log_fixes.sql` (0012 is not
edited, ADR 0025).

## Context

The review of slice 2 found that the security log of ADR 0019 could be grown at will (every 429, 401 and 403 wrote a
row), that a function created as `echo_definer` would be executable by PUBLIC, that a committed test failed for 5.5
hours of every Indian day, and that detection skipped events after an outage of more than an hour. It also found
smaller gaps in event classification, key reads, the detection lock, the migration lock, the ZAP gate and the score
the documents state.

## Decision

1. **Repeated refusals are aggregated, never dropped (M1).** For `RATE_LIMITED`, `UNAUTHENTICATED`, `FORBIDDEN`,
   `BAD_ORIGIN` and `PLAIN_HTTP_REFUSED`, each server writes the first event per client (or person) and type in a
   minute at once (corrected by the re-review of slice 5, N-M1: a client is an IPv4 address or an IPv6 /64, and an
   IPv4-mapped IPv6 address is its IPv4 address; `domain/clientKey.ts`, used by the rate limiter too, so one actor on a
   /64 is one rate bucket and one count, not 2^64 of each; Google Cloud Armor, reCAPTCHA and Cloudflare key IPv6 by /64,
   RFC 6177), counts the rest in memory, and writes one more row carrying the count (`repeats`) when the minute
   is over, at the next sweep (15 s) or at shutdown. The log stays append-only. Detection sums `repeats`, so every
   refusal still counts towards `RATE_FLOOD` and `PROBING`; the export carries `repeats`. `app.security_record`
   refuses a count above 1 for any other type. Google Cloud Audit Logs and Meta's integrity logging do the same:
   first event plus a count per window. CERT-In FAQ Q37 asks for unsuccessful events, not one row per packet.
2. **Least privilege by default for the definer (M2).** `echo_definer`'s own default privileges revoke EXECUTE from
   PUBLIC, so a function a later migration creates as `echo_definer` is callable by no one until granted.
   `rls.test.ts` lists every `app` function PUBLIC may execute (none) and creates one to prove it (CIS PostgreSQL).
3. **The key day is the UTC day, whatever the zone (M3).** The test that used the session's `current_date` now uses
   the UTC date, a new test runs under four session zones (+14, -12, India, UTC) so it catches the bug at any hour,
   the test server's zone is pinned (`ECHO_PG_TIMEZONE`, default UTC), and a CI job runs the database and API tests
   with the machine and Postgres in Asia/Kolkata (Google's hermetic testing).
4. **Detection drains a backlog, and a gap is an alert (M4, L8).** A claim takes the next window after the last one,
   at most an hour long; the worker claims again until caught up (at most 48 claims a tick). When detection is more
   than 15 minutes behind, `DETECTION_LAG` is paged first (one page per outage, see the amendment below). The claim's row lock is taken with `SKIP LOCKED`, so a
   second server never waits on the first one's pages (Google SRE book, monitoring: alerting must not lose data
   silently).
5. **A route's own outcome names its event (L1).** A handler may set `req.securityOutcome`; the OAuth callback logs
   `STEP_UP` and `STEP_UP_FAILED` for a step-up, and nothing for a first-time identity sent to finish signing up.
6. **Every read of the log is audited, keys included (L7).** `app.security_keys` takes a reason, at most 31 days,
   and writes `KEYS` to the audit chain; the unaudited form is dropped.
7. **Optional migrations are locked and have one order (L4, backlog).** `db/migrations/LOCK.json` covers
   `optional/*.sql`; `optional/ORDER.json` is the one run order, which `db/test/pg.ts` (`migrateOptional`) applies
   and `npm run check` matches against the files and the "after" line each file starts with.
8. **ZAP is a ratchet (L5).** A Medium alert fails the `zap` job unless its plugin is in `.github/zap-rules.tsv` with
   a reason; a High alert always fails. The authenticated scan stays in Wave 6.
9. **The score is written, not typed (L6).** `npm run matrix -- --write` writes the one score sentence in
   `PROJECT_REPORT.md` and `docs/BIGTECH_MASTER_PROMPT.md`; `npm run check` fails when either is stale.

## Amendment: the re-review of slice 5 (`docs/reviews/wave-5a-slice-5-recheck.md`), migration `0014_detection_hold_back.sql`

- **N-M1.** Decision 1's client is an IPv4 address or an IPv6 /64 (`domain/clientKey.ts`), for the rate limiter and
  the aggregation alike; the sealed address stays the full address.
- **N-L1.** `secret-scan` uploads its redacted gitleaks JSON report as the `secret-scan-report` artifact, and
  `npm run check` runs `scripts/secrets-ignore.ts --check`: every `.gitleaksignore` entry is a full fingerprint
  (40-hex commit, file, rule, line) with a `#` reason on the line directly above it.
- **N-L2.** A claim ends 30 seconds before now, so an event stamped just before a claim and committed just after it
  is judged by the next one. With it, decision 4's "every event once" holds for writes that race a claim, not only
  for the serial case (a forced race test proves both claims together count it once).
- **N-L3.** At most 4 security-log writes run at once (`WRITERS`), in one queue; a flush of 10,000 counts uses at
  most 4 of the pool's connections. A separate pool is not needed for the bound.
- **N-L4.** `DETECTION_LAG` is paged by the server that holds the detection row (`app.security_lag_claim`, SKIP
  LOCKED), at most once every 15 minutes while detection stays behind; the time is committed only with a sent page.
- **N-L5** is scheduled with the Wave 6 deploy runner (`docs/BACKLOG.md`): a record of applied migrations, optional
  ones included, and an upgrade test against a fresh install.

## Amendment: round 2 of the re-review (`docs/reviews/wave-5a-slice-5-recheck-2.md`), migration `0015_record_commit_bound.sql`

- **N2-L1.** A signed-out IPv6 client is also limited per /48, at 16 times (`WIDE_FACTOR`) its /64 limit, so one end
  site's 65,536 /64s are not 65,536 buckets. Each server writes at most `FIRST_ROWS` (1,000) first rows of a refusal
  type a minute; past it, a refusal joins one overflow count for the type, so the log's write rate is bounded whatever
  the number of addresses, and every refusal is still counted. An IPv4 address inside IPv6 (NAT64 `64:ff9b::/96`,
  SIIT `::ffff:0:0/96`, the old compatible `::/96`) is that IPv4 address.
- **N2-L2.** At most `QUEUE_MAX` (50,000) writes wait; past it, events are shed into one count per type, written once
  the queue drains, and counted in `stats().shed`. Shutdown waits at most `CLOSE_DEADLINE_MS` (10 s), folds what is
  still waiting into one count per type, waits once more, and logs how many events it could not write. The pool size
  is set on purpose (`DATABASE_POOL_MAX`, default 20, at least twice `WRITERS`).
- **N2-L3.** The 30-second hold-back is enforced: `app.security_record` sets PostgreSQL 17's `transaction_timeout` to
  `commit_within_ms` (20 s, at most 25 s) from its stamp for the rest of its transaction, so a row commits within that
  time or is rolled back with its transaction. The review's first idea (refuse unless `statement_timestamp()` equals
  `transaction_timestamp()`) fails every real write: with the extended query protocol the two differ even in an
  autocommitted statement (measured on Postgres 17).
- **N2-L5.** Until the Wave 6 deploy runner, `npm run check` fails when a numbered migration after 0012 names an
  object of the optional migrations (`scripts/migration-lock.ts`), so N-L5's deferral cannot be broken unnoticed.

## Amendment: the review of slice 6 (`docs/reviews/wave-5a-slice-6.md`), migration `0016_record_timeout_cheap.sql`

- **S6-H1 (replaces N2-L2's shedding).** The writer has two queues: refusals (the five types the database lets a row
  count) and events that must be one row each (sign-ins, account changes, SSRF blocks, server errors and the rest).
  Together they hold at most `QUEUE_MAX`. When the queue is full, a refusal is folded into one count per type; an
  event that must be a row takes the place of the newest waiting refusal, which is folded; only when the whole queue
  holds such events is one dropped. The writer always takes those events first. Every event is a row (or part of a
  refusal row's count) or is counted in `stats().lost` by type (`lostBy`): a drop, a write the database refuses, and
  whatever is left at a shutdown past its deadline. A drop is logged once per type, not once per event. Shutdown folds
  only the waiting refusals. This is the SRE book's criticality-based load shedding and Scribe's "drop only with
  accounting"; the reviewer's case (30 server errors with the queue held at 10) now gives 14 rows and 16 counted as
  lost against the real database rules, where it gave 14 rows and `lost: 0`.
- **S6-M1.** A count of many clients (the overflow past `FIRST_ROWS`, and a shed count) carries no person, address,
  agent, request, route or status, so it is never pinned on whoever came last, and per-person detection and the export
  never see it. The first-row budget applies to signed-out clients only: a signed-in person's refusals always get rows
  of their own (they are bounded by the number of accounts and each person's limits), so `PROBING` still sees a
  prober, and each export holds exactly that person's own refusals.
- **S6-L3.** `ECHO_WIDE_FACTOR` (default 16, 2 to 1,024) sets the /48 tier, and each refusal by that tier is counted
  (`rateStats().wideRefusals`) and logged once per /48 and window. The number is a launch gate in `docs/BACKLOG.md`: it
  is measured against India's carriers before launch.
- **Nit n4.** `app.security_record` read `pg_catalog.pg_settings` on every write (0.89 ms a call); `0016` reads
  `current_setting('transaction_timeout')` (0.0004 ms) and converts its unit, and treats a form it cannot read as no
  timeout (fail closed). `db/test/plans.test.ts` measures one write on every run.

### Amendment: the recheck of slice 6 (2026-12-13)

- **S6R-M1, Medium: no plain hash of an address, anywhere.** The /48 line logged `sha256(prefix)`. The /48s of a
  carrier are few enough to hash every one, and the reviewer reversed a logged value in 80 ms. Two decisions follow:
  - **Rate buckets** (`app.rate_windows` keys, `i…` and `w…`) are now HMAC-SHA-256 under a key the KMS derives
    (`kms.mac('rate-bucket', 'v1')`), not plain SHA-256. The reviewer asked for this form to be judged in the same fix.
    The rows live two windows at most (`PURGE_RATE`), but a database dump or a superuser could still reverse every
    signed-out client's address from them, so the same rule applies.
    - The key is fixed, not daily. A daily key would reset every limit at midnight UTC.
    - Without the key there is nothing to try: the address space is small, but the key is not.
  - **The /48 log line** carries no bucket. It carries a 16-hex `tag`, a MAC of the bucket under that UTC day's KMS
    key (`rate-log.<day>`). Lines of one day can be matched with each other, never across days, and no line can be
    matched to an address without the KMS. This is Google's and Meta's practice for network identifiers in logs:
    keyed and rotating.
  - **Amended (recheck 2, S6R2-L1, 2026-12-19):** that key could be derived again for any past day, so it rotated but was
    never destroyed. The tag now uses the security log's stored key of the day, which is shredded at 180 days.
  - The test computes the plain SHA-256 of every address it used and finds it in no log line and no rate key.
- **S6R-L1: counters someone reads.**
  - Once a minute that is over, the writer logs one summary of what it lost (by type), shed and failed to write.
  - A minute with losses pages the person on call (`SECURITY_LOG_LOSS`, `lossPage` in `detection.ts`; wired in
    `main.ts`). Those events are missing from the table that detection reads, so no detection rule could ever see them.
  - A write the database refuses is logged once per type and minute, not once per event.
  - The /48 tier's refusals have a summary line of their own each minute.
- **Nit 2.** A count row that was already counted as shed, and is displaced again, is not counted twice.
- **Nit 3.** A signed-in person's refusals get rows of their own unless the queue is full.
- **Nit 5.** The /48 log window runs on the server's clock, the one tests can set.

## Consequences

- Each decision has a test that failed before the fix and planted bugs in `db/test/mutate.ts`.
- A count row is kept by the server that counted it: a crash loses at most one minute's count for that server (the
  first event of the minute is always written). The 15-second sweep writes only minutes that are over, so a count
  waits up to about 75 seconds, and its row's `occurred_at` is the time it was written, not the time of the refusals;
  detection still sees it in the next window (re-review of slice 5, N-L6). The request log at the host still has every request.
- The per-person activity page lists an aggregated row once; the export says how many it stands for.
