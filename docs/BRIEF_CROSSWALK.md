# Crosswalk: master brief to matrix controls

Every item of `docs/BIGTECH_MASTER_PROMPT.md` (Parts 4 to 8) mapped to the controls in
`docs/DOMAIN_MASTERY_MATRIX.md` that prove it, or to the ADR that defers or excludes it. Written 2026-12-04.

## Rules

- **Status lives only in the matrix.** This file says *which* controls prove an item, never whether they pass, so
  the two can never disagree. To see how an item is doing, read its controls in the matrix.
- Every row names at least one control (`D08-13`) or one ADR (`ADR 0007`). `npm run check` fails otherwise, and
  fails if a named control or ADR does not exist (`scripts/crosswalk-check.ts`). It also fails if a stage of Part 4,
  a phase of Part 5 or a numbered build item of a phase (Phase 2 item 6 is `P2.6`, `P2.6a` ...) has no row.
  Whether a row names the *right* control is still checked by people: builders and reviewers.
- A row is **proven** only when every control it names is `VERIFIED_100`; the wave scorecard lists its wave's rows
  that way, computed from the matrix (final review of Wave 2B, finding 4).
- **Builders** pick their wave's scope from the rows whose Wave column names it, and update the controls in the
  same commit as the proof. A new brief item gets a row here and a control in the matrix in the same commit.
- **Reviewers** check the wave's rows: an item claimed but unproven, or in scope but missing, is a finding.
- Waves 1 to 2B were built before the brief was written down; their work is recorded here through the controls
  they verified. Items those waves did not cover are open controls in the wave that owns them.

Wave column: `1` (Wave 1, Sprint 1, 1.5), `2A`, `2B`, `2C`, `5A`, `6`, `L` (launch tasks), `3`, `4`, `5B`, `Later`
(after 100k people), `Ext` (needs an owner action, Part 8 of the brief).

## Part 4. Product life stages

| Ref | Brief item | Controls or ADR | Wave |
|---|---|---|---|
| S1 | Written purpose, audience and non-goals per feature | D01-12 | All |
| S2.1 | Threat model and data handling written before code | D01-12, D04-14 | All |
| S2.2 | North-star metric and guardrail metrics | D13-08 | 5B |
| S3.1 | Prototype as the visual foundation, tokens shared by both apps | D03-15, D03-05 | 2C |
| S3.2 | Light and dark, contrast, reduced motion and transparency | D02-17, D03-03, D02-21 | 2C |
| S3.3 | Spring motion and haptics on meaningful moments | D02-04, D02-05, D02-06 | 2C |
| S3.4 | Inline validation, no dead-end sheets, designed screen states | D03-16 | 2C |
| S3.5 | Every string in the catalogue | D15-08 | 5A |
| S4 | Architecture decisions in ADRs | D01-12 | All |
| S5 | Build: phases 1 to 10 in small commits, each green in CI | D11-09 | All |
| S6 | Six exit gates per wave | D11-09, D11-07 | All |
| S7 | Harden: OWASP maps, audit, fuzzing, pen test | D08-17, D08-18, D08-19, D11-17 | 6 |
| S8.1 | TestFlight and Play closed test (12 testers, 14 days) | D15-07 | L |
| S8.2 | In-app feedback | D13-11 | 5A |
| S8.3 | Crash and hang reporting through a port | D13-05 | 5A |
| S9.1 | Store packages and reviewer guide | D15-01, D15-02, D15-04, D15-15, D14-10, D14-11 | 5A |
| S9.2 | Version gate, kill switches, over-the-air limits, phased rollout | D15-16, D01-11, D11-16 | 5A |
| S10.1 | On-call, incidents, postmortems, status page | D12-14, D12-03, D12-12 | 5A |
| S10.2 | Support and grievance process | D09-12 | 5A |
| S10.3 | Moderation and appeals | D10-07, D09-13 | 5A |
| S10.4 | Backups and restore drills | D12-09 | 6 |
| S11.1 | Own analytics within consent | D05-01, D13-08 | 5B |
| S11.2 | Experiments | D06-13, D06-14 | 3 |
| S12 | Swap infrastructure through ports | D01-05, D15-11 | Later |
| S13.1 | API deprecation and sunset | D01-06 | 2A |
| S13.2 | Export before any feature is removed | D09-07 | 1 |

