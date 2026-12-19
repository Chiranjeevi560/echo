# ADR 0019: CERT-In readiness: a separate security log (identifying fields 180 days, rows 1 year), clock sync, the 6-hour report, a point of contact

Status: Accepted, 2026-12-05, product owner decision on retention (decision 4); the Point of Contact stays open
until before the India launch. Matrix controls: D13-12 (CERT-In readiness), D13-10
(log retention and access), D09-19 (breach workflow). ADR 0003 (purposes and limits) and ADR 0005 (retention jobs)
stay as they are; this ADR adds one record type to the "Essential" purpose and one job to the retention table.
Amended by ADR 0030 (2026-12-07): repeated refusals are aggregated (first event plus a count per client and minute),
detection drains a backlog an hour at a time and pages DETECTION_LAG, and reading keys is audited.

## Context

India is Echo's first market. CERT-In's Directions under section 70B(6) of the IT Act, dated 28 April 2022,
bind "service providers, intermediaries, data centres, body corporate and Government organisations". Echo is
an intermediary and, once incorporated, a body corporate. The directions took effect 60 days after issue; the
27 June 2022 order moved the date to 25 September 2022 for MSMEs only. Source: the official text and the CERT-In
FAQs (May 2022), both read on 2026-12-05 from https://www.cert-in.org.in/Directions70B.jsp.

What they require of Echo:

| Direction | Requirement | Echo today |
|---|---|---|
| (i) Clocks | Sync every ICT system clock to the NTP servers of NIC or NPL, or to a source that does not deviate from them | Hosts use the provider's clock; nothing checks it |
| (ii) Reporting | Report the incident types in Annexure I (20 types) within 6 hours of noticing or being told | D09-19 not started; no clock, no runbook |
| (iii) Contact | Name a Point of Contact and email the Annexure II details to info@cert-in.org.in | Not done; needs the owner |
| (iv) Logs | Enable logs of all ICT systems and keep them securely for a rolling 180 days, within Indian jurisdiction; hand them to CERT-In with an incident report or on order | Not met (below) |

Directions (v) and (vi) cover data centres, VPS, cloud and VPN providers and virtual-asset firms. They do not apply
to Echo.

Why Echo does not meet (iv) today. The records an investigator needs are purged on purpose, by design that is
already `VERIFIED_100`:

- Sessions are deleted at expiry (7 or 30 days), sign-in flows at expiry, rate windows within minutes, idempotency
  keys after 24 hours, outbox rows 7 days after delivery, deleted-session markers after 31 days (D04-04, ADR 0005,
  ADR 0012).
- Request logs are JSON lines with path, status and request id only. A test proves addresses, tokens and cookies
  are absent (D13-01), so they cannot show who attacked from where.
- No retention period or reader list exists for any log (D13-10).
- The audit chain is kept for good, but it holds ids and actions only, for the actions it covers.

The FAQs give the scope. Q37 lists firewall, web, database and application logs, among others, and asks for
"both successful as well as unsuccessful events". Q40 allows any standard time source that does not deviate from
NIC or NPL, and does not require Indian Standard Time; times may stay in UTC with the zone recorded. Q42 lets
cloud customers use the provider's own time service. Q30 allows a first report with what is known, completed
later. Q35 and Q36 point different ways on storage abroad. Q35 says "The logs may be stored outside India also" if
produced to CERT-In in reasonable time. Q36 says a provider serving users in India must keep logs "in Indian
jurisdiction".

The blueprint prompt (`docs/BIGTECH_MASTER_PROMPT.md`, section 6) says "security logs kept 1 year". The law sets
180 days as a minimum. Product data minimisation (DPDP s. 8(7), GDPR Art. 5(1)(e)) argues for no more than needed.

## Decision

1. **A separate security log, not longer product retention.** Every purge job keeps running as it does. At the
   moment something security-relevant happens, Echo writes one row to a new table, `app.security_events`. The
   operational rows (sessions, rate windows, idempotency keys) can then go on being deleted early without losing
   the log. This resolves the conflict without weakening any `VERIFIED_100` control.
2. **What is logged.** Successful and failed sign-ins; passkey added or removed; recovery-code use; step-up;
   session created, ended or revoked; account created or deleted; rate-limit refusals; authorization refusals
   (wrong owner, missing session, non-moderator on an admin route); SSRF-guard blocks; idempotency-key reuse with a
   different body; webhook signature failures; moderator and staff actions; flag changes; 5xx responses. The
   event list is a closed enum with a database `CHECK`, so a new type is a reviewed migration.
