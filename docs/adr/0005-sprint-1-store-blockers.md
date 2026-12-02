# ADR 0005: Sprint 1 — store blockers and open findings

Status: accepted. Date: 2026-12-02. Matrix controls: D09-09, D08-06, D04-04, D10-07, D10-08, D09-07, D12-01,
D12-08, D13-01, D13-02, D08-10.

## Retention jobs (D04-04, finding E-14)

A table of named, recurring jobs. A worker claims one due job with `FOR UPDATE SKIP LOCKED`, runs it in the same
transaction and moves `next_run` forward. Each run deletes at most 10,000 rows and stays due if it hit the limit, so
a large backlog never holds locks for long. A failure is rolled back to a savepoint and the job backs off
exponentially, up to an hour. The API process runs the worker every minute.

| Rejected | Why |
|---|---|
| `pg_cron` | Not available on every free host; ties us to one vendor |
| An external scheduler (GitHub Actions cron) | Needs network access to the database and secrets outside it |
| A queue service | Costs money and adds a moving part for five jobs |

Two API instances are safe: a claimed job is locked, so the other skips it. Rollback: stop the worker; the
purges are idempotent. Withdrawn-consent data is not a job: withdrawal deletes it at once (ADR 0003).

## Recovery codes (D08-06, finding E-12)

Ten codes of 80 random bits, shown once, stored as SHA-256 hashes (high-entropy secrets do not need a slow hash).
A code works once, with the handle, under the sign-in rate limit. It signs the person in with a fresh session so
they can add a new passkey at once. Making new codes needs step-up and replaces the old ones. Every use is in the
audit chain.

Rejected: email recovery (Echo stores no email); support-desk recovery (social engineering risk, needs staff).

## Terms and community guidelines (D10-08)

Accepted at sign-up: the sign-up call must include the current terms version, and the database refuses an account
without one. When the version changes, `/v1/me` reports `needsTerms` and both apps ask again before going on.
The texts at `/terms` and `/guidelines` are drafts until counsel reviews them (D09-18).

## Moderation queue (D10-07)

Moderators are listed in `app.moderators`, which only the database owner can change. Moderators read the queue
and dismiss or act on reports; acting on a card or message deletes it. Each decision is in the audit chain. A
moderator cannot decide a report about themselves. Account suspension and DSA statements of reasons are D09-13.
The queue lives in the web app only.

## Complete export (D09-07)

The export now has one key per table that holds a person's data, named after the table. A test lists every table
with a foreign key to `app.users` and fails if the export lacks one. Reports are exported only as filed by the
person, without the reported content's snapshot; reports about the person are withheld to protect reporters.

## Phone account deletion (D09-09)

The phone app gets Delete Account with the same confirmation as the web. Deletion needs a sign-in within five
minutes. Passkeys on the phone need a domain (D08-08), so until then a development build can confirm with a
development-only route that is locked out of production like development sign-in. A public page at
`/delete-account` explains how to delete, as Google Play requires.

## Operations (D12-01, D12-08, D13-01, D13-02, D08-10)

- `/healthz` answers without touching the database; `/readyz` checks it with a two-second limit. Neither is
  rate-limited.
- Every response carries `x-request-id`; a valid incoming id is kept, otherwise a random one is made.
- Logs are JSON. They record method, path without query, status and request id. They never record IP
  addresses, headers, query strings or database error details.
- On SIGTERM the server stops the worker, finishes in-flight requests, closes the pool and exits.
- HSTS adds `preload`. `security.txt` is served when `ECHO_SECURITY_CONTACT` is set.