## Part 5. Build phases

### Phase 1. Core architecture and governance

| Ref | Brief item | Controls or ADR | Wave |
|---|---|---|---|
| P1.1 | Hexagonal modular monolith | D01-04, D01-01 | 2A |
| P1.2 | Ports for every vendor (crash, email, KMS still to add) | D01-05, D01-13, D13-05, D08-22 | 2A, 5A |
| P1.2b | Attestation port (App Attest, Play Integrity) | D15-06 | 6 |
| P1.3 | Inward-dependency and firewall lint rules | D01-03, D01-13, D07-01 | 2A |
| P1.4a | One request clock | D01-14 | 2A |
| P1.4b | Error envelope | D01-08 | 2A |
| P1.4c | Idempotency keys | D01-09 | 2A |
| P1.4d | Transactional outbox | D01-10 | 2A |
| P1.4e | OpenAPI 3.1 with drift check | D01-07 | 2A |
| P1.4f | Deprecation and sunset headers | D01-06 | 2A |
| P1.4g | Typed feature flags (default on as kill switches, consent unchanged: ADR 0015) | D01-11, ADR 0015 | 2A |
| P1.4h | ADR index | D01-12 | 1 |
| P1.5 | Branch protection, CODEOWNERS, dependency updates | D11-19 | 5A |

### Phase 2. Native mobile

| Ref | Brief item | Controls or ADR | Wave |
|---|---|---|---|
| P2.1 | Expo New Architecture, Hermes, EAS profiles | D02-01, D02-02, D11-11 | 2B |
| P2.2 | Current Android target API, R8, no restricted permissions, 16 KB pages | D02-20, D15-05 | 5A |
| P2.3 | Liquid Glass control layer with accessibility fallbacks | D02-21 | Later |
| P2.3b | Gestures and springs on the UI thread, 120 Hz | D02-04, D02-05 | 2C |
| P2.3c | Haptics | D02-06 | 2C |
| P2.4 | Material 3, edge-to-edge, Predictive Back | D02-21 | 2C |
| P2.5 | Encrypted SQLite WAL, outbox, backoff | D02-08, D02-09 | 2B |
| P2.6a | iOS share extension and Android share receiver | D02-12, D02-13 | 2B |
| P2.6b | Virtualized lists, text scaling, screen readers | D02-14, D02-17, D02-18 | 2C |
| P2.6c | Widget, Live Activity, App Intents | D02-22 | Later |
| P2.6d | Push with quiet hours (push gated by uplift is P8.4) | D02-15 | 2B |
| P2.6e | Universal Links and App Links | D02-16 | Ext |
| P2.7a | Keychain and Keystore tokens, biometric step-up | D02-10, D02-11 | 5A |
| P2.7b | App Attest, DeviceCheck, Play Integrity | D15-06 | 6 |
| P2.7c | Passkeys on the phone | D08-08 | 6 |
| P2.8 | Cold start, frame and input budgets; MetricKit, JankStats, Baseline Profiles | D02-19, D02-22 | 6 |
| P2.9 | Apple privacy manifest; AdAttributionKit seam | D15-15, D15-03 | 5A |
| P2.10a | Version gate and update screen | D15-16 | 5A |
| P2.10b | Expired-session captures kept, Discard, 30-day removal | ADR 0011, D02-09 | 2B |
| P2.11 | Real-device test matrix | D11-18, D02-03 | L |
| P2.T | Native end-to-end flows (Maestro) | D11-10 | 6 |
| P2.X | Automatic capture routes per platform | ADR 0007, D03-11 | 5A |

### Phase 3. Web, edge, extension