3. **What a row holds.**
   - Time: `occurred_at timestamptz`, taken from `clock_timestamp()` (real time, not `app.clock()` request
     time), with the zone recorded.
   - The event type and the request id, which joins the row to the request log line (D13-02).
   - The route template, never the raw URL.
   - The subject as a keyed hash (HMAC-SHA-256) of the user id. The key is held through `KmsPort`, so a database
     dump alone does not name anyone.
   - The client IP address and the user-agent string, sealed with envelope encryption through `KmsPort`.
   - Never content, handles, email, tokens, cookies, codes, passwords or capture data. The request-log redaction
     test (D13-01) stays as it is; the IP lives only in this sealed column.
4. **Retention in two stages (owner decision, 2026-12-05).** The owner's words: "keep security events 1 year.
   Delete (crypto-shred) the encrypted IP and device fields at 180 days, the CERT-In minimum, and keep the rest of
   each row, pseudonymous, until 1 year." The owner's reasons: Google keeps admin audit logs 400 days and PCI DSS
   asks for 1 year of audit history, while GDPR and DPDP minimisation say identifying data should go as soon as the
   law allows.
   - **Identifying fields: 180 days.** The sealed IP address and user-agent of each day's rows are encrypted under
     that day's own data key, wrapped through `KmsPort`. When the day is `SECURITY_LOG_IDENTIFYING_DAYS` old
     (default 180), the job `SHRED_SECURITY_KEYS` destroys the wrapped key. The same run sets both sealed columns
     to `NULL`, in batches of 10,000 rows. From then on the ciphertext in backups cannot be read either. A
     per-day key keeps "180 days" exact; a per-month key would keep some addresses about 30 days too long.
   - **The rest of the row: 1 year.** The time, type, request id, route template and keyed-hash subject stay.
     `app.security_events` is partitioned by month. The job `PURGE_SECURITY_EVENTS` drops a monthly partition only
     when its newest possible row is older than `SECURITY_LOG_ROW_DAYS` (default 365). So no row goes before 1
     year, and none outlives about 13 months.
   - **Floors the database enforces.** Both settings live in `app.security_log_settings`, which only the database
     owner can change. A `CHECK` refuses identifying days under 180, row days under 365, and identifying days
     greater than row days. No key is destroyed and no partition dropped before its floor, whatever the setting.
5. **Purpose lock.** These rows serve the "Essential" purpose of ADR 0003 (security) and nothing else. They are
   recorded whatever the person's consent, Ghost Mode or `Sec-GPC: 1`, as sign-in and rate limiting already are.
   They never feed ads, ranking, Duo or Trio, analytics, or the owner dashboard. `FORCE ROW LEVEL SECURITY` is on,
   and the API role has no `SELECT` grant: it writes only through a `SECURITY DEFINER` function.
6. **Who may read.** Only a separate `NOBYPASSRLS` role, `echo_security_reader`, through
   `app.security_events_read(from, to, reason)`. Each call writes an audit-chain entry and an Access Transparency
   record (blueprint section 4) naming the reader, the reason and the time range. Unsealing IP addresses needs a
   second approver (the two-person rule of blueprint section 4). That is the D13-10 reader list.
   **Amended by ADR 0033 (2026-12-19):** a read is two steps. `app.security_events_open(from, to, reason)` writes the audit
   entry and returns a ticket; after that commits, `app.security_events_read(ticket)` returns the rows. A reader can no
   longer roll the audit entry back with the read. Wrapped keys work the same way. The purge and the key shred use the
   database's own clock, never one a caller sets.
7. **The person's own rights.**
   - `app.export_me()` includes the person's own security events, the "recent security activity" Apple, Google
     and Meta show (time, type and approximate location from the IP; not the raw address of others).
   - `app.delete_me()` does not delete these rows. Keeping the identifying fields for 180 days is a legal
     obligation (DPDP s. 8(7) allows retention where law requires; GDPR Art. 17(3)(b)). After 180 days only
     pseudonymous rows remain, kept to 1 year for security (decision 4), and the only link back is the keyed
     hash.
   - The privacy notice says so in plain words.
