# ADR 0006: Owner decisions and the hexagonal architecture

Status: accepted by the product owner (decisions 1 to 4, given in the execution charter of 2026-12-02).
Section "Conflicts" is open and needs the owner. Date: 2026-12-02.

## Owner decisions

1. **Adults only (D09-11).** Echo stays strictly 18+. Verified age or parental consent stays `EXTERNAL_BLOCKED`
   until a legal and identity-verification decision is made.
2. **Topics API and Protected Audience (D07-15): dropped.** Google is retiring both, so Echo never builds on them.
   The matrix has no "dropped" status; the row stays `EXTERNAL_BLOCKED` (scored 0) with the reason, so dropping it
   neither raises the score nor hides it.
3. **API paths (D01-06).** `/v1/*` is permanent, served from `api.echo.app/v1/*` once a domain exists. The blueprint's
   `/api/v1/*` is not adopted. Deprecation and sunset headers mark future changes.
4. **Web budget (D03-01).** *Superseded by ADR 0014 (2026-12-04): no fixed JavaScript size; the throttled Core Web
   Vitals gates are the limit.* Core web JavaScript is capped at 15 KB gzip, enforced by `apps/web/build.ts`. The phone
   app has its own budgets.

## Architecture (built in Wave 2A)

The API moves to hexagonal layers, each allowed to depend only inward:

| Layer | Holds | May import |
|---|---|---|
| `domain/` | Entities, policies, domain errors. No I/O | Nothing outside `domain/` and `packages/shared` |
| `application/` | Use cases and ports (`DatabasePort`, `AiInferencePort`, `ObjectStoragePort`, `PushNotificationPort`, `OAuthProviderPort`, `AdExchangePort`) | `domain/` |
| `infrastructure/` | Postgres adapters, in-memory adapters that pass the same contract tests, Fastify controllers, SSE | `application/`, `domain/`, vendor SDKs (only under `infrastructure/adapters/`) |
| `modules/` | Bounded contexts: identity, ingestion, anomaly, feed, taste-graph, safety, privacy, mlops, ads, culture-radar, release | Their own layers |

ESLint enforces the direction, and forbids `anomaly`, `feed`, `taste-graph` and `safety` from importing `ads` or
`culture-radar` (the social/commercial firewall, D07-01). Negative lint tests prove each forbidden import fails.

## Conflicts that need the owner

1. **"$0.00 a month" versus real phone builds.** Free tiers can cover hosting and the database. Three costs cannot
   be avoided for store apps: the Apple Developer Program (US$99 a year), a Google Play developer account (US$25
   once) and a domain (from about US$10 a year; `echo.app` may be taken or premium). Until they exist, the native
   work is built and tested locally and its matrix rows stay `EXTERNAL_BLOCKED` where the gate needs them.
2. **"Zero restricted Android permissions" versus automatic capture.** The charter's prebuild check forbids
   `BIND_NOTIFICATION_LISTENER_SERVICE`. ADR 0007 found that reading what is playing on Android needs exactly that
   permission. Both cannot hold. Until the owner chooses, the prebuild check forbids it and automatic Android
   capture waits; the Share button and history imports do not need it.