| Ref | Brief item | Controls or ADR | Wave |
|---|---|---|---|
| P3.1 | Small, fast shell (speed budget, ADR 0014) | D03-01 | 1 |
| P3.2 | OKLCH tokens, system fonts | D03-05 | 1 |
| P3.3 | Installable PWA with share target | D03-06 | 5A |
| P3.4 | Offline shell | D03-07 | 2A |
| P3.5 | Nonce CSP | D03-08 | 2A |
| P3.6 | Public card pages (author opt-in) and trend pages | D03-09, D14-01 | 5A |
| P3.7 | Edge caching | D03-10 | Ext |
| P3.8 | MV3 extension, local capture, ad isolation, listing | D03-11, D03-12, D03-14 | 1 |
| P3.T1 | Three engines, axe-core, keyboard-only | D03-04, D11-08, D03-03, D03-13 | 2B |
| P3.T2 | Throttled Core Web Vitals | D03-02 | 2B |

### Phase 4. Data platform

| Ref | Brief item | Controls or ADR | Wave |
|---|---|---|---|
| P4.1 | Forced RLS, non-bypass roles, identity per transaction | D08-01, D08-02, D04-11 | 1 |
| P4.2 | Hot-table fillfactor | D04-06 | 2A |
| P4.3 | Monthly partitions with safe purge | D04-08 | 2A |
| P4.4 | UNLOGGED rate tables, SKIP LOCKED workers | D04-03, D04-04 | 1 |
| P4.5 | LISTEN/NOTIFY live threads | D04-05 | 2A |
| P4.6 | Statement timeouts, replica seam, pgvector | D04-12, D04-13, D04-09 | 2A |
| P4.7 | HyperLogLog++, Count-Min Sketch, t-digest | D04-10 | 3 |
| P4.8 | Backups, point-in-time recovery, restore drill | D12-09 | 6 |
| P4.9 | Data classification and retention per table | D04-14 | 5A |
| P4.T | Migrations, upgrade test, plan gate, forced races, ingest benchmark | D04-01, D04-02, D04-07, D11-05, D05-09 | 2A |

### Phase 5. Telemetry, feature store, ML, experiments

| Ref | Brief item | Controls or ADR | Wave |
|---|---|---|---|
| P5.1 | Every client sender, sessions, cross-device graph | D05-03, D05-07, D05-08 | 2A |
| P5.2 | On-device sensitive classifier before upload | D05-04, D10-10 | 3 |
| P5.3 | Online and offline feature store, point-in-time joins, registry, drift | D05-10, D05-11, D05-12, D05-13 | 3 |
| P5.4a | EWMA and CUSUM anomaly engine, calibrated | D06-01, D06-02 | 3 |
| P5.4b | Collision stacker and one card a day | D06-03, D06-04 | 3 |
| P5.4c | Bitemporal taste graph, session model, GraphSAGE | D06-05, D06-06, D06-07 | 3 |
| P5.4d | Sybil trust | D10-11 | 3 |
| P5.4e | Taste Twin (renamed Duo by ADR 0018) with anti-stalking | D06-08, D10-15 | 3 |
| P5.4f | Four-stage feed, diversity and bandits | D06-09, D06-10 | 3 |
| P5.5 | Off-policy evaluation, model registry, tuning | D06-11, D06-12, D06-16 | 3 |
| P5.6 | Experiment layers, SRM, CUPED, mSPRT, uplift | D06-13, D06-14, D06-15 | 3 |
| P5.7 | Model cards, explanations, kill switches, skew checks | D06-17 | 3 |

### Phase 6. Ads and Culture Radar

