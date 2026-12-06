# Drill record: 2026-12-06, automated chain

Run: `node scripts/incident-drill.ts` on the builder's machine (Postgres 17, a throwaway database, the real server).

| ms from start | Step |
|---|---|
| 939 | attack: 60 failed sign-ins through `POST /v1/auth/recovery/use` from 4 addresses |
| 941 | detection paged `owner` (rule SIGN_IN_FAILURES) |
| 944 | incident 1 opened, Annexure I type xi; deadlines set by the database |
| 947 | evidence: 60 events read with a reason (audited), 4 addresses unsealed |
| 948 | report drafted and marked sent: on time, 6 hours to spare |

Result: passed. The chain from attack to report works without a person.

Not yet done: the timed tabletop with a person on call, a second person on the rota, and the Point of Contact
(ADR 0019 decision 11). Those need the product owner and are listed in `docs/WORK_LOG.md`.
