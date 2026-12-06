# Echo Monetization Engine: architecture and builder prompt

Version 1, 2026-12-04. Written by the monetization officer chat for the product owner, every builder chat and every
reviewer chat. This is the single source for how Echo earns money: the revenue engines, the ads and ranking machine
learning, the data it may use, the architecture, the math, the speed budgets and the tests that prove each part.

**Builder rule:** a Wave 3, 4 or 5B builder reads this file after `docs/BIGTECH_MASTER_PROMPT.md` and
`docs/DOMAIN_MASTERY_MATRIX.md`. Every row in §14 is a matrix control; a control is `VERIFIED_100` only in the
commit that adds its proof and after CI is green. Nothing in this file is done until its test exists.

---

## 1. Owner decisions this file carries

| Date | Decision (owner's words or meaning) |
|---|---|
| 2026-12-04 | "Build all waves" in the order 2C, 5A, 6, 3, 4, 5B; launch when accounts, domain, counsel and testers are ready |
| 2026-12-04 | Every feature flag, ads included, ships **on** as a kill switch. Consent defaults do **not** change: personalization, ads and partner sharing stay off until the person agrees |
| 2026-12-04 | Meta-style tracking and ads, done legally: disclose, consent, follow Apple and Google, never fingerprint |
| 2026-12-04 | "Allow paid extras but first launch as free and implement all these": launch with no purchases; cosmetic paid extras later; nothing core ever behind a payment (ADR 0017) |
| 2026-12-04 | Build every model now; each wakes up when there is enough data ("if users are not there they just stay there") |
| 2026-12-04 | Efficiency "maxed out, no faking": Meta and Google grade, every claim backed by a test or benchmark |
| 2026-12-06 and 07 | The 29 answers and 11 restrictions of ADR 0028 (ad spacing, deck, location, lead ads, data panel tiers, budgets, payments, payouts); the gate register of ADR 0029 |

## 2. Rules that never bend

1. **Echo sells attention, moments and aggregate insight. It never sells, rents or hands over data about a person.**
   Advertisers never receive a person's id, handle, contact, history or exact location (DPDP Act s. 4 to 7, ADR 0003).
   Two exceptions, both the person's own act (ADR 0028): a lead ad, where the person taps to send their own details
   to one named brand, and Tier 2 of the data panel, only with that person's explicit opt-in for that brand, where
   the law permits and after counsel approves.
2. **Drafts are never read by any ads code.** Since ADR 0023, amended by ADR 0028, labelled ads sit between drafts
   (one per 4 to 5, never chosen from the drafts on screen). Other ads appear in the Friends and public feeds,
   sponsored card themes, product carousels, Echo Wrapped and offer cards.
3. **The firewall:** organic ranking, anomaly, Taste Twin and trust code cannot import ads or commerce code (D07-01),
   and random bids from 0 to 10^6 change organic scores by exactly zero (D07-02).
4. **Consent tiers decide data, not flags.** A flag that is on never bypasses consent (test required). Without ads
   consent a person gets only **contextual** ads chosen from the card's content and public context.
5. **Never for ads:** sensitive categories (health, religion, politics, sexuality, caste, finances), browser-extension
   data (Chrome Web Store Limited Use), Apple Health or Health Connect data, anything from a person under 18 (Echo is
   adults only, D09-10).
6. **Partner sharing** (anything leaving Echo) needs partner consent, no `Sec-GPC: 1`, and on iOS Apple's App Tracking
   Transparency permission. IP addresses truncated (/24 IPv4, /48 IPv6).
7. **Never:** fingerprinting, script injected into other websites, shadow profiles of non-users, server-to-server sends
   that get around an opt-out, pay-or-consent, lopsided consent buttons.
8. **Always labelled "Sponsored"** (ASCI), with "Why this ad?" and "Hide ad" on every ad (D07-20).
9. **Every table** passes the Wave Exit Gate 1 checklist in §6.

## 3. The ten revenue engines

| # | Engine | Surface | Who pays, how | Data allowed | Flag | Control | Wave |
|---|---|---|---|---|---|---|---|
| 1 | Affiliate links | Tap a film, book, song or match card → partner store | Commission per sale (Amazon Associates, Flipkart, BookMyShow, streaming) | The card's entity only | `FF_AFFILIATE` | D07-17 | 4 |
| 2 | Sponsored card themes | Next to Rings, Stub, Type when composing | Flat fee per campaign or per use | None about the person; totals only to the brand | `FF_SPONSORED_THEMES` | D07-21 | 4 |
| 3 | Sponsored cards in the Friends feed | One native card between friends' cards | CPM (per 1,000 views), CPC or CPA by objective | Ads consent: personal; otherwise contextual | `FF_ADS_SERVING` | D07-05, D07-26 | 4 |
| 4 | Moment auctions for everyone | Ads bound to cultural moments (film collisions this weekend, match day, exam-night study music) | Bids on moments | Card content and public context only, no profile | `FF_ADS_MOMENT_AUCTIONS` | D07-22 | 4 |
| 5 | Product catalogue ads | One carousel of 4 to 6 products | CPC or commission | Ads consent: personal order; otherwise by moment | `FF_ADS_CATALOG` | D07-31 | 4 |
| 6 | Collision commerce | Group offer when friends collide on a film, concert or match | Per booking | Collision entity; the brand never learns who collided | `FF_COLLISION_COMMERCE` | D07-23 | 4 |
| 7 | Personalised ads, retargeting, look-alikes | Feed ads and carousels | Higher CPM and CPA | Ads consent; cohorts of at least 100 | `FF_ADS_AUDIENCES`, `FF_ADS_RETARGETING` | D07-11, D07-12, D07-28 | 4 |
| 8 | Culture Radar | B2B dashboard and API for labels, studios, publishers, brands | Subscription tiers | Aggregates of at least 25 people with differential privacy | `FF_CULTURE_RADAR` | D07-19, D09-17 | 5B |
| 9 | Artist and creator insights; sponsored Echo Wrapped | Artist dashboard; year-end recap | Subscription; one sponsor per Wrapped season | Aggregates only | `FF_ARTIST_INSIGHTS`, `FF_WRAPPED_SPONSOR` | D07-24, D07-25 | 5B |
| 10 | Partner ad exchange | Leftover slots to outside buyers (OpenRTB 2.6) | Exchange CPM | Partner consent plus ATT plus no GPC; coarse only | `FF_ADS_PARTNER_EXCHANGE` | D07-14 | 4 |
| + | Optional paid extras (after launch) | Premium themes, Wrapped styles | Apple and Google in-app purchase | None beyond the purchase | `FF_PAID_EXTRAS` (off until the owner turns it on) | D07-27 | 5B |

**Stacking:** one cultural moment can carry a sponsored theme (2), a group offer (6), an affiliate booking (1) and
feed Culture Radar (8). Engines share the moment, never the person's data.

**Sequencing by audience size:** 1 and 2 from the first users (direct deals); 3, 4, 5 and 6 from about 20,000 daily
users (self-serve console); 7 and 8 from about 100,000; 10 last.

## 4. Architecture

Echo stays hexagonal (ADR 0006): domain code has no I/O, ports in `apps/api/src/application/ports.ts`, adapters in
`infrastructure/adapters`, every external service behind a port with a local fake that passes the same contract
tests (CLAUDE.md autonomy rule). Postgres 17 is the only datastore at launch ($0 free tier): pgvector for embeddings,
partitioned tables for events, `FOR UPDATE SKIP LOCKED` workers instead of queues.

### 4.1 Modules (bounded contexts)

| Module (`apps/api/src/modules/`) | Owns | May import |
|---|---|---|
| `understanding` | Entity resolution, topic taxonomy, embeddings, language detection | shared only |
| `features` | Feature catalogue, online and offline feature store, point-in-time joins | shared, understanding |
| `models` | Model catalogue, registry, training jobs, shadow scoring, A/B promotion | shared, features |
| `ads` | Retrieval, ranking, auction, pacing, frequency, slot filling | shared, understanding, features, models, `commerce` |
| `commerce` | Affiliate links, product catalogues, collision offers, sponsored themes | shared, understanding |
| `advertiser` | Advertiser accounts, verification, campaigns, creatives, review | shared, `ads`, `billing` |
| `measurement` | Impressions, clicks, conversions (Conversions API), ghost-ad lift, reports | shared, `ads` |
| `billing` | Double-entry money ledger, invoices, payment provider port, in-app purchase receipts | shared |
| `radar` | Culture Radar and artist insights: cohorts, differential privacy, privacy budget | shared, understanding, features |
| existing `feed`, `taste-graph`, `ingestion`, `privacy`, `identity`, `safety` | unchanged | must **never** import `ads`, `commerce`, `advertiser`, `measurement`, `billing` (lint rule, D07-01) |

The feed asks for ads through one port, `SponsoredSlotPort.fill(context) → SponsoredItem[]`, called **after** organic
ranking has finished. The organic order is fixed before the port is called; the port can only insert at allowed
positions. This is what makes the zero-change firewall test (D07-02) true by construction.

### 4.2 Request path and speed budget

Friends feed total: 150 ms at p95 (D12-02). The ad decision gets 40 ms (D07-33):

| Stage | Budget p95 | What |
|---|---|---|
| Consent and eligibility | 1 ms | Consent tier, Ghost Mode, GPC, frequency counters (from the request transaction) |
| Feature fetch | 5 ms | Online feature store, one batched query (D05-10) |
| Retrieval | 10 ms | HNSW nearest neighbours: interest vector or moment vector against live ad embeddings, top 500 (D07-29) |
| Ranking | 15 ms | Multi-task scores for 500 candidates, calibrated (D07-06, D07-07, D07-30) |
| Auction and pacing | 3 ms | Total value, GSP price, PID throttle (D07-09, D07-10) |
| Assembly | 4 ms | Catalogue products, creative, label, "Why this ad?" payload |
| Slack | 2 ms | |

Benchmarked in CI at 100,000 people and 100,000 ads, `EXPLAIN (ANALYZE, BUFFERS)` shows no unexpected sequential scan
(Gate 2). A timeout returns no ad, never a slow feed.

### 4.3 Data flow

```
capture / in-app events ──► ingestion (consent gate, blocklist, D05) ──► events (partitioned)
                                   │
                                   ├─► understanding: entity + topic + embedding
                                   ├─► features: online store (≤ 60 s fresh) + offline history
                                   │
feed request ─► organic ranking (firewalled) ─► SponsoredSlotPort ─► ads: retrieve → rank → auction → pace
                                                                          │
impression / click / hide / conversion ──► measurement ──► billing ledger ─┘──► models retrain (nightly)
                                                       └─► radar aggregates (k ≥ 25, DP)
```

## 5. Signals: the feature catalogue (D05-16)

Instagram-scale: several hundred named features, each declared once in `packages/shared` with **source, consent
tier, value type, bucket, retention, ads-eligible yes or no, and a fingerprint-risk note**. A CI check fails if code
uses a feature that is not declared. Families:

| Family | Examples | Tier |
|---|---|---|
| Content | entity, topic path, embedding, language, duration class, creator | E for display, P for ranking |
| In-app behaviour | dwell bucket, replays, pauses, scroll depth and reversals, skips under 3 s, saves, shares, hides, mutes, profile visits, thread opens, collisions joined | P |
| Culture across apps | songs, films, videos, books, games captured with consent; counts and recency per topic | P (never ads if from the extension) |
| Session and device | app and OS version, network class (E); battery bucket, charging, low power, thermal, dark mode, font scale, headphones, volume bucket, local hour, weekday (P) | E or P; bucketed |
| Social | inner-circle size, collision count, reply rate, closeness scores | P |
| Ads | ad impressions, clicks, hides, fatigue counters, exits after an ad, conversions | A |
| Moment (no profile) | card entity and topic, public event calendar (match days, releases), time of day, coarse region | Contextual, no consent needed |

Values are bucketed so no combination identifies a device (D05-14, D05-15 guard test).

## 6. Data model and Gate 1 checklist

New tables (names indicative; the builder writes migrations after `0009`):

| Table | Holds | Personal? |
|---|---|---|
| `entities`, `entity_topics`, `entity_embeddings` | Resolved cultural entities | No |
| `feature_online`, `feature_history` | Feature values per person or item, with valid-from times | Yes |
| `models`, `model_versions`, `model_shadow_scores` | Registry, lineage, shadow predictions | Shadow scores yes |
| `advertisers`, `advertiser_users`, `campaigns`, `ad_sets`, `creatives`, `creative_reviews` | Advertiser side | Advertiser staff only |
| `product_feeds`, `products` | Catalogue items | No |
| `ad_interest` | Interest vector per person (ads consent only) | Yes |
| `ad_impressions`, `ad_clicks`, `ad_hides`, `ad_conversions`, `ghost_impressions` | Delivery and outcomes | Yes |
| `frequency_counters` | Per person per ad per day and week | Yes |
| `audiences`, `audience_members` | Retargeting and look-alike cohorts (≥ 100) | Yes |
| `collision_offers`, `offer_redemptions` | Group offers | Yes |
| `sponsored_themes`, `theme_uses` | Brand themes | Uses yes |
| `ledger_accounts`, `ledger_entries` | Double-entry money ledger | Advertiser side |
| `purchases` | In-app purchase receipts (paid extras) | Yes |
| `radar_cohorts`, `radar_budget_ledger` | Aggregates and the differential-privacy budget | No (aggregates) |

**Every personal table must pass, with tests, before its wave closes:** `FORCE ROW LEVEL SECURITY` with `NOBYPASSRLS`
roles; included in `app.export_me()`; erased by `app.delete_me()`; a retention job (raw ad logs 90 days, frequency
counters 7 days, shadow scores 30 days, audiences refreshed daily); `app.clock()` request time; Ghost Mode stops
writes; `Sec-GPC: 1` stops partner use; blocks and mutes respected (no ads about or from blocked people); rate
limits on every new route; PII-redacted logs. **Consent withdrawal** empties `ad_interest`, audience memberships and
retargeting within one transaction plus the outbox, and rotates the person's ad subject id.

## 7. The models

### 7.1 Model catalogue that wakes up with data (D06-19)

Every task below exists as real code with its label, features, training job, evaluation and tests on simulated data.
Lifecycle: **sleeping** (a simple rule serves) → **shadow** (trained on real data, predicts, serves nothing) →
**serving** (only after beating the rule in an A/B test with CUPED and mSPRT, D06-13, D06-14). Each has a model card,
a kill-switch flag and a "Why am I seeing this?" explanation (D06-17).

| Area | Tasks | Starting data threshold to leave "sleeping" |
|---|---|---|
| Drafts and capture | worth-a-card, post, delete, best theme, best opening time, entity resolution, language, sensitive detection | 5,000 drafts with outcomes |
| Friends feed | dwell, reply, open thread, react, external share, hide or mute, collision strength, diversity, fresh-friend exploration | 50,000 feed impressions |
| People | friend suggestion, Taste Twin acceptance, closeness | 2,000 accepted or declined suggestions |
| Growth | churn risk, next visit, notification uplift, invite acceptance | 5,000 people with 30 days of history |
| Safety | spam, fake accounts, thread toxicity, report triage | 500 labelled cases per class |
| Ads | click, purchase, delayed purchase, hide, ad dwell, ad quality, carousel order, fatigue, look-alike, invalid traffic, pacing, lift | 10,000 impressions and 100 clicks per objective |
| Business | Radar trend forecast, artist spread, price forecast | 90 days of aggregates |

Thresholds are defaults in the model registry; the builder tunes them by simulation and records the reason.

### 7.2 The model ladder (D07-35)

1. **Launch to about 50,000 people:** FTRL-Proximal logistic regression with hashed cross features, PAVA-calibrated.
2. **About 50,000 to 1 million:** gradient-boosted trees for ranking; two-tower embeddings for retrieval.
3. **Beyond 1 million:** multi-task neural ranking and HSTU-style sequence models on GPUs.

A step serves only after winning held-out log-loss **and** an online A/B test. A bigger model on too little data
predicts worse; this ladder is the efficient path, not a shortcut.

### 7.3 The math (each with a property test)

- **Click and conversion (D07-06):** FTRL-Proximal per-coordinate update:
  `z_i += g_i − (sqrt(n_i + g_i²) − sqrt(n_i)) / α · w_i`, `n_i += g_i²`,
  `w_i = 0 if |z_i| ≤ λ1 else −(z_i − sign(z_i)·λ1) / ((β + sqrt(n_i))/α + λ2)`. Test: log-loss on simulated data
  beats a constant predictor; sparsity grows with λ1.
- **Calibration (D07-07):** PAVA isotonic regression on held-out scores; expected calibration error under 0.015.
- **Delayed conversions (D07-08):** survival weighting of not-yet-converted clicks by the conversion-delay
  distribution; simulation shows no recency bias.
- **Total value (D07-10, D07-30):** `TV = bid × p̂(action) + q`, where `q = −c · p̂(hide)` penalises ads people hide.
  Generalised second price: the winner pays the least bid that would still win,
  `price = (TV_2 − q_1) / p̂_1(action)`, never above its own bid, never below the reserve. Tests: monotone in bid,
  truthful in the single-slot case, reserve respected.
- **Pacing (D07-09):** primal-dual PID on the spend rate; property test: spend never exceeds budget over any
  simulated day.
- **Exploration (D07-32):** Thompson sampling over Beta posteriors for new ads, capped at a set share of slots;
  simulation bounds the revenue cost.
- **Frequency (D07-11):** at most 3 views of one ad per person a day and 7 a week; at most one sponsored item per 6
  feed cards (D07-26).
- **Look-alikes (D07-12):** cosine similarity to a seed centroid; cohorts below 100 are refused in SQL.
- **Lift (D07-13):** 10 percent ghost-ad holdout; iROAS with a 95 percent interval.
- **Culture Radar (D07-19, D09-17):** cohorts of at least 25; HMAC-seeded discrete Laplace noise; a daily Rényi
  privacy-budget ledger; an averaging-attack test proves repeated queries cannot reveal one person.

### 7.4 Freshness

A new ad-eligible event moves the person's interest vector within 60 seconds (D07-28). Nightly retraining; model
versions are immutable with data hash and git hash (D06-12).

## 8. Worked example: cricket

1. The person shares an India vs Australia highlight, or Android's media session reports it playing, or they import
   their history, or they dwell on friends' cricket cards.
2. Ingestion keeps it under Personalization consent; it is ads-eligible only with ads consent, app-sourced and not
   sensitive (D05-06).
3. Understanding resolves it to *India vs Australia*, topic *Sports > Cricket*, plus an embedding (D06-18).
4. Within 60 seconds the ad interest vector moves toward cricket (D07-28).
5. On the next feed load, retrieval finds the 500 nearest live ads (bats, jerseys, match tickets, a streaming plan).
6. Ranking predicts click, purchase, hide and dwell; calibration; total value; GSP price; pacing.
7. One Sponsored carousel of 4 to 6 bats, ordered for this person, appears at an allowed position.
8. Clicks, purchases and hides come back; hides lower the ad's quality; the ghost holdout measures true lift.
9. Without ads consent: a match-day sponsor on a cricket collision card, chosen from the card alone.

## 9. Measurement and experiments

- Impressions count only when at least 50 percent of the card is visible for at least 1 second.
- Conversions arrive through a signed, idempotent Conversions API endpoint deduplicated by conversion id (D07-16).
- Advertiser reports come from the ledger and measurement tables, with the same k ≥ 100 floor for any breakdown.
- Experiments use salted hash assignment, sample-ratio-mismatch halts at p < 0.001, CUPED and mSPRT (D06-13, D06-14).

## 10. Integrity and fraud

- Invalid traffic model plus rules (rate per device, impossible dwell, click bursts); invalid clicks are never billed
  and are refunded through the ledger.
- Advertiser verification and creative review before any ad runs; banned categories enforced in code (D07-20).
- Every money movement is a balanced double-entry pair (D07-18); a property test proves the ledger always sums to zero.

## 11. Advertiser console and billing (D07-34, D07-18)

Self-serve: sign up, verify the business, create campaigns with objectives (reach, clicks, sales, app installs),
budgets and schedules, choose moments or audiences, upload creatives or a product feed, see reports. Payments through
a `PaymentProviderPort` (Razorpay or Stripe adapters, local fake with the same contract tests); prepaid balance first.
GST invoices and tax treatment are counsel questions (§15).

## 12. Paid extras (D07-27, after launch)

Cosmetic only. Apple and Google in-app purchase (their rules for digital goods; they keep 15 to 30 percent). Receipts
verified server-side through a `StorePurchasePort` with a local fake. A test proves every core flow (post, friends,
collisions, threads, privacy, export, deletion) works with no purchase. `FF_PAID_EXTRAS` stays off until the owner
turns it on: it is the one flag that ships with an explicit off row, the written exception to ADR 0015 (ADR 0017),
proven by a test that a fresh database has it off.

## 13. Proof plan (what "not faking" means)

For every control in §14:
- unit and property tests (`fast-check`) for each formula in §7.3;
- RLS and cross-user IDOR tests for every new table and route; forced races for counters, budgets and the ledger,
  each seen to fail 5 of 5 times without its lock (Gate 3);
- deliberate mutations in `db/test/mutate.ts` for every rule (consent gate, frequency cap, cohort floor, firewall,
  ledger balance, sensitive and extension exclusion) with a 100 percent kill rate (Gate 4);
- benchmarks at 100,000 people and 100,000 ads with `EXPLAIN (ANALYZE, BUFFERS)` (Gate 2);
- a test that each flag on never bypasses consent;
- OpenAPI updated, `{ error, message }` envelopes, idempotency keys on every mutation (Gate 5).

## 14. Control map

| Control | What | Wave |
|---|---|---|
| D05-14, D05-15 | Session signals; fingerprint and prohibited-pattern guard | 3 |
| D05-16 | Full feature catalogue | 3 |
| D05-10 to D05-13 | Feature store, point-in-time joins, registry, drift | 3 |
| D06-18 | Content understanding | 3 |
| D06-19 | Model catalogue that wakes up with data | 3 (framework), every later wave adds its models |
| D06-12, D06-13, D06-14, D06-17 | Registry, experiments, model governance | 3 |
| D09-20, D09-21 | Outside links in the system browser; purpose check at the data boundary | 3 |
| D07-02 | Firewall by test | 4 |
| D07-05, D07-26 | Sponsored feed cards; ad load limits | 4 |
| D07-06 to D07-13 | Models, calibration, delayed conversions, pacing, auction, frequency, look-alikes, lift | 4 |
| D07-14, D07-16, D07-17, D07-18, D07-20 | Exchange, Conversions API, affiliates, ledger, ad review | 4 |
| D07-21 to D07-23 | Sponsored themes, moment auctions, collision commerce | 4 |
| D07-28 to D07-34 | Interest model, retrieval, multi-task ranking, catalogue ads, exploration, latency, console | 4 |
| D07-35 | Model ladder | 4, then 5B |
| D07-19, D07-24, D07-25, D07-27, D09-17 | Culture Radar, artist insights, Wrapped, paid extras, differential privacy | 5B |

## 15. Open questions (verify before the wave that needs them)

- Google Play: may data read through notification access (media sessions) be used for ads? Until confirmed, treat
  it as Personalization-only.
- Amazon Associates India and Flipkart affiliate terms for in-app product display and catalogue use.
- Counsel: GST and invoicing for ad sales; advertiser terms; whether Culture Radar buyers need a contract clause
  against re-identification.
- Real Indian price per 1,000 views: measured from Echo's own auctions, never assumed.