| Ref | Brief item | Controls or ADR | Wave |
|---|---|---|---|
| P6.0 | Firewall by lint and by test; consent; protected data excluded | D07-01, D07-02, D07-03, D07-04, ADR 0003 | 1 |
| P6.1 | Sponsored moment cards, at most one per page | D07-05 | 4 |
| P6.2 | FTRL, PAVA, delayed conversions | D07-06, D07-07, D07-08 | 4 |
| P6.3 | Pacing and auction | D07-09, D07-10 | 4 |
| P6.4 | Frequency caps, retargeting, look-alikes | D07-11, D07-12 | 4 |
| P6.5 | Ghost-ad incrementality | D07-13 | 4 |
| P6.6 | OpenRTB outbound, conversions API | D07-14, D07-16 | 4 |
| P6.7 | Topics and Protected Audience dropped | D07-15, ADR 0006 | 1 |
| P6.8 | Affiliate links with disclosures | D07-17 | 4 |
| P6.9 | Double-entry ledger | D07-18 | 4 |
| P6.10 | Culture Radar with k-anonymity and discrete DP | D07-19, D09-17 | 4 |
| P6.11 | Advertiser verification, ad review, why this ad | D07-20 | 4 |
| P6.T | Fraud defence | D10-12 | 4 |

### Phase 7. Security, privacy law, trust and safety, languages

| Ref | Brief item | Controls or ADR | Wave |
|---|---|---|---|
| P7.1a | Security headers, HSTS preload, well-known files | D08-10 | 1 |
| P7.1b | DNSSEC, CAA, SPF, DMARC | D08-16 | Ext |
| P7.2a | OAuth with PKCE, real sign-in providers | D08-04, D08-05 | 5A |
| P7.2b | Passkeys, recovery codes, step-up | D08-03, D08-06, D08-07 | 1 |
| P7.2c | Session cookies and CSRF, rate limits | D08-11, D08-09 | 1 |
| P7.2d | SSRF guard, title hijack defence | D08-13, D08-12 | 5A |
| P7.2e | Audit chain and its verification | D08-14, D13-09 | 1 |
| P7.2f | Dev sign-in locked out of production | D08-15 | 1 |
| P7.3 | Reserved and lookalike handles, sign-up limits, impersonation | D10-16 | 5A |
| P7.4a | Access Transparency, two-person approval | D08-20 | 6 |
| P7.4b | Audit chain anchored outside the database | D08-21 | Later |
| P7.5 | Envelope encryption through a KMS port | D08-22 | Later |
| P7.6a | Symmetric consent, sensitive consent, withdrawal, ledger, notice | D09-01, D09-02, D09-03, D09-05, D09-06 | 1 |
| P7.6b | Global Privacy Control | D09-04 | 1 |
| P7.6c | Export, erasure, deletion in the phone app | D09-07, D09-08, D09-09 | 1 |
| P7.6d | Adults only | D09-10, D09-11 | 1 |
| P7.6e | Breach workflow (72 h, CERT-In 6 h) | D09-19 | 5A |
| P7.6f | Inactivity erasure with notice | D09-16 | 5A |
| P7.6g | Grievance tickets (India IT Rules) | D09-12 | 5A |
| P7.6h | DSA statements of reasons, DMCA, record of processing | D09-13, D09-14, D09-15 | 5A |
| P7.6i | Counsel review | D09-18 | Ext |
| P7.7a | Block, mute, report everywhere | D10-01, D10-02, D10-03, D10-04, D10-05, D10-06 | 1 |
| P7.7b | Multi-language filters | D10-09, D10-10 | 5A |
| P7.7c | Image dedupe and CSAM scanning; no uploads until onboarded | D10-13, D10-14 | Ext |
| P7.8 | Catalogues, pseudo-locales, Indic and RTL, bidi defence | D15-08, D15-09 | 5A |

### Phase 8. Discovery and store release

| Ref | Brief item | Controls or ADR | Wave |
|---|---|---|---|
| P8.1 | Canonical URLs, robots.txt, llms.txt, structured data, sitemaps | D14-01, D14-02, D14-03, D14-04, D14-05 | 5A |
| P8.2 | Link previews, share cards, deferred deep links | D14-06, D14-07, D14-08 | 5A |
| P8.3 | Citation-ready summaries | D14-09 | 5B |
| P8.4 | Review prompt, gated push, referrals | D14-12, D14-13, D14-14 | 5B |
| P8.5 | Store metadata, screenshots, privacy labels, Data Safety, reviewer guide | D14-10, D14-11, D15-01, D15-02, D15-04 | 5A |
| P8.6 | AI disclosures | D15-14 | 5A |
| P8.7 | Cost model and vendor exit | D15-10, D15-11 | 5A |
| P8.8 | Legal drafts for counsel; legal entity and officers | D10-08, D09-18, D15-12 | Ext |