8. **Residency: kept in India.** The FAQs conflict on storage abroad, so the safer reading wins. Security-event
   partitions live in an India region, through a `SecurityLogStorePort`. The adapter for now is the main
   Postgres database, which is India-hosted for the India launch. A typed `SECURITY_LOG_REGION` variable in
   `.env.example` names the region. The India launch checklist refuses to pass unless that region is an Indian one.
   Backups of these partitions stay in India too.
9. **Clocks.** Hosts use the cloud provider's native time service (FAQ Q42) or NTP traceable to NIC or NPL
   (`samay1.nic.in`, `samay2.nic.in`, `time.nplindia.org`, from FAQ Q43). The readiness probe reports the offset
   from a reference source and fails if it is above 1 second. The offset limit is a setting. All stored times
   stay `timestamptz` in UTC.
10. **The 6-hour report (with D09-19).**
    - An `app.incidents` record opens with `noticed_at`. The deadline `noticed_at + 6 hours` is computed by the
      database, not typed.
    - An Annexure I type is required, from a closed list of the 20 types. The types Echo can expect are iii,
      iv, vii, viii, xi, xii, xv, xvi, xvii, xviii and xx.
    - The `/ops` console shows the countdown.
    - The runbook (`docs/runbooks/cert-in-incident.md`) says who sends what. CERT-In's form goes to
      incident@cert-in.org.in, with what is known; the rest follows, as FAQ Q30 permits. The matching 180-day
      security events go with the report.
    - The same record drives the DPDP 72-hour report and the notices to people (D09-19).
    - A drill runs before India launch and every 6 months after.
11. **Point of Contact.** The owner names one person and sends the Annexure II fields (name, designation,
    organisation, office address, email, mobile, office phone, office fax) to info@cert-in.org.in. The record
    and its last-updated date live in `docs/legal/`. The launch checklist checks the record exists, not the
    personal details.
12. **Built behind ports, tested locally.** `SecurityLogStorePort`, `KmsPort` (named in blueprint section 5, not built yet) and `TimeSourcePort` each
    have a local fake. The fakes pass the same contract tests as the real adapters, so real values drop in with
    no code change (the Autonomy rule).

## Rejected

| Option | Why not |
|---|---|
| Keep sessions, rate windows and idempotency keys for 180 days | Breaks D04-04 and ADR 0012 behaviour that is `VERIFIED_100`; keeps far more than an investigator needs; bloats hot tables |
| Put IP addresses in the request log | Undoes the D13-01 redaction guarantee; request logs go to more readers and tools than a sealed table |
| Keep every field 1 year | Keeps IP addresses 185 days past the legal need; minimisation says shred them at the floor |
| Keep everything only 180 days | Owner chose 1 year for investigations, in line with Google's 400-day admin audit logs and PCI DSS |
| Delete the IP columns without per-day keys | Copies in backups would keep readable addresses until the backups expire |
| Store the log abroad, relying on FAQ Q35 | Q36 points the other way; a wrong guess means non-compliance under s. 70B(7) |
| A third-party SIEM now | Costs money and sends IP addresses to another processor before there is traffic; a `SecurityLogStorePort` adapter can add one later |
| Fold this into the audit chain | The chain is kept for good and serialised by stream; high-volume failed-sign-in events would contend on its lock and could never expire |

## Consequences

- New table `app.security_events`, partitioned monthly, with the full six-gate treatment:
  - `FORCE ROW LEVEL SECURITY` and `NOBYPASSRLS` roles.
  - `export_me` includes it; `delete_me` keeps it, with a test that says why.
  - Retention by `SHRED_SECURITY_KEYS` (identifying fields, 180 days) and `PURGE_SECURITY_EVENTS` (rows, 1 year).
  - Ghost Mode and `Sec-GPC` do not suppress it, with tests proving both.
  - Writes are rate-limited by batching: one row per refused request, never per retry inside a request.
  - A 10,000-row and a 1,000,000-row benchmark of the write path and of the reader's time-range query, with
    `EXPLAIN (ANALYZE, BUFFERS)` showing partition pruning.
- New tables `app.incidents`, `app.security_log_settings` and `app.security_log_keys` (one wrapped key per day).
- New jobs and roles:
  - The jobs `SHRED_SECURITY_KEYS` and `PURGE_SECURITY_EVENTS` are added to the `app.jobs` name `CHECK`.
  - The role `echo_security_reader` is created.
