# Echo project report

Date: 2026-12-02. Branch: `feat/echo-foundation-wave-1`. **Not production-ready.**
The Wave 1 backend exists and is tested. Waves 2 to 5 are not started.

## What was verified

| Check | Result |
|---|---|
| Unit, property, database and API tests (real Postgres 17) | 60 of 60, run three times |
| Hand-written mutations | 30 of 30 caught (28 on the first run; two test gaps fixed) |
| Typecheck, lint | Clean; the import-boundary rule was seen to fire |
| `npm audit` | 0 known vulnerabilities |
| Anomaly kernel | about 42 ns per event, one run on one laptop |
| Stacking 500 cards | about 90 microseconds, same caveat |

Not run: Playwright, axe-core, load tests, CI, secret scan, SBOM, Web Vitals.

## Charter invariants

| # | Invariant | State |
|---|---|---|
| 1 | Blocked categories and draft privacy | Tested, within the guard's limits below |
| 2 | One card a day, clean collisions | Tested, including concurrency |
| 3 | Commercial firewall | Lint rule only; there is no ad code to test against |
| 4 | Point-in-time features | Not built |
| 5 | Differential privacy and k-anonymity | Not built |
| 6 | Ad budgets, sequential tests | Not built |

## Security review

One reviewer (the author), so this is not the independent multi-agent audit the charter asks for.

| ID | Severity | Finding | State |
|---|---|---|---|
| E-1 | High | First submitter of a link chose the title shown on everyone's card | Fixed, tested |
| E-2 | Medium | Deleting a draft freed its slot and let it return | Fixed, tested |
| E-3 | Medium | Expired drafts were kept | Fixed, tested; purge runs on next use, with no scheduled job |
| E-4 | Medium | Withdrawing consent kept `draft_seen` rows | Fixed, tested |
| E-5 | High | No production sign-in. Development sign-in is off by default | Open |
| E-6 | High | No rate limits | Open |
| E-7 | Medium | Guard reads the URL and title only. It cannot know a video's real subject, and keywords are English | Open |
| E-8 | Medium | Guard runs on the server, not the device, so blocked URLs reach the server before being dropped | Open |
| E-9 | Low | Export leaves out circle membership and sessions | Open |
| E-10 | Low | Audit chain shows tampering but cannot stop an owner rewriting all of it without an external anchor | Open |
| E-11 | Low | Withdrawing and re-granting consent resets the three-draft cap | Accepted: erasure comes first |

## Readiness scores

Judgement, not measurement. Unbuilt work scores 0.

| Subsystem | Score | Why |
|---|---|---|
| Domain and DNS perimeter | 5 | Response headers only |
| Legal and consent | 20 | Consent, GPC, export and erasure; no grievance flow or legal review |
| Authentication | 10 | Hashed session tokens; no real sign-in |
| Authorization and RLS | 75 | Tested negatives; not run on Supabase |
| Ingestion and privacy guard | 40 | Allowlist; no extension or share sheet |
| Anomaly engine | 50 | Tested; parameters not tuned on real data |
| Draft inbox and publishing | 65 | Tested API; no interface connected |
| Feed and collisions | 45 | No threads, ranking stages or Radar |
| Taste graph and Twin | 0 | Not built |
| Feature store and MLOps | 0 | Not built |
| Experimentation | 0 | Not built |
| Monetization | 0 | Not built |
| Culture Radar and analytics | 0 | Not built |
| Web client and accessibility | 10 | Prototype only, never seen rendered by the author |
| CI, supply chain and rollout | 10 | Lockfile and local checks |

Mean: **22 of 100**.

## Cost and capacity, 1k to 10M MAU

Not produced. Nothing is deployed and no traffic has been measured, so figures would be invented.
The $0 constraint will end well before 1M MAU.

## Production checklist

Not run: hosting, domain, real sign-in, rate limits, backups, monitoring, CI, client, accessibility and legal review are all missing.

## Decisions

See `docs/adr/0001-charter-audit-and-corrections.md` and `docs/adr/0002-architecture-and-wave-1-scope.md`.
The charter's own corrections (no policies on RLS, the collision bug, the sketch size and others) are listed there.

## Run the checks

`npm run check`, then `node db/test/mutate.ts`. Both need Postgres 17; set `PG_BIN` if it is not the Homebrew one.