### Phase 9. SRE, observability, supply chain

| Ref | Brief item | Controls or ADR | Wave |
|---|---|---|---|
| P9.1 | Health probes, graceful shutdown | D12-01, D12-08 | 1 |
| P9.2 | Safe logs, correlation ids, tracing, metrics | D13-01, D13-02, D13-03, D13-04 | 5A |
| P9.3 | Operations console and owner dashboard | D13-07, D13-08 | 5B |
| P9.4 | SLOs and burn-rate alerts | D12-02, D12-03 | 5A |
| P9.5 | Timeouts, retries, circuit breakers, load shedding | D12-04, D12-05, D12-06, D12-07 | 5A |
| P9.6 | Progressive rollout with automatic rollback | D11-16 | 5B |
| P9.7 | SBOM, provenance, secret and licence scanning, vulnerability gate | D11-12, D11-13, D11-14, D11-15 | 5A |
| P9.8 | Load tests, chaos tests, runbooks, cold-start masking | D12-11, D12-10, D12-12, D12-13 | 6 |
| P9.9 | Log retention and access, real-user monitoring | D13-10, D13-06 | 5A |
| P9.10 | On-call, status page, postmortems | D12-14 | 5A |
| P9.11 | Pinned actions, frozen installs, typecheck and lint, Postgres 17 in CI | D11-01, D11-02, D11-03, D11-04 | 1 |

### Phase 10. OWASP, mutation gate, audit

| Ref | Brief item | Controls or ADR | Wave |
|---|---|---|---|
| P10.1 | OWASP ASVS 5.0 L2 and MASVS maps | D08-17, D08-18 | 6 |
| P10.2 | Six charter invariants | D11-06 | 6 |
| P10.3 | Mutation testing at 100% kill | D11-07 | All |
| P10.4 | Multi-agent audit, then independent audit | D08-19 | 6 |
| P10.5 | Matrix, work log, project report | D11-09 | All |
| P10.6 | Fuzzing | D11-17 | 6 |

## Parts 6 and 8. Cross-cutting and outside software

| Ref | Brief item | Controls or ADR | Wave |
|---|---|---|---|
| X1 | Eight security layers, now and later | D02-10, D15-06, D08-20, D08-22, D09-17, D11-13, D08-19 | 6 |
| X2 | Client physics (batching, memory, thermal, flash, size) | D02-19, D02-22 | Later |
| X3 | First-party versus third-party capture limits | ADR 0007 | 5A |
| X4 | Compliance calendar dates confirmed by counsel | D09-18 | Ext |
| X5 | Accessibility walkthroughs with assistive tech | D02-18, D03-03, D11-18 | L |
| E1 | Company, D-U-N-S, store accounts, domain, hosting | D15-12, ADR 0006 | Ext |
| E2 | Grievance officer, DMCA agent, law-enforcement process | D15-12, D09-12, D09-14 | Ext |
| E3 | PhotoDNA, NCMEC, StopNCII | D10-14 | Ext |
| E4 | Human moderators and their support | D10-07 | Ext |
| E5 | Independent pen test | D08-19 | Ext |
| E6 | ISO 27001, SOC 2, bug bounty | D15-13 | Ext |
| E7 | Health data | ADR 0007 | Later |

## Revenue engines (ADR 0017) and standards coverage (Part 14)

Added 2026-12-05 at the Wave 2C boundary. R rows are the monetization engines of `docs/MONETIZATION_ENGINE.md`;
T rows are Part 14 of the brief and the register `docs/standards/BIG_THREE_PARITY.md`.

