# Echo model catalogue (ADR 0024)

Every model Echo runs, written down before it is built. Owner decision 2026-12-06: "you can use 1000–2000". Each row is
a **model family**. A family has **variants** (per language, per source, per domain, per ad format), and each variant
is its own trained model with its own metric, data threshold and promotion gate. This file lists **60 families
and 577 variants for India**. Each new market adds its own calibrators, safety, brand-safety and language variants (80 to
150 per market), so Echo passes 1,000 models at about four markets and 1,500 at about eight. The count is an outcome
of covering every task, not a goal: a model that cannot beat what serves never serves.

## How a model earns its place (all of them)

1. **Starts from a pretrained base where one exists** (multilingual text, music, image and product encoders), so it is
   accurate from day one without Echo's own users. A base is used only if its licence allows commercial use (checked).
2. **Sleeping:** a tested rule or the pretrained base serves.
3. **Shadow:** trained on real consented data, predicting and logged, serving nothing.
4. **Serving:** only after it beats what serves now, offline on its measure and online in an A/B test (CUPED and
   mSPRT, D06-13 and D06-14). It rolls back by itself if its measure falls.
5. **Hierarchical fallback:** a variant with too little data uses its family model; a family with too little data uses
   the pretrained base; the base falls back to the rule. A small language or source is never worse than its parent.
6. **The 95% floor:** every guess a person **sees** (a fun line, a label, a match, an Echo) is shown only when its
   calibrated confidence is at least 0.95 and its measured shown-precision is at least 95%; otherwise the plain fact
   is shown. Safety models fail closed: when unsure, they hold content for review.
7. **Ads use Meta's measures**, not accuracy: normalized entropy, calibration error and online lift. Accuracy is
   meaningless when most people do not click.
8. **Privacy:** trained only on data with the right consent (ADR 0003), never on Ghost Mode, sensitive items,
   Spotify data (D09-26) or forwarded-receipt details beyond draft fields; a person's deletion reaches training sets
   and is honoured at the next retrain within 30 days; aggregates for ads need k ≥ 50.
9. **Cost:** sleeping models cost nothing; small models run on the device or in nightly batch; only serving models use
   servers, within the FinOps budget (D15).

## Summary

| Area | Variants |
|---|---|
| Drafts | 255 |
| Taste | 78 |
| Social | 34 |
| Engagement | 35 |
| Safety | 46 |
| Ads | 107 |
| Business | 10 |
| System | 12 |
| **Total, India** | **577** |

## Families

