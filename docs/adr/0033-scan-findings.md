# 0033. What the first whole-repository security scan changed

- Status: Accepted (2026-12-19). Amends 0019 (who may read, real clock), 0030 (the /48 tag's key) and 0031 (hooks, ruleset).
- Evidence: `docs/reviews/claude-security-triage.md`, one verdict and one test for each of the 48 candidates.

## Context

A whole-repository scan left 48 unverified candidates. Each was reproduced with a failing test, joined to another, or
disproved. The fixes share a few decisions that later slices must keep.

## Decisions

1. **A proxy is named, not assumed.** `ECHO_TRUST_PROXY` lists the addresses or ranges of Echo's own proxies. `1`, host
   names, and ranges wider than /8 (IPv4) or /16 (IPv6) stop the server at start. Forwarded address, scheme and country
   are believed only from those, the rule Google Cloud gives for origins behind its load balancers.
2. **Who a request counts against.**
   - Public sign-in routes: always the address, whatever session is attached.
   - An extension token: an allowance of its own.
   - A read another site caused (`Sec-Fetch-Site`): the address, never the person; private routes refuse it.
   - The /48 tier is judged first, so a refused network adds no row.
3. **Daily caps on what one person can store:** 500 captures, 20,000 events. They are charged in the transaction
   that stores the row, so a refused or failed request costs nothing. Text is measured after it is cleaned.
4. **Time comes from the database, not the caller, where time destroys something.** The purge and the key shred take
   `clock_timestamp()` from `app.run_job`. `app.clock()` stays for reads and tests.
5. **A security read needs a ticket from an earlier, committed transaction** (`security_events_open`, `security_keys_open`).
   The audit entry is written with the ticket, so rolling the read back cannot remove it. A ticket is its opener's own,
   lasts an hour, and is for one kind of read.
6. **The /48 log tag uses the security log's own key of that day.** The key is destroyed with the day's sealed addresses
   at 180 days; after that no one, the KMS holder included, can work a tag out again.
7. **Work in the background cannot be stopped by one bad item.**
   - Backoff doubles from 1 minute (jobs) or 5 seconds (push) up to an hour, with the exponent capped at 12. A push
     event's 24th failure is its last; a job never stops being tried.
   - The worker's stages are separate: one that throws does not stop the next.
   - Four lanes drain the push queue. A refused chunk is halved until the message at fault is alone. Only phones not yet
     reached are tried again.
8. **Streams have a budget:** 5 a person, 2,000 a server, reads 4 at a time, 256 KB of unread backlog. The session is
   checked before each read and at each 25-second heartbeat.
9. **Only `NODE_ENV=development` or `test` may run without a real key.** Unset is treated as production.
10. **Catalogue entries nothing refers to go after a day** (`PURGE_ENTITIES`), judged again under the row's lock.
11. **Hooks run from `.git/echo-hooks`, a copy no branch can change.** See the amendment in ADR 0031.

## Consequences

- A deployment that set `ECHO_TRUST_PROXY=1` does not start until its proxies are listed. That is deliberate.
- A person who reaches a daily cap gets 429 `SLOW_DOWN` until enough of the sliding day has passed. The phone keeps the
  capture and tries again.
- Left open, each with its owner:
  - listing and ending sessions and passkeys: ID-01 to ID-03, slice 9;
  - proof that a watched-host play is real: a provider's own history, after slice 8;
  - "no such person" when there is room in the circle: the same inference Instagram allows;
  - the live ruleset's CodeQL rule: the product owner applies it;
  - a second person's review of workflow and gate files: D11-19.