| Ref | Brief item | Controls or ADR | Wave |
|---|---|---|---|
| R1 | Free launch; optional cosmetic paid extras through in-app purchase, off until the owner turns them on | ADR 0017, D07-27 | 5B |
| R2 | Sponsored cards in the Friends feed, at most one per six cards, never in drafts, consent, settings or threads | D07-05, D07-26 | 4 |
| R3 | Sponsored card themes and moment auctions for every user | D07-21, D07-22 | 4 |
| R4 | Product catalogue ads and affiliate links | D07-31, D07-17 | 4 |
| R5 | Collision commerce | D07-23 | 4 |
| R6 | Interest model, retrieval, ranking and exploration for ads, each sleeping until its data threshold | D07-28, D07-29, D07-30, D07-33 | 4 |
| R7 | Ad model ladder: shadow first, serve only after an A/B win | D07-32, D07-35 | 4 |
| R8 | Advertiser console with reports from the money ledger, and invalid-traffic filtering before anything is billed | D07-34, D07-36 | 4 |
| R9 | Culture Radar, artist insights and sponsored Echo Wrapped | D07-19, D07-24, D07-25 | 5B |
| R10 | Content understanding and the taste model behind revenue | D06-18, D05-16, D06-19 | 3 |
| R11 | Session signals under the legal memo | D05-14, D05-15 | 3 |
| R12 | Purchases listed in the store privacy labels and the consent ledger once paid extras turn on | D15-01, D15-02, D09-05 | 5B |
| R13 | Purpose check at the data-access boundary; outside links in the system browser | D09-21, D09-20 | 3 |
| T1 | Standards register imported from publishers, with a row-count check | D11-23, D11-24 | 5A |
| T2 | Static security analysis on every push | D11-20 | 5A |
| T3 | Automated dependency updates and the flaky-test policy | D11-21, D11-22 | 5A |
| T4 | India launch path: CERT-In readiness, dark patterns, Consent Manager, Eighth Schedule notices | D13-12, D09-24, D10-17, D09-22, D09-23 | 5A |
| T5 | Confusable handles and outbound messages | D10-18, D15-17 | 5A |
| T6 | Postgres security advisories | D04-15 | 5A |
| T7 | Hardening before launch from the register | D08-23, D08-24, D12-15 | 6 |
| T8 | Ranking fairness and model documentation from the register | D06-20, D06-21 | 3 |

## The daily loop (ADR 0018)

Added 2026-12-05 at the Wave 2C to 5A boundary, from the owner's decision recorded in ADR 0018.

| Ref | Brief item | Controls or ADR | Wave |
|---|---|---|---|
| L1 | Draft batches every 3 to 4 hours of the person's local day, only with consent | ADR 0018, D01-15 | 5A |
| L2 | The 9 PM summary draft, built before 9 PM | D01-16 | 5A |
| L3 | Posting score that never punishes, off for anyone under 18 | D01-17, D09-24 | 5A |
| L4 | Several posts a day, one stacked feed card per friend per day | D01-18, D06-04 | 5A |
| L5 | One notification per batch, daily cap, quiet hours, back-off, per-type switches | D02-23, D02-15 | 5A |
| L6 | Duo (Taste Twin renamed) and Trio, with anti-stalking and block exclusion | D06-08, D06-22, D10-06, D10-15 | 3 |
| L8 | Today and All cards wallets; every posted card deletable | D01-19, D02-07 | 5A |
| L7 | Notifications trimmed by measured uplift | D06-15, D14-13 | Later |

## The habit loop (ADR 0020), card styles (ADR 0021) and the global law map

Added 2026-12-05 at the Wave 5A boundary (after slice 3), from the owner's decisions recorded in ADRs 0020 and 0021
and the verified `docs/legal/GLOBAL_LAW_MAP.md`.

