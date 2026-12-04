# ADR 0008: Wave 2A platform choices

Status: accepted. Date: 2026-12-03. Matrix controls: D01-04 to D01-13, D04-02, D04-05 to D04-08, D04-11 to D04-13,
D05-03, D05-07 to D05-09.

## Layers and ports

`apps/api/src` is split into `domain`, `application` (ports), `infrastructure` (HTTP and adapters) and `modules/*`
(HTTP controllers per bounded context). Vendor SDKs (`pg`, `jose`, SimpleWebAuthn, PGlite) appear only under
`infrastructure/adapters`. Lint enforces both, and `apps/api/test/architecture.test.ts` proves each forbidden import
fails. Every port has a real adapter and an in-memory one passing one contract suite:

| Port | Real | In memory |
|---|---|---|
| Database | Postgres 17 (`pg`) | PGlite: Postgres compiled to WebAssembly, same migrations and row-level security |
| Push | Expo push service | Recording fake |
| Object storage | Local directory (an S3 adapter drops in later) | Map |
| AI inference | OpenAI-compatible embeddings over HTTP | Feature hashing |
| OAuth | OpenID Connect with PKCE | Pre-registered codes |
| Ad exchange | OpenRTB 2.6 over HTTP | Fixed bids |

Real adapters for outside services are tested against local servers that speak each provider's protocol.

## Events: monthly partitions plus a dedupe table

`user_behavior_events` is partitioned by month of `occurred_at`. A partitioned table cannot hold a unique key that
leaves out the partition column, so "an event id is stored once" moved to `app.event_ids (user_id, event_id)`.
Retention drops whole months older than 13; the row purge matches `(tableoid, ctid)`, because `ctid` alone repeats in
every partition and would delete the wrong rows.

## Idempotency, outbox, flags

- Idempotency keys apply to signed-in mutations and are claimed with `INSERT ... ON CONFLICT`, so racing requests
  cannot both run. Responses with secrets (recovery codes, extension tokens) are never stored. Keys last 24 hours.
- The outbox is written by triggers in the same transaction as the card or message. The worker claims rows with
  `SKIP LOCKED` and keeps them locked until it commits, so delivery is at least once and a crash loses nothing.
  Push recipients follow feed visibility, mutes and blocks.
- Flags default off and only a moderator, freshly signed in, can change one; every change is audited. (Default off superseded by ADR 0015: flags now default on; consent is unchanged.)

## Live threads, timeouts, replicas

- New thread messages raise `NOTIFY` with ids only; each stream re-reads as its viewer, so row-level security and
  mutes apply. One shared listening connection serves every stream.
- Per-person statements time out after 3 seconds, set with `set_config(..., true)` in the same transaction; the API
  login role has 15 seconds for jobs. Nothing session-level is set, so a transaction-mode pooler is safe.
- `READ_DATABASE_URL` routes read-only per-person work to a replica; without it everything uses the primary.

## Vector search (D04-09)

Where the pgvector extension exists (CI installs `postgresql-17-pgvector`), `db/migrations/optional/pgvector.sql`
adds entity embeddings with an HNSW index; CI requires at least 95% recall of the true 10 nearest. Elsewhere,
`packages/shared/src/math/vectorSearch.ts` runs an exact search or a seeded random-hyperplane LSH index (at least 90%
recall in its test). Entity embeddings are catalogue data with no personal link.

## Measured

`node scripts/bench-ingest.ts 10 8` (8 workers, 50-event batches, Apple M2, local SSD, Postgres 17.9):

| Mode | Events per second | p50 batch | p99 batch |
|---|---|---|---|
| Durable: fsync on, synchronous commit, `fsync_writethrough` (macOS's plain fsync does not reach the disk) | 38,315 | 9.7 ms | 40.3 ms |
| Ceiling: fsync off, as in the tests | 138,100 | 2.2 ms | 9.4 ms |

A free tier with a shared CPU and network storage will be lower than the durable figure; measure on the chosen host.