| ID | Family | Variants | Count | Measure to serve | Wakes at |
|---|---|---|---|---|---|
| A01 | Source parser for unstructured share text and notifications | one per source (16) | 16 | field-level precision ≥ 99% | 500 labelled payloads per source |
| A02 | Entity resolution (song, film, video, dish, restaurant, event, post, game) | one per domain (8) | 8 | top-1 precision ≥ 95% on shown | pretrained base from day one; fine-tune at 2,000 labels |
| A03 | Language identification | one | 1 | accuracy ≥ 98% on 13 languages | pretrained |
| A04 | Topic taxonomy (IAB Content Taxonomy) | one per language (13) | 13 | precision ≥ 95% on shown | pretrained multilingual encoder |
| A05 | Sensitivity detector (health, religion, politics, sexuality) | one per language (13) | 13 | recall ≥ 98% (fails closed) | pretrained; never waits |
| A06 | Dish and cuisine classifier | one per language (13) | 13 | precision ≥ 95% on shown | pretrained |
| A07 | Genre and mood classifier | one per domain (8) | 8 | precision ≥ 95% on shown | pretrained |
| A08 | Fun-line ranker | domain × language (104) | 104 | shown precision ≥ 95%, wrong-rate ≤ 2% | rules serve; model at 5,000 drafts with outcomes |
| A09 | Worth-a-card | one per source (16) | 16 | AUC, calibration within 5% | 5,000 drafts with outcomes |
| A10 | Template wrong-rate predictor | one per fun template (60) | 60 | auto-off at the limit (ADR 0023) | 100 shows per template |
| A11 | Duplicate and merge detector | one | 1 | precision ≥ 99% | pretrained embedding |
| A12 | Batch composer and 9 PM summary selector | two | 2 | posted share vs rule (A/B) | 5,000 batches |
| B01 | Item embedding | one per domain (8) | 8 | recall@50 on held-out plays | pretrained content encoders |
| B02 | Person taste embedding | overall plus per domain (9) | 9 | next-item recall@20 | 1,000 people with 14 days |
| B03 | Next item | one per domain (8) | 8 | recall@20 vs popularity rule | 1,000 people with 14 days |
| B04 | Session intent | one | 1 | accuracy vs rule | 10,000 sessions |
| B05 | Rare-card event detector | one per domain (8) | 8 | precision 100% (rules), anomaly model only proposes | rules from day one |
| B06 | Taste label scorer | one per label (40) | 40 | shown precision ≥ 95%, hide-rate ≤ 5% | rules serve; model at 2,000 label views |
| B07 | On this day, weekly recap and Wrapped composers | three | 3 | open and share rate vs rule | 90 days of wallets |
| B08 | Novelty and diversity | one | 1 | intra-list diversity floor | rules |
| C01 | Collision matcher | one per domain (8) | 8 | precision ≥ 99% (same entity) | entity resolution |
| C02 | Duo and Trio matching | two | 2 | acceptance vs rule; no block pairs (hard rule) | 2,000 suggestions |
| C03 | Echoes influence attribution | one per domain (8) | 8 | precision ≥ 95% on shown | rules (saw-before-start) |
| C04 | Wave detection | one | 1 | precision ≥ 99% | rules |
| C05 | Friends-feed ranking | feed, deck, wallet (3) | 3 | dwell and reply vs chronological (A/B) | 50,000 impressions |
| C06 | Friend suggestion and contact match quality | two | 2 | acceptance vs rule | 2,000 suggestions |
| C07 | Reaction prediction | one per domain (8) | 8 | AUC, calibration | 20,000 reactions |
| C08 | 9 PM guess difficulty and Duo chemistry | two | 2 | completion vs rule | 1,000 guesses |
| D01 | Send time | one per notification type (8) | 8 | open rate vs fixed time | 5,000 people with 30 days |
| D02 | Notification uplift | one per notification type (8) | 8 | uplift (two-model or causal forest) | 5,000 people with 30 days |
| D03 | Worth-it predictor (guardrail) | one | 1 | calibration | 2,000 survey answers |
| D04 | Churn risk (only to ease off, never to nag) | one | 1 | AUC | 5,000 people with 30 days |
| D05 | Mechanic effect estimators (CUPED) | one per habit mechanic (17) | 17 | variance reduction ≥ 30% | each A/B test |
| E01 | Spam | one per language (13) | 13 | precision ≥ 99%, recall ≥ 90% | pretrained; 500 labels per class |
| E02 | Harassment and hate | one per language (13) | 13 | recall ≥ 95% | pretrained |
| E03 | Minor-signal detector | text per language (13) plus behaviour (1) | 14 | recall ≥ 98% (fails closed, D09-11) | pretrained; never waits |
| E04 | Fake account and bot | two | 2 | precision ≥ 99% | rules plus 500 labels |
| E05 | Unsafe image and synthetic media | two | 2 | recall ≥ 99% for unsafe | pretrained |
| E06 | Receipt spoof and fraud | one | 1 | precision ≥ 99% | SPF and DKIM rules first |
| E07 | Report triage | one | 1 | time-to-action vs rule | 500 reports |
| F01 | Interest model | one per domain (8) | 8 | normalized entropy vs rule | 10,000 impressions per objective |
| F02 | Ad retrieval (two-tower) | one per format (3) | 3 | recall@100 | 10,000 impressions |
| F03 | Click prediction | format × surface (6) | 6 | normalized entropy; calibration within 5% | 10,000 impressions and 100 clicks |
| F04 | Conversion and delayed conversion | two per objective (8) | 8 | normalized entropy; calibration within 5% | 100 conversions per objective |
| F05 | Calibrators | format × surface × objective (24) | 24 | expected calibration error ≤ 2% | with F03 and F04 |
| F06 | Ad quality and hide | one per format (3) | 3 | hide-rate prediction AUC | 10,000 impressions |
| F07 | Fatigue and frequency | one | 1 | long-term holdout | 30 days of ads |
| F08 | Carousel and collection order | 4-grid, 6-grid (2) | 2 | click vs fixed order | 5,000 grid impressions |
| F09 | Format selector | one | 1 | value vs rule | 10,000 impressions |
| F10 | Pacing and bid shading | one per objective (4) | 4 | spend error ≤ 5% | simulation first |
| F11 | Reserve price | one per surface (2) | 2 | revenue vs fixed reserve | simulation first |
| F12 | Brand safety | one per language (13) | 13 | recall ≥ 98% | pretrained |
| F13 | Look-alike audiences from aggregates (k ≥ 50) | one per domain (8) | 8 | lift vs random | aggregates only |
| F14 | Incrementality and lift | one per objective (4) | 4 | confidence interval width | geo or user holdouts |
| F15 | Catalogue product matching | one per category (8) | 8 | precision ≥ 95% | pretrained |
| F16 | Advertiser fraud and invalid traffic | two | 2 | precision ≥ 99% | rules first (D07-36) |
| F17 | Moment context (match, release, festival, drop) | one per moment type (10) | 10 | precision ≥ 95% | rules plus pretrained |
| G01 | Culture Radar trend forecast | one per domain (8) | 8 | MAPE vs naive forecast | 90 days of aggregates |
| G02 | Artist spread and price forecast | two | 2 | MAPE vs naive | 90 days |
| H01 | Load forecast, cost forecast and metric anomaly detection | load, cost, 10 metric families (12) | 12 | alert precision ≥ 90% | 30 days of metrics |

Languages (13): English, Hindi, Telugu, Tamil, Kannada, Malayalam, Marathi, Bengali, Gujarati, Punjabi, Odia, Urdu,
Assamese. Sources (16): YouTube, YouTube Music, Spotify, Apple Music, JioSaavn, Gaana, Reddit, Letterboxd,
BookMyShow, District, Zomato, Swiggy, Blinkit, Steam, JioHotstar, podcasts. Domains (8): music, video, film, food,
groceries, events, posts, games.
