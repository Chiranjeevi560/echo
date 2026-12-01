# ADR 0002: Architecture and Wave 1 scope

Status: accepted. Date: 2026-12-02.

## Decision

A modular monolith with dependencies pointing inward:

```text
apps/web -> apps/api (HTTP) -> use cases -> packages/shared (pure kernels, no I/O)
                                  |
                                  v
                               Postgres 17
```

- `packages/shared` imports nothing that does I/O. ESLint enforces this.
- Organic modules (anomaly, feed, trust, twin) may not import ads or commerce. ESLint enforces this.
- npm workspaces replace pnpm, which is not installed here. Node 24 runs TypeScript directly, so there is no build step for the API.
- Request transactions set `ROLE echo_authenticated` and `app.current_user_id` locally. Both reset at commit, so pooled connections cannot leak identity.
- The publish cap is a `UNIQUE (user_id, publish_day)` constraint, so races are decided by the database.

## Wave 1 scope

Capture, privacy guard, anomaly baselines, draft inbox, publish, collisions, feed, Ghost Mode, consent,
`Sec-GPC`, audit chain, export and deletion.

## Parameters

| Parameter | Value | Reason |
|---|---|---|
| EWMA alpha | 0.15 | Half-life of about 4.3 observations |
| CUSUM k, h | 0.5, 4 | Standard design for detecting a one-sigma shift |
| Spike z | 2.5 | Upper-tail rate of about 0.6% for normal data |
| Warm-up | 5 samples | No firing until a baseline exists |
| Collision window | 72 hours | Charter |
| Drafts per day | 3 | Charter |

These are starting values, not tuned ones. There is no user data to tune on.

## Deferred

pgvector (not installed here), passkeys, push delivery, DNS and hosting: the last three need accounts or a domain.