- Mutations in `db/test/mutate.ts`, each of which must be killed:
  - The key shred runs at 150 days instead of 180.
  - The key shred skips setting the sealed columns to `NULL`.
  - The key shred leaves the wrapped key in place.
  - The partition drop uses 300 days instead of 365.
  - Any of the three `CHECK` rules on the settings is removed.
  - The API role is granted `SELECT`.
  - The reader function skips the audit entry.
  - `delete_me` deletes security events.
  - A failed sign-in is not logged.
  - The incident deadline is computed as `noticed_at + 24 hours`.
  - The launch checklist accepts a non-Indian region.
- `fast-check` properties: for any sequence of event times and job runs, no row younger than 365 days is gone,
  no identifying field younger than 180 days is unreadable, and no identifying field older than 180 days plus one
  job interval is readable.
- Matrix: D13-12, D13-10 and D09-19 get their proofs from this work. D13-01 is unchanged and must stay
  `VERIFIED_100`.
- OpenAPI: `GET /v1/me/security-activity` (the person's own events), with the `{ error, message }` envelope.
- Docs: `.env.example` gains `SECURITY_LOG_REGION`, `SECURITY_LOG_IDENTIFYING_DAYS`, `SECURITY_LOG_ROW_DAYS` and
  `CLOCK_MAX_OFFSET_MS`. A
  runbook and the Point of Contact record are added.
- Effort: one Wave 5A slice for the table, job, reader and export; one for the incident record, the probe and the
  runbook. Built in Wave 5A under D13-12, already scheduled there in `docs/BACKLOG.md`.

## Still open

1. **Retention length:** settled by the owner on 2026-12-05 (decision 4). It matches the 1 year in
   `docs/BIGTECH_MASTER_PROMPT.md` section 6.
2. **Point of Contact:** open. The owner names one before the India launch; the launch checklist blocks until the
   record exists.
3. **Counsel:** confirm that Echo is in scope as an intermediary and body corporate, and the Q35/Q36 reading. Also
   confirm that keeping security events after `delete_me` is acceptable under DPDP once the core duties apply
   (about May 2027). The 180-day identifying fields rest on a legal duty. The pseudonymous rows from day 181 to
   day 365 rest on security interest. That basis exists in GDPR (Art. 6(1)(f), recital 49) but DPDP's "legitimate
   uses" (s. 7) are narrower, and a keyed hash is still personal data while the key exists. Counsel says whether
   India needs a shorter row period, or a key that is destroyed at `delete_me`.

The author is not a lawyer. Counsel must confirm before launch (D09-18).

## Implementation (Wave 5A, slice 2, 2026-12-06)

Built in migration `0012_security_log.sql`, `apps/api/src/domain/{securityEvents,detection,residency}.ts`,
`apps/api/src/infrastructure/http/securityLog.ts`, the KMS and pager adapters, `scripts/incident-drill.ts` and the
runbook `docs/runbooks/cert-in-incident.md`. Where the build differs from the decision above, and why:

1. **The jobs read `app.clock()`.** It is `now()` for the worker, which never sets a request time, so a test can run
   both jobs at any date; the fast-check property in `db/test/security-log.test.ts` does that.
2. **Rows are deleted, then empty months dropped.** `PURGE_SECURITY_EVENTS` deletes rows older than the row period in
   batches of 10,000 and then drops months that end before the cut, so no row outlives 365 days by a month.
3. **The export finds a person's rows through a transaction setting.** The database never holds the keyed-hash key,
   so the API sets `app.security_subject` (the person's hash) next to the person's id, and `app.security_subject()`
   returns it only while a person is set. `app.export_me()` and `GET /v1/me/security-activity` use it.
4. **The local KMS only.** `KmsPort` has the local adapter (AES-256-GCM key wrapping, HKDF-derived HMAC keys);
   production refuses to start without a kept key (`ECHO_KMS_LOCAL_KEY`). The cloud adapter is D08-22.
5. **Detection is part of this slice.** Rules in `domain/detection.ts` page through `PagerPort` (a webhook, or the
   log); `app.security_detect_claim()` gives each window of at least 5 minutes to exactly one server.
6. **Residency is checked at start.** Production refuses a `SECURITY_LOG_REGION` outside India
   (`domain/residency.ts`).
7. **Not built yet:** the clock offset probe (decision 9), unsealing under the two-person rule (decision 6; today
   the reader unwraps keys alone and every read is audited), the approximate location in the person's activity view
   (decision 7), and the 1,000,000-row benchmark (the plan test uses 120,000 rows).