| Ref | Brief item | Controls or ADR | Wave |
|---|---|---|---|
| H1 | Layered age assurance as a launch blocker; no habit mechanic reaches an unverified adult | D09-11, ADR 0020 | 5A |
| H2 | Friend streaks, reactions, milestones, the 9 PM reveal and guess | D01-20, D01-21, D01-22, D01-23, D01-30 | 5A |
| H3 | Weekly recap, monthly Wrapped, On this day, taste sky | D01-24, D01-27, D01-28 | 5A |
| H4 | Daily rings, rare cards from real data, Waves, festival frames, the post reward moment | D01-25, D01-26, D01-29, D01-31, D01-32 | 5A |
| H5 | Guardrails: one flag and one A/B test per mechanic with a "worth it?" guardrail, no new tab, at most one badge dot, the dark-pattern audit | D01-34, D09-24 | 5A |
| H6 | Motion and haptics to Apple, Google and Meta practice | D02-24 | 5A |
| H7 | Echoes and taste labels, heuristics first under the Rules of ML; Duo chemistry with Duo | D06-23, D06-24, D06-26, D06-25 | 5A |
| H8 | Contact-based invites with hashed matching and no storage of non-users | D14-15 | 5A |
| H9 | Card styles: Filled and Outline in 28 colours | D01-33, ADR 0021 | 5A |
| H10 | Global law map and market entry gate; per-source data use; capture within store rules | D09-25, D09-26, D09-27 | 5A |
| H11 | CERT-In security log: 1 year, identifying fields shredded at 180 days | D13-12, ADR 0019 | 5A |

## Capture sources for young adults (ADR 0022)

Added 2026-12-06, from the owner's decision recorded in ADR 0022.

| Ref | Brief item | Controls or ADR | Wave |
|---|---|---|---|
| C1 | Share to Echo from YouTube, Reddit, Letterboxd, BookMyShow, District, Zomato, Swiggy, Blinkit, JioHotstar, Steam and music apps | D05-17, D02-12, D02-13, D03-06 | 5A |
| C2 | One source registry with data-use, ad and sensitivity rules | D05-18, D09-26 | 5A |
| C3 | Account linking and history imports, behind ports with local fakes | D05-19, D05-20 | 5A |
| C4 | Public feeds only after proof of ownership | D05-21 | 5A |
| C5 | Sources Echo never reads | D09-28, ADR 0022 | 5A |
| C6 | Automatic orders and tickets: forwarded receipts on every platform, Android notifications from an allowlist | D05-22, D05-23 | 5A |
| C7 | The "Connect your apps" screen and fun draft copy | D05-24 | 5A |

## Ads between drafts and draft accuracy (ADR 0023)

Added 2026-12-06, from the owner's decision recorded in ADR 0023.

| Ref | Brief item | Controls or ADR | Wave |
|---|---|---|---|
| A1 | Ads between a person's drafts, like ads between Reels, with no reflection and no accidental posting | D07-37, D07-26, ADR 0023 | 4 |
| A2 | Single, 4-grid carousel and 6-grid collection ad formats | D07-38 | 4 |
| A3 | Draft facts from the captured event, a confidence floor, a "This is wrong" control and auto-off templates | D06-27 | 5A |

## The Echo model system (ADR 0024)

Added 2026-12-06, from the owner's decision recorded in ADR 0024 and `docs/ml/MODEL_CATALOGUE.md`.

| Ref | Brief item | Controls or ADR | Wave |
|---|---|---|---|
| M1 | Every model written in the catalogue and matched by the registry, with sleeping, shadow and serving gates | D06-28, D06-19, ADR 0024 | 5A |
| M2 | A 95% floor on every guess a person sees | D06-29, D06-27 | 5A |
| M3 | Pretrained bases and hierarchical fallback, so few users still get accurate guesses | D06-30, D06-31 | 5A |
| M4 | Bandits that learn fast from few users | D06-32 | 5A |
| M5 | Consent and deletion reach training data | D06-33 | 5A |
| M6 | Ad models measured on normalized entropy, calibration and lift | D07-39 | 4 |
