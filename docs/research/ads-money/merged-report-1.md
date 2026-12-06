# Echo's ad engine: build money correctness first

Echo already specifies the right skeleton for an ads and money engine. Its second-price auction on total value, FTRL-then-trees-then-neural ladder, pacing, frequency caps, firewall-by-port and double-entry ledger follow what Meta and Google have published. The weak spots are not the models. They are the unglamorous controls around them: three clashing calibration thresholds, three clashing aggregate floors, no bid strategies, no rule for overspend, no money plumbing (paise, GST, TDS, KYC, reconciliation), no device attestation on ad events, and a legal position that depends on counsel answers nobody has yet. With 0 users and about INR 20k a month, no learned model can earn anything for a long time. The best use of the next months is to build, test and mutation-test the **correctness controls** (ledger, budgets, frequency, consent gates, firewall, market gate) so that the first paid direct-deal campaign cannot lose money or break the law. Revenue features come after, in the order in section 4. This report merges eight research parts (serving, products, audiences, measurement, commerce, advertiser plumbing, engineering, law) into one map of **161 control rows**, **122 named mutants (M-01 to M-122)**, 25 ranked changes, a market-entry configuration and a list of everything that is not verified. Date of notes: 2026-12-06. Not legal advice.

## 1. Short executive summary and reading guide

### What holds up

**The core funnel and auction are sound and match published practice.** Varian and Harris (Google) state that Facebook uses a Vickrey-Clarke-Groves auction and Google Search ads use a Generalized Second Price auction ([Varian and Harris, AEA 2014 conference copy](https://aeaweb.org/conference/2014/retrieve.php?pdfid=494); the copy is dated 2013 and the notes have no current Meta page confirming VCG, so VCG today is UNSURE). For one sponsored slot per request, second price on total value is truthful, as Echo's file says. Meta's retrieval step cuts "tens of millions of ad candidates into a few thousand" ([Meta Engineering, Andromeda, 2024-12-02](https://engineering.fb.com/2024/12/02/production-engineering/meta-andromeda-advantage-automation-next-gen-personalized-ads-retrieval-engine/)). Echo's 100,000-to-500 funnel is right-sized for its scale. Meta's own click model paper shows boosted trees feeding logistic regression beat either alone by over 3% in normalized entropy, and that daily instead of weekly retraining is worth about 1% ([He et al., ADKDD 2014](https://quinonero.net/Publications/predicting-clicks-facebook.pdf)). Echo's FTRL, then GBT, then neural ladder follows the same direction. Echo's firewall (`SponsoredSlotPort` called after organic ranking, D07-01 lint verified, D07-02 property test) has no public Meta or Google equivalent in the notes (Part 1 found no document on either company's separation of ads and organic ranking). Echo's dark-pattern list already matches the 13 patterns in the CCPA 2023 guidelines (Part 8, `(recall)` for the guideline text).

**Echo's money design is aimed correctly.** The files promise a double-entry ledger, idempotency keys, a transactional outbox, one request clock and forced-race tests. Part 7 shows that Postgres 17 alone is enough until measured lock waits or WAL volume say otherwise. Part 6 recommends a prepaid wallet through a licensed payment aggregator. The 6% equalisation levy on online ads ended on 2025-04-01 and mostly affects Echo's own foreign ad purchases ([Business Standard](https://www.business-standard.com/industry/news/india-equalisation-levy-removed-tax-impact-2025-125040100810_1.html)).

### What is weak

**1. Internal number conflicts would make tests disagree.** Calibration has three thresholds (ECE under 0.015, at most 2%, within 5%). Aggregate floors are k of 25, 50 and 100. Section 3 settles each. The key finding: an absolute ECE of 0.015 is meaningless for a model whose click rate is near 1%, because a model that predicts 2.5% for every ad passes it while overbidding 2.5 times. Use the ratio of predicted to observed rate, as Meta defines calibration ([He et al. 2014](https://quinonero.net/Publications/predicting-clicks-facebook.pdf)). A 2% claim needs about 2,500 clicks per slice just to be testable (INFERRED, Parts 1 and 4).

**2. Whole control families are missing.** The files have no bid strategies (Meta lists lowest cost, bid cap, cost cap and minimum ROAS; Google lists target CPA and target ROAS, which needs "at least 15 conversions in the past 30 days" ([Google Ads Help 6268637](https://support.google.com/google-ads/answer/6268637))). They have no overspend rule. They have no per-campaign frequency cap, no early-stage ranker, no learning state, no device attestation, no KYC tiers, no GST or TDS accounts, no integer-paise rule, no reconciliation job, no video viewability rule, no attribution policy and no reporting-floor table.

**3. The overspend evidence differs between parts.** Google says a campaign can spend up to twice its daily budget but is never billed above its limits ([Google Ads Help 2375423](https://support.google.com/google-ads/answer/2375423?hl=en)). Part 6 read Meta's Budgets page and found "up to 25% more than your daily budget may be spent" ([Meta for Developers, Budgets](https://developers.facebook.com/documentation/ads-commerce/marketing-api/bidding/overview/budgets)); Part 1 could not verify this and tagged it UNSURE. Part 6 is the better-sourced claim. Echo's advertisers are small and prepaid, so the safe rule is that billed spend never exceeds the stated daily budget or the prepaid balance.

**4. The legal position rests on open counsel questions.** India's DPDP Act has no legitimate-interest ground for ads, so personalised ads are opt-in (INFERRED from `(recall)` section text). Whether even contextual serving needs consent is UNSURE. The DPDP Rules were notified in November 2025 with most duties after 18 months (about May 2027), but a proposal to cut that to 12 months was unresolved in the latest source (Feb 2026) ([SCC Online](https://www.scconline.com/blog/post/2025/12/26/digital-personal-data-protection-rules-2025-key-highlights/); [Chambers](https://chambers.com/articles/meity-plans-to-cut-short-dpdp-compliance-timeline-and-notify-cross-border-restrictions-for-sdfs)). Today is 2026-12-06, so if the 12-month version was adopted, the Rule 3 notice duties may already apply. Build to the strict standard now. Lead ads (A9), the partner exchange (E6) and the paid data panel (B9) each need a written exception to MONETIZATION_ENGINE rule 1 and counsel sign-off. In the EU, the Commission has preliminarily found TikTok in breach of the DSA over infinite scroll and autoplay ([European Commission, 2026-02-06](https://digital-strategy.ec.europa.eu/en/news/commission-preliminarily-finds-tiktoks-addictive-design-breach-digital-services-act)), so the endless autoplay feed (A2) is the highest-risk feature for any market after India.

**5. Evidence gaps are large.** Meta Business Help Center pages were robots-blocked, so Meta's "total value" wording, learning-phase threshold and frequency-cap rules are not verified. Nobody publishes ad-decision latency, ad-load per N organic items, calibration thresholds or Indian ad-conversion delays ("no public number"). Part 8 rests mostly on `(recall)` claims. Section 9 lists every such item. Check it before anything goes to the builder.

**6. Scale arithmetic limits revenue features.** Most learned models cannot wake before roughly 300,000 impressions (about half of the 107 ad variants; INFERRED, Part 1). A per-campaign lift test needs about a million reached users to detect a 20% lift on a 0.2% conversion rate (Part 4). Part 7 estimates the 100,000-DAU infrastructure stack alone would use the whole INR 20k monthly budget (assuming roughly INR 88 per US dollar, GUESS). Direct deals, contextual ads and flat-fee themes come first; auctions with learning come later.

### Reading guide: what the labels mean

| Label | Meaning in this report |
|---|---|
| **PUBLISHED** | The company's, regulator's or statute's own text, a paper, blog or help page. The researcher opened it, or says "via fetch summary" when a tool relayed it. |
| **REPORTED** | A named third party: press, law-firm note, trade site, network or affiliate-blog page. Treat as secondary. |
| **INFERRED** | The researcher's reasoning from cited facts. Not a source fact. |
| **GUESS** | A number or claim with no source. A placeholder that Echo's own load test or experiment must replace. |
| **UNSURE** | Known or recalled but not verified in the session. Do not state as fact. |
| **(recall)** | Part 8's tag for a claim from background knowledge that was not re-fetched. Treat as UNSURE until checked. No URL is given for these. |
| **title only / via fetch summary** | Only the page title or a tool's summary was seen, not the full text. |
| **Part N / M-nn / INV-nn** | Part N is the research note the text comes from. M-nn is a mutant from Part 7 section 7. INV-nn is a Part 7 invariant test. |
| **"No public number"** | The researcher searched and found none. Do not invent one. |

Quotes from Echo's own files appear exactly as the notes quote them. Where two parts disagree, section 3 says which one this report follows and why. Labels were never upgraded in the merge. In the mapping tables, text from several parts is joined with "[Part N]" and "[Part N adds]" markers.


## 2. The full mapping table: every Echo control, what Meta and Google do, and what to build

The 179 source rows from the eight parts merge into **161 rows**, split into seven tables by area: A serving (26), B products (19), C audiences, consent, data and market law (30), D measurement (16), E commerce (12), F advertiser side and plumbing (15), G engineering (43). Each row has the ten columns requested. Seventeen IDs appeared in more than one part and are merged: F5, C12, C18, D1, A2, A4 (the Snap comparator row), A9, A10, A11 (three parts), A12, E7, E5, B5, B6, B9, F1 (two rows) and F3. In a merged cell, every part's text is kept, marked **[Part N]** or **[Part N adds]**, so no label, source or quote was dropped. Part 8's per-market law rows were merged into the matching product, data or commerce row. Part 7's rows use matrix IDs (D07-xx, D06-xx and so on) and the NEW-7-n series. They overlap the C-rows in topic but add engineering tests, so they stay separate in Table G.

How to read the columns. "Users needed" figures are INFERRED or GUESS unless the cell cites a source. The "Test" and "Deliberate bug (mutation)" columns are Echo CI items. Mutants named in Part 7 carry their M-nn numbers in Table G. "NEW-p-n" rows are controls the notes found missing from Echo's files.

Two cautions. (1) Part 8's Meta and Google columns are mostly `(recall)` without URLs. (2) Part 1's "Meta" cells that say "Not retrieved (UNSURE)" mean the Meta Help Center was blocked, not that Meta has no such control.

### Table A: Serving brain (Part 1)

| Echo ID | What Meta does (label, source) | What Google does (label, source) | What Echo's file says now (quote) | Gap | What to build, exactly | Users needed before it pays off | Test that proves it | Deliberate bug (mutation) the test must catch | Law or policy line |
|---|---|---|---|---|---|---|---|---|---|
| C1 Ad retrieval (D07-29) | Andromeda: tens of millions to a few thousand ads, GPU-served, precomputed ad embeddings; +6% recall, +8% quality (PUBLISHED, engineering.fb.com, 2024-12-02) | Two-tower plus ScaNN is Google's published retrieval stack; ads-specific use not shown (PUBLISHED for ScaNN, research.google, 2020-07-28; UNSURE for ads) | "pgvector HNSW narrows every live ad to at most 500 candidates in under 10 ms at p95, recall at least 0.95 against exact search, benchmarked at 100,000 ads" | Filtered-search recall (pgvector applies filters after the scan); no exact-scan path for small ad sets; no typed contextual query; no p99 | Typed `ContextualQuery`/`PersonalQuery`; SQL prefilter then exact score when eligible ads < 5k; HNSW with `hnsw.iterative_scan=relaxed_order`, partial indexes per format; nightly recall@500 vs exact on the filtered set; alarm below 0.95 | HNSW from ~10k live ads (GUESS); ANN service beyond ~2 to 5M ads (GUESS) | Replay of logged requests comparing ANN to exact on the filtered set (recall ≥ 0.95); load test p99 ≤ 15 ms at 100k ads with EXPLAIN showing no seq scan | Retrieval filter applied after top-k (returns <500 or wrong ads); contextual query accepts a person id; ads from a banned category retrieved | Fixed limits 3 and 5; DPDP s.6 consent for the personal path; ASCI labelling downstream |
| C2 Multi-task ranking with ad quality (D07-30) | Lattice unifies many objectives and domains (PUBLISHED, ai.meta.com, 2023-05-11; arXiv 2512.09200, KDD 2026); GEM teacher distilled to vertical models (PUBLISHED, 2025-11-10); total value includes quality (UNSURE, Meta help blocked) | Ad Rank = bid, auction-time quality, thresholds, expected asset impact (PUBLISHED, support.google.com answer 1722122) | "Predicts click, conversion, hide and dwell; an ad quality score from hides and reports enters the auction as total value; log-loss and calibration tested" | No minimum-quality gate; no early-stage ranker; no video-watch head; unit inconsistency CPM/CPC/CPA; "worth it?" use undefined | Heads: click, conversion, hide, report, dwell, watch-2s; early rank 500 to 50; quality gate on shrunk hide-rate upper bound; `q` in INR per 1,000 impressions with `c_*` from the holdout | 100 clicks per head to start; shared trunk from ~1M (GUESS) | Held-out log-loss and NE vs constant predictor; property test: monotone in p̂, quality gate excludes any ad above ceiling at any bid | Quality term uses `+c` not `−c`; hide counted without impressions; gate bypassed for high bids | ASCI; India 2023 dark-pattern list (disguised ads); fixed limit 6 |
| C3 CTR and CVR models (D07-06) | Boosted trees plus LR (NE 96.58% vs 99.43% LR only), daily retraining ~1% NE (PUBLISHED, He et al., ADKDD 2014); Wukong, GEM later | FTRL-Proximal, per-coordinate rates, calibration (PUBLISHED, McMahan et al., KDD 2013) | "FTRL-Proximal logistic regression with hashed cross features, PAVA-calibrated" then "gradient-boosted trees" then "multi-task neural" | Negative downsampling and recalibration not specified; online joiner window; hybrid GBT-leaf-to-LR step not named | FTRL online with per-coordinate rates; later GBT-leaf features into LR (He hybrid, cap ~500 trees); downsample negatives with `q = p/(p+(1−p)/w)` correction | FTRL from first impressions; hybrid from ~100k (GUESS) | Log-loss/NE beats constant predictor on simulated data; sparsity grows with λ1; training-serving skew test | Downsampled model served without the recalibration formula; per-coordinate rate uses a global counter | DPDP/GDPR minimisation: only declared, consent-tier features |
| C4 Calibration (D07-07) | NE plus calibration ratio as the headline metrics (PUBLISHED, He et al. 2014); Student Adapter recalibration in GEM (PUBLISHED) | Calibration and confidence estimates in FTRL system (PUBLISHED abstract, McMahan 2013) | "PAVA isotonic; ECE under 0.015 on held-out data" (and "at most 2%" in D07-39; "within 5%" in F03) | Three thresholds conflict; absolute ECE 0.015 is meaningless at ~1% CTR; no per-segment fallback or drift alarm | Replace by ratio `Σp̂/Σclicks` per segment with confidence interval; Platt below ~1,000 clicks, isotonic above ~5,000; parent fallback chain; hourly drift alarm | ~2,500 clicks per segment to resolve 2% at 1 σ; ~9,600 for ±2% at 95% (INFERRED) | Calibration check on held-out data with interval; synthetic drift injection triggers fallback within 2 windows | Calibration fitted on training data; price computed with uncalibrated p̂; ECE computed with one bin | none specific; fixed limit 6 on "shown guesses" is separate (C19) |
| C5 Delayed conversions (D07-08) | Online joiner with fixed waiting window; bias in "decimal points" (PUBLISHED, He et al.); iOS windows (UNSURE, Part 4) | Smart Bidding conversion minimums per campaign type (PUBLISHED, answer 6268637); delayed-feedback modelling (UNSURE) | "Survival-weighted CVR removes recency bias in simulation" | No pending/confirmed/reversed state; no per-partner delay model; modelled-conversion labels | Conversion states; Chapelle-style delay model per partner; modelled conversions labelled and kept out of training | ≥100 conversions per objective (§7.1); delay model from ~1,000 (GUESS) | Simulated delay with known exponential: CVR error at day 1 and day 14 within tolerance; replay of late conversions | Late conversions dropped; reversed conversions still billed; window computed in UTC | ASCI; ATT on iOS for outside-Echo conversions; DPDP |
| C6 Auction (D07-10) | VCG (PUBLISHED, Varian and Harris, AEA 2014 copy); bid strategies lowest cost, bid cap, cost cap, min ROAS (PUBLISHED, Meta developers) | GSP for Search (PUBLISHED, Varian and Harris); first price for Ad Manager display/video from 2019 (PUBLISHED, blog.google, 2019-03-06) | "GSP ... `price = (TV_2 − q_1) / p̂_1(action)`, never above its own bid, never below the reserve. Tests: monotone in bid, truthful in the single-slot case, reserve respected." | Units across CPM/CPC/CPA; negative TV clamp; paise rounding; multi-slot endless feed not covered | Integer-paise eCPM; clamp TV ≥ 0; single-slot second price; VCG for >1 slot later; reserve per surface | Auction density needs ≥2 bidders per request (GUESS ≥ ~10k users with live campaigns) | Property tests: price ≤ bid, price ≥ reserve, monotone in bid, truthful (utility at true bid ≥ any deviation); replay of logged auctions | Charge the bid instead of second price; use p̂_2 in place of p̂_1; negative price when q large | Fixed limit 4 (no drip pricing: final price shown); Consumer Protection Act |
| C7 Budget pacing (D07-09) | Standard pacing adjusts bid over the day; accelerated removes pacing; schedule uses audience time zone by default; no overspend figure on dev page (PUBLISHED, Meta developers); daily overspend rule (UNSURE) | Up to 2x daily, 30.4x monthly, served vs billed, new pacing for ad-schedule days from 2026-06-01 (PUBLISHED, answers 2375423, 16913225) | "Primal-dual PID; spend never exceeds budget (property test)" | No overspend policy; no IST-day key; no served-vs-billed accounting; small-campaign open-loop fallback | Throttle first (r = remaining / forecast), PID from 100k; `budget_day` = IST date; guarded update; billed ≤ daily and ≤ prepaid; unbilled overdelivery ≤ 10% | Throttle from the first campaign; PID needs ≥ ~50 auctions per interval (GUESS) | Property test: billed ≤ cap for any simulated day incl. midnight IST; forced race on counter fails 5 of 5 without the guard | Budget day resets at UTC midnight; race double-spends the last rupee; pace on served not billed | Fixed limit 4 (drip pricing); Part 6 GST/billing |
| C8 Frequency caps (D07-11) | Not retrieved (UNSURE) | Not retrieved (UNSURE) | "At most 3 a day and 7 a week; purge on consent withdrawal" | No per-campaign or per-creative cap; cross-device counting rule; race rule; hide suppression window | Per-person caps at ad, campaign, creative; guarded increment; IST day; viewable-impression basis; 30-day hide suppression (GUESS) | From first multi-creative campaign (~10k) | Forced race of two requests; property: count ≤ 3 per IST day for any request interleaving | Counts per device; counts at request not at viewable; UTC day | Consent withdrawal purge (DPDP); fixed limit 3 |
| C9 Exploration for new ads (D07-32) | Learning phase ~50 events/week (UNSURE, Meta help blocked; figure from the prompt) | Smart Bidding minimum conversions, e.g. 15 in 30 days (PUBLISHED, answer 6268637) | "Thompson sampling with a capped exploration share so new ads learn without lowering revenue more than a set amount" | "set amount" undefined; no propensity logging; no learning-state UI | Min-impression guarantee; hierarchical Beta Thompson; ε cap (GUESS 5% revenue); log `propensity`; `learning/active/learning_limited` states | From the first ads | Simulation: revenue loss ≤ cap; exploration share ≤ ε; propensity present on 100% of rows | Exploration share unbounded; propensity not logged; Beta posterior updated on clicks without impressions | none specific |
| C10 Ad decision latency (D07-33) | No public ms budget (Andromeda gives relative latency gains only) (PUBLISHED) | No public ms budget | "The ad decision gets 40 ms (D07-33)" and "A timeout returns no ad, never a slow feed." | p95 only; serial after organic; no p99 | p50 15, p95 40, p99 70, hard timeout 80 ms; run ads in parallel with organic; stage timers in logs | 100k DAU (≈ 23 req/s peak, GUESS) | Load test at 100k users and 100k ads with p99 target; chaos test with slow DB returns no ad within 80 ms | Timeout returns a slow response instead of no ad; consent check after retrieval | none |
| C11 Model ladder (D07-35) | Trees+LR (2014) to DLRM/DHEN/Wukong to Lattice to GEM (PUBLISHED, He 2014; Wukong arXiv 2403.02545; Lattice; GEM) | FTRL (2013) (PUBLISHED); current models (UNSURE) | "FTRL ... About 50,000 to 1 million: gradient-boosted trees ... Beyond 1 million: multi-task neural" | Step thresholds untested against data; no distillation step; TS training constraint | Written thresholds from simulation; hybrid GBT-leaf-to-LR as the middle step; distil neural into small heads; Python/ONNX training job | 50k and 1M as written (GUESS) | A step serves only if it wins held-out NE and an A/B (mSPRT) | Larger model promoted without A/B; evaluation on training data | none |
| C13 Content understanding (D06-18) | Content features matter for cold start (PUBLISHED, He et al.) | Ad relevance and landing page in Ad Rank (PUBLISHED, answer 1722122) | "Every captured item resolves to a canonical entity ... topic taxonomy (IAB Content Taxonomy) with an embedding" | Ad-side understanding (creative and landing content) not listed | Embed creatives and catalogue items at upload; reject creatives that resolve to a sensitive topic (A05) | 0 users (day one, pretrained) | Held-out labelled set per language; sensitive recall ≥ 98% (F catalogue) | Sensitivity detector fails open | Fixed limit 5; DPDP special categories |
| C14 Model catalogue that wakes up (D06-19) | Per-surface models consolidated by Lattice (PUBLISHED) | n/a | "each sleeps until its data threshold is met, then runs in shadow, then serves only after it beats the current rule in an A/B test" | 107 ad variants vs data: calibrators outnumber clicks | Family-level model with segment calibrators only after sample minimum; fallback chain | ≈300k impressions to wake half the ad variants (INFERRED) | Property: a variant never serves worse than parent on held-out | Variant promoted below its threshold | none |
| C15 Bandits (D06-32) | Not retrieved | Not retrieved | "Thompson-sampling contextual bandits ... with an exploration cap and the 'worth it?' guardrail" | Propensity logging for OPE; draft/notification bandits only named | Log propensity and policy for every bandit decision | Needs ~1k decisions per arm (GUESS) | Simulated-regret test | Greedy arm served with logged ε | none |
| C16 Consent and deletion in training data (D06-33) | Not retrieved | Not retrieved | "a person's deletion reaches every training set and the next retrain within 30 days (tests)" | Consent state checked at train time; snapshot tombstoning; derived embeddings | Training query joins consent state at train time; tombstone table; retrain manifest | From the first training run | Replay: delete person, retrain, prove no row or gradient from them; consent-withdrawn rows excluded | Training query ignores `consent_withdrawn_at`; deletion removes raw row but not snapshot | DPDP Act (erasure, consent withdrawal); GDPR Art. 17 |
| C17 Organic cascade and diversity, blending (D06-09, D06-10) | Multi-stage with a value model for organic (UNSURE, Explore post failed to load) | Not retrieved | "Candidate, pre-rank, multi-task rank, diversity; each stage within its latency budget" | Ad insertion after diversity; rolling window across pages | Insert ads after diversity stage, rolling 6-item window across pagination, threshold `T_load` | 100k (GUESS) | Property: organic order identical with ads off; window holds across pages | Counter resets per page; ads inserted before diversity | ASCI; dark-pattern: disguised ads |
| C19 AutoTuner and 95% floor (D06-16, D06-29) | Ax and BoTorch (UNSURE) | Vizier "de facto parameter tuning engine at Google" (PUBLISHED, research.google) | "Walk-forward ASHA or TPE with no look-ahead"; "a mutation that lowers the floor is killed" | Named parameter list and bounds; no replay interface | Registry of tunable parameters with bounds; offline TPE on replays; online only via A/B | ≈100k for offline; 1M for online BO (GUESS) | Walk-forward test with an injected leak must fail | Random split instead of walk-forward; tuner lowers the floor | fixed limit 6 (shown guesses) |
| F5 Ads and organic firewall (D07-01, D07-02) | **[Part 1]** Not retrieved (separate teams; no public document) **[Part 6 adds]** Not researched (separate ranking part). | **[Part 1]** Not retrieved **[Part 6 adds]** Not researched. | **[Part 1]** "cannot import ads or commerce" (D07-01, VERIFIED_100); "Random bids from 0 to 10^6 change organic scores by exactly 0" (D07-02) **[Part 6 adds]** D07-01: "Organic ranking, anomaly, Twin and trust code cannot import ads or commerce" (VERIFIED_100); D07-02 "Random bids from 0 to 10^6 change organic scores by exactly 0" (NOT_STARTED). | **[Part 1]** Second-order leakage (ad dwell into organic features); DB grants **[Part 6 adds]** D07-02 test not built; billing module `billing` must also be unreachable from `feed`. | **[Part 1]** DB grants separate; test: organic list equal with port disabled; ad dwell excluded from organic features **[Part 6 adds]** Add `billing`, `advertiser`, `measurement` to the lint deny list (already listed in §4 table); build D07-02 differential test; attestation helper exposes only a boolean to `ads`. | **[Part 1]** 0 (needed at launch) **[Part 6 adds]** 0 users (needed before any ad serves). | **[Part 1]** Property test plus mutation: organic scorer fed an ad-derived feature must fail **[Part 6 adds]** Differential property test: organic scores equal for two random bid sets; lint negative tests. | **[Part 1]** Organic dwell includes ad dwell; port reorders organic list **[Part 6 adds]** Feed ranker reads `ad_revenue` or advertiser tier; mutation test removes the lint rule for one module. | Owner fixed limit 7 (ads never change organic ranking). |
| NEW-1-1 Auto-bidding strategies | Lowest cost, bid cap, cost cap, min ROAS (PUBLISHED, Meta developers bid-strategy) | Max conversions, tCPA, max conversion value, tROAS, auction-time (PUBLISHED, answer 6268637) | none found in files ("Auction \| GSP or VCG with reserve") | No bid strategies at all | Fixed CPM and manual CPC at launch; "lowest cost" at 100k; cost cap controller; bid cap; tROAS ≥ 1M | ≥100k users and ≥15 conversions per 30 days per campaign (Google figure) | Simulation: tCPA controller converges within 20% of target; never above bid cap | Cost cap spends above bid cap; controller reads uncalibrated p̂ | Fixed limit 4 (trick wording: say "not guaranteed", as Meta does) |
| NEW-1-2 Learning state and edit reset | Learning phase, learning limited, "Last Significant Edit" (page titles; UNSURE thresholds) | Smart Bidding minimums (PUBLISHED) | none found in files | No campaign delivery state | `learning`/`active`/`learning_limited`; reset on significant edit; console banner | from first campaigns | State-machine property test | Edit does not reset learning | none |
| NEW-1-3 Served versus billed accounting and overspend limit | Not retrieved (UNSURE 25%) | Served cost may exceed daily/monthly limit, never billed above (PUBLISHED, answer 2375423) | "spend never exceeds budget over any simulated day" | No unbilled overdelivery account; no monthly cap | `overdelivery_unbilled` ledger account; billed ≤ min(daily cap, prepaid) | first paying advertisers | Ledger reconciliation: billed ≤ cap, served − billed = unbilled | Billing charges served cost | Fixed limit 4; Part 6 GST |
| NEW-1-4 Minimum-quality eligibility threshold | Not retrieved | Ad Rank thresholds (PUBLISHED, answer 1722122) | "ad quality score ... enters the auction as total value" (additive only) | No gate independent of bid | Gate on hide/report posterior upper bound | 10k impressions per creative | Property: no bid makes a gated ad win | Gate applied after auction | ASCI |
| NEW-1-5 Wait-window label joiner and negative downsampling | Online joiner, downsampling 0.025 best, recalibration formula (PUBLISHED, He et al.) | Not retrieved | none found | Not in files | Stream joiner with window per head; downsampling with correction | 100k | Replay: delayed click inside vs outside window | Recalibration omitted | DPDP minimisation |
| NEW-1-6 Teacher-student distillation across surfaces and formats | GEM teacher to vertical models (PUBLISHED, 2025-11-10); Lattice (PUBLISHED) | Not retrieved | "Hierarchical fallback" (D06-31) for organic only | Not applied to ad variants | Train pooled model; distil per-format heads | ~1M | Student never worse than parent on held-out | Distillation uses test labels | none |
| NEW-1-7 Position-aware value and per-person ad-load threshold | Not retrieved | "other ads and results on the page" in Ad Rank (PUBLISHED, answer 1722122) | "at most one sponsored item per 6 feed cards" | Fixed ratio only; no `T_load`; deck daily cap has no number | Slot feature in p̂; threshold from long-term holdout; owner sets deck daily cap | 100k | Holdout on retention; property for rolling window | Ratio counted per page | ASCI; dark-pattern: nagging |
| NEW-1-8 Advertiser-facing bid strategy limits and "Why this ad?" for the auction | Ad explanation pages (UNSURE) | Not retrieved | "Why this ad?" required (D07-20) | Auction reasons in explanation | Explanation lists only contextual or consented signals used | 10k | Test: explanation matches features used | Explanation lists a feature not used | Fixed limit 6; DSA Art. 26 (stated in ADR 0023) |

### Table B: Ad products and surfaces (Part 2)

| Echo ID | What Meta does (label, source) | What Google does (label, source) | What Echo's file says now (quote) | Gap | What to build, exactly | Users needed before it pays off | Test that proves it | Deliberate bug (mutation) the test must catch | Law or policy line |
|---|---|---|---|---|---|---|---|---|---|
| A1 Sponsored cards in Friends feed | Ads between organic items; impressions +14%, price per ad +10% Q3 2025; no published ratio (PUBLISHED, Meta Q3 2025 call) | Ads between videos in the Shorts Feed (PUBLISHED, YouTube Help Shorts monetization) | D07-05 "one per feed page at most"; D07-26 "At most one sponsored item per six feed cards" | D07-05 and D07-26 disagree ("per page" vs "per six cards"); no ad-load experiment; no session/daily cap in D07-26 for feed | One slot function `placeAds(feedItems, caps)`: gap >= 6, first ad >= card 7, session cap, daily cap, suppress after hide/report; rule also in `SponsoredSlotPort` | 10k for the rule; 100k for the 3-arm test | Property test (fast-check): for any organic list and caps, no two ads within 6 items, ads <= floor(n/6), first ad index >= 7; replay of logged feeds | Off-by-one: allows gap of 5; or counts ads in the window instead of organic items | ASCI "Sponsored" label; dark-pattern "disguised ads"; ADR 0017 decision 5 |
| A2 Endless, autoplaying feed ads | **[Part 2]** Instagram post-view Reels ads: skippable with 5 s countdown after Reels over 60 s (REPORTED, Social Media Today 2026-06-08); per-person ad-load via IPS/DR in published paper (PUBLISHED, arXiv 2309.11518) **[Part 8 adds]** Instagram Reels autoplay; EU preliminary findings against Meta (Jul 2026, S17) | **[Part 2]** Long-term holdout and ad blindness; mobile ad load cut about 50% (PUBLISHED, Google Research KDD 2015; Unofficial Google Data Science 2015-10) **[Part 8 adds]** YouTube autoplay; Shorts feed (recall) | **[Part 2]** D07-26 only; ADR 0020 not attached; §9 "50 percent ... at least 1 second" (no video rule) **[Part 8 adds]** ADR 0020 forbade endless feed and autoplay; owner removed for adults (prompt). D07-26: "At most one sponsored item per six feed cards" | **[Part 2]** No video viewability rule; no autoplay policy; no long-term holdout test; ADR 0020 removal not recorded in matrix **[Part 8 adds]** Ad load for an endless feed; market-specific autoplay defaults; break control | **[Part 2]** Autoplay muted, plays at 50% in view; video impression = 50% pixels and 2 continuous seconds playing; skip after 5 s; 5% ads-off holdout kept 90 days then 30-day A/A; session and daily caps; new control D07-40 **[Part 8 adds]** Per-market `autoplay_default` and `endless_cap`; break nudge after N minutes; long-term holdout on retention | **[Part 2]** 100k (holdout power); fixed rule from 0 **[Part 8 adds]** 100k (to read retention) | **[Part 2]** Long-term holdout on day-28 and day-90 retention and "worth it?"; replay of video play logs through the counter (property test: no impression billed for under 2 s or under 50%) **[Part 8 adds]** Long-term holdout (retention 28 day) plus config test per market | **[Part 2]** Counter bills at 1 s (the display rule) for video; holdout assignment re-randomised per session instead of per person **[Part 8 adds]** EU config has autoplay_default=on | **[Part 2]** MRC video viewability (Google Ads Help); ASCI; Consumer Protection (dark patterns) **[Part 8 adds]** DSA Art 25, Commission findings (S16, S17), DFA COM(2026) 1100 (S6), CCPA "nagging" |
| A3 Ads in draft deck | Ads between Stories/Reels; Reels post-view format (REPORTED, SMT 2026-06-08) | Gmail inbox ads, not chosen from private mail since 2017 (Echo ADR 0023 claim; UNSURE, not re-verified) | D07-37 "At most one sponsored card per six drafts, none among the first two of a batch or when a batch has fewer than six, a daily cap ... never chosen from the drafts or captures on screen (no reflection)" | No accessibility-path test (VoiceOver custom action posts the ad); MONETIZATION_ENGINE §2 rule 2 still says "Private drafts never carry ads" | Fix §2 rule 2 text; ad card has no post action in accessibility tree; request payload independent of batch | 20k daily users (file §3) and a baseline feed first | Request-equality property test: same person, two different draft batches, identical ad request bytes; a11y tree snapshot test | Request includes `batch.topics`; post action exposed via custom accessibility action | ADR 0023 decisions 2-3; dark pattern "disguised ads"; DPDP notice (counsel item in ADR 0023) |
| A4 Sponsored themes | **[Part 2]** Instagram branded effects (no public number found); AR brand tools **[Part 2 adds]** Snap Sponsored Lenses reported at $300k base for a 3-D lens in 2017, eCPM $8-20 (REPORTED, Digiday 2017-12-08); Sponsored AI Lenses 2025-04-08 (PUBLISHED, Snap newsroom) | **[Part 2]** Not a Google product (no source) **[Part 2 adds]** n/a | **[Part 2]** D07-21 "chosen freely, never preselected; labelled Sponsored; the brand sees only totals" **[Part 2 adds]** n/a | **[Part 2]** No pricing rule, no totals floor (k): files use 25, 50 and 100 **[Part 2 adds]** No current public price | **[Part 2]** Theme picker with "Sponsored" tag; totals with k>=50; share-out image toggles sponsor strip off by default **[Part 2 adds]** Price by direct deal from own data | **[Part 2]** 10k (direct deals) **[Part 2 adds]** n/a | **[Part 2]** Property test: totals query refuses k<50; render test: sponsor tag present on every theme use **[Part 2 adds]** n/a | **[Part 2]** Totals floor set to 5; theme preselected by default **[Part 2 adds]** n/a | **[Part 2]** ASCI; dark pattern "disguised ads"; ADR 0024 k>=50 **[Part 2 adds]** n/a |
| A5 Moment auctions | Event/holiday targeting: not verified (UNSURE) | Contextual targeting and moment buying: not verified (UNSURE) | D07-22 "a person without ads consent gets only contextual ads, and a test proves their ad request carries no personal features"; F17 precision >= 95% | Moment detection and calendar not specified; sensitive-topic filter on moments not specified | `moment_calendar` table, surge detector (k>=50), second-price per (moment, slot), sensitivity filter A05 on moment names | 10k (calendar + direct); 100k self-serve | Property test: request carries zero personal features; calibration check of F17 on held-out moments | Moment auction reads `ad_interest` when the person has consented; "exam stress" moment passes the sensitivity filter | DPDP s.6 consent; shared limit 5; dark pattern none |
| A6 Catalogue and shopping ads | Advantage+ catalog ads: catalog feed, product sets, Pixel/App Events; XML/CSV/TSV feeds, under 5 million products per feed (PUBLISHED, Meta developers FAQ) | Merchant Center + Google Ads linked; product data at least every 30 days; PMax (PUBLISHED, Google Ads Help Shopping requirements) | D07-31 "one carousel card of 4 to 6 products ... prices and stock refreshed; labelled Sponsored" | No feed spec, no freshness SLA, no price-match check | Feed importer (CSV/TSV/XML), product sets, freshness 24 h, price-match crawler | 20k daily users; affiliate feed from 0 | Replay: crawler vs displayed price; ledger-free; property test on carousel size 4-6 | Carousel shows `sale_price` when landing page shows `price`; stale item shown after 24 h | Dark patterns "bait and switch", "drip pricing"; ASCI |
| A7 Collision commerce | No Meta/Google precedent found (UNSURE) | none found | D07-23 "the brand never learns who collided" | No redemption-token design; no k floor on settlement | Per-person one-time codes mapped to random token; settlement totals only; no countdown unless real deadline | 100k | Property test: brand-facing payloads contain no user-linkable id (taint test); forced race: double redeem | Settlement report includes handle; fake urgency timer | DPDP s.4-7 purpose limitation; dark pattern "false urgency" |
| A8 Sponsored Wrapped | Not a Meta product; Spotify "Wrapped for Advertisers" is a report (PUBLISHED, ads.spotify.com 2025) | YouTube Recap sponsorship: no public number | D07-25 "one sponsor; the sponsor sees totals only"; D01-24 "no ads inside unless D07-25 applies" | Sponsor strip travels with share-out; no pricing | "Presented by" strip, removable on share-out by default | First Wrapped season, 100k | Snapshot test: share-out default has no sponsor strip; totals k>=50 | Sponsor strip in share-out image by default | ASCI disguised ads; DPDP |
| A9 Lead ads | **[Part 2]** Instant Forms (More Volume/Higher Intent/Rich Creative), privacy-policy link required, custom disclaimer, prefill (REPORTED, Jon Loomer; PUBLISHED lead ads API doc); platform terms ban "Selling, licensing, or purchasing Platform Data" (PUBLISHED) **[Part 8 adds]** Instant forms: privacy policy link, custom disclaimer, prefill (recall) | **[Part 2]** Lead form assets: privacy policy URL, delivery by webhook/API, bans health, alcohol, gambling, political, sexual categories (PUBLISHED, Google Ads Policy Help) **[Part 8 adds]** Lead form assets with privacy link (recall) | **[Part 2]** MONETIZATION_ENGINE §2 rule 1 "Advertisers never receive a person's id, handle, contact" **[Part 8 adds]** MONETIZATION_ENGINE §2.1: "Advertisers never receive a person's id, handle, contact" (conflict named in prompt) | **[Part 2]** Exception not written; no consent receipt; Meta's exact terms wording unavailable **[Part 8 adds]** Exception wording, pre-tap screen, brand notice | **[Part 2]** Lead form object with itemised fields, review step with equal "Send/Don't send", receipt record, webhook with idempotency key, rewritten §2 rule 1 **[Part 8 adds]** Lead consent object per tap; fields shown; brand terms accepted; sensitive fields refused; revocation endpoint | **[Part 2]** 100k (needs lead advertisers); build at 0 behind a flag **[Part 8 adds]** 20k | **[Part 2]** Forced race: double tap sends one lead; contract test of receipt vs payload hash **[Part 8 adds]** E2E: tap sends only listed fields to one brand; a second brand receives nothing | **[Part 2]** Payload includes a field not shown on the review screen; one tap sends to two advertisers **[Part 8 adds]** Payload includes an unlisted field (email when only phone was listed) | **[Part 2]** DPDP notice content (Rules 2025: itemised data, purposes, goods/services); GDPR Art. 13/6; dark pattern "forced action"/"trick wording" **[Part 8 adds]** DPDP s.5, s.6, Rule 3; GDPR Art 13/14 |
| A10 Local ads | **[Part 2]** Local awareness and store traffic objectives exist (title only); minimum radius UNSURE **[Part 8 adds]** Local awareness (recall) | **[Part 2]** Radius at least 1 km (PUBLISHED, Google Ads Help); Local Ads/LIA pages (titles only) **[Part 8 adds]** Local campaigns (recall) | **[Part 2]** D09-28 refuses location; §5 "coarse region" **[Part 8 adds]** NEW | **[Part 2]** No area unit, no sensitive-place geofence, D09-28 conflicts with B6 **[Part 8 adds]** Radius, exclusions | **[Part 2]** Grid/pincode cell >= 1 km side; sensitive-place list with buffer; separate location consent **[Part 8 adds]** See B6 | **[Part 2]** 100k, local demand **[Part 8 adds]** 20k | **[Part 2]** Property test: no coordinate finer than cell reaches ad code; geofence overlap forces contextual **[Part 8 adds]** As B6 | **[Part 2]** Rounds to 3 decimals instead of snapping; sensitive list not checked when cell edge overlaps **[Part 8 adds]** As B6 | **[Part 2]** DPDP; FTC/WA MHMDA lines (Part 3); shared limit 5 **[Part 8 adds]** As B6 |
| A11 money side: public accounts, creator monetization, branded content, boosted posts | **[Part 2]** Branded content: "Paid Partnership" label required for anything received "whether it be money or otherwise"; gifts need 5,000 followers, countries list excludes India in 2023 page (PUBLISHED, Instagram for Creators) **[Part 5 adds]** REPORTED: Instagram affiliate links with no Meta cut (US); Meta Verified subscription tiers in India (2024-07-19). **[Part 8 adds]** Branded content tool (recall) | **[Part 2]** YPP: 1,000 subs plus 4,000 watch hours or 10M Shorts views; Shorts creators keep 45% of Creator Pool allocation (PUBLISHED, YouTube Help) **[Part 5 adds]** PUBLISHED: YouTube Partner Program 55% long-form, 45% Shorts pool, 70% memberships/Super Chat (YouTube Help, undated). **[Part 8 adds]** YouTube paid promotion label (recall) | **[Part 2]** No file covers it **[Part 5 adds]** SHARED CONTEXT A11: "Research whether to build each." No file row yet. **[Part 8 adds]** NEW | **[Part 2]** Everything **[Part 5 adds]** Decision needed per feature and per size. **[Part 8 adds]** Disclosure tool and checks | **[Part 2]** Paid-partnership toggle and label (stays whole video, min 3 s for 15 s videos), affiliate auto-label, credential gate for health/finance, virtual-influencer flag; boost later; payouts at 1M **[Part 5 adds]** 0 to 10k: none. 10k to 100k: verified badge, public insights (aggregates). 100k to 1M: branded content label + brand accounts (paid verification), affiliate pass-through, boost post through the ads console (reuses F1). 1M+: creator bonus pool. All payouts through the ledger (F2) with KYC. **[Part 8 adds]** Paid partnership toggle, label, ASCI-compliant placement | **[Part 2]** Label: 0; boost: 10k-100k; payouts: 1M **[Part 5 adds]** 100k (badge, boost); 1M (revenue share) (GUESS). **[Part 8 adds]** 50k | **[Part 2]** Rendered-label test per format; duration test for label **[Part 5 adds]** Ledger reconciliation (payouts balance to zero); property test: every sponsored post has label "Paid partnership" before publish; forced race on double payout. **[Part 8 adds]** Test: labelled post shows label in first line and for whole story | **[Part 2]** Label shown 1 s; label hidden behind "more" **[Part 5 adds]** Label added after publish instead of before; payout runs twice on retry; TDS not deducted. | **[Part 2]** ASCI Influencer Guidelines (2025); dark pattern "disguised ads"; SEBI/IRDAI qualification rules **[Part 5 adds]** ASCI influencer code; Income-tax TDS (Flipkart example s.194H; creator payouts: counsel); DPDP; consumer-protection rules. **[Part 8 adds]** ASCI (S5), CCPA 2022, DSA Art 26(2) |
| A12 Share to Echo | **[Part 2]** Instagram/Snap share sheet integrations (no Meta source needed) **[Part 8 adds]** Share extensions (recall) | **[Part 2]** Android Sharing intents (PUBLISHED, Android Developers) **[Part 8 adds]** Share sheet (recall) | **[Part 2]** D05-17 (source list excludes Snapchat) **[Part 8 adds]** D09-26 per-source data-use matrix; D09-27 | **[Part 2]** Snapchat not listed; no ads/affiliate moment rule for a shared item **[Part 8 adds]** Ad/affiliate moments from shared items need purpose check | **[Part 2]** Add `snapchat` link parser; contextual moment from entity; affiliate label **[Part 8 adds]** Purpose tag on shared items | 10k | **[Part 2]** Recorded real share payloads (D05-17 style) replay **[Part 8 adds]** Purpose-check test per source | **[Part 2]** Parser fetches URL without SSRF guard **[Part 8 adds]** Spotify item reaches ad ranker | **[Part 2]** Per-source data-use matrix D09-26; copyright **[Part 8 adds]** Partner API terms (Spotify) |
| NEW-2-1 Click-to-message | Click-to-WhatsApp, +60% revenue YoY Q3 2025 (PUBLISHED, Meta Q3 2025 call); link `api.whatsapp.com/send` (PUBLISHED) | Call/lead formats only (no source) | Nothing | Whole feature | "Message this brand" deep link with one-time notice; CPC | 100k | E2E test: notice shown before first open per brand | Notice skipped on second brand | DPDP notice; dark pattern "forced action" |
| NEW-2-2 Ad creative tools | Gen AI video, music; 20% QoQ growth in video-feature advertisers (PUBLISHED, Meta Q3 2025 call) | PMax asset generation from URL (PUBLISHED, Google Ads Help) | Nothing | Whole feature | URL/menu import to Sponsored template; price from source | 20k | Golden tests of templates; price-match | Price from stale cache | ASCI; Drugs and Magic Remedies Act claim filter |
| NEW-2-3 Partnership (branded content) ads | Partnership ads with account/post-level permissioning (PUBLISHED, Meta developers) | YouTube "Includes paid promotion" is an ASCI-listed tag (PUBLISHED, ASCI) | Nothing | Whole feature | Creator per-post permission before brand can run | 100k-1M | Permission test: ad cannot run without permission | Permission read from account instead of post | ASCI; Instagram branded content rules |
| NEW-2-4 Per-person ad load | Not published; Meta's "optimizing the level of ads within organic engagement" (PUBLISHED, Q3 2025 call) | Long-term ad load policy (PUBLISHED, Google Research 2015) | Not in files | Whole feature | IPS/DR learned load with ceiling 1:6 | 1M | Off-policy replay and long-term holdout | Load can exceed ceiling | Dark pattern "nagging" |
| NEW-2-5 Video viewability counter | MRC-style (PUBLISHED, Google restatement) | Active View 50%/2 s (PUBLISHED, Google Ads Help) | §9 display rule only | No video rule | Counter and test | 10k | Replay of play logs | 1 s counted for video | MRC |
| NEW-2-6 Sensitive-place geofence | Not retrieved | Not retrieved (Google page says nothing) | Not in files | Whole feature | Geofence list + buffer | 100k | Property test | Buffer 0 | FTC/WA (Part 3) |
| NEW-2-7 Moment calendar | Not retrieved | Not retrieved | F17 only | Calendar table | `moment_calendar` | 10k | Precision >= 95% held-out | Wrong time zone (UTC vs IST) | none |

### Table C: Audiences, consent, data and market law (Parts 3 and 8)

| Echo ID | What Meta does (label, source) | What Google does (label, source) | What Echo's file says now (quote) | Gap | What to build, exactly | Users needed before it pays off | Test that proves it | Deliberate bug (mutation) the test must catch | Law or policy line |
|---|---|---|---|---|---|---|---|---|---|
| B1 Contextual (T0 moment-only, T1 card-entity) | Context and detailed targeting; no sensitive options since Mar 2022 (P, dev blog 2021-12-08) | Non-personalized ads from context, coarse location, time (U, recalled); Google restricts sensitive audiences (P, adspolicy 143465) | "Moment (no profile) ... Contextual, no consent needed" (MONETIZATION_ENGINE §5); "a test proves their ad request carries no personal features" (D07-22); ADR 0023 "No reflection" | T0 vs T1 not separated; DPDP basis for T1 unsettled; §8 step 9 vs ADR 0023 inconsistent | Two tiers in the ad request builder: `ctx_moment` (calendar, time, truncated-IP region, device class) and `ctx_entity` (entity on screen); `ctx_entity` behind its own toggle; no-consent users get T0 plus, only where counsel agrees, T1; never from the draft deck | 0 (direct deals); contextual pays from ~10k (engines 1-2 "from the first users") | Property test (fast-check): ad request for a no-consent user contains only whitelisted keys; replay of logged requests asserts no person id | Request builder adds `user_id` or interest bucket when the flag is "on" regardless of consent; or T1 reads the draft batch on screen | DPDP s.6(1), s.7(a); GDPR Art. 6, ePrivacy 5(3) (U); ADR 0023 d3 |
| B2 Interest model | Detailed targeting built on activity; sensitive removed 19 Jan/17 Mar 2022 (P) | Interest segments; sensitive categories not allowed for curated audiences (P) | "Per-person interest vector built only from ad-eligible events (D05-06)... withdrawn consent empties it" (D07-28); "no sensitive inference from food orders" (D05-18) | No pattern-level or embedding-level sensitive test; no coarse-bucket rule; no source mask | Feature catalogue flag `ads_eligible`; coarse buckets only; deny-lists by merchant/category; religion-tagged cuisine dropped; embedding probe against sensitive anchor set in CI; per-source mask | 10k impressions and 100 clicks per objective (MONETIZATION_ENGINE §7.1) | Held-out probe: a synthetic user with 30/30 halal-tagged orders yields an interest vector with zero distance shift on any religion anchor; replay of events with consent withdrawn leaves `ad_interest` empty | Filter applied at write but not at read (cached vector keeps old dims); or `halal` tag allowed because it is "just a cuisine tag" | DPDP s.6; GDPR Art. 9; DSA 26(3), EDPB para 77; Google/Meta category lists |
| B3 Retargeting + frequency | Custom audiences from engagement; sensitive categories barred (P/U) | Remarketing; no negative remarketing for positive personalisation; no sensitive; no overly narrow (P) | "At most 3 a day and 7 a week; purge on consent withdrawal" (D07-11, titled "...and retargeting") | Retargeting rules (events, window, size, sensitive advertisers) undefined; day boundary not stated | Retargeting eligible-event whitelist (ad impressions, clicks, advertiser-moment engagements); 30-day window (G); k >= 100; sensitive advertiser refusal; counters per person (not device), IST day | 100k (engine 7 "from about 100,000") | Forced race on counters; property test: cap holds across 2 devices and across IST midnight | Frequency cap counts per device, not per person; day reset at UTC midnight | DPDP s.6(4)/(6); Google remarketing policy (P); ATT not needed first-party (Apple P) |
| B4 Look-alikes | Seed >= 100 from one country; special ad audiences sunset Aug-Oct 2022 (P) | Similar audiences retired, optimized targeting (U); no lookalike for sensitive (P) | "Cohorts of at least 100, enforced in SQL" (D07-12); MODEL_CATALOGUE F13 "k >= 50"; ADR 0024 "k >= 50" | Floors disagree (25/50/100) | One constant per purpose; seed and served cohort >= 100 for look-alike, >= 100 advertiser reports; seeds need ads consent; sensitive seeds refused | 1M (seeds of 100 consented users per advertiser needs ~300 users engaged at 35% consent, G) | Boundary property test at 99/100/101 in SQL, API, UI; calibration on held-out seeds | Off-by-one (`> 100` instead of `>= 100`); cohort counted before consent filter | DPDP s.6; Meta lookalike docs (P); Google restricted targeting (P) |
| B5 Customer lists (NEW) | **[Part 3]** SHA-256 only, normalised, advertiser owns consent; unused audiences flagged after 2 years; EXTERN_ID 90 days (P) **[Part 8 adds]** Custom Audiences, hashing, advertiser attests consent (recall) | **[Part 3]** Min 100 records; 540-day membership; consent where required; no sensitive; spend/history gate for targeting (P) **[Part 8 adds]** Customer Match (recall) | **[Part 3]** None (only "choose moments or audiences", §11) **[Part 8 adds]** Prompt lists as NEW | **[Part 3]** Whole feature unspecified **[Part 8 adds]** Processor contract, match floor | **[Part 3]** Console upload: normalise, reject plaintext, advertiser consent attestation; Echo-side keyed re-hash (HMAC); match only ads-consented users; return count >= 100 only; delete uploaded hashes in 24 h (G); never row-level result **[Part 8 adds]** Clean-room match, min match size, no match results returned | 100k to 1M (G) | **[Part 3]** Replay of a known list: match result equals oracle; no per-row output; small list returns refusal **[Part 8 adds]** Property: match size below floor returns nothing | **[Part 3]** Match flags returned per row; unconsented users matched; lowercase step skipped so Meta-style hashes never match **[Part 8 adds]** Floor check uses list size instead of match size | **[Part 3]** DPDP s.6, s.8 (U); Meta CA terms (P); Google Customer Match policy (P) **[Part 8 adds]** DPDP processor duties; GDPR Art 28 |
| B6 Location (NEW) | **[Part 3]** Location ads, precise/regional options; radius minimum (U) **[Part 8 adds]** Location sharing off by default; precise vs approximate (recall) | **[Part 3]** Precise location requires consent (P); sensitive places (U) **[Part 8 adds]** Same (recall) | **[Part 3]** "refuses ... location" (D09-28, now to be amended); "exact location" never to advertisers (§2 rule 1) **[Part 8 adds]** D09-28 refuses reading other apps' location; B6 not in files | **[Part 3]** D09-28 contradicts owner decision; no sensitive-places list, no cell size, no retention **[Part 8 adds]** No consent, radius floor, sensitive-place list, retention in any file | **[Part 3]** Amend D09-28; on-device coarsening to >= 2 km cell (G) with k >= 100; sensitive-place drop before storage (2,000 ft + margin); retention: exact 24 h, cell 30 d (G); no per-person disclosure **[Part 8 adds]** Area cell min radius 2 km; sensitive-place geofence list; raw precise location retention days (set by counsel); never exported | **[Part 3]** 100k (local ads need density) **[Part 8 adds]** 20k daily users | **[Part 3]** Geofence property test in metres and feet; replay of pings near a clinic fixture yields zero rows stored **[Part 8 adds]** Property: any ad geo cell radius >= 2 km; replay of requests near a hospital returns no local ad | **[Part 3]** Radius compared in feet vs metres; pings dropped after storing; retention job off by one day **[Part 8 adds]** Radius clamp removed so 300 m cells are served | **[Part 3]** DPDP s.6; FTC InMarket/X-Mode/Kochava (P); WA MHMDA s.10, 3(14) (P); Oregon HB 2008 (R); Maryland MODPA (R) **[Part 8 adds]** Oregon HB 2008 1,750 ft (S10); WA MHMDA (recall); EU ePrivacy; Korea LBS (recall) |
| B7 Privacy Sandbox | n/a | Retired 17 Oct 2025 (P) | "Dropped by the product owner (ADR 0006): Google is retiring both; never built" (D07-15) | Status label "EXTERNAL_BLOCKED" stale | Mark DROPPED with evidence; keep on-device bucket pattern | never | None needed; a CI check that no code imports Topics/PAAPI | n/a | Google Privacy Sandbox post 2025-10-17 (P) |
| B8 Consent screen | EU: less personalised ads option from Jan 2026, criticised by BEUC for hidden/pre-selected options (R) | EU user consent policy (U) | "Three equal choices, same size, none preselected" (D09-01); "refusing is as easy as accepting" (D09-24) | No ads-specific screen spec, timing, benefit text, notice version (D09-05 PARTIAL) | Ads consent screen after first feed session; equal buttons; benefit copy; Eighth Schedule languages; notice version + text hash in consent ledger; one-tap withdrawal | any; measure from 10k | Playwright e2e: same tap count to give and withdraw; visual-diff on button size; ledger replay | Yes button larger; withdrawal needs two screens; consent saved without notice version | DPDP s.6(1),(3),(4),(10); GDPR Art. 7; EDPB 08/2024 |
| B9 Paid panel (NEW) | **[Part 3]** Facebook Research paid-teen app (2019, R) **[Part 8 adds]** No Big Three panel at Meta (Meta Pay-Study app, 2019, recall, UNSURE) | **[Part 3]** Opinion Rewards survey panel (U) **[Part 8 adds]** Google Opinion Rewards survey rewards (recall) | **[Part 3]** "explicit brand-by-brand opt-in to a paid data panel" (prompt limit 2); "never sells or hands over data about a person" (ADR 0017) **[Part 8 adds]** Prompt lists B9 as NEW; no file text | **[Part 3]** No spec, no counsel check, conflict with §2 rule 1 **[Part 8 adds]** Everything | **[Part 3]** Design A: survey-only panel; Design B later: per-brand, per-field, 12-month expiry, revoke, contract bans resale **[Part 8 adds]** Brand-by-brand opt-in, ledger, per-brand revocation, no resale | **[Part 3]** 1M (G) **[Part 8 adds]** 100k | **[Part 3]** Ledger reconciliation of consents vs shares; replay proves no field outside the whitelist leaves **[Part 8 adds]** Ledger reconciliation: each export row has a live consent | **[Part 3]** Expired consent still shipped; field whitelist ignored for a "reward" brand **[Part 8 adds]** Export continues after revocation | **[Part 3]** DPDP s.6; WA MHMDA s.9; Oregon/Maryland (R); EDPB "tradeable commodity" **[Part 8 adds]** DPDP s.6 "free" consent; CA incentive notice (recall) |
| B10 Ads and partner consent | LDU / consent flags (P) | `user_id` '0' for unconsented (P) | "Ads off by default; `Sec-GPC: 1` forces partner sharing off" (D07-03) VERIFIED_100 | Consent-manager route not built (D09-22) | Keep; add Consent Manager webhook acting as in-app change | 1M | Existing e2e plus webhook replay | Webhook withdrawal ignored | DPDP s.6(7)-(9), Rule 4 (R) |
| B11 Protected data never used for ads | Removed sensitive options (P) | Sensitive categories barred (P) | "Sensitive and extension events are never ad-eligible" (D07-04) VERIFIED_100 | Derived-inference and registry coverage | One `ad_never_signals` registry read by every ads path | 0 | Generated test: every ads code path checks registry | New code path (CAPI joiner) forgets the registry | GDPR Art. 9; DSA 26(3); Google/Meta lists |
| D13 localisation / transfers | Data transfer decisions (EU fines recall) | Same | D13-12 India log; hosting Bangalore | EU/UK/KR transfer tools; SA draft localisation (S14); ID tiers (S12) | Transfer register; block markets lacking tool | before opening each market | Config check | Market enabled without tool | DPDP s.16, Rule 15; GDPR Ch V |
| NEW-3-1 Sensitive-places list | n/a | n/a | None | No list | Maintain list, quarterly refresh | 100k | Fixture with clinic/temple pings | List not applied to cell computation | FTC X-Mode (P); WA s.10 (P) |
| NEW-3-2 Housing/employment/credit ad policy | Special Ad Category, SAA sunset 2022 (P) | Access-to-opportunities demographic bans (P) | Fixed limit 5 (finances) | Housing, jobs not covered | No personal targeting, no look-alike for these categories | 1M | Console rejects with test | Category label bypass | Platform policy parity (I) |
| NEW-3-3 Source terms registry | n/a | n/a | D09-26 | Only Spotify and Apple Music rows | Row per source with clause quote and URL hash | 0 | Purpose check refuses forbidden use | New source added without row | Spotify III.13/14 (P) |
| NEW-3-4 Re-prompt policy | EU choice re-asked on schedule (R) | n/a | None | No reprompt rule | Ask once; re-ask only on notice change; EU analogue Apple one-year rule | 10k | Property test on ask count | Re-prompt every launch | Apple ATT (P); India nagging (prompt) |
| NEW-3-5 Customer-list/audience retention | 2-year unused flag (P) | 540-day cap (P) | §6 "audiences refreshed daily" | No hard TTL | 540-day cap and daily purge | 100k | Time-travel test | TTL off by one | Google policy (P) |
| NEW-3-6 Clean-room templates and thresholds | MPC Private Lift (P) | ADH 20/50/10 (P) | §9 "k >= 100" | No templates | Fixed query templates, k >= 100, noise | 1M | Differencing-attack test | Threshold checked before filtering | Google ADH rules (P) |
| NEW-3-7 Ad-side historical features | History features dominate (P, 2014) | n/a | §5 feature families | Ad-level non-personal features not tagged | Tag them consent-free | 10k | Feature catalogue lint | Personal field leaks into ad-side table | Meta 2014 (P) |
| NEW-3-8 Under-18 ads block | Min age rules (U) | "Users under the age of 18 are not eligible for personalized advertising" (P) | D09-11 NOT_STARTED | Age check not wired to ads | Ads refused until adult verified | 0 | Replay with minor flag | Store signal overrides internal minor | DPDP s.9(3); DSA 28(2) |
| NEW-8-1 per-market age floor | n/a | n/a | "minimum age is 18, or a country's higher adult age" (prompt) | No table | `min_age` per country incl. KR 19 | 0 | Table test | KR=18 | Korea Civil Act 19; UAE/SG UNSURE |
| NEW-8-2 DPDP commencement guard | n/a | n/a | D09-18 counsel review blocked | Commencement unknown | Config `dpdp_phase` read from date; builds to stricter | 0 | Test: Rule 3 notice present | Notice optional before commencement | S1, S2 |
| NEW-8-3 EU DSA label payload | Ad repository (VLOP only) | Transparency centre | D07-20 "Why this ad?" | Payer and parameters not stored | Add payer and parameters fields | 100k | Schema test | Missing payer | DSA Art 26 |
| NEW-8-4 transfer register | n/a | n/a | none | none | Per-country transfer tool field | 0 | Config test | blank allowed | Chapter V; PIPA; DPDP |
| NEW-8-5 local representative | n/a | n/a | none | none | `rep_required` + `rep_registered` | 0 | CI check | rep ignored | GDPR 27; ECA Digital (S7); Korea (recall) |
| NEW-8-6 influencer/ad disclosure checker | Branded content rules | YouTube disclosure | "Always labelled Sponsored (ASCI)" | Not per market | Disclosure rule set per market | 50k | Replay of labelled posts | Label placement unchecked | S5; KFTC; JP stealth marketing |
| NEW-8-7 grievance and regulator clocks | n/a | n/a | D09-12; D09-19 | Per market timers | Timer config per market | 0 | Clock test | 24h vs 72h swapped | IT Rules; DPDP; Saudi draft 72h (S14) |
| B2/B8 consent | EU: "less personalised ads" choice from Jan 2026 (PUBLISHED, S8); India: WhatsApp data-for-ads consent per NCLAT (REPORTED, S3, S21) | Personalised ads off for under 18 and for sensitive categories (recall, UNSURE) | "Personalization needs consent, and refusing is as easy as accepting" (ADR 0003); D09-01 symmetric consent VERIFIED_100 | Per-market wording, language and notice version missing; D09-05 ledger lacks notice version (PARTIAL) | Consent record = {purpose, notice_version, language, market, timestamp}; renders per market from `market_config`; withdrawal one tap | 0 (needed at launch) | Replay of consent flows per market; property: no ad personal feature reaches ranker when consent=false | Consent gate reads market default instead of the person's record | DPDP s.6, Rule 3; GDPR Art 7; UK PECR reg 6 |
| D09-11 age assurance | Age checks via Yoti and teen accounts (recall) | Age estimation (recall) | "Database refuses anyone under 18"; "age is self-declared" | Brazil bans self-declaration (S7); Australia under-16 (S20) | Pluggable assurance per market; store age signal first | 0 | Table test: BR requires verified level | BR config accepts declaration | ECA Digital (S7); eSafety (S20) |
| D09-25 market gate | n/a | n/a | "a check fails if a market is enabled without its row marked ready" | Not built | `market_config.yaml` + CI check | 0 | CI fail test | A market flipped to READY with an open duty | Whole of Part 8 |

### Table D: Measurement and experiments (Parts 1, 3 and 4)

| Echo ID | What Meta does (label, source) | What Google does (label, source) | What Echo's file says now (quote) | Gap | What to build, exactly | Users needed before it pays off | Test that proves it | Deliberate bug (mutation) the test must catch | Law or policy line |
|---|---|---|---|---|---|---|---|---|---|
| C12 Ad model measures (D07-39) | **[Part 1]** NE and calibration ratio (PUBLISHED, He et al. 2014) **[Part 4 adds]** PUBLISHED: normalised entropy = average log loss per impression / log loss of always predicting background CTR; calibration = mean predicted / empirical CTR; NE preferred over AUC ([He et al. 2014 mirror](https://scispace.com/pdf/practical-lessons-from-predicting-clicks-on-ads-at-facebook-3v0cxs9foz.pdf)). Thresholds: "no public number". | **[Part 1]** Not retrieved **[Part 4 adds]** PUBLISHED: AucLoss, LogLoss, SquaredError as relative change vs baseline; isotonic or power-function calibration; progressive validation sliced by country/topic/layout ([McMahan et al.](https://static.googleusercontent.com/media/research.google.com/en//pubs/archive/41159.pdf)). Thresholds: "no public number". | **[Part 1]** "normalized entropy, calibration error at most 2% after calibrators, and online lift, never accuracy" **[Part 4 adds]** D07-39: "Ad models serve only on normalized entropy, calibration error at most 2% after calibrators, and online lift, never accuracy; gates tested". D07-07: "ECE under 0.015". F03: "calibration within 5%". Wake: "10,000 impressions and 100 clicks". | **[Part 1]** NE baseline per segment; calibration conflicts (see C4); minimum sample size **[Part 4 adds]** Three conflicting calibration numbers; 100 clicks cannot verify 2% (SE about 10%; 2% needs about 2,500 clicks per slice); no paired-CI rule on NE; ECE binning undefined. | **[Part 1]** NE computed against the segment's own background CTR; gates with confidence intervals; per-segment minimum clicks before gating **[Part 4 adds]** One gate: NE improvement with paired-bootstrap 95% CI excluding 0; calibration ratio within 1 +/- 0.02 per slice with >=2,500 held-out positives else inherit parent calibrator and mark "uncalibrated"; hourly calibration monitor with auto-rollback; AUC only for ranking-only tasks. | **[Part 1]** per C4 **[Part 4 adds]** Gate code at 0; first serving-grade calibration per slice at about 2,500 clicks per slice (about 250k impressions at 1% CTR, i.e. roughly 100k+ active users for one slice); 24 calibrators only at 1M+. | **[Part 1]** Gate test on held-out data with a model deliberately worse than constant predictor **[Part 4 adds]** Calibration check on held-out data with planted miscalibration (scale predictions by 1.05): gate must fail; reliability by decile; replay of a day's logs reproduces metrics exactly; slice with 100 positives must not pass. | **[Part 1]** NE normalised by the global CTR instead of the segment CTR; accuracy used as gate **[Part 4 adds]** Calibrator fitted on training rows; ECE with 1 bin; NE denominator uses the candidate's own CTR instead of background CTR; gate compares to previous run instead of the serving model; slice minimum ignored. | **[Part 1]** none **[Part 4 adds]** Fixed limit 3, 5: eval data only from consented, non-sensitive, adult users; ADR 0024 decision 7 deletion reaches evaluation sets within 30 days. |
| C18 Uplift for notifications (D06-15) | **[Part 1]** Not retrieved (Part 4) **[Part 4 adds]** PUBLISHED: Instagram uplift model, 50% random send/drop experiment, "reduced the sending volume substantially ... no decline in user engagement" (2022-10-31, [engineering.fb.com](https://engineering.fb.com/2022/10/31/ml-applications/instagram-notification-management-machine-learning/)); 2025 diversity penalties, volume down and CTR up, no numbers ([engineering.fb.com 2025-09-02](https://engineering.fb.com/2025/09/02/ml-applications/a-new-ranking-framework-for-better-notification-quality-on-instagram/)). | **[Part 1]** Not retrieved **[Part 4 adds]** No public source found: "no public number". | D06-15: "X-learner suppresses nudges with negative lift". D02: "Notification uplift ... uplift (two-model or causal forest) ... 5,000 people with 30 days". D04: "Churn risk (only to ease off, never to nag)". | **[Part 1]** Link from notifications to ad views in the ads model (sessions) **[Part 4 adds]** No standing randomised cell, no Qini/uplift gate, no volume ceiling, no spam guardrail metrics (OS permission revoke, mute rate). | **[Part 1]** Treat notifications as outside the ads loop; no ad-driven notification targeting **[Part 4 adds]** Per-type 5-10% random no-send cell with propensity logged; X-learner; Qini-curve gate on randomised held-out rows; daily cap; quiet hours in IST; stop if notification-disable rate rises; diversity penalty layer later. | **[Part 1]** 5,000 people with 30 days (§7.1) **[Part 4 adds]** Data logging from day 1; two-model uplift about 5,000 people with 30 days (Echo's threshold; effects only large); X-learner about 50k; causal forest about 100k+ (GUESS). | **[Part 1]** Check: no ad feature reaches the uplift model **[Part 4 adds]** Simulation with planted negative-uplift segment: suppression removes it and total opens fall less than total sends; randomised held-out Qini AUC > 0 with CI; cap property test: no person gets more than N notifications per IST day. | **[Part 1]** Ad revenue added to the uplift reward **[Part 4 adds]** Uplift trained on non-randomised sends (selection bias); cap counted in UTC day; negative-uplift users still sent when model score is NaN; holdout cell drawn after send decision. | **[Part 1]** Dark-pattern: nagging **[Part 4 adds]** Dark patterns (nagging, false urgency); Apple/Google notification permission rules; DPDP consent; fixed limit 4. |
| D1 Conversions API and pixel (D07-16) | **[Part 3]** SHA-256 hashing, IP/UA not hashed, dedupe by event_id (P) **[Part 4 adds]** PUBLISHED: Lift studies take conversions from "CAPI-based Facebook pixels or App Events" ([Meta Marketing API](https://developers.facebook.com/docs/marketing-api/guides/lift-studies)); default attribution 7-day click / 1-day view (REPORTED, [Loomer](https://www.jonloomer.com/meta-ads-attribution-setting-a-complete-guide/)); `7d_view`/`28d_view` removed from Insights API 2026-01-12 (PUBLISHED, [Meta dev blog](https://developers.facebook.com/blog/post/2025/10/16/ads-insights-api-metric-availability-updates/)). CAPI event-id dedupe details: UNSURE, not fetched. | **[Part 3]** Enhanced conversions: SHA-256, matched, used only for the advertiser (P); ADH thresholds 20/50/10 (P) **[Part 4 adds]** PUBLISHED: DDA default, counts conversions from website, store visit, GA ([Google Ads Help](https://support.google.com/google-ads/answer/6394265)). Enhanced conversions: not fetched (Part 3). | **[Part 3]** "Signed, idempotent, deduplicated by conversion id" (D07-16) **[Part 4 adds]** D07-16: "Signed, idempotent, deduplicated by conversion id". §9: "Conversions arrive through a signed, idempotent Conversions API endpoint deduplicated by conversion id (D07-16)." | **[Part 3]** No hash spec, consent gate, aggregate-only fallback **[Part 4 adds]** No attribution-window spec, no click-vs-view rule, no late-arrival rule, no definition of which impressions can be credited. | **[Part 3]** Meta-compatible spec; join to person only with ads+partner consent and no GPC; else aggregate k >= 100 **[Part 4 adds]** `attribution.ts` pure module: window config (click 7d, view 1d, view only for impressions passing the 50%/1s rule), IST day boundaries, click-beats-view, one conversion credits one ad, late arrivals up to 7 days restate reports (flagged "still arriving"), HMAC-signed requests with replay window, idempotency key = (advertiser, conversion_id). | **[Part 3]** 100k **[Part 4 adds]** CAPI endpoint at launch of ads; windows matter from the first paid conversion (about 10k users with a handful of advertisers). | **[Part 3]** Replay logs; idempotency race test; consent-matrix property test **[Part 4 adds]** Property test: for any random log of impressions, clicks, conversions, credited set is deterministic, each conversion credited at most once, click wins over view, nothing credited outside its window; replay of logged requests gives byte-identical ledger; forced race with two identical conversion_ids gives one row. | **[Part 3]** Unconsented conversion trains `ad_interest` **[Part 4 adds]** Window off by one day at IST midnight (UTC day used); view credited when a click exists; dedupe key omits advertiser (cross-advertiser collision); conversion credited twice on retry. | **[Part 3]** DPDP s.6; Meta CAPI docs (P); Google ADH (P) **[Part 4 adds]** DPDP Act s.6 consent and s.8 retention for event data (not re-verified this run); Sec-GPC and partner consent limit (ADR 0003 "Partner ... Off; `Sec-GPC: 1` turns it off"); Apple ATT for cross-app tracking; no fingerprinting. |
| D2 Incrementality (D07-13) | PUBLISHED: Conversion Lift: test group sees ads, control does not; `control_percentage` holdout; breakdowns shown at >=100 combined conversions ([Meta Marketing API](https://developers.facebook.com/docs/marketing-api/guides/lift-studies)); GeoLift open source with ASC and power analysis ([GeoLift walkthrough](https://rdrr.io/github/facebookincubator/GeoLift/f/vignettes/GeoLift_Walkthrough.md)). | PUBLISHED: user-based Conversion Lift needs $5,000, 1,000 conversions/month, 1-50% holdback; Bayesian credible intervals from 2025, min 150 treated + 65 control conversions ([Google Ads Help](https://support.google.com/google-ads/answer/12005564), [Bayesian](https://support.google.com/google-ads/answer/16627074)); geo experiments ([research.google](https://research.google/pubs/measuring-ad-effectiveness-using-geo-experiments/)); ghost ads at "more than 100 million predicted ghost ads each day" ([Johnson et al.](https://conference.nber.org/conf_papers/f84173.pdf)). | D07-13: "10 percent ghost-ad holdout; iROAS with 95 percent interval". F14: "confidence interval width ... geo or user holdouts". | No minimum-size gate (a 10% holdout needs about 1.1M reached users per campaign for a 20% lift on a 0.2% conversion rate); no Bayesian pooling; no geo/PSA fallback; interval is frequentist only. | `ghost_impressions` logging at auction time (every eligible user in the 10% cell gets the next ad; record the ad that would have shown); iROAS estimator with CI; Bayesian pooled prior per objective; a gate "show advertiser lift only if >=1,000 conversions and >=150 treated + 65 control" (copied from Google; GUESS for Echo); geo (city) test option at 1M+. | Log from first ad (0-10k); internal pooled lift from about 100k; advertiser-facing lift about 1M; geo tests about 10M. | Simulation with known injected lift: recovered lift within 95% CI in >=95% of 1,000 replications; a replay of logged auctions reproduces the ghost choice; ledger reconciliation proves control users never billed; power calc property test: MDE matches closed-form formula. | Control users billed; ghost assigned after seeing the user's click (post-treatment selection); holdout picked by user id mod 10 without salt (correlated with other experiments); iROAS divides by total instead of incremental conversions; CI computed with treated n instead of control n. | Consumer Protection (Dark Patterns) 2023: no deceptive reporting; DPDP consent for ads data; Echo fixed limit 3 (personalised ads off until yes): holdout draws only from users with the same eligibility as treated. |
| D3 Off-policy evaluation (D06-11) | UNSURE: Meta Horizon/ReAgent counterfactual evaluation not fetched. PUBLISHED proxy: Instagram notifications trained from a 50% random send/drop log ([engineering.fb.com](https://engineering.fb.com/2022/10/31/ml-applications/instagram-notification-management-machine-learning/)). | PUBLISHED: progressive validation on logged predictions, sliced by country/topic/layout ([McMahan et al.](https://static.googleusercontent.com/media/research.google.com/en//pubs/archive/41159.pdf)); YouTube top-K off-policy correction: UNSURE, not fetched. | D06-11: "Position-bias model and clipped doubly robust estimator, validated on simulated logs". | Ad logs have no propensity; auction is deterministic so IPS is undefined; no replay-validity rule; no weight clip value; no effective-sample-size report. | Add columns `propensity`, `policy_version`, `position`, `candidate_set_hash` to `ad_impressions`; a 1% randomised softmax slice over top-K; estimators IPS, SNIPS, DR with weight clip at 10 (GUESS), ESS report; use as a pre-A/B filter only. | Log propensities from first impression (0 users); OPE useful from about 100k users (1% slice at 1% CTR needs about 1M ad impressions to get 100 clicks). | Property tests: IPS unbiased on simulated logs; DR consistent if either model is correct; clip lowers variance; replay of a uniformly random log equals the true value within CI; a stored propensity of 0 is rejected by a CHECK constraint. | Propensity logged after the exploration draw instead of before; clip applied to the numerator only; position bias ignored (carousel slot 1 vs 6); evaluating on training-period logs (leak). | Fixed limit 7 (ads never change organic ranking): OPE must run only inside `ads`, never import feed code. |
| D4 Experiment assignment, variance reduction, sequential tests (D06-13, D06-14) | PUBLISHED (named in Echo register, not re-fetched): overlapping experiment infrastructure and Ax adaptive experiments (UNSURE details). Retention/guardrail gating: Meta ad-load policy "no public number". | PUBLISHED: Hohnhold et al. long-term holdout; ads quality drives long-term response ([research.google](https://research.google/pubs/pub43887/)); three-month studies ([Google DS blog](https://www.unofficialgoogledatascience.com/2015/10/experiment-design-and-modeling-for-long.html)). Industry CUPED: PUBLISHED ([Deng et al.](https://exp-platform.com/cuped/), Bing). | D06-13: "Salted hash layers; SRM chi-squared halt at p < 0.001". D06-14: "CUPED and always-valid mSPRT keep false positives at or under 5 percent under peeking, by simulation". D01-34: "A/B test against D1, D7 and D30 retention with the 'worth it?' guardrail and a stop rule". | No minimum-sample table, no ad-metric (ratio, heavy tail) handling, no long-term holdout for ad load (A2), no A/A schedule, no budget-split design for auction tests. | `experiments` module: salted hash layers, SRM check, CUPED with 14-day pre-period, mSPRT with mixing variance from prior effect, user-level aggregation for ratio metrics (delta method), winsorised revenue, minimum run 14 days, permanent 1-5% ad-load holdout (A2) once 1M users, guardrail registry (Q6). | Core code at 0. Retention tests from about 10k (only 3 pp effects); ad A/B from about 100k; long-term ad-load holdout about 1M (5% = 50k per arm gives about 0.8 pp MDE on D7 retention, INFERRED). | Simulation of 10,000 A/A tests with daily peeking: false positive <= 5% (mSPRT) and >5% for naive t-test (proves the bug is detectable); SRM test with planted 49/51 split halts; CUPED variance ratio <= 1 on any random covariate. | Assignment hash unsalted so two experiments correlate; SRM threshold p<0.05; CUPED theta fitted on post-period data (bias); peeking with fixed-sample p-values; mSPRT per-impression instead of per-user (inflated n). | DPDP: experiments on personalisation only for consenting users; fixed limit 3; ADR 0020 "worth it?" stop rule. |
| D5 Network-effect experiments (D06-21) | PUBLISHED (named in register): graph cluster randomisation (M7 in `BIG_THREE_PARITY.md`); Meta's own ego-cluster paper not fetched. | PUBLISHED (LinkedIn, not Google): ego-clusters need about 10 million individuals for roughly 150-200k egos; naive clustering biased ([arXiv 1903.08755](https://arxiv.org/pdf/1903.08755)). | D06-21: "Social features are tested with graph cluster randomization; a simulated spillover test shows person-level assignment is biased and cluster assignment is not". | No cluster construction rule, no size floor, no handling of Duo/Trio and collisions; the LinkedIn scale ceiling is not recognised. | Build clusters on an interaction-weighted graph (feed impressions + collisions, not raw friendships, as the paper recommends); assign by connected component or Duo/Trio group below 1M; ego-cluster only above about 10M; report loss rate and degree-bias diagnostics. | Component/group randomisation from about 100k; ego-clusters about 10M (GUESS: infeasible earlier). | Simulated spillover test: person-level estimate biased by >=X% with planted interference, cluster estimate within CI; cluster balance test: mean degree difference between arms < 10% (the paper saw about 10% under-sampling of high-degree egos). | Clusters built from raw friendships (giant component); randomising friends to different arms but analysing as independent; dropping low-degree users silently. | Close-friends privacy: assignments never reveal graph structure to other users; fixed limit 2 (no data handed over). |
| NEW-4-1 Attribution policy and report columns | PUBLISHED: 7-day click / 1-day view default (REPORTED via Loomer); API windows after 2026-01-12 ([Meta dev blog](https://developers.facebook.com/blog/post/2025/10/16/ads-insights-api-metric-availability-updates/)). | PUBLISHED: DDA default with 200 conversions / 2,000 interactions recommendation ([Google Ads Help](https://support.google.com/google-ads/answer/6394265)). | No line (grep of all 7 files: no attribution window). | Entire spec. | Window config, report columns (click 7d, view 1d, separate), "still arriving" flag, bill on click-through unless advertiser opts in. | About 10k users (first advertisers). | Property test of window edges at IST midnight; replay of logged requests. | Window counted in UTC; view credited after click. | DPDP; ASCI claims accuracy; dark-pattern "drip pricing" (no hidden view-based charges). |
| NEW-4-2 App-install attribution (Echo as advertiser and as publisher): AdAttributionKit, SKAN, Android | PUBLISHED: AEM for iOS 14.5+ (partner doc [Branch](https://help.branch.io/marketer-hub/docs/meta-aggregated-event-measurement)). | PUBLISHED: Android Attribution Reporting "Scheduled for phaseout", removed in Chrome ([status](https://privacysandbox.google.com/overview/status)). | D07-15: "Dropped by the product owner (ADR 0006): Google is retiring both; never built" (Topics and Protected Audience only). | Nothing covers app-install postbacks. | Do NOT sell app-install ads before 1M users; for Echo's own growth use MMP/SKAN/AdAttributionKit outside the ads module. Keep an adapter port and a fake. | 1M (publisher role); growth measurement at launch. | Contract test of the port with a fake postback (null conversion value when below crowd threshold). | Treats null conversion value as zero conversions (understates). | Apple ATT/AdAttributionKit rules; DPDP s.6. |
| NEW-4-3 Brand and survey lift ("worth it?" style survey as lift control) | UNSURE (Meta Brand Lift mechanics not fetched). | PUBLISHED: Brand Lift/Search Lift must keep 30% holdback if combined with Conversion Lift ([Google Ads Help](https://support.google.com/google-ads/answer/12005564)). | None. | No awareness product. | Defer; reuse D03 worth-it survey infra. | 1M+ (thousands of survey answers per arm; no source for exact minimum). | Survey weighting test; ghost-based exposed vs control. | Survey sent only to exposed. | Survey consent; no dark patterns. |
| NEW-4-4 Geo experiments for local ads (A10) | PUBLISHED: GeoLift ([walkthrough](https://rdrr.io/github/facebookincubator/GeoLift/f/vignettes/GeoLift_Walkthrough.md)). | PUBLISHED: geo experiments ([research.google](https://research.google/pubs/measuring-ad-effectiveness-using-geo-experiments/)). | F14: "geo or user holdouts". | No geo design or minimum geos. | City/pin-code level synthetic control with power analysis. | About 10M (many comparable cities, 90-day pre-period). | Simulation with planted geo lift. | Test geo leaks via commuters (spillover). | Area-level location only (fixed limit 5, B6 consent). |
| NEW-4-5 MMM export (Robyn/Meridian-ready) | PUBLISHED: Robyn, calibration via MAPE.LIFT ([arXiv 2403.14674](https://arxiv.org/pdf/2403.14674v2)). | PUBLISHED: Meridian, geo-level, reach and frequency, priors ([developers.google.com](https://developers.google.com/meridian/docs/basics/about-the-project)); limited availability 2024-03-07 ([blog](https://blog.google/products/ads-commerce/meridian/)). | None. | No export. | Weekly aggregate CSV + lift calibration input, k-floor applied. | 1M. | Export reconciles to ledger to the paisa. | Export bypasses k-floor. | Aggregates only; DPDP. |
| NEW-4-6 Long-term ad-load holdout for the endless feed (A2) | "No public number" (Meta ad-load policy). | PUBLISHED: Hohnhold et al.; three-month studies ([research.google](https://research.google/pubs/pub43887/)). | D07-26: "At most one sponsored item per six feed cards". F07: "long-term holdout" on fatigue. | No holdout design for A2. | Permanent 1-5% reduced-load arm, 90 days, D30/D90 retention, worth-it, hide rate. | 1M (50k/arm gives about 0.8 pp MDE). | Simulation of carry-over (A/A post-period). | Holdout re-randomised daily (cookie-day) without a post-period. | Adult-only; no dark patterns on endless scroll. |
| NEW-4-7 Guardrail registry and launch gate | "No public number" (Meta MSI vs revenue). | PUBLISHED: ad quality as long-term driver. | D01-34 "stop rule"; ADR 0024 "worth it?". | No list, margins, or non-inferiority plan. | Single `guardrails.ts` config with margins; CI fails if an experiment has no guardrail set. | 100k (to see 1 pp). | Experiment-config test. | Experiment launches with empty guardrails. | Dark patterns; DPDP. |
| NEW-4-8 Reporting floors and anti-differencing | PUBLISHED: lift cells only at >=100 conversions ([Meta](https://developers.facebook.com/docs/marketing-api/guides/lift-studies)). | PUBLISHED: ADH 50 (difference), 20 (noise), 10 (click/conv) users per row ([ADH](https://developers.google.com/ads-data-hub/guides/privacy-checks)). | §9 "k >= 100 floor"; ADR 0024 "k >= 50"; Radar "at least 25". | Three floors; no differencing guard. | One config table of floors; differencing guard; 72-hour finalisation. | 100k (breakdowns appear). | Property test: no served cell < floor; two overlapping reports cannot isolate under-floor group. | Floor read from different constants per endpoint. | DPDP s.4-8; fixed limit 2. |
| NEW-4-9 Experiment interference in the auction (budget-split, switchback) | UNSURE. | UNSURE. | None. | Ad tests share budgets across arms. | Budget-split or time-switchback design for pacing/auction changes. | 1M. | Simulation of shared-budget bias. | Control and treatment draw from one budget pool. | n/a |

### Table E: Commerce, affiliate, paid extras and exchange (Part 5)

| Echo ID | What Meta does (label, source) | What Google does (label, source) | What Echo's file says now (quote) | Gap | What to build, exactly | Users needed before it pays off | Test that proves it | Deliberate bug (mutation) the test must catch | Law or policy line |
|---|---|---|---|---|---|---|---|---|---|
| E1 Affiliate links (D07-17) | PUBLISHED/REPORTED: Instagram lets US creators attach Amazon affiliate links to reels (30 products) and posts (20); Meta takes no cut (MediaPost, undated). Meta Shops dropped onsite checkout from June 2025 (Value Added Resource, 2025-06-04). | UNSURE: no Google affiliate source fetched; Google's Shopping/Merchant Center not researched. | D07-17: "`rel="sponsored noopener noreferrer"` and a visible disclosure"; engine 1: "The card's entity only"; s.15: "Amazon Associates India and Flipkart affiliate terms for in-app product display ... still open". | `rel` does not exist in a native app; Amazon India s.3, s.21 require approved-app ID, Mobile Associates API, free app, no WebView; Flipkart bans cashback via links and forbids Telegram; BookMyShow network bans social/native placements. | `AffiliateLinkPort.build(partner, entityId) -> {url, label:"Affiliate", openIn:"system_browser"}`; per-partner config with allowed surfaces, label text, required disclosure string (Amazon: "As an Amazon Associate I earn from qualifying purchases."); fee schedule table stored as data with "Nov 2026" version stamp; link never built if partner status != approved. | From first user for tracking; money matters at ~10k (INFERRED). Revenue GUESS: well under Rs 1 per user per month until catalogue ads. | Contract test per partner: generated URL passes allow-list, label rendered on every surface (render snapshot), opens via system browser; property test: no URL for a card whose entity is sensitive (D07-04). | Label omitted on the carousel variant; link opens in WebView; partner approved flag ignored; tag ID from a different partner used. | ASCI Influencer/Advertising code ("Affiliate" accepted label); Amazon Associates India agreement s.3, 10, 21; Flipkart affiliate T&C; DPDP: card entity only, no person data in link. |
| E2 Shopping partners and checkout | PUBLISHED/REPORTED: Meta ran onsite checkout then discontinued it in 2025 (payments, returns, disputes dropped). 2023: forced checkout, killed live shopping (headlines only). | UNSURE: no source fetched on Google Pay/PhonePe handoff or Merchant Center checkout. | Engine 6: "Group offer when friends collide ... Per booking ... the brand never learns who collided"; s.14 "D09-20 Outside links in the system browser". | No partner API terms found; checkout fewest taps undefined; no check that card price includes mandatory fees. | `PartnerHandoffPort.open(card)` shows one confirm line "Opens in [Partner]" only when OS cannot app-link; passes only the entity id and optional offer code; shows "price on [Partner]" unless partner feed gives all-in price (taxes, fees); no countdown unless offer end is sourced from partner. | 10k for link hand-off; 1M before any embedded checkout (GUESS). | Replay test over logged taps: assert outbound payload has no person id; property test: displayed price == partner all-in price or "price on partner"; UI test: no pre-checked add-on; countdown only when `offer_ends_at` present. | Price shown excludes a mandatory fee; countdown rendered from a client clock; user id appended to the URL for "attribution"; add-on pre-selected. | India 2023 dark-pattern guidelines (false urgency, basket sneaking, drip pricing); DPDP purpose limitation; RBI payment rules (counsel, not fetched). |
| E3 Culture Radar (D07-19, D09-17) | REPORTED: Audience Insights reduced to Business Manager Insights with fewer breakdowns (Jon Loomer, updated 2025-03); reason not stated. | PUBLISHED: Mobility Reports use Laplace noise, epsilon 0.44 per metric per place visit, 1.76 daily user cap, drop metrics with noisy count under 100 (arXiv 2004.04145). | D07-19: "Read-only, versioned, cohorts of at least 25, differential privacy (D09-17)"; D09-17: "HMAC-seeded Laplace noise, cohort floors, Renyi budget ledger; averaging attack test". | No explicit epsilon per query/day/person; k=25 gives about 10% error at epsilon 0.5; no re-identification contract clause (s.15). | `radar_budget_ledger` with columns (buyer, cohort, metric, window, epsilon_spent); cap per buyer-day and per person-day; publish percent change vs baseline (Google style) for cohorts below 100; suppress below 25; seed = HMAC(secret, cohort\|metric\|window\|version); contract clause with no join/re-identify. | 100k users for a first pilot (consistent with MONETIZATION_ENGINE); below that suppress everything. | Averaging-attack simulation: 1,000 repeated queries same window return identical value; adjacent-window difference test shows noise independent; ledger reconciliation test: sum(epsilon_spent) <= cap under concurrent queries (forced race). | Seed omits window; ledger skipped on cache hit; k check done on noisy count instead of true count (or the reverse for leakage); cap compared with `<` vs `<=` at rollover midnight IST. | DPDP Act (no re-identification of personal data; anonymised aggregate is outside scope only if irreversible; counsel); buyer contract clause. |
| E4 Artist and creator insights (D07-24) | UNSURE: Instagram Insights exists; no source fetched. | UNSURE: YouTube Studio analytics not fetched. | D07-24: "Aggregate spread of a work through friend groups; cohorts of at least 25 with differential privacy, as Culture Radar". | Same epsilon gap as E3; "spread through friend groups" is a graph statistic where one person can touch many edges (sensitivity > 1). | Bound per-person contribution (each person counts once per work per window); compute spread over cohort counts, not edges; same ledger as E3; show creator only their own work. | 100k (GUESS); free for public accounts first. | Property test: adding one person changes any published statistic by at most the declared sensitivity; replay of logged queries shows per-person cap. | Contribution cap removed so a heavy sharer counts 50 times; cohort floor applied per edge not per person. | DPDP; same as E3. |
| E5 Paid extras (D07-27, ADR 0017) | **[Part 5]** PUBLISHED: Meta Verified India from Rs 639/month (business, 2024-07-19; 12-month intro); Rs 699/month individual (Inc42 headline). **[Part 8 adds]** App-store billing; EU anti-steering rules (recall) | **[Part 5]** PUBLISHED: Play fees in US/EEA/UK 20% (new installs), 10% subscriptions (+5% with Google billing) from June 2026 (TechCrunch 2026-03-04); India: most developers 15% or less, 4% extra reduction for alt billing (Google India blog 2024-03-01). **[Part 8 adds]** Play billing rules; India rulings (recall) | **[Part 5]** ADR 0017: "Cosmetic only ... Bought through Apple and Google in-app purchase"; D07-27: "off until the owner turns it on; a test proves no core feature needs a purchase"; "Apple and Google keep 15 to 30 percent". **[Part 8 adds]** ADR 0017 `FF_PAID_EXTRAS` off | **[Part 5]** Snap's growth is Lens+ and storage (non-cosmetic); fee table is per country and changing; Amazon Associates "app must be free" interplay; no Rs price points. **[Part 8 adds]** Per-market store rule | **[Part 5]** `StorePurchasePort` plus a `store_fee_pct(country, program, product_type)` config; price template by country with Rs points; server-side receipt verification; entitlement table; "core features" allow-list test. **[Part 8 adds]** Keep off; market notes | **[Part 5]** 100k+ (INFERRED: 1% to 3% payers at ~Rs 99 to 199). Not worth building before then. **[Part 8 adds]** 50k | **[Part 5]** Contract test with fake store; property test: for every route in the core-feature list, response identical for paid and unpaid user; ledger reconciliation of receipts to entitlements and store payouts. **[Part 8 adds]** Fresh DB has flag off (exists) | **[Part 5]** Entitlement check added to the export or delete route; refund webhook ignored (entitlement stays); fee percentage applied twice. **[Part 8 adds]** Flag defaults on | **[Part 5]** Apple/Google store rules; Apple Small Business 15% (<USD 1M); CCI v Google (Supreme Court pending); India dark-pattern rules on subscription traps (cancel as easy as join); GST on digital services (counsel). **[Part 8 adds]** Store policies; Korea billing law (recall) |
| E6 Partner exchange (D07-14) | UNSURE: Meta Audience Network details not fetched. | PUBLISHED (docs only): Google supports SupplyChain object for buyers (support.google.com/admanager/answer/10368261). | D07-14: "Behind a default-off flag; IP truncated; 60 ms timeout"; rule 2.1 vs engine 10 conflict as described. | `tmax` set by exchange, not Echo; no schain, sellers.json, app-ads.txt plan; user-level fields conflict with rule 2.1. | Contextual-only bid request builder (no user id, no IFA, no precise geo); `regs.gpp`/`gdpr` set from consent store; `source.schain` one node complete=1; `sellers.json` and `app-ads.txt` hosted and monitored; response deadline = request `tmax` minus network margin. | 1M+ (GUESS), and not before direct-sold fill-rate data exists. | Property test over consent states: outbound request never has fields outside the allow-list; replay of logged bid requests against OpenRTB 2.6 schema; load test with p99 under `tmax`. | IFA included when ATT denied; schain `complete` hard-coded; GPP string empty when GPC=1; timeout compares ms to seconds. | OpenRTB 2.6; DPDP s.6 consent; Apple ATT; GPC (rule 2.6); EU/UK if served. |
| E7 Share-out growth (Creative Kit) | **[Part 2]** Instagram Stories sharing (not retrieved) **[Part 5 adds]** PUBLISHED/REPORTED: nothing fetched on Instagram Stories sharing rules. | **[Part 2]** n/a **[Part 5 adds]** UNSURE. | **[Part 2]** Not in matrix **[Part 5 adds]** Echo files: D01-24 weekly/monthly Wrapped "private until shared"; D07-25 "one sponsor". Not an E7 row in the matrix files grep (E7 is NEW in the prompt). | **[Part 2]** Whole control missing **[Part 5 adds]** No share-link attribution design; Snap Kit terms unread; sponsor-on-shared-card policy undefined. | **[Part 2]** Creative Kit share of the person's own card with random per-share id **[Part 5 adds]** `ShareOutPort` (iOS/Android share sheet, optional Snap Creative Kit) emitting a card image + a signed link with campaign id only; share counter at aggregate level; no user id in link. | 10k to measure K-factor. | **[Part 2]** Unit test: shared URL has no user id **[Part 5 adds]** Property test: the shareable link payload contains no field from the person's data; replay test: share counts equal link opens (reconciliation). | **[Part 2]** URL carries user id **[Part 5 adds]** Link includes user id for attribution; image export includes friends' names. | **[Part 2]** Snap developer terms; fixed limit "never fingerprint" **[Part 5 adds]** DPDP; Snap Kit developer terms (unverified); ASCI if sponsor appears. |
| NEW-5-1 Store-fee and country price config | PUBLISHED: Meta Verified prices differ per product/market. | PUBLISHED: Play rates differ by region and date (June 2026 US/EEA/UK, 2027 global). | ADR 0017: "Apple and Google keep 15 to 30 percent". | No per-country, per-date table. | `store_fee_schedule(country, store, program, effective_from)` plus price template; nightly check against published schedule. | Needed before E5 launches. | Property test: fee lookup is monotone in time and never negative; ledger test of net revenue. | Effective date compared in UTC not IST; US rate applied to India. | Store terms; counsel. |
| NEW-5-2 Affiliate/offer disclosure label standard | REPORTED: Instagram/Meta branded-content tools (not fetched); Pinterest tells creators to follow FTC and its guidelines (2025-06-06). | UNSURE. | Rule 8 in engine: "Always labelled 'Sponsored' (ASCI), with 'Why this ad?' and 'Hide ad'". Affiliate links are not labelled "Sponsored" in D07-17. | Affiliate cards are commercial but not ads; label word differs ("Affiliate" is ASCI-accepted). | Single `CommercialLabel` enum: Sponsored, Affiliate, Paid partnership; required on every card with a commercial relation; renders before the card body. | From first affiliate link. | Property test: every card type with a commercial flag renders a label in screenshot tests; lint rule forbids commercial card without label. | Label missing in accessibility tree; hidden after scroll. | ASCI; CCPA misleading ads (counsel). |
| NEW-5-3 DP query auditing and buyer budgets | UNSURE | PUBLISHED: Google caps per-user daily contribution (1.76 for visits). | D09-17 ledger exists without per-buyer caps. | Cross-buyer collusion (two buyers combine answers). | Global per-cohort epsilon cap across all buyers, per-buyer cap below it. | 100k. | Collusion simulation: two buyers' outputs combined stay within global cap. | Cap enforced per buyer only. | DPDP. |
| NEW-5-4 Subscription non-cosmetic plans (storage, AI) | REPORTED: Snap's Lens+, Memories storage are the fastest-growing plans (TechCrunch 2026-11-04). | UNSURE: YouTube Premium not researched. | ADR 0017: "Cosmetic only". | Policy gap if the owner wants storage or AI plans. | Owner decision first; if yes, a "core allow-list" and a paid-feature table; keep export and deletion free forever. | 1M (GUESS). | Allow-list test as in E5. | New paid feature gates the Log export. | Dark-pattern rules; DPDP right to access. |
| NEW-5-5 Creator payout compliance | PUBLISHED (affiliate analogue): Flipkart withholds 5% TDS (s.194H) and holds payouts to a threshold. | UNSURE. | None. | No payout KYC, TDS or threshold design. | Creator wallet with KYC, TDS rules from counsel, minimum payout threshold, ledger accounts. | 1M. | Ledger reconciliation; TDS computation property test. | TDS skipped at exactly the threshold. | Income Tax Act (counsel); RBI/payment rules. |

### Table F: Advertiser side and money plumbing (Parts 1, 6 and 8)

| Echo ID | What Meta does (label, source) | What Google does (label, source) | What Echo's file says now (quote) | Gap | What to build, exactly | Users needed before it pays off | Test that proves it | Deliberate bug (mutation) the test must catch | Law or policy line |
|---|---|---|---|---|---|---|---|---|---|
| F1 Advertiser console (D07-34) | **[Part 6]** Budgets at ad-set level; up to 25% overspend on a day; lifetime cap (PUBLISHED, Meta for Developers "Budgets", developers.facebook.com/documentation/ads-commerce/marketing-api/bidding/overview/budgets). Campaign/ad set/ad tree, objectives, Boost post (UNSURE, memory). **[Part 6 adds]** Instagram/Facebook Boost post (UNSURE, memory). | **[Part 6]** Overdelivery and overrun credits (PUBLISHED, support.google.com/google-ads/answer/1704323). Campaign/ad group/ad, Smart campaigns (UNSURE, memory). **[Part 6 adds]** Smart/Performance Max as simple paths (UNSURE, memory). | **[Part 6]** D07-34: "Self-serve accounts, campaigns, objectives, budgets, moment targeting, creative upload with review (D07-20) and reports from the money ledger (D07-18)"; §11: "prepaid balance first." **[Part 6 adds]** None (A11 public accounts are NEW, not in files). | **[Part 6]** No simple vs advanced mode, no minimum budget, no overspend rule, no Boost flow, no WhatsApp/phone-first setup, no roles, no API. **[Part 6 adds]** No boost flow. | **[Part 6]** Build objects advertiser > campaign > ad_set > ad; simple mode (goal, daily budget, moment, one creative); advanced mode later; daily budget cap with 1.25x policy constant and credit above it; min daily budget set from measured CPM; staff-operated console first. **[Part 6 adds]** Defer: "Boost" for public-account cards after A11 ships. | **[Part 6]** 0 to 10k: staff console. About 20,000 daily users: self-serve (Echo §3). **[Part 6 adds]** 100k+ with public accounts. | **[Part 6]** Property test: for random bid streams, daily spend ≤ 1.25 x budget and spend ≤ prepaid balance; replay of logged requests through the budget guard. **[Part 6 adds]** E2E: boost creates a campaign with defaults and a visible cost preview. | **[Part 6]** Daily budget boundary uses UTC not IST; budget check read before lock (race); cap ignores lifetime budget. **[Part 6 adds]** Preview shows net amount, charge includes GST silently. | **[Part 6]** Meta and Google budget rules above; India dark-pattern list (drip pricing: show GST before pay). **[Part 6 adds]** Dark patterns (drip pricing); ASCI disclosure for branded content. |
| F2 Ledger (D07-18) | Bounded overspend and lifetime cap enforced in billing (PUBLISHED, Meta budgets page). Internal design: no public source. | Charge lines plus signed adjustment lines referencing original invoice, month, PO, campaign (PUBLISHED, support.google.com/google-ads/answer/1704323). | D07-18: "Double-entry ledger for spend and commissions; balances always sum to zero"; §10: "Every money movement is a balanced double-entry pair". | No chart of accounts, no integer paise rule, no idempotent charge key, no credit notes, no GST/TDS accounts, no reconciliation to events or to provider settlements, no IST day rule. | Tables `ledger_accounts`, `ledger_entries` (append-only, integer paise, one currency per transaction, constraint trigger sums to zero at commit); posting types top-up, spend, IVT credit, refund, TDS, chargeback; billing job keyed `charge:{ad_set}:{ist_date}:{version}`; daily reconciliation of events to ledger and ledger to provider. | From the first paying advertiser (0 to 10k users). | Property tests for the 27 invariants in section 4 (fast-check); forced race on concurrent spends failing 5 of 5 without lock (Echo Gate 3); ledger reconciliation job against a fake provider; replay of logged billing batches. | Balance leg skipped on tax; float rounding per leg; idempotency key ignores version; check-then-spend without lock; day cut in UTC; UPDATE allowed on entries. | CGST Act invoicing and credit-note rules (s.34, s.13(2): UNSURE, counsel); RBI PA Directions 2025 (escrow for merchant funds). |
| F3 Ad review (D07-20) | **[Part 6]** Automated then human review, appeals (UNSURE; Meta help blocked). Political ads need authorisation and "Paid for by" (PUBLISHED, transparency.meta.com/policies/ad-standards/siep-advertising/siep). **[Part 8 adds]** Prohibited and restricted ads lists (recall) | **[Part 6]** Policy review, appeals (UNSURE). India election ads need ECI pre-certificate (PUBLISHED, support.google.com/displayvideo/contact/precertificate_in). **[Part 8 adds]** Same (recall) | **[Part 6]** D07-20: "sensitive categories can never be targeted (test)"; §10: "banned categories enforced in code (D07-20)". **[Part 8 adds]** D07-20 "sensitive categories can never be targeted (test)" | **[Part 6]** No category list, no appeal flow, no reason codes, no SLA, no re-review on edit. **[Part 8 adds]** India gaming ban, tobacco, political not coded per market | **[Part 6]** `ad_policy_rules` + `creative_reviews` state machine (section 5); refuse list; restricted list with documents; appeal queue; re-review on any edit; reason codes shown to advertiser. **[Part 8 adds]** `banned_categories[country]` list; review blocks them | **[Part 6]** 0 users (review is needed for the first direct deal). **[Part 8 adds]** 20k | **[Part 6]** Property test: any edit after approval moves ad to `submitted`; table-driven test over the refuse list; appeal reaches terminal state. **[Part 8 adds]** Property: advertiser submitting a money-game ad is rejected in IN | **[Part 6]** Approved ad edited without re-review; refuse-list check applied to headline only, not image text or landing URL. **[Part 8 adds]** Rule checks only English keyword | **[Part 6]** Online Gaming Act 2025 s.6 (indiacode.nic.in/bitstream/123456789/22148/1/a2025-32.pdf); Drugs and Magic Remedies Act 1954 s.3 (indiacode.nic.in/indiacode/bitstream/123456789/1412/1/A1954-21.pdf). **[Part 8 adds]** Online Gaming Act s.6 (S4) |
| F4 IVT filtration (D07-36) | Detection at scale (UNSURE; no primary page read). | Filter before billing, credit after, Invalid Activity Credit Report, 60-day investigation requests (PUBLISHED, support.google.com/google-ads/answer/11182074, /16826168). | D07-36: "filtered before any impression or click is billed ... filtered events are kept a year for audit"; §10: "invalid clicks are never billed and are refunded through the ledger"; F16: "precision ≥ 99%". | No attestation, "never billed" vs "refunded" conflated, no IVT report, no MRC mapping, no video viewability variant. | Two-stage IVT: pre-bill rules and model F16; post-bill credit transactions; attestation on ad events (App Attest, Play Integrity); IVT credit report by campaign; 2-second video rule when A2 ships. | 10k (first real spend). | Replay of simulated bot traffic with known labels (precision/recall); ledger reconciliation of credits; forced race on late-credit double posting. | Billing job ignores `billable=false` for old events; credit posted twice; attestation freshness window not checked. | MRC IVT guidelines and 2024 interim update (mediaratingcouncil.org/sites/default/files/News/2024_IVT_Interim_Updates_FINAL.pdf). |
| NEW-6-1 GST invoicing and credit notes | n/a (Meta invoices via local entity or foreign entity: UNSURE). | Indian-entity invoice shows 15-digit GSTIN and GST; foreign entity invoice carries none and advertiser self-assesses under RCM (REPORTED, taxgarden.in/blog/gst-on-advertising-services-google-meta-ads-rcm-india-2026; cites Notification 10/2017-Integrated Tax (Rate)). | §11: "GST invoices and tax treatment are counsel questions (§15)." | No invoice model, numbering, place-of-supply, SAC, credit note or e-invoice decision. | `invoices`, `invoice_lines`, `credit_notes` generated only from ledger lines; gap-free numbering per series per FY; place-of-supply by advertiser GSTIN state; credit note on every IVT credit and refund; counsel confirms rate (18% REPORTED), SAC (998365 REPORTED), time of supply on top-ups. | First invoiced advertiser. | Ledger reconciliation: sum of invoices = sum of revenue + tax postings; property test on rounding; gap-free numbering under concurrent commits and rollbacks. | Invoice numbers allocated before commit (gap on rollback); GST rounded per leg; credit note omits tax. | CGST Act ss.13, 31, 34 and IGST Act (UNSURE, counsel); CBIC rate notification (verify). |
| NEW-6-2 TDS handling | n/a | n/a | None. | No TDS receivable account or certificate tracking. | `tds_receivable` ledger account; invoice settlement = bank + TDS; import of TDS certificates and reconcile with AIS/26AS by quarter. | First corporate advertiser. | Reconciliation test: settled invoice balances to zero with TDS leg. | TDS computed on GST-inclusive amount when GST shown separately (treatment is for counsel); TDS not posted. | Income-tax Act 2025 s.393 (REPORTED via taxguru.in/income-tax/tds-rates-income-tax-act-2025-1-april-2026.html; official pages incometaxindia.gov.in/w/section-393-6). |
| NEW-6-3 Payment provider port and mandates | Not researched. | Prepay and credits exist (PUBLISHED, Google credits page). | §11: "`PaymentProviderPort` (Razorpay or Stripe adapters, local fake with the same contract tests); prepaid balance first." | No webhook idempotency, no settlement reconciliation, no AutoPay rules, no PA-compliance note. | Port with `createOrder`, `verifyWebhook`, `refund`, `settlements()`; webhook handler keyed on provider payment id; UPI AutoPay top-up only with 24h pre-debit notice and AFA above ₹15,000 (RBI 2026 framework); use a licensed PA; Echo does not hold third-party merchant funds. | 10k to 100k (when self-serve opens). | Contract tests against the fake; replay of duplicate webhooks; reconciliation of provider settlement file to `bank_clearing`. | Webhook keyed on timestamp; reconciliation skips pending older than 24h; auto-top-up debits without notice. | RBI "Digital Payments - E-mandate Framework, 2026" (2026-04-21; rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=13374); RBI "Regulation of Payment Aggregators Directions, 2025" (2025-09-15; rbi.org.in/scripts/NotificationUser.aspx?Id=12896). |
| NEW-6-4 Advertiser KYC and verification tiers | Regional verification (SEBI registration) for India securities ads, public disclaimer, up to 7 years in Ad Library (PUBLISHED, developers.facebook.com blog 2025-06-26). Business verification (UNSURE). | Advertiser verification: documents, org mismatch checks, up to 5 business days, suspension for false info (PUBLISHED, support.google.com/adspolicy/answer/9703665); verified legal name shown (PUBLISHED, .../answer/13733850). | D07-20: "No ad runs before advertiser verification and review". §10: "Advertiser verification and creative review before any ad runs". | No definition of verification, no GSTIN/PAN checks, no payer-name rule, no sign-up fraud controls. | Tiers 0 to 2 in section 2; GSTIN lookup; payer name = verified legal name shown in "Why this ad?" and Ad Library; velocity and payment-name-match checks; special tiers (political, securities). | 10k (before direct deals scale). | Property test: unverified advertiser cannot reach `active` ad state; E2E per tier; fuzz GSTIN formats. | State machine allows `active` when verification is `pending`; payer name taken from user input not verified record. | Google/Meta verification programmes; DPDP Act for storing KYC data (UNSURE, Part 8). |
| NEW-6-5 India refuse and restricted category engine | Securities ads need verified identity and disclaimer (PUBLISHED, Meta blog 2025-06-26). | Financial services verification, election ads (PUBLISHED partly; financial page not read). | None (grep found no mention of gaming, betting, crypto, Drugs and Magic Remedies, ECI). | Whole India law layer missing from files. | Seed rules: refuse online money games (Act 2025 s.2(1)(g), s.6), betting, tobacco, alcohol (incl. surrogate), prescription drugs, scheduled-disease cures, political ads until ECI flow exists; restrict finance and securities (SEBI number) and health claims. | 0 users (legal exposure begins with the first ad). | Table-driven test over category fixtures per market; mutation test removes one rule per run. | Rule keyed on category label only (advertiser picks "General" and passes); Hindi/Telugu keywords not matched. | Online Gaming Act 2025 s.6 and s.9(2) (fine up to fifty lakh rupees, per fetch summary); Drugs and Magic Remedies Act ss.3, 7; ECI order of March 2026 (REPORTED, newsonair.gov.in); ASCI/CCPA (UNSURE). |
| NEW-6-6 Public ad library and ad transparency | Meta Ad Library; disclaimers for securities ads up to 7 years (PUBLISHED, Meta blog 2025-06-26). | Ads Transparency Center: advertiser name, ads served, targeting and recipient totals in some countries (PUBLISHED, support.google.com/adspolicy/answer/13733850). | D07-20 includes "Why this ad?" and "Hide ad" but no library. | No public repository. | Public read-only page per advertiser: verified name, payer, creative, first/last shown, status; no recipient-level data; retention run + 1 year (Art. 39 pattern), 7 years for finance/political. | 100k (when self-serve opens); cheap earlier. | Property test: library output contains no user ids and every active ad appears; export compared to ledger spend (state ad shows only if billed or approved). | Library lists rejected ads as active; includes per-person fields. | DSA Art. 39 (VLOPs only; prighter.com/resources/laws/dsa/articles/article-39); DSA Art. 26 labelling (applies to platforms). |
| NEW-6-7 Political and election ads gate | Authorisation + "Paid for by" + Ad Library (PUBLISHED, Meta SIEP page). | Pre-certificate, India-based advertiser with authorised representative, periodic reverification (PUBLISHED, Google DV360 page). | None. | No policy. | Refuse by default; if enabled: certificate upload, MCMC certificate number stored, Indian representative, label, library retention. | Only if the owner decides to allow political ads (decision needed). | Test: political category with no certificate never reaches `active`. | Certificate checked at creation but not on edit. | ECI pre-certification order, March 2026 (REPORTED, newsonair.gov.in/ec-mandates-pre-certification-of-political-ads-on-electronic-and-digital-media). |
| NEW-6-8 Device attestation on ad events | Not researched. | Play Integrity API verdicts (PUBLISHED, developer.android.com/google/play/integrity/verdicts). | None. | Not in files (grep). | Mobile client obtains App Attest assertion / Play Integrity token bound to a request hash; server verifies freshness (App Attest receipt ≤ 5 minutes; Play `timestampMillis`), records risk metric (Apple key count 30 days, Play `recentDeviceActivity`); billable only if valid; keep in `identity` module to respect the firewall. | 10k. | Contract tests with fake attestation provider; property test: replayed token rejected; load test of verify path with p99 target. | Token replay accepted; verification result cached across devices; failure treated as pass (fail-open). | Apple "Assessing fraud risk" (developer.apple.com/documentation/devicecheck/assessing-fraud-risk); Play Integrity verdicts page. |
| NEW-6-9 Brand safety and suitability | Platform controls post-GARM (UNSURE; not fetched). | YouTube suitability settings (UNSURE; not fetched). | F12 "Brand safety ... recall ≥ 98% \| pretrained"; ADR 0024 "safety models fail closed". | No advertiser controls, no floor list, no exclusion lists. | Floor list + F12 gate + advertiser category exclusions + blocklists; report placements by category only. | 100k (before A2/A11 public content). | Held-out calibration/recall check for F12 per language; replay of logged placements against floor. | Floor applied only to English; exclusion list ignored for moment auctions. | WFA GARM discontinued 2024-08-09 (wfanet.org/knowledge/item/2024/08/09/wfa-discontinues-garm). |
| NEW-6-10 Equalisation levy awareness (pricing and cost lines) | n/a | n/a | None. | None needed in code; cost model of Echo's own Meta/Google ad buying. | Do not add levy logic to ledger; record that 6% levy ended 2025-04-01 and 2% e-commerce levy withdrawn July 2024 (REPORTED, Business Standard 2025-04-01). | n/a | n/a | n/a | Finance Act 2025 (No. 7) abolition (digitalpolicyalert.org/event/28853). |
| NEW-6-11 Overdelivery and prepaid overrun credits | 25% daily overspend allowed (PUBLISHED, Meta budgets). | Overdelivery and overrun credit types (PUBLISHED, Google credits page). | None. | Not specified. | `overdelivery_credits` account; automatic credit when daily spend exceeds policy limit or balance. | 10k. | Property test: replay random pacing logs; spend above 1.25x is always credited. | Credit computed on net not on gross incl. GST. | Dark pattern rules (no hidden charges). |

### Table G: Engineering, reliability and testing (Part 7)

| Echo ID | What Meta does (label, source) | What Google does (label, source) | What Echo's file says now (quote) | Gap | What to build, exactly | Users needed before it pays off | Test that proves it | Deliberate bug (mutation) the test must catch | Law or policy line |
|---|---|---|---|---|---|---|---|---|---|
| D07-33 / D07-29 (decision latency, retrieval) | Millions of ad recs/s, PUBLISHED [Meta robustness](https://engineering.fb.com/2024/07/10/data-infrastructure/machine-learning-ml-prediction-robustness-meta/); latency budgets: no public number | no public p99 | "Retrieval, ranking, auction and pacing together under 40 ms at p95… benchmarked with 100,000 people and 100,000 ads" | No p50/p99, no filtered-recall test, no deadline behaviour | p50/p99 table in 1.4; hard 100 ms deadline → no ad; S9 filtered recall sweep; partial HNSW indexes | 0 (CI) | k6 S1/S9 + recall vs exact under filters | retrieval/ef-search-low (M-17), filter-after-ann (M-18), late-ad (M-20) | none; Gate 2 |
| D07-10 (auction) | VCG-style total value, Part 1 | GSP/first price, Part 1 | "Tests: monotone in bid, truthful in the single-slot case, reserve respected" | No integer-paise, tie, determinism, ineligible-never-wins properties | INV-01..07, 11, 12 as fast-check suite + golden decision logs | 0 | property suite + golden replay | first-price (M-01), omit-q1 (M-02), reserve-on-bid (M-03) | none |
| D07-09 (pacing) | Standard vs accelerated pacing, PUBLISHED [Meta pacing](https://developers.facebook.com/documentation/ads-commerce/marketing-api/bidding/overview/pacing-and-scheduling) | Up to 2× day, 30.4× month, never charged above limits, PUBLISHED [Google](https://support.google.com/google-ads/answer/1704443) | "Primal-dual PID; spend never exceeds budget (property test)" | No concurrency mechanism, no IST rollover design | Token bucket + shards + leases (section 4); charge cap = budget; overdelivery metric | first paying advertiser | INV-16..23 forced races, 5 of 5 fail without lock | check-then-charge (M-26), utc-day (M-27), rollover-plus-equals (M-28) | none |
| D07-11 (frequency) | no public detail | no public detail | "At most 3 a day and 7 a week; purge on consent withdrawal" | Weekly window vs 7-day retention; race; per-person key | Conditional upsert + advisory xact lock for weekly | 0 | INV-24..27 | read-then-write (M-36), per-device (M-37), retention-day7 (M-39) | DPDP s.6 withdrawal (as cited in ME §2); Echo purge-on-withdraw |
| D07-26 / D07-37 (ad load, deck) | no public detail here | no public detail here | "At most one sponsored item per six feed cards… none among the first two drafts" | Pagination spacing; D07-05 vs D07-26 wording | INV-28..30 | 0 | property over page sizes | spacing-per-page (M-42), deck-off-by-one (M-43) | India dark patterns (disguised ads) as in ADR 0023 |
| D07-02 / D07-01 (firewall) | no public detail | no public detail | "Random bids from 0 to 10^6 change organic scores by exactly 0; mutation proves the test bites" | Cache/state-sharing not covered | INV-36/37 | 0 | property + lint negative test | reorder (M-55), import (M-56), shared-cache (M-57) | ME §2 rule 3 |
| D07-03 / D07-22 / D09-21 (consent gates) | Policy Zones pattern named in Echo file | no public detail | "a test proves their ad request carries no personal features"; "Every read, write and outbound call names its purpose" | Cache keys, flags × consent matrix | INV-31..35 | 0 | trace test over flags × tiers | features-before-check (M-45), flag-bypass (M-46), gpc-case (M-47) | DPDP s.6; GPC; ADR 0003 |
| D07-18 (ledger) | no public detail | Photon-based billing joins, PUBLISHED [Photon](https://research.google/pubs/pub41318/) | "Double-entry ledger… balances always sum to zero" | Paise integers, idempotency UNIQUE, refunds, append-only | INV-43..48 + deferred constraint trigger | first paid campaign | ledger reconciliation + forced race | dropped-leg (M-94), float (M-95), key-check-then-insert (M-96) | GST/TDS: counsel (ME §11) |
| D07-16 (Conversions API) | CAPI (Part 3) | enhanced conversions (Part 3) | "Signed, idempotent, deduplicated by conversion id" | Signature scope, window | INV-53 | first advertiser with pixel | replay/tamper tests | sign-headers-only (M-103), dedupe-global (M-104) | none |
| D07-36 (IVT) | no public detail | no public detail | "invalid clicks are never billed and are refunded through the ledger"; filtered events "kept a year" | Ordering vs billing | INV-54, 48 | first paid traffic | simulated bot streams | billed-after-flag (M-105) | MRC IVT (as cited) |
| D07-39 / D07-07 (ad measures, calibration) | NE and calibration defined, PUBLISHED [FB 2014](https://scispace.com/pdf/practical-lessons-from-predicting-clicks-on-ads-at-facebook-3v0cxs9foz.pdf) | calibration layer, PUBLISHED [Trenches](https://static.googleusercontent.com/media/research.google.com/en//pubs/archive/41159.pdf) | "calibration error at most 2% after calibrators" vs "ECE under 0.015" | Two thresholds; per-segment alarms | Single config; ECE alarm per calibrator segment | first serving model (about 10k impressions, 100 clicks per ME §7.1) | held-out ECE test; drift injection | ece-abs (M-115), calib/raw-score-in-auction (M-11) | none |
| D06-12 (registry) | Snapshot Validator, PUBLISHED [Meta](https://engineering.fb.com/2024/07/10/data-infrastructure/machine-learning-ml-prediction-robustness-meta/) | ML Test Score tests, PUBLISHED [Google](https://research.google/pubs/pub46555/) | "Immutable lineage: data hash, git hash, calibration, shadow and canary gates" NOT_STARTED | No schema, trigger, promote() | Section 5.1 | when first model leaves sleeping | INV-58/59 | update-allowed (M-113), promote-or (M-114) | none |
| D06-17 (governance) | Hawkeye debugging, PUBLISHED (same Meta page) | Rules 8–10, 29, 37 | "model card, a kill switch flag, training-serving skew checks and a 'Why am I seeing this?' explanation" | Skew job not specified | Rule 37 three-gap job + card JSON + kill flag | first shadow model | skew-injection test | killswitch/ttl-ignored (M-122) | DSA Art. 26/27 spirit as cited in Echo files |
| D06-26 (Rules of ML) | n/a | Rules of ML PUBLISHED | "launches as a heuristic, logs its features, ships a model only after an A/B win" | No enforcement test | Architecture test: no model without heuristic fallback; features logged at serve time | 0 | architecture/lint test | fallback/serves-small-n (M-119) | none |
| D06-28 / D06-29 / D06-31 / D06-33 | Meta label-drift mitigation, PUBLISHED (same page) | ML Test Score "Models can be rolled back" | "automatic rollback when the measure falls (tests)"; "a mutation that lowers the floor is killed" | Rollback mechanics; deletion in training snapshots | promote(), rollback(), export view with tombstones | first catalogue variant with data | INV-59, 61, 63 | floor/0.90 (M-116), deletion-skips-snapshot (M-118), rollback/flag-left-on (M-121) | DPDP erasure within 30 days (ADR 0024 §7) |
| D05-10..D05-13 (feature store, PIT, drift) | feature monitoring, PUBLISHED | TFDV skew/drift, PUBLISHED [TFDV](https://www.tensorflow.org/tfx/data_validation/get_started) | "AS OF JOIN uses only features valid before the label time"; "PSI on numeric features and embeddings with alerts" | Coverage-floor and serving-feature logging | Decision log + schema per feature + thresholds | when first feature feeds a model | INV-60 + drift fixtures | pit/ingest-time (M-117), feature/stale-served (M-24) | none |
| D11-05 / D11-06 / D11-07 (races, charter invariants, mutation) | no public detail | no public detail | "Races forced, not timed"; "2 of 6 exist"; "287 of 287 in eight shards" | Ads invariants (4 of 6 missing), no ads mutants | Section 3 suite + 122 mutants; new shards | 0 | CI | all | none |
| D11-16 / D15-16 (rollout, kill switches) | canarying and progressive rollouts, PUBLISHED [Meta podcast](https://engineering.fb.com/2026/04/08/security/trust-but-canary-configuration-safety-at-scale-meta-tech-podcast/) (thin) | concurrent-control canary, auto rollback, PUBLISHED [SRE Workbook](https://sre.google/workbook/canarying-releases/) | "Rings of 1, 5, 25 and 100 percent with automatic rollback on SLO breach" | Ad-specific health metrics | NEW-7-9, NEW-7-10 | rings useful only after enough traffic for stable health metrics | canary rollback simulation | killswitch/ttl-ignored (M-122) | none |
| D12-07 / D12-10 / D12-11 (shedding, chaos, load) | no public detail | DiRT (named in Echo file; not fetched) | "k6 to 10 times target load; capacity ceiling recorded" NOT_STARTED | Spike-based target, ad scenarios | S1–S9, chaos matrix 6.3 | 10k DAU for S1-S5; 100k for all | k6 + fault injection | late-ad (M-20), replica-budget-read (M-32) | none |
| D04-05 (live threads NOTIFY) | n/a | n/a | "`NOTIFY` trigger plus… server-sent events" | Commit-serialization risk (Recall.ai, PUBLISHED) | Reproduce on PG 17; else outbox polling | about 100k+ concurrent writers (GUESS) | write-storm test with NOTIFY on/off | n/a | none |
| D15-10 (cost model) | no public number | no public number | "Measured cost per million requests; 1k to 10M user table" | No numbers | Cost per 1,000 ad requests from S1 vs table 1.5 | 0 | cost report in CI artifact | n/a | none |
| NEW-7-1 | n/a | Rule 29, Rule 37 | not covered | Decision log with serving-time features, propensities; replay harness | partitioned `ad_decisions` + `scripts/replay-auctions.ts` | before first A/B or OPE (D06-11) | replay determinism INV-11 | auction/nondeterministic (M-07) | consent: log only consented features |
| NEW-7-2 | n/a | ML Test Score "Training is reproducible" | not covered | Golden datasets | frozen synthetic decision logs and expected outputs | 0 | golden diff in CI | any auction mutant | none |
| NEW-7-3 | Meta feature monitoring | TFDV | D05-12/13 partly | Schema/skew/drift on ad logs | schema + thresholds per ad table | first ad logs | fixture tests | feature/stale-served (M-24) | none |
| NEW-7-4 | joiner anomaly stop (2014) | Rule 10 | not covered | Trainer circuit breaker | INV-64 | first training run | stale-joiner simulation | no check | none |
| NEW-7-5 | Snapshot Validator | Rule 9 | D06-28 partly | `validateSnapshot()` | pre-serve validator | first shadow→serving | corruption fixtures | ece-abs (M-115) | none |
| NEW-7-6 | no public design | overdelivery tolerance only | not covered | Sharded token bucket + leases | section 4 | one hot campaign or about 100k DAU (GUESS) | INV-16/20 races | lease-double-return (M-30), shard-rebalance-leak (M-34) | none |
| NEW-7-7 | no public design | Photon exactly-once-eventually billing joins | not covered | Signed impression token, UNIQUE billable impression, reconciliation job | section 1.1 | first paid campaign | INV-49/50 | charge-on-decision (M-100), dedupe-timestamp (M-101) | ledger audit trail |
| NEW-7-8 | n/a | n/a | not covered | Integer paise and one rounding rule | `Money` type + largest-remainder split | first invoice | INV-44, 55 | float (M-95), round-per-line (M-110) | GST rules: counsel |
| NEW-7-9 | podcast mentions canaries | SRE rollback | D01-11 partly | Kill-switch hierarchy + propagation test | global/surface/format/model/advertiser/campaign flags | 0 | INV-65 | ttl-ignored (M-122) | none |
| NEW-7-10 | canary/health checks | concurrent-control canary | D11-16 partly | Ad-specific canary metrics | section 2.1 | enough traffic for stable health metrics | rollback simulation | n/a | none |
| NEW-7-11 | n/a | n/a | not covered | Read-only shadow auction | `READ ONLY` transaction, write trap | before first shadow model | INV-66 | shadow/writable (M-120) | consent: shadow reads consented features only |
| NEW-7-12 | n/a | n/a | D07-29 tests recall only vs exact | Filtered recall | partial indexes, iterative scans | at 10k ads with filters (GUESS) | S9 sweep | retrieval/filter-after-ann (M-18) | none |
| NEW-7-13 | n/a | n/a | D01-14 clock only | IST rollover job | idempotent, advisory-locked rollover | first campaign | INV-19, S3 | rollover-plus-equals (M-28) | none |
| NEW-7-14 | n/a | n/a | D12-11 generic | 9 PM spike profile | S1–S9 | before launch | k6 | n/a | none |
| NEW-7-15 | n/a | n/a | D04-13 seam | Replica never used for money reads | lint/wrapper | when a replica exists | injected lag | replica-budget-read (M-32) | none |
| NEW-7-16 | n/a | n/a | D04-05 | NOTIFY guard | see 6.4 | threads scale | write-storm | n/a | none |
| NEW-7-17 | n/a | n/a | thresholds differ across files | One config for k floors and ECE gates | `packages/shared/config` + test that reads all docs | 0 | INV-41 | k-wrong-constant (M-60) | consent-law thresholds: counsel |
| NEW-7-18 | n/a | n/a | D07-14 "60 ms timeout" vs 40 ms | Exchange never inline | prefetch/async | when exchange turns on (last, ME §3) | slow-partner test | exchange/inline-60ms (M-73) | none |
| NEW-7-19 | n/a | ML Test Score | not covered | Per-model 28-test score gate | script | first serving model | CI | n/a | none |
| NEW-7-20 | n/a | n/a | D11-07 | Ads mutants (122) in 6 new shards | extend `db/test/mutate.ts` | 0 | CI kill rate 100% | all of section 7 | none |
| NEW-7-21 | n/a | n/a | "frequency counters 7 days" vs 7-day cap | Retention ≥ window + margin | retention of 8 days or window-aware purge | 0 | INV-26 | freq/retention-day7 (M-39) | none |
| NEW-7-22 | n/a | Overdelivery accounting | not covered | Metric and cap for unbilled overdelivery | `overdelivery_paise` metric; charge cap = budget | first campaign | INV-16/22 | reservation-uncounted (M-35) | none |

## 3. Conflicts inside Echo's files, and between the research parts, with a ruling for each

Rulings below are this report's recommendations. Where a ruling needs an owner decision it is repeated in section 8. All thresholds should live in one config file (NEW-7-17, mutants M-59, M-60, M-115) so tests, docs and code cannot drift apart.

### 3.1 Conflicts inside Echo's own files

| # | Conflict (quotes as the notes give them) | Ruling and reasoning | Source and label |
|---|---|---|---|
| 1 | **Calibration: ECE 0.015 vs 2% vs 5%.** D07-07 "PAVA isotonic; ECE under 0.015 on held-out data"; D07-39 / ADR 0024 "calibration error (at most 2% after calibrators)"; MODEL_CATALOGUE F03 "calibration within 5%", F05 "expected calibration error ≤ 2%". | Replace all three with one rule: the **calibration ratio** mean(predicted) / mean(observed) per slice, within 1.0 ± 0.02 only for slices with at least 2,500 held-out positives; slices below that inherit the parent calibrator and are reported "uncalibrated slice". Use Platt (or one scale factor with shrinkage) below about 1,000 clicks, isotonic from about 5,000. Keep absolute ECE only for high-base-rate tasks. Reason: absolute ECE 0.015 is larger than the click rate itself at 1% CTR. Statistical limit: the ratio's standard error is about 1/√clicks, so 2% at one standard error needs about 2,500 clicks and a 95% band of ±2% needs about 9,600 (Part 1). Part 4 uses 2,500 for the gate. The two parts differ only in confidence level. This report adopts 2,500 for the gate and shows the interval, and flags that 9,600 is needed for a strict 95% claim. The "10,000 impressions and 100 clicks" rule wakes a model but must not satisfy the serving gate. | Meta defines calibration as the ratio of average estimated CTR to empirical CTR (PUBLISHED, [He et al. 2014](https://quinonero.net/Publications/predicting-clicks-facebook.pdf)). Google uses relative bias and a calibration layer (PUBLISHED, [McMahan et al. 2013](https://static.googleusercontent.com/media/research.google.com/en//pubs/archive/41159.pdf)). Thresholds and sample sizes: INFERRED. Neither company publishes a launch threshold ("no public number"). |
| 2 | **Aggregate floors k ≥ 25 / 50 / 100.** Radar D07-19 "cohorts of at least 25"; ADR 0024 §7 "ad aggregates need k ≥ 50", F13 look-alikes k ≥ 50; MONETIZATION_ENGINE §9 "k >= 100 floor for any breakdown", D07-12 "cohorts below 100 are refused in SQL". | One table, one config constant per row (Part 4): campaign totals of the advertiser's own campaign have no floor (rounded and delayed); any breakdown by region, age band, interest or device needs **k ≥ 100** unique people per cell, with smaller rows merged into "Other"; look-alike seeds **k ≥ 100**; Culture Radar **k ≥ 25 plus differential privacy** (a different product); lift results need at least 1,000 conversions and 150 treated plus 65 control (copied from Google, statistical not privacy). Edit ADR 0024 §7 and F13 so "k ≥ 50" is no longer a general rule. For per-segment calibrators and features, the minimum is the click count in conflict 1, not a k floor. Mutant M-60 uses the wrong constant. | Echo quotes in Parts 1, 2, 4, 7. Google ADH floors (about 20, 50, 10 depending on mode) and Meta lift cells at 100+ combined conversions: PUBLISHED per Part 4. The 150 + 65 lift figure is copied from Google per Part 4. |
| 3 | **D07-05 vs D07-26.** D07-05 "one per feed page at most"; D07-26 "At most one sponsored item per six feed cards". | D07-26 wins. In an endless feed "page" disappears. Rewrite D07-05 as a **rolling window**: at least 6 organic items between ads across pagination and prefetch, never in the first 2 items, and keep the 1-in-6 as a hard ceiling. Mutant M-42 (spacing resets per page); INV-28. | Parts 1, 2, 7. INFERRED. Neither Meta nor Google publishes an "ads per N items" number. |
| 4 | **MONETIZATION_ENGINE §2 rule 2 vs ADR 0023.** Rule 2 "Private drafts never carry ads"; ADR 0023 allows "at most one sponsored card per six drafts; none among the first two drafts of a batch; none when a batch has fewer than six drafts; a daily cap per person". | ADR 0023 is newer (the engine file was written 2026-12-04, ADR 0023 on 2026-12-06). Edit rule 2 to say: private drafts are never *used* to choose an ad (the "no reflection" rule); a sponsored card may appear *between* drafts under ADR 0023. Keep the property test "same drafts give the same ad candidates" (M-65). | Part 2. Fact about Echo's files. |
| 5 | **Rule 1 vs lead ads (A9) and the exchange (E6).** Rule 1: "Advertisers never receive a person's id, handle, contact, history or exact location (DPDP Act s. 4 to 7, ADR 0003)"; rule 2.1 "never sells, rents or hands over data about a person"; engine 10 sells leftover slots to outside buyers with partner consent. | Write explicit exceptions. **Lead ads:** only the fields the person tapped to send, to the one brand shown on the pre-tap screen, as a separate consent that is never bundled with using Echo (CHG-4). Mutants M-70, M-71. **Exchange:** contextual only (no user id, no IFA, no precise location, coarse region, consent signals set from Echo's record); drop IP entirely if the buyer does not need it; build last. Mutants M-73, M-74, M-75. Both stay behind GATE until counsel signs. | Parts 2, 5, 8. INFERRED. |
| 6 | **D09-28 vs the owner's phone-location unlock (B6).** D09-28 "The registry refuses ... location (Uber, Rapido, Google Maps) ... SMS, screen reading and lists of installed or used apps". | Rewrite D09-28 as: refuse *other apps'* location history; allow *Echo's own* OS location permission under B6 limits: area cell with effective radius of at least 2 km (GUESS), at least 100 consented users in the cell, sensitive-place pings dropped before storage, never sold per person, never "Always" permission for ads. Mutant M-72 (precise coordinates used). | Parts 2, 3, 8. Radius and k are GUESS chosen to sit above Oregon's 1,750 ft and Washington's 2,000 ft thresholds ([Davis Wright Tremaine on Oregon HB 2008](https://www.dwt.com/blogs/privacy--security-law-blog/2025/06/oregon-teen-and-geolocation-privacy-law-2026); Washington text per Part 3). |
| 7 | **60 ms exchange timeout (D07-14) vs the 40 ms ad decision (D07-33).** | The exchange call is **never inline**. Prefetch for the next slot, or run only for leftover slots after the first-party decision (NEW-7-18, mutant M-73). The 60 ms is the exchange's `tmax` minus internet latency, set by the exchange, not by Echo. | Parts 5 and 7. OpenRTB 2.6 `tmax` is PUBLISHED ([IAB Tech Lab OpenRTB 2.6](https://github.com/InteractiveAdvertisingBureau/openrtb2.x/blob/develop/2.6.md)); the design rule is INFERRED. |
| 8 | **Frequency-counter retention 7 days vs a 7-day cap window.** ME §6 "frequency counters 7 days"; D07-11 "At most 3 a day and 7 a week". | Retain at least window plus margin (8 days) or purge window-aware. Mutant M-39 (retention purges a day still inside the weekly window); NEW-7-21; INV-26. Withdrawal still purges personal counters (M-40). For people without ads consent, key the cap to the rotating ad-subject id and delete after 7 days. Counsel must confirm (section 7). | Parts 1, 3, 7. INFERRED. |
| 9 | **Snap AI-lens subscriptions vs "cosmetic only".** ADR 0017 "Cosmetic only (premium card themes, extra Echo Wrapped styles and similar)"; D07-27 "a test proves no core feature needs a purchase". Snap's fastest growth came from non-cosmetic AI and storage plans. | Keep **cosmetic only** and `FF_PAID_EXTRAS` off until the owner decides. If the owner wants storage or AI plans, amend ADR 0017 and define "core" in the test (Log export and deletion must stay free). Realistic planning: 1% to 3% of monthly users paying INR 99 to 199 a month (GUESS), which will not fund ads infrastructure at 100k users. | Part 5. Snap Other Revenue $349.7M in Q3 2026, up 84%, and 30 million paid subscribers are REPORTED by [PPC Land](https://ppc.land/snap-ad-revenue-gains-4-as-subscriptions-supply-74-of-q3-growth/); the 8-K excerpt the researcher fetched did not show Other Revenue, so verify against the [Snap Form 8-K exhibit 99.1](https://www.sec.gov/Archives/edgar/data/0001564408/000156440826000063/snap-20261104xexx991pressr.htm). |
| 10 | **Amazon "app must be free" vs paid extras.** Amazon Associates India agreement s.21 requires the app to be free; s.3 requires the approved-app ID and the Mobile Associates API for in-app links; s.7 excludes purchases through unapproved apps. | If `FF_PAID_EXTRAS` turns on, Amazon's s.21 may be breached. Do not show Amazon affiliate links in the app until (a) Echo is an approved app and (b) counsel or Amazon confirms in writing that a free app with optional cosmetic purchases qualifies. Use other partners meanwhile. | PUBLISHED, [Amazon Associates Program Operating Agreement (India), "Updated: November, 2021"](https://affiliate-program.amazon.in/gp/associates/agreement). Reading of s.21 against paid extras: INFERRED. |
| 11 | **ADR 0023 "no reflection" vs ME §8 step 9.** ADR 0023: "An ad in the deck is never chosen from the drafts or captures on that screen, or from the batch's items." ME §8 step 9: "a match-day sponsor on a cricket collision card, chosen from the card alone". | The two files treat "card content" differently (collision cards live in the Friends feed, drafts in the deck). Split contextual into tiers: **T0 moment-only** (calendar, time, coarse region, device class; safe for everyone), **T1 card-entity** (the entity on the card on screen; a grey zone under DPDP), **T2 personalised** (needs ads consent). Put T1 in the ads consent screen as a separate toggle; people who say no get T0 only. Owner decision. | Part 3. INFERRED; counsel must confirm (section 7). |
| 12 | **Impression rule is display-only.** ME §9 "at least 50 percent of the card is visible for at least 1 second". No video rule. | Add a video variant: 50% of pixels for 2 seconds while playing, once autoplay (A2) ships. Mutant M-93 covers the `>` vs `≥` boundary. | Part 2 (INFERRED from MRC display rule; Google viewability page listed in the sources). |
| 13 | **Draft-deck daily cap has no number.** ADR 0023 says "a daily cap per person" with no value. | Owner decision. Proposal: 3 sponsored cards per day in the deck and 10 per day across all surfaces until a long-term holdout says otherwise (GUESS). Without a number, mutant "cap off by one" cannot be killed. | Part 1. GUESS. |
| 14 | **GSP price units.** `price = (TV_2 − q_1) / p̂_1(action)` is a price per action, but Echo sells CPM, CPC and CPA. | Compute everything as eCPM in integer paise: CPC `1000 × bid × p̂(click)`, CPA `1000 × bid × p̂(click) × p̂(conv\|click)`, CPM as is. Clamp TV at 0. Mutants M-01 to M-04. | Part 1. INFERRED. |

### 3.2 Where two research parts disagree

| # | Disagreement | Which is right, and why |
|---|---|---|
| 1 | **Meta daily overspend.** Part 1: not on the developer pacing page, "up to 25%" is UNSURE. Part 6: Meta's Budgets page says "On those days, up to 25% more than your daily budget may be spent" and "You won't be charged more than your lifetime budget for your ad set's results". | **Part 6** is right: it fetched the [Meta for Developers Budgets page](https://developers.facebook.com/documentation/ads-commerce/marketing-api/bidding/overview/budgets) (via fetch summary, date not shown). Part 1 looked at a different page ([Pacing and Scheduling](https://developers.facebook.com/documentation/ads-commerce/marketing-api/bidding/overview/pacing-and-scheduling)). |
| 2 | **Echo's overspend policy.** Part 1: serve up to about 110% (GUESS) but bill at most 100% of budget and the prepaid balance, with the rest an unbilled cost to Echo. Part 6: cap at 1.25x daily budget and credit anything above. | They differ on whether Echo may bill over the stated daily budget. This report recommends the stricter rule (**never bill above the stated daily budget or prepaid balance**) because small prepaid advertisers and the dark-pattern list (drip pricing, trick wording) make billing above the stated limit risky. Owner decision (section 8). |
| 3 | **Google overspend source.** Part 1 cites [answer 2375423](https://support.google.com/google-ads/answer/2375423?hl=en) (fetched: up to twice daily, 30.4 times monthly, served cost may exceed but billing never does). Part 7 cites [answer 1704443](https://support.google.com/google-ads/answer/1704443) for the same quote. Part 6 says "up to twice" was "from Part 1's prompt, not re-verified". | The claim itself is consistent. Part 1's URL has the fetched quote. Part 7's URL was cited with the same quote, but the notes do not say whether it was opened. Treat 2375423 as verified and check 1704443 (section 9). |
| 4 | **Attribution window.** Part 1 assumed "7-day click and 1-day view" and tagged it UNSURE. Part 4 found Meta's reporting default is 7-day click plus 1-day view and that Meta removed 7-day and 28-day view windows from its Insights API on 2026-01-12. | **Part 4** is right; it cites [Meta for Developers, 2025-10-16](https://developers.facebook.com/blog/post/2025/10/16/ads-insights-api-metric-availability-updates/). Echo should store the window in config and put it in report columns (NEW-4-1). |
| 5 | **Latency tails.** Part 1: p99 70 ms, hard timeout 80 ms, then no ad. Part 7: p99 about 80 ms, hard deadline 100 ms. | Both are GUESS. Use Part 1's stricter **70 ms p99 and 80 ms hard timeout** as the first config, because the feed's own p95 is 150 ms. Replace with D12-11 load-test results. If p99 cannot meet 70 ms on the target droplet, Part 7's values are the fallback. |
| 6 | **Ad requests per daily user.** Part 1 assumes 4 ad-eligible feed requests per DAU per day. Part 7 assumes 10 (feed loads plus draft-deck loads). | Both GUESS, not a real conflict. Part 7's 10 is safer for cost sizing because it includes the draft deck. Measure it. |
| 7 | **When a long-term ad-load holdout is worthwhile.** Part 4 (NEW-4-6): 1M users (50k per arm gives about 0.8 percentage points minimum detectable effect). Part 8 (A2 row): 100k users "to read retention". Part 1 and Part 2: set ad load with a 60 to 90 day holdout from 100k. | **Part 4** is the more rigorous, with an explicit power figure. Before 1M, use the fixed ceiling (1 in 6) plus guardrails and a small reduced-load arm for direction only. |
| 8 | **DPDP commencement and consent managers.** Part 3: Rule 4 (consent managers) effective 13 Nov 2026 and most duties 13 May 2027, per Corpseed and Baker Botts summaries, notified 13 or 14 Nov 2025 (one-day conflict). Part 8: Rules 3, 5 to 16, 22, 23 start 18 months after publication; a proposal to shorten to 12 months was unresolved in Feb 2026; Rule 4 timing "CONFLICT, UNSURE" (S1 says a later date to be notified). | No part can settle it. The Gazette text is authoritative and neither part fetched it. Build to the strict standard now and ask counsel (section 7). Part 3's statement that consent managers "became registrable on 13 Nov 2026" is REPORTED only. |
| 9 | **Penalty figures.** Part 8: Consumer Protection Act s.21 fines "up to Rs 10 lakh, and Rs 50 lakh for repeats" (recall) versus a source saying "Rs 10 lakh for individuals and Rs 50 lakh for entities" ([Sansa Legal](https://www.sansalegal.com/post/asci-influencer-advertising-guidelines-2026-disclosure-rules-for-paid-content-and-ai-influencers), REPORTED). | Unresolved. Check the Act text on India Code. Do not quote either figure to the builder. |
| 10 | **Flipkart payout threshold.** Flipkart's FAQ says Rs 5,000 (EFT) and Rs 2,500 (gift voucher); its T&C says balance withheld until Rs 25,000. Cuelinks' own page says both "Upto 7.20%" and "Upto 12%". | Part 5 says do not state one number. Both appear on [Flipkart Affiliate FAQs](https://affiliate.flipkart.com/faqs) and [Flipkart Affiliate Terms and Conditions](https://affiliate.Flipkart.Com/terms-and-conditions). |
| 11 | **Snap subscriber timing.** TechCrunch: "up 5 million since February, when it reported 25 million". PPC Land: "more than 25 million disclosed in July". | Unresolved, immaterial. Both agree on the 30 million figure for Q3 2026. |
| 12 | **Learning-phase threshold.** Part 1: Meta's "about 50 conversions a week" is from the task prompt, the Meta pages were blocked (UNSURE). Google's thresholds (15 conversions in 30 days for target ROAS) are PUBLISHED. | Use Google's published figures as defaults and treat 50 per week as unverified. |
| 13 | **Online Gaming Act penalty and source quality.** Part 8 cites a Mondaq summary ("up to 2 years' jail and Rs 50 lakh", statute PDF "title only"). Part 6 read the Act on India Code via a fetch summary: s.9(2) "fine which may extend to fifty lakh rupees or with both", imprisonment term truncated. | **Part 6** is the better source for the text and the commencement footnote (1 May 2026, S.O. 1994(E) dated 22 April 2026, read through a summary, confirm on the raw PDF). The jail term is REPORTED only. Both agree on the Rs 50 lakh figure. |
| 14 | **GST rate source.** Part 6's GST rate (flat 18%, SAC 998365 and 998361) comes from one secondary page ([TaxGarden](https://taxgarden.in/blog/gst-on-advertising-services-google-meta-ads-rcm-india-2026)). No other part states a GST rate. | Do not hard-code. Counsel confirms (section 7, item 11). |


## 4. A dependency-ordered build list, in five waves

Rules for the order. (1) Nothing that touches money or consent ships before its test and its mutants are killing. Echo's own rule is a 100% kill rate on every critical rule (Gate 4; D11-07 "287 of 287 in eight shards"). (2) A mutant without a killing test fails CI (Part 7 section 7). (3) Mutant IDs M-01 to M-122 are Part 7's; no new IDs are invented here. Part 8's enforcement tests (for example "set `min_age[KR]` to 18") have no M-numbers in Part 7, so the builder must assign them. (4) Part 7 suggests six new mutation shards: auction and ranking (M-01 to M-25), pacing and frequency (M-26 to M-44), consent and firewall (M-45 to M-61), surfaces and commerce (M-62 to M-84), measurement and ledger (M-85 to M-112), platform (M-113 to M-122). (5) User counts are INFERRED triggers, not facts.

### Wave 0: foundations that need no users and no ads (engineering only)

| Step | Build | Control IDs | Tests (Part 7 invariants and others) | Mutants |
|---|---|---|---|---|
| 0.1 | One config for every threshold: k floors, calibration ratio and minimum clicks, attribution windows, caps, timeouts. A test reads all docs and code constants. | NEW-7-17, NEW-4-7, NEW-4-8 | INV-41; docs-versus-config test | M-59, M-60, M-61, M-79, M-115, M-92 |
| 0.2 | `Money` type: integer paise, one rounding rule, largest-remainder splits. | NEW-7-8 | INV-44, INV-55 | M-95, M-110 |
| 0.3 | One request clock and IST budget day. `budget_day = date(now() AT TIME ZONE 'Asia/Kolkata')`; idempotent, advisory-locked rollover job. | D01-14 (exists), NEW-7-13, C7 | INV-18, INV-19; clock-replacement test | M-27, M-28, M-38 |
| 0.4 | Double-entry ledger with append-only entries, `UNIQUE (source, source_id, leg)`, idempotency keys that compare payloads, bounded refunds; transactional outbox. | F2 / D07-18, D01-09, D01-10, D12-05 | INV-43 to INV-48, INV-56, INV-57; forced-race tests (5 of 5 fail without the lock) | M-94, M-96, M-97, M-98, M-99, M-109, M-111, M-112 |
| 0.5 | Kill-switch hierarchy: global, surface, format, model, advertiser, campaign; propagation test with a TTL. | NEW-7-9, D01-11 | INV-65 | M-122, M-121 |
| 0.6 | Consent gate as the single choke point (D09-21 purpose check); flags never bypass consent; GPC; ghost mode; blocked advertisers; null age refuses; typed `ContextualQuery` that cannot hold a person id. | D07-03, D07-22, D09-21, B10, B11, B8 | INV-31 to INV-35, INV-38 to INV-40, INV-42 | M-19, M-45 to M-54, M-58 |
| 0.7 | Firewall: dependency lint (D07-01, exists), random-bid property test (D07-02), organic list byte-identical with the port disabled, database grants that keep ad tables out of organic reads, no ad dwell in organic features. | F5, D07-01, D07-02 | INV-36, INV-37 | M-55, M-56, M-57 |
| 0.8 | Market gate: `market_config.yaml`, build-time check, runtime guard; effective feature = flag AND market_ready AND consent. Only India READY. Per-market age floor (KR 19), DPDP phase guard, transfer register, representative flag, grievance clocks. | D09-25, NEW-8-1 to NEW-8-7, D09-11 | Property over every country and feature; table test `min_age[KR] == 19` | none in Part 7; builder assigns IDs |
| 0.9 | Decision log with serving-time features, propensity, model and calibrator versions; replay harness; golden datasets; shadow path that is read-only. | NEW-7-1, NEW-7-2, NEW-7-11 | INV-11, INV-66; golden diff in CI | M-07, M-120 |
| 0.10 | Money-path intake: signed impression token (HMAC over request_id, slot, ad_id, person_id, expiry), `UNIQUE (request_id, slot, event_type)`, ledger post in the same transaction as the first billable impression, nightly reconciliation that blocks invoicing on any difference. | NEW-7-7, D07-36 | INV-49, INV-50, INV-52 | M-100, M-101, M-102 |

### Wave 1: first direct-deal campaigns (about 0 to 10k users; staff-run console; manual KYC; prepaid by bank or UPI top-up)

| Step | Build | Control IDs | Tests | Mutants |
|---|---|---|---|---|
| 1.1 | Slot contract and formats. Rolling 1-in-6 window across pages, none in the first 2 items, "Sponsored" label on all three formats, "Why this ad?" and "Hide ad", never on consent, settings or threads. Deck rules from ADR 0023 with the owner's daily-cap number. Post gesture does nothing on an ad; ads never stored as drafts; no reflection. | A1, A3, D07-05, D07-26, D07-37, D07-38, NEW-2-4 | INV-28, INV-29, INV-30; render test per format; no-reflection property | M-42, M-43, M-44, M-62, M-63, M-64, M-65 |
| 1.2 | Auction: eCPM in integer paise, clamp TV at 0, second price with per-surface reserve, deterministic tiebreak, eligibility before truncation. Start with declared bids and format-prior CTR (no model). | C6, D07-10, NEW-1-8 | INV-01 to INV-07, INV-11, INV-12; golden replay | M-01 to M-07, M-08, M-09 |
| 1.3 | Pacing: probabilistic throttle `r = min(1, remaining / forecast)`, guarded single-statement budget update, sharded bucket for hot campaigns, reservation at decision then commit at viewable impression, billed at most the stated daily budget and prepaid balance, `overdelivery_unbilled` account. | C7, D07-09, NEW-1-3, NEW-6-11, NEW-7-6, NEW-7-22 | INV-16 to INV-23, INV-17 (replica lag); forced races | M-26, M-29, M-30, M-31, M-32, M-33, M-34, M-35 |
| 1.4 | Frequency caps per person at ad level (3 a day, 7 a week), guarded increment, IST day, viewable-impression basis, hide suppression, retention 8 days, withdrawal purge. | C8, D07-11, NEW-7-21 | INV-24 to INV-27 | M-36 to M-41 |
| 1.5 | Latency and timeouts: stage timers, hard timeout then "no ad", ads run in parallel with organic ranking, exchange never inline. | C10, D07-33, NEW-7-18, NEW-7-14 | Forced-slow fake test; feed-survives-timeout test | M-20, M-21, M-73 |
| 1.6 | Retrieval as filtered exact scoring while live ads are few; HNSW only above about 10k live ads with iterative scans and partial indexes. | C1, D07-29, NEW-7-12 | Recall at 500 versus exact on the filtered set at least 0.95 (nightly) | M-16, M-17, M-18 |
| 1.7 | Contextual targeting T0 (moment only), T1 behind its own toggle; moment calendar; sensitive-place list; special-category refuse list for housing, jobs and credit. | B1, A5, NEW-2-7, NEW-3-1, NEW-3-2 | D07-22 "ad request carries no personal features" trace test | M-19, M-45, M-58 |
| 1.8 | Minimal console and review: 3-object model (campaign, ad set, ad), "Boost this card", tiered KYC (manual at first), India refuse and restricted category engine, ad review state machine, "no ad runs before verification". | F1, F3, NEW-6-4, NEW-6-5, D07-20, D07-34 | State-machine test; category property | M-107, M-108 |
| 1.9 | Basic invalid-traffic filter before billing; device-attestation scaffolding (App Attest, Play Integrity) on ad events; filtered events retained a year. | F4, NEW-6-8, D07-36 | Simulated bot streams; INV-54, INV-48 | M-105, M-106 |
| 1.10 | Reporting: totals only, delayed and rounded; viewability rule 50% for 1 s (display) and 50% for 2 s (video); attribution policy in config. | NEW-4-1, NEW-4-8, NEW-2-5 | INV-51; report-floor property | M-91, M-93 |
| 1.11 | Flat-fee sponsored themes by direct deal (brand sees totals only, never preselected). Affiliate link wrapper with visible label (build and apply to programmes; show only where programme terms allow). | A4, D07-21, E1, D07-17, NEW-5-2 | UI default test; label test | M-68, M-78 |

### Wave 2: self-serve and first learned models (about 10k to 100k users; prepaid via a licensed payment aggregator)

| Step | Build | Control IDs | Tests | Mutants |
|---|---|---|---|---|
| 2.1 | Payment provider port and webhooks (prepaid wallet; Echo does not hold third-party merchant money); GST invoices, credit notes and TDS receivable (counsel-gated). | NEW-6-3, NEW-6-1, NEW-6-2, NEW-6-10 | INV-45, INV-55; webhook-replay test | M-109, M-110 |
| 2.2 | FTRL ranker with strong priors; negative downsampling with recalibration; wait-window label joiner; delayed-conversion states `pending, confirmed, reversed`; NE and calibration-ratio gates with intervals; hierarchical fallback so a thin variant never serves. | C3, C4, C5, C11, C12, C14, NEW-1-5, D07-06 to D07-08, D07-35, D07-39 | INV-08, INV-13, INV-14, INV-15, INV-63; walk-forward test with an injected leak | M-10 to M-15, M-92, M-115, M-119 |
| 2.3 | Minimum-quality gate on the hide and report posterior upper bound, independent of bid; quality term in INR per 1,000 impressions. | NEW-1-4, C2, D07-30 | No bid makes a gated ad win | M-08, M-09 |
| 2.4 | Exploration: minimum-impression guarantee, Beta Thompson with hierarchical priors, capped share, propensity logged on every row; campaign learning states. | C9, C15, NEW-1-2, D07-32 | INV-10; simulated regret | M-22, M-23 |
| 2.5 | Model registry and governance: immutable lineage, promote and rollback, kill flag, skew job, snapshot validator, trainer circuit breaker, per-model test score. | D06-12, D06-17, D06-26, D06-28, D06-29, D06-31, D06-33, NEW-7-4, NEW-7-5, NEW-7-19 | INV-58, INV-59, INV-61, INV-63, INV-64 | M-113, M-114, M-116, M-118, M-121 |
| 2.6 | Feature store rules: declared features, consent tier per feature, point-in-time joins, drift alarms, deletion reaching training snapshots. | D05-10 to D05-13, D05-16, C13, C16 | INV-60; drift fixtures | M-24, M-25, M-117, M-118 |
| 2.7 | Conversions API (signed, idempotent, scoped dedupe), experiment platform (SRM halt, CUPED, always-valid test), guardrail registry. | D1 / D07-16, D4, NEW-4-7 | INV-53, INV-62; peeking simulation | M-88, M-89, M-90, M-103, M-104 |
| 2.8 | Per-campaign and per-creative frequency; per-person ad-load threshold; position-aware value. | C8, NEW-1-7, A2 | Rolling-window and holdout design tests | M-42 |
| 2.9 | Moment auctions and catalogue ads (feed spec, 4 to 6 products), Share to Echo with per-source purpose tags. | A5, A6, D07-31, A12, D05-17 | Size property 4 to 6; purpose-check per source | M-66 |

### Wave 3: scale and sensitive features (about 100k to 1M users; counsel signed)

| Step | Build | Control IDs | Tests | Mutants |
|---|---|---|---|---|
| 3.1 | GBT in the middle rung (hybrid with logistic regression, about 500-tree cap); early-stage ranker (500 to 50); two-tower retrieval; filtered ANN with nightly recall alarm. | C11, C1, NEW-1-6 | Student never worse than parent; recall sweep | M-16, M-17, M-18, M-114 |
| 3.2 | Auto-bidding: bid cap, then cost cap controller, stated as "not guaranteed". | NEW-1-1 | Controller converges within 20% of target (simulation); never above bid cap | none in Part 7; builder assigns |
| 3.3 | Lead ads, local ads, location, customer lists, paid panel, each behind its own flag and counsel row. | A9, A10, B6, B5, B9, NEW-3-3 to NEW-3-5 | End-to-end: no tap means zero outbound; area-rounding property; floor on match size; per-brand consent | M-70, M-71, M-72, M-76, M-77 |
| 3.4 | Culture Radar pilot with a privacy-budget ledger. | E3, D07-19, D09-17 | Averaging-attack test; budget-ledger race | M-79, M-80, M-81 |
| 3.5 | Collision commerce and sponsored Wrapped. | A7, A8, D07-23, D07-25 | Brand-view schema test; uniqueness test | M-67, M-69 |
| 3.6 | Incrementality: ghost-ad holdout, geo experiments for local ads, MMM export, long-term ad-load holdout (at about 1M per Part 4). | D2, NEW-4-3 to NEW-4-6, NEW-4-9, D5 | Allocation and stickiness properties; coverage simulation | M-85, M-86, M-87 |
| 3.7 | Paid extras only after the owner decides; store-fee and price table as config. | E5, D07-27, NEW-5-1, NEW-5-4 | Fresh-database flag test; no-purchase end-to-end | M-82, M-83, M-84 |
| 3.8 | Public ad library, political-ads gate (default refuse), brand-safety floor. | NEW-6-6, NEW-6-7, NEW-6-9 | Held-out recall check per language | none in Part 7 |
| 3.9 | Redis or a stream only when measured triggers hit (lock waits on budget rows, WAL volume, a second consumer needing replay). | Part 7 section 1.2 | S1 to S9 load scenarios | none |

### Wave 4: later (about 1M users and above)

Partner exchange, contextual only, behind default-off flag and last in sequence (E6, D07-14, mutants M-73, M-74, M-75). Creator payouts with KYC, TDS and a ledger account per creator (A11 money side, NEW-5-5). Target ROAS and Echo-side VCG for several slots (NEW-1-1, C6). Neural multi-task ranker with distillation (C11, NEW-1-6). Dedicated ranking service and GPU serving only if measured need (Part 1). Clean-room reports and noise-injected cross-tabs (Part 4).


## 5. Top 25 changes, ranked by revenue impact per unit of risk

**Ranking logic.** No source gives a rupee value for any of these. ME §15 says the real Indian price per 1,000 views must be "measured from Echo's own auctions, never assumed", and Parts 1 and 7 find "no public number" for ad revenue per request. So every score below is an ordinal **GUESS**. For each change I give R, the revenue leverage from 1 to 5 (how much of Echo's future revenue is protected by the control, or newly unlocked by it), and K, the risk from 1 to 5 (build effort plus legal exposure plus trust or firewall risk; a counsel-gated or consent-sensitive change scores higher). The score is R divided by K. Ties are broken by wave order in section 4, so the cheaper, earlier change ranks first. Controls that protect all revenue (ledger, budgets, consent) score high because a failure there loses money or breaks the law whatever else is built. Revenue features that depend on data Echo does not have (learned models, lift tests) score lower because they cannot pay off at 0 users.

| Rank | Change | Control IDs | R | K | R/K | Why this rank (all GUESS) |
|---|---|---|---|---|---|---|
| 1 | Integer-paise `Money`, balanced ledger, idempotent charges, nightly reconciliation | F2, D07-18, NEW-7-8 | 5 | 1 | 5.0 | Every rupee passes through it. Engineering only, no law needed. Mutants M-94 to M-99, M-110. |
| 2 | Guarded budget update, IST budget day, billed never above budget or prepaid balance | C7, NEW-1-3, NEW-6-11, NEW-7-13 | 5 | 1 | 5.0 | One race or a UTC-midnight bug double-spends on the first campaign. M-26, M-27, M-35. |
| 3 | Consent choke point plus market gate (only India READY) | D09-21, D09-25, NEW-8-x | 5 | 1 | 5.0 | Protects all personalised revenue and stops accidental market opening. M-45, M-46. |
| 4 | Signed impression token, one billable impression per request and slot, same-transaction ledger post | NEW-7-7 | 4 | 1 | 4.0 | Stops double billing and bill-at-decision. M-100, M-101, M-102. |
| 5 | Auction in eCPM paise with reserve, clamp and deterministic ties | C6, D07-10 | 4 | 1 | 4.0 | In a thin market the reserve is most of the revenue (Part 1, INFERRED). M-01 to M-07. |
| 6 | India refuse and restricted category engine plus review state machine | F3, NEW-6-5 | 4 | 1 | 4.0 | Online money-game ads are banned by s.6 of the Online Gaming Act 2025 (PUBLISHED via fetch summary, Part 6); the fine may extend to Rs 50 lakh, and the 2-year jail term is REPORTED only (Part 8). M-107, M-108. |
| 7 | Rolling 1-in-6 window, labels on every format, forbidden surfaces | A1, A3, D07-26 | 4 | 1 | 4.0 | Disguised-ad risk (CCPA dark patterns) and a clear ceiling on ad load. M-42 to M-44, M-62. |
| 8 | Frequency caps with guarded increment, 8-day retention, withdrawal purge | C8, NEW-7-21 | 3 | 1 | 3.0 | Cheap, testable, protects user experience. M-36 to M-41. |
| 9 | Firewall extensions: DB grants, byte-identical organic list, no ad dwell in organic features | F5 | 3 | 1 | 3.0 | Keeps the product trust that makes ad revenue possible. M-55, M-56, M-57. |
| 10 | One config for k floors, calibration ratio, windows | NEW-7-17 | 3 | 1 | 3.0 | Removes conflicts 1 and 2 in section 3. M-59, M-60, M-115. |
| 11 | Decision log with propensity and versions; replay harness | NEW-7-1, C9 | 3 | 1 | 3.0 | Without logged propensity, off-policy evaluation is impossible later. M-07. |
| 12 | Minimum-quality gate independent of bid | NEW-1-4 | 3 | 1 | 3.0 | A rich advertiser cannot buy a high-hide creative into the feed. M-08, M-09. |
| 13 | Flat-fee sponsored themes sold by direct deal | A4, D07-21 | 3 | 1 | 3.0 | Needs no model and no personal data; brand sees totals only. M-68. |
| 14 | Invalid-traffic filter before billing with refund through the ledger | F4, D07-36 | 4 | 2 | 2.0 | Advertiser trust. M-105, M-106, M-99. |
| 15 | Contextual T0 and moment calendar | B1, A5, NEW-2-7 | 4 | 2 | 2.0 | Earns from day one without consent; T1 stays behind a toggle. M-19. |
| 16 | Minimal console, "Boost this card", tiered KYC | F1, NEW-6-4 | 4 | 2 | 2.0 | Cannot sell without it. M-107. |
| 17 | Prepaid payments via a licensed aggregator, GST invoices, TDS receivable | NEW-6-3, NEW-6-1, NEW-6-2 | 4 | 2 | 2.0 | Needed for the first self-serve rupee; counsel decides rate, SAC and TDS section. M-109, M-110. |
| 18 | FTRL ranker with ratio calibration and NE gate | C3, C4, C12 | 4 | 2 | 2.0 | Real lift only after thousands of clicks per slice. M-10 to M-15. |
| 19 | Affiliate link wrapper with visible "Affiliate" label | E1, D07-17 | 2 | 1 | 2.0 | Small revenue; Amazon s.21 free-app clause blocks one programme. M-78. |
| 20 | Long-term ad-load holdout for the endless feed | NEW-4-6, A2 | 5 | 3 | 1.7 | Ad load is the biggest revenue and retention lever (Google's 2015 long-term study cut mobile ad load about 50%; Part 2), but needs about 1M users to measure. |
| 21 | Thompson exploration with a capped share | C9, D07-32 | 3 | 2 | 1.5 | Needs impressions to learn from. M-22, M-23. |
| 22 | Bid cap, then cost cap, labelled "not guaranteed" | NEW-1-1 | 3 | 2 | 1.5 | Needs at least about 15 conversions per 30 days per campaign (Google figure). |
| 23 | Catalogue ads with feed spec | A6, D07-31 | 4 | 3 | 1.3 | Higher revenue per card; feed refresh, price accuracy and affiliate terms add risk. M-66. |
| 24 | Lead ads with pre-tap consent screen | A9 | 4 | 4 | 1.0 | High-value but counsel-gated (DPDP s.6, Rule 3). M-70, M-71. |
| 25 | Paid extras (cosmetic only) | E5, D07-27 | 2 | 2 | 1.0 | At 100k users, GUESS 1,000 to 3,000 payers, INR 1 to 6 lakh gross a month before store fees. Owner decision. M-82 to M-84. |

Below the cut: customer lists, location-based local ads, paid data panel, creator payouts, partner exchange and tROAS all score about 1.0 or less because they combine sensitive data, counsel gates and a need for scale.


## 6. Law summary by market and the market-entry checklist as configuration

**Bottom line.** India is the only market that opens at launch. Its binding rules for Echo are the DPDP Act (opt-in consent, children under 18, no "legitimate interest" ground for ads), the CCPA dark-pattern list, ASCI rules plus the 2022 endorsement guidelines, and the 2025 online-gaming advertising ban. Every other market stays `BLOCKED` in configuration until its counsel row is signed. The text below is Part 8 as written, with every `(recall)`, UNSURE and "title only" tag kept exactly. **Part 8's author says to treat every `(recall)` claim as UNSURE until re-verified. No URL is given for those claims because none was fetched.** Part 8's source keys S1 to S22 are listed in section 10 under Part 8. Not legal advice.

**Age floors, by Part 8.** India 18 (self-declared today; D09-10), EU 18 (INFERRED, GUESS), UK 18 (recall), US per state (18; Alabama and Nebraska 19, Mississippi 21, UNSURE), Brazil 18 with no self-declaration, Indonesia UNSURE (18 or 21), UAE UNSURE (21), Saudi Arabia UNSURE, Korea 19, Japan 18 with an under-16 gate if the bill passes, Singapore UNSURE (18 or 21), Australia 18 with age assurance for the under-16 ban.

**Highest-impact legal facts, with their labels.** (1) The EU Commission preliminarily found TikTok in breach of the DSA over addictive design on 2026-02-06 (PUBLISHED, [European Commission](https://digital-strategy.ec.europa.eu/en/news/commission-preliminarily-finds-tiktoks-addictive-design-breach-digital-services-act)), and Meta on Instagram and Facebook in July 2026 (REPORTED, [Euronews](https://euronews.com/next/2026/07/10/instagram-and-facebook-hook-users-with-addictive-design-commission-finds)). (2) UK PECR fines now match UK GDPR from 5 Feb 2026 (PUBLISHED, [Clifford Chance](https://www.cliffordchance.com/insights/resources/blogs/talking-tech/en/articles/2026/02/key-aspects-of-the-data--use-and-access--act-take-effect.html)). (3) Korea raised its PIPA fine cap to 10% of revenue in Feb 2026 ([Hunton](https://www.hunton.com/privacy-and-cybersecurity-law-blog/south-korea-amends-privacy-law-to-authorize-fines-of-up-to-10-of-total-revenue)). (4) Saudi draft amendments (consultation 6 Oct to 5 Nov 2026) would add storage-in-Kingdom, which would break an India-hosted Echo ([Clyde & Co](https://www.clydeco.com/en/insights/2026/10/sdaia-publishes-draft-amendments-to-the-pdpl)). (5) Indonesia's GR 33/2026 takes effect 16 Jan 2027 but the agency does not exist yet ([DFDL](https://www.dfdl.com/insights/content-hub/articles/indonesia-personal-data-protection-law-gr-33-2026/)). (6) Australia banned under-16 accounts on age-restricted social media from 10 Dec 2025 (eSafety page was title only). (7) In India, the Online Gaming Act and Rules 2026 were in force on 1 May 2026 (REPORTED, [Mondaq](https://www.mondaq.com/india/social-media/1785870/the-promotion-and-regulation-of-online-gaming-act-2025-and-the-promotion-and-regulation-of-online-gaming-rules-2026)).

### 6.1 India (most depth)

#### Takeaway
India is the only launch market, and its binding rules for Echo are the DPDP Act (consent opt-in, children under 18, no "legitimate interest" ground for ads), the CCPA dark-pattern list, ASCI plus the 2022 endorsement guidelines, and the 2025 online-gaming ad ban. The DPDP Rules were notified on 14 Nov 2025 with most duties starting 18 months later (about May 2027). A proposal to bring that forward to 12 months was still unresolved in the latest source I found (Feb 2026), so Echo should build to the full standard now.

#### Cited Findings (table: the 10 items)

| # | Item | Findings (label, source) |
|---|---|---|
| 1 | Minimum / adult age | Echo's own floor is 18. DPDP s.9 treats anyone under 18 as a child: verifiable parental consent, and no tracking, behavioural monitoring or targeted advertising aimed at children (PUBLISHED, DPDP Act 2023 s.9, section text `(recall)`; Echo's ADR 0003 cites s.9). Rule 10 sets how parental consent is verified, and Rule 12 plus the Fourth Schedule give limited exemptions (PUBLISHED via S1). An adults-only app avoids VPC only if its age gate is credible; self-declaration is what Echo has today (D09-10). INFERRED: a regulator could say a self-declared 18+ gate is weak if minors are evidently present. Counsel should confirm. |
| 2 | Personalised ads: opt-in or opt-out; contextual | DPDP s.6 consent must be free, specific, informed, unconditional, unambiguous, with clear affirmative action (PUBLISHED, Act text `(recall)`; Echo's prompt quotes it). s.7 "legitimate uses" is a closed list with no advertising or "legitimate interest" ground (PUBLISHED `(recall)`). INFERRED: India is **opt-in** for personalised ads. Contextual ads that use only card content and no identifier are outside "personal data" processing; but IP and device IDs are personal data, so even contextual serving needs a lawful basis. Counsel question: does serving contextual ads using IP-derived coarse area need a s.6 consent, or can it sit under the "voluntary provision" use s.7(a)? UNSURE. DPDP has no special "sensitive" category (INFERRED, `(recall)`), but Echo's own never-list is stricter. Notices must be in English or an Eighth Schedule language (s.5(3), also D09-23). Rule 3 notice: clear, separate, simple language, with withdrawal and grievance channels (PUBLISHED via S1). |
| 3 | Location | No India-specific location statute. Location is ordinary personal data under DPDP, so needs consent or a s.7 use (INFERRED). Echo's design (area-level for ads, exact for features only, never near sensitive places) is stricter than the law needs. The Telecom/CERT-In rules do not govern an app's own location (INFERRED, GUESS). |
| 4 | Lead ads and data panels | Lead ads: the person's tap is a s.6 consent given to the brand as a separate data fiduciary; the brand must give its own notice (Rule 3). Echo must show, before the tap: the brand's name, what fields, why, how to withdraw, grievance contact (INFERRED from s.5, s.6 and Rule 3). "Unconditional" consent means no bundling a lead consent with using Echo. Data panel: DPDP does not forbid paying for consent, but a reward could undermine "free" consent (s.6) when the reward is large (GUESS). Records: a consent ledger with notice version (D09-05 is PARTIAL). Consent managers: Rule 4 registration. S1 says Rule 4 starts "a later date to be notified"; other reports tie consent managers to 12 months. CONFLICT, UNSURE. Echo has a port, D09-22. |
| 5 | Dark patterns; endless feed; autoplay | CCPA "Guidelines for Prevention and Regulation of Dark Patterns, 2023", notified 30 Nov 2023 under the CPA 2019 s.18, Annexure 1 lists 13 patterns: false urgency, basket sneaking, confirm shaming, forced action, subscription trap, interface interference, bait and switch, drip pricing, disguised advertisement, nagging, trick question, SaaS billing, rogue malware (PUBLISHED `(recall)`; matches Echo's list). Applies to all platforms, sellers and advertisers. CCPA advisory of 5 Jun 2025 told e-commerce platforms and digital advertisers to self-audit for dark patterns (REPORTED via S5). No Indian statute bans endless scroll or autoplay for adults (INFERRED; no source found). Risk: "nagging" and "interface interference" can be argued against aggressive notifications or hidden controls. |
| 6 | Ad disclosure; influencers | Consumer Protection Act 2019: misleading ads, CCPA can fine up to Rs 10 lakh, and Rs 50 lakh for repeats; ban endorsers up to 1 and 3 years (PUBLISHED `(recall)`, s.21). One source says "Rs 10 lakh for individuals and Rs 50 lakh for entities" (S5), which conflicts with my recall. UNSURE, check s.21 text. CCPA "Guidelines for Prevention of Misleading Advertisements and Endorsements, 2022" (PUBLISHED `(recall)`). ASCI influencer rules per S5 (REPORTED, May 2026): #Ad, #Sponsored, #Paid or #Partnership as the first line of the caption, not behind "read more"; video needs a verbal disclosure in the first 10 seconds plus text overlay; stories need the label for the whole display; #collab alone is not enough; AI/virtual influencers need persistent disclosure. The article gives no effective date. |
| 7 | Banned or restricted ad categories | **Online money games:** advertising ban, s.6, up to 2 years' jail and Rs 50 lakh fine, with no skill-game exception; Act and Rules 2026 in force 1 May 2026; offshore operators reachable; payments blocked (REPORTED via S4; statute PDF title only, indiacode). Tobacco: COTPA 2003 bans direct ads (recall). Drugs and Magic Remedies (Objectionable Advertisements) Act 1954 health claims (recall). Surrogate alcohol: ASCI code and state excise law; no central ban statute (recall). Crypto/VDA: ASCI disclaimer rules since 2022 (recall). Finance: SEBI limits on finfluencers, RBI digital-lending ad rules (recall, UNSURE on exact circulars). Political ads: ECI rules, pre-certification of political ads on electronic media; Meta and Google keep ad libraries (recall). Echo's rule: never sensitive categories (health, religion, politics, finance, caste, sexuality). |
| 8 | Localisation and transfer | DPDP s.16: transfers allowed except to countries the Centre restricts (negative list) (PUBLISHED `(recall)`). Rule 15 allows transfers if conditions set by Government; Rule 13(4): significant data fiduciaries' personal data and logs not to leave India "unless allowed" (PUBLISHED via S1). MeitY proposed (23 Jan 2026) to enforce Rules 13(4) and 15 immediately; "no final notification" as of 2026-02-23 (REPORTED via S2). CERT-In: logs 180 days in India (recall; Echo's D13-12 covers). RBI payment data localisation for payment systems (recall) matters for E2 checkout. Echo hosts in DigitalOcean Bangalore, so it is in-country already. |
| 9 | Regulator, fines, cases | Data Protection Board of India. Rules 1, 2 and 17 to 21 (Board constitution) took effect on publication; Rules 3, 5 to 16, 22, 23 take effect 18 months after publication (PUBLISHED via S1; notified 14 Nov 2025 per S1). S2 gives the 18-month date as 13 May 2027, a one-day difference, so UNSURE. Proposal to shorten to 12 months (13 Nov 2026) with comments due 4 Feb 2026 (REPORTED via S2). I could not confirm whether it was adopted. Penalty Schedule: up to Rs 250 crore for failing security safeguards; Rs 200 crore for failing to notify breaches or for children's-data duties; Rs 150 crore for significant data fiduciary duties; Rs 50 crore for other breaches; Rs 10,000 for a person's own duties (PUBLISHED, Act Schedule `(recall)`; re-check). Cases: CCI v WhatsApp/Meta, Rs 213.14 crore penalty and a 5-year ban on sharing WhatsApp data for ads; on 4 Nov 2025 NCLAT upheld the penalty but set aside the ad-data-sharing ban (REPORTED via S21 and S3). NCLAT later said its consent safeguards also cover non-ad uses; Meta and WhatsApp went to the Supreme Court; on 23 Feb 2026 the Court refused a stay, and CCI's cross-appeal is pending (REPORTED via S3). CCI v Google: Android and Play billing orders, and an ad-tech probe (recall, UNSURE on amounts and current status). No India privacy fine on Snap or TikTok found (TikTok has been blocked since 2020 (recall)). |
| 10 | Needs local counsel before launch | (a) Whether a self-declared 18+ gate satisfies s.9. (b) Whether contextual serving needs consent. (c) The DPDP commencement date actually in force at launch and consent-manager timing. (d) Lead-ad wording and the brand's separate-fiduciary status. (e) Paid data panel under s.6. (f) Draft-deck ads vs the DPDP notice (already in ADR 0023). (g) IT Rules 2021 intermediary duties: grievance officer, 24 h ack, 15-day resolution, and the 5 million user "significant social media intermediary" threshold (recall; INFERRED not yet triggered). (h) GST and TDS on ad revenue (already counsel item in §15). (i) IT Rules amendments on AI-generated content labels (UNSURE, status unknown). |

#### Inferences
- India is the strictest *consent* market for Echo's model because DPDP lacks a legitimate-interest ground. If Echo meets DPDP s.6 plus Rule 3, it will clear most of the opt-in bars elsewhere (EU, UK, KR, JP, SG).
- Echo's own "13 dark patterns" rule already matches the CCPA list one for one (D09-24). The only open risk is endless-feed wording around "nagging" (notification cadence) and "interface interference" (hidden break controls). Add a visible "take a break" control and test it.
- Echo should treat the 18-month DPDP date as a floor not a goal: ship the consent ledger, notices in Eighth Schedule languages and the grievance timers before launch, because the CCI/NCLAT line and Rule 3 are already applied by courts and the CCPA.

#### Gaps
- Exact current DPDP commencement (whether the 12-month compression was notified) not found.
- Penalty Schedule amounts and CPA s.21 amounts from recall; text of CCPA Guidelines 2023 and 2022 endorsement guidelines not re-fetched (indiacode.nic.in or egazette.gov.in).
- No source found on Indian rules for endless feed or autoplay.
- ASCI 2026 influencer update effective date not given.

---

### 6.2 European Union

#### Takeaway
Opt-in consent for personalised ads is settled EU law, dark patterns are a live enforcement front, and as of 2026 the Commission has preliminarily found TikTok (Feb 2026) and Meta (Jul 2026) in breach of the DSA over infinite scroll and autoplay. That makes an EU endless autoplay feed the single highest-risk Echo feature (A2). The Digital Fairness Act was proposed on 11 Nov 2026 and is not law.

#### Cited Findings

| # | Item | Findings |
|---|---|---|
| 1 | Age | Adult age 18 in all member states (INFERRED, GUESS). GDPR Art 8 digital-consent age is 13 to 16 by state (PUBLISHED `(recall)`), irrelevant for 18+ but relevant to age-gate scope. |
| 2 | Consent; contextual | Opt-in. ePrivacy Art 5(3) needs consent for device access and trackers; GDPR needs a lawful basis for profiling (PUBLISHED `(recall)`). CJEU Meta v Bundeskartellamt (C-252/21, Jul 2023) held "legitimate interest" and "contract" do not carry personalised ads in that case (REPORTED `(recall)`). EDPB Opinion 08/2024 (Apr 2024): "consent or pay" at large platforms usually fails valid-consent tests (REPORTED `(recall)`). Meta committed (announced 2025-12-08) to give EU users a choice between fully personalised ads and "less personalised ads" from January 2026 (PUBLISHED, S8). The Commission's page does not mention the April 2025 fine amount, so I do not confirm it here (S8). BEUC says the 2026 model is "still unlawful" (REPORTED, BEUC press release, 2026, title only). Contextual ads from page/card content with no device access need no ePrivacy consent (INFERRED). |
| 3 | Location | Precise device location is personal data; ePrivacy Art 9 covers location data other than traffic data (recall). Opt-in only. Echo's "area level for ads, never near sensitive places" fits. DSA Art 26(3) bars profiling ads using special-category data (PUBLISHED `(recall)`; Echo's ADR 0003 cites it). |
| 4 | Lead ads, data panels | Lead ads: controller-to-controller transfer with Art 13/14 notice by the brand; Echo as joint or separate controller needs a DPIA (INFERRED). Panels: valid, explicit, withdrawable consent, no reward that makes consent not "freely given" (INFERRED; EDPB consent guidance `(recall)`). |
| 5 | Dark patterns, endless feed, autoplay | DSA Art 25 bans deceptive interface design on online platforms (PUBLISHED `(recall)`). **Commission preliminary findings, 6 Feb 2026: TikTok's addictive design, naming infinite scroll, autoplay, push notifications and the highly personalised recommender; remedies suggested include disabling infinite scroll over time and screen-time breaks (PUBLISHED, S16). Preliminary findings against Meta on Instagram and Facebook, July 2026, naming the same features; the Commission wants autoplay and infinite scroll off by default; fine cap 6% of global turnover (REPORTED, S17).** Digital Fairness Act proposal COM(2026) 1100, published 11 Nov 2026: general ban on distortive interfaces plus a list of banned dark patterns; right to switch off compulsive-use features (MEPs want default off); influencer labelling; limits on profiling ads; bans for minors on profiling ads and loot boxes; repeal of the UCPD; "not on the page: endless scroll, autoplay, fines" (PUBLISHED, S6). Still in Parliament and Council. |
| 6 | Disclosure; influencers | DSA Art 26(1): every ad must be identifiable as an ad, with advertiser, payer and main targeting parameters; Art 26(2): a way for creators to declare commercial communications (PUBLISHED `(recall)`). UCPD Annex I point 11 and national rules. Political ads: Regulation (EU) 2024/900 applies from Oct 2025 and Meta and Google stopped political ads in the EU (REPORTED `(recall)`). |
| 7 | Banned categories | Tobacco ads limited (TAPD); medicines and gambling by national law; political ads effectively off (see 6). Special categories Art 9 never targetable (DSA Art 26(3)). |
| 8 | Localisation, transfer | No localisation. Transfers to India need a Chapter V tool: India has no adequacy, so SCCs plus a transfer impact assessment (INFERRED from GDPR Chapter V). **Echo's Bangalore hosting makes every EU user's data an India transfer.** |
| 9 | Regulator, fines, cases | National DPAs plus EDPB; the Commission for DSA/DMA against large platforms; fines up to 4% or EUR 20m (GDPR), 6% (DSA), 10% (DMA) (PUBLISHED `(recall)`). Cases (all REPORTED `(recall)`, re-verify): Meta EUR 1.2bn transfers (2023); Meta EUR 390m (Jan 2023); DMA non-compliance decision on Meta's pay-or-consent (Apr 2025, S8 confirms a decision, not the amount); TikTok EUR 530m transfers (May 2025); CNIL fined Google about EUR 325m for Gmail ads and cookies (Sep 2025); EC ad-tech fine against Google (Sep 2025). Snap: no EU ad-privacy penalty found. |
| 10 | Counsel | **DSA scope.** Art 19 exempts micro and small enterprises from DSA Section 3 (Arts 19 to 28) (PUBLISHED `(recall)`); INFERRED: Art 25 to 28 may not bind Echo at start, but UCPD and GDPR do. Need an EU/UK representative (Art 27 GDPR) and a DSA legal representative (Art 13 DSA) once active. Autoplay and endless design for EU. Consent-or-pay concerns for any paid tier. |

#### Inferences
- Opening the EU with A2 (endless, autoplay) ON would walk into the exact design the Commission is attacking. Safer EU config: autoplay OFF by default (tap to play), no endless scroll beyond N cards without a "continue" step, and a visible break setting. Cost: lower session length in the EU only.
- DSA Art 26 label fields ("Why this ad?") match what Echo already plans (D07-20), so Echo is mostly done, provided the payer is recorded.

#### Gaps
- Fine amounts and case details for Meta, TikTok, Google marked `(recall)` were not re-fetched.
- Whether Digital Omnibus changes (cookie rules, GDPR) were enacted: unknown.
- EU age-verification app rollout and any minimum social-media age: not researched.

---

### 6.3 United Kingdom

#### Takeaway
UK = GDPR-style opt-in for personalised ads plus PECR for trackers. The Data (Use and Access) Act brought PECR fines up to UK GDPR levels from 5 Feb 2026. Endless feeds and autoplay for adults are not banned; the Online Safety Act is aimed at children.

#### Cited Findings

| # | Item | Findings |
|---|---|---|
| 1 | Age | Adult 18 (recall). Children's Code and Online Safety Act duties are triggered where a service is likely accessed by children; Echo being 18+ still needs "highly effective" age assurance if Ofcom treats it as likely to be accessed by children (INFERRED; Ofcom children's duties from Jul 2025 `(recall)`). |
| 2 | Consent; contextual | PECR reg 6 consent for non-essential cookies/trackers; UK GDPR lawful basis. The DUAA (commenced 5 Feb 2026) removes consent for statistical and appearance cookies (with a simple opt-out) and for emergency location cookies; advertising cookies still need consent (PUBLISHED, S9). ICO "consent or pay" guidance Jan 2025 (recall). |
| 3 | Location | PECR reg 14: location data other than traffic data only with consent or anonymised (recall). |
| 4 | Lead ads, panels | As EU (UK GDPR). Direct marketing needs PECR opt-in for electronic mail (recall). |
| 5 | Dark patterns, endless feed | DMCC Act 2024: CMA can fine for consumer-law breaches up to 10% turnover; drip pricing banned (recall; UNSURE on dates). No UK ban on endless scroll or autoplay for adults (INFERRED, no source found). |
| 6 | Disclosure | CAP Code and ASA require "Ad" labelling; CMA/ASA updated influencer guidance, Oct 2026 (REPORTED, Lewis Silkin title only); FTC-like "disclose clearly". |
| 7 | Banned categories | HFSS and gambling restrictions, tobacco and vapes; political ads are legal with imprint rules (recall, UNSURE). |
| 8 | Localisation, transfer | No localisation. India has no UK adequacy: IDTA or UK addendum plus TRA (INFERRED). |
| 9 | Regulator, fines | ICO: UK GDPR up to GBP 17.5m or 4%; **PECR now the same level after 5 Feb 2026 (PUBLISHED, S9)** (the old cap was GBP 500,000). ICO fined TikTok GBP 12.7m (Apr 2023, recall). Ofcom for Online Safety Act. CMA for consumer law. |
| 10 | Counsel | UK representative (Art 27 UK GDPR); OSA risk assessment; age assurance; consent-or-pay; DMCC drip pricing and subscription rules. |

#### Inferences
- UK is the easiest "second" Western market after India: one opt-in model, no DSA obligations, no ban on autoplay. Gate: representative, age assurance.

#### Gaps
- OSA and Children's Code applicability to an 18+ app not confirmed. ICO latest consent-or-pay stance not fetched.

---

### 6.4 United States (federal plus WA, OR, MD, NY, TX, VA, CO, CA)

#### Takeaway
The US is opt-out by law and a patchwork by state, but Echo's rule of personalised-ads-off-until-yes already exceeds it. The real US risks for Echo are location (sale bans in OR and MD, geofence ban in WA), children-focused design laws that force age assurance, and FTC/state "dark pattern" and unfair-practice enforcement. Do not open the US at launch.

#### Cited Findings

| # | Item | Findings |
|---|---|---|
| 1 | Age | Majority 18 in most states; the prompt says Mississippi 21 for contracts; Alabama and Nebraska are 19 (recall, UNSURE). COPPA covers under 13 (recall). State laws aimed at minors (<16 or <18) mean Echo needs age assurance even though it is adult-only. |
| 2 | Consent; contextual | Federal: no general consent law. State comprehensive laws are opt-out for targeted advertising and sale, opt-in for sensitive data, and require honouring universal opt-out signals in CA, CO (PUBLISHED `(recall)`). New in 2026: Indiana, Kentucky, Rhode Island laws and Oregon amendments took effect 1 Jan 2026 (PUBLISHED, S15). Echo's global opt-in stance is stricter. Honour `Sec-GPC` (already D09-04). |
| 3 | Location | **Oregon HB 2008, effective 1 Jan 2026:** no sale of precise geolocation (within a 1,750 ft radius); no targeted ads, sale or profiling for under-16s the controller knows or wilfully disregards; "sale" is any exchange for valuable consideration (PUBLISHED, S10). **Maryland MODPA:** treats precise geolocation as sensitive, bans selling sensitive data, "strictly necessary" collection (recall; UNSURE, not re-fetched; S10 does not mention Maryland). **Washington My Health My Data Act:** consent for health data collection and a separate authorisation to sell; geofence ban around health facilities; private right of action (recall). California: precise geolocation is "sensitive PI" with a right to limit (recall). Texas and Virginia: consent for sensitive data incl. precise geolocation (recall). FTC: X-Mode (2024), InMarket (2024), Kochava suit, Gravy Analytics and Mobilewalla (Dec 2024) on sensitive-location data (REPORTED `(recall)`). |
| 4 | Lead ads, panels | CA "financial incentive" notice for data-for-reward; sharing at the person's direction is outside "sale" in most states (INFERRED from definitions, recall). FTC treats undisclosed data resale as unfair or deceptive (recall). |
| 5 | Dark patterns, endless feed | FTC Act s.5 and ROSCA; FTC v Amazon Prime settlement 2025 (recall, UNSURE amount); "click to cancel" rule was vacated in 2025 (recall, UNSURE). California SB 976 (addictive feeds, minors), New York SAFE for Kids Act (addictive feeds, minors, rules in progress), Virginia law limiting minors' social media use effective 1 Jan 2026 (PUBLISHED that Virginia's law took effect, S15; the one-hour default for under-16s is `(recall)`). Texas App Store Accountability Act (Jan 2026; court challenge, UNSURE). These target minors, so for Echo the duty is the age gate. **2026 verdict: a Los Angeles jury found Meta and Google (YouTube) negligent in the first social-media-addiction trial, 25 Mar 2026 (REPORTED, S18, title only; Snap and TikTok settling before trial is `(recall)`, UNSURE).** Design-defect liability is now a real US theory. |
| 6 | Disclosure | FTC Endorsement Guides (rev. 2023) and the Consumer Reviews Rule (2024): clear and conspicuous disclosure (recall). |
| 7 | Banned categories | Federal gambling, tobacco and pharma ad rules; state cannabis; political ad rules by state; special ad categories (housing, jobs, credit) drive Meta's targeting limits (recall). |
| 8 | Localisation, transfer | No localisation. DOJ bulk sensitive data rule (effective Apr 2025) restricts transfers to countries of concern, not India (recall, UNSURE). |
| 9 | Regulators, fines | FTC; state AGs; California CPPA and AG; Texas AG (Meta USD 1.4bn biometric 2024, Google USD 1.375bn 2025: recall, UNSURE); Washington AG and private suits. Meta 2019 FTC USD 5bn (recall). |
| 10 | Counsel | State-by-state matrix; MHMDA applicability; age assurance per state; ADMT and risk-assessment regulations in California (recall, UNSURE dates). Do not launch without a US counsel row. |

State one-liners (all `(recall)` except OR): CA = opt-out plus GPC, sensitive PI limit right, CPPA enforcement; WA = MHMDA; OR = precise-location sale ban plus under-16 ban (S10); MD = strictest minimisation and sensitive-data sale ban; NY = no comprehensive law known (UNSURE), SAFE for Kids; TX = TDPSA opt-out, sensitive consent, active AG; VA = VCDPA opt-out, minors' hour limit (S15); CO = opt-out plus universal opt-out mechanism, minors duties.

#### Inferences
- Echo's "never sells location per person" matches the OR/MD sale bans. The remaining US risk is a *share with a brand* being called a "sale" if any value flows (Oregon's wording in S10 warns about this for location-based ad disclosures to third parties).
- US launch is gated on age assurance and location design, not on ad consent.

#### Gaps
- Maryland, Texas, Colorado, New York and California details not re-fetched this session. Status of Texas App Store Act and Virginia SB 854 challenges unknown. FTC case outcomes unchecked.

---

### 6.5 Brazil

#### Takeaway
LGPD allows legitimate interest for ads, but Echo's opt-in stance is stricter. The new ECA Digital (Law 15.211/2025) is the big change: it applies to services probably accessed by minors, forbids self-declaration age checks, and bans profiling ads to minors.

#### Cited Findings

| # | Item | Findings |
|---|---|---|
| 1 | Age | Adult 18 (recall). ECA Digital: reliable age verification, self-declaration expressly prohibited; accounts of under-16s linked to a guardian (PUBLISHED via S7). |
| 2 | Consent; contextual | LGPD lawful bases include consent and legitimate interest (Art 7) (recall). Echo's opt-in applies. ECA Digital bans profiling minors for ads and requires protective privacy defaults (S7). |
| 3 | Location | No special location rule found; LGPD sensitive data list (health, religion, political opinion and so on) does not include location or finances (recall). |
| 4 | Lead ads, panels | LGPD Art 8 consent must be specific, highlighted, withdrawable (recall). Counsel. |
| 5 | Dark patterns, endless feed | Consumer Defence Code and LGPD principles; ECA Digital prohibits manipulative design, including features encouraging compulsive use, for minors (S7). Adults: no ban found. |
| 6 | Disclosure | CDC Art 36 requires ads be identifiable (recall); CONAR self-regulation incl. influencer guide (recall). |
| 7 | Banned | Loot-box rules: Decree 12,880/2026 requires age verification for games with loot boxes (S7). Regulated betting (Law 14.790/2023) with ad limits (recall, UNSURE). |
| 8 | Localisation | No general localisation; ANPD international transfer regulation with standard clauses, 2024 (recall). |
| 9 | Regulator, fines | ANPD: LGPD fines up to 2% of Brazilian revenue, capped at BRL 50m per violation (recall). **ECA Digital: fines up to 10% of the group's prior-year Brazilian revenue, suspension or a ban; grace period ended 17 Mar 2026; ANPD sanctions expected from Nov 2026 and formal enforcement from Jan 2027; ANPD monitoring 37 companies; foreign firms must appoint a Brazilian legal representative (REPORTED via S7).** ANPD v Meta AI training suspension, Jul 2024 (recall). |
| 10 | Counsel | Whether Echo is "probably accessed by minors"; reliable age verification vendor; representative; DPO (encarregado). |

#### Inferences
- Echo's current age assurance (self-declaration) fails in Brazil. D09-11's "stronger checks where a market requires them" is the control to use.

#### Gaps
- ECA Digital final guidelines (expected Aug 2026) not retrieved; LGPD fine figures from recall.

---

### 6.6 Indonesia

#### Takeaway
Indonesia's PDP Law now has its implementing regulation (GR 33/2026, signed 16 Jul 2026, effective 16 Jan 2027), but the supervisory agency does not exist yet and cross-border transfer tools depend on it. Treat Indonesia as a later market.

#### Cited Findings

| # | Item | Findings |
|---|---|---|
| 1 | Age | Adult age UNSURE (18 or 21 under different statutes, recall). Children: specific personal data needing special protection (PUBLISHED via S12). PP Tunas (GR 17/2025) child online protection by age tier (recall, UNSURE). |
| 2 | Consent | Consent must be freely given, informed, specific, unambiguous (Art 32); deceptive consent mechanisms prohibited (REPORTED via S12). |
| 3 | Location | No specific rule found. |
| 4 | Lead ads, panels | Counsel. |
| 5 | Dark patterns | PDP Law bans misleading consent (S12). No endless-feed rule found. |
| 6 | Disclosure | Indonesian Advertising Ethics code (recall, UNSURE). |
| 7 | Banned | Online gambling is illegal and heavily blocked (recall). Content rules on blasphemy and LGBT content are strict (recall, GUESS). |
| 8 | Localisation, transfer | Three-tier transfer hierarchy: adequacy, binding safeguards, then consent for non-recurring limited transfers after risk assessment; the first two are "currently unavailable" until the agency exists (REPORTED via S12). Echo hosts in India, so **cross-border consent for each Indonesian user's data is not workable** (INFERRED). GR 71/2019 lets private operators store offshore (recall). Private electronic system operators must register with Komdigi (recall, high confidence). |
| 9 | Regulator, fines | Agency not yet established; Komdigi enforces meanwhile; fines up to 2% of annual gross revenue (REPORTED via S12). KPPU fined Google for Play billing, 2025 (recall, UNSURE). |
| 10 | Counsel | PSE registration; transfer legality; local DPO triggers; adult age. |

#### Inferences
- Indonesia is a "BLOCKED until agency and transfer tools exist" market for an India-hosted service.

#### Gaps
- Children's consent age under GR 33/2026 not found. Meta, TikTok and Snap Indonesian cases not found.

---

### 6.7 United Arab Emirates

#### Takeaway
UAE federal PDPL exists (Decree-Law 45/2021) but I could not confirm whether its executive regulations were issued. Media and influencer licensing, plus a higher civil adult age, are the practical blockers.

#### Cited Findings

| # | Item | Findings |
|---|---|---|
| 1 | Age | Civil adult age reported as 21 (recall, UNSURE). Federal child digital safety law (recall, UNSURE). |
| 2 | Consent | PDPL is consent-based with exceptions (recall). Executive regulations status UNSURE; search returned no confirmation. |
| 3-4 | Location, lead ads | No source found. Counsel. |
| 5 | Dark patterns | No specific rule found. |
| 6 | Disclosure | Federal Media Law (Decree-Law 55/2023) and an advertiser or influencer permit regime (recall, UNSURE). |
| 7 | Banned | Gambling, alcohol ads, pork, content offending religion, political content (recall, GUESS). |
| 8 | Localisation | Free zones DIFC and ADGM have own laws; sector rules (health, payments) localise (recall, UNSURE). |
| 9 | Regulator | UAE Data Office; fines depend on the unissued regulations (UNSURE). |
| 10 | Counsel | Everything. Open only with a local firm. |

#### Inferences
- Echo's social "close friends" content and ad rules need local review (content law). Treat as BLOCKED.

#### Gaps
- Almost all UAE facts are `(recall)`. No current source fetched.

---

### 6.8 Saudi Arabia

#### Takeaway
PDPL is in force and SDAIA published draft amendments (consultation 6 Oct to 5 Nov 2026) that would add a **storage-in-Kingdom requirement** (Article 23). That would break an India-hosted Echo.

#### Cited Findings

| # | Item | Findings |
|---|---|---|
| 1 | Age | Not found. UNSURE. |
| 2 | Consent; marketing | Draft Articles 28 and 29: verify and evidence consent, accessible withdrawal; Article 29 extends beyond direct messages to all marketing processing; on withdrawal, destroy data generated (PUBLISHED draft, via S14). |
| 3 | Location | Not found. |
| 4 | Lead ads | Counsel. |
| 5 | Dark patterns | Not found. |
| 6 | Disclosure | Media authority licensing for influencers (recall, UNSURE). |
| 7 | Banned | Alcohol, pork, gambling, religious and political content (recall, GUESS). |
| 8 | Localisation | **Draft Article 23 would require controllers to store personal data within the Kingdom** and register in a National Register if transferring abroad; 72-hour breach notification; Arabic privacy policies likely (draft, via S14). If adopted it takes effect 60 days after Gazette publication. |
| 9 | Regulator, fines | SDAIA. Fine amounts not confirmed in S14; I will not state them. |
| 10 | Counsel | Everything; watch the draft. |

#### Inferences
- BLOCKED while the draft localisation rule is pending, because Echo's hosting is Indian.

#### Gaps
- Fine figures, adult age, and influencer licensing not verified.

---

### 6.9 South Korea

#### Takeaway
Korea fined Google and Meta in 2022 for personalised ads without valid consent, and in Feb 2026 raised the PIPA fine cap to 10% of revenue. Adult age is 19 (the prompt confirms). Location and in-app payment laws add Korea-specific licensing.

#### Cited Findings

| # | Item | Findings |
|---|---|---|
| 1 | Age | Adult 19. PIPA needs guardian consent under 14 (recall). |
| 2 | Consent | Opt-in. PIPC fined Google and Meta KRW 100bn in total in Sep 2022 over personalised ads without consent (REPORTED, S19 title only; individual amounts are `(recall)`: Google about 69.2bn, Meta about 30.8bn). |
| 3 | Location | Location Information Act: location-based service businesses must report or be licensed (recall). |
| 4 | Lead ads | Third-party provision needs separate consent under PIPA (recall). Night-time electronic ads need separate consent (Network Act art 50, recall, UNSURE). |
| 5 | Dark patterns | E-Commerce Act amendment banning dark patterns, effective Feb 2025 (recall, UNSURE). |
| 6 | Disclosure | KFTC endorsement guidelines on influencers (recall, UNSURE). |
| 7 | Banned | Gambling, tobacco, medical claims (recall, GUESS). |
| 8 | Transfer | PIPA overseas transfer rules: consent, certification or adequacy; a domestic representative for large foreign firms (recall). |
| 9 | Regulator, fines | PIPC. **Amendment passed 12 Feb 2026: fines up to 10% of total revenue for repeated or large-scale (10m+ people) intentional or grossly negligent violations or ignoring a corrective order; effective about 6 months after enactment (PUBLISHED, S11).** |
| 10 | Counsel | LBS registration; representative; in-app payment law for E5; age 19 config. |

#### Inferences
- Korea requires `min_age = 19`, a separate marketing consent, and an LBS filing before B6. Gate behind D09-25.

#### Gaps
- Individual 2022 fine amounts, the 2024 Meta sensitive-data fine, and the e-commerce dark-pattern law not verified.

---

### 6.10 Japan

#### Takeaway
Japan is consent-light for ads (opt-out transfers exist), but the APPI amendment bill (submitted 7 Apr 2026) would add under-16 guardian consent and administrative fines. Status of passage was unknown at my latest source.

#### Cited Findings

| # | Item | Findings |
|---|---|---|
| 1 | Age | Adult 18 (since 2022, recall). Bill: under-16 data needs guardian consent and notice (REPORTED via S13, bill not yet passed as of 2026-05-11). |
| 2 | Consent | APPI needs notice of purpose; third-party provision needs consent, with opt-out for some; Telecommunications Business Act external-transmission rule requires notice or opt-out for tracking (recall, UNSURE). |
| 3 | Location | Treated as personal information; telecom guidance on location (recall, UNSURE). |
| 4 | Lead ads | Third-party provision consent. Counsel. |
| 5 | Dark patterns | No dedicated law (INFERRED, no source). |
| 6 | Disclosure | Stealth marketing is a misleading representation under the Premiums and Representations Act since Oct 2023 (recall). |
| 7 | Banned | Gambling, medical claims (recall, GUESS). |
| 8 | Transfer | Consent or equivalent measures for overseas transfers (recall). |
| 9 | Regulator, fines | PPC. Bill adds surcharges equal to money or consideration received for serious third-party provision violations (REPORTED via S13); calculation by future regulation. Effective within 2 years of promulgation. |
| 10 | Counsel | Bill status; Telecom Act rule; stealth-marketing check. |

#### Inferences
- Japan is workable once an under-16 gate (already stricter in Echo) and a stealth-marketing check exist.

#### Gaps
- Whether the APPI bill passed in 2026; cookie and terminal-information rules not found.

---

### 6.11 Singapore

#### Takeaway
PDPA is consent plus deemed consent plus legitimate interests, with fines up to SGD 1m or 10% of Singapore turnover (recall). Adult age may be 21 for contracts. I fetched no 2026 Singapore source.

#### Cited Findings

| # | Item | Findings |
|---|---|---|
| 1 | Age | Contract majority 21 (recall, UNSURE); PDPC treats 13+ minors as able to consent in many cases (recall, UNSURE). |
| 2 | Consent | Consent, deemed consent, legitimate interests exceptions (PUBLISHED `(recall)`). |
| 3 | Location | Personal data under PDPA (recall). |
| 4 | Lead ads | Counsel. |
| 5 | Dark patterns | Unfair practices under CPFTA (recall, GUESS). |
| 6 | Disclosure | ASAS/SCAP codes require disclosing paid endorsements (recall, UNSURE). |
| 7 | Banned | Gambling ads, tobacco ads (recall, GUESS). |
| 8 | Transfer | Comparable-protection requirement; no localisation (recall). |
| 9 | Regulator, fines | PDPC, SGD 1m or 10% (recall). Online Safety Commission under the Online Safety (Relief and Accountability) Act (recall, UNSURE on dates). App-store age assurance code (recall, UNSURE). |
| 10 | Counsel | Adult age 18 vs 21; online safety law applicability. |

#### Inferences
- Singapore is likely easy for consent, but age config (18 or 21) is a business decision.

#### Gaps
- All Singapore facts are `(recall)`; no current source.

---

### 6.12 Australia

#### Takeaway
Australia banned under-16 accounts on age-restricted social media from 10 Dec 2025 (eSafety enforces). Echo is 18+, but if it counts as a social media platform it still must take reasonable steps to keep under-16s out, so it needs age assurance. Privacy reforms add a children's privacy code and a statutory tort.

#### Cited Findings

| # | Item | Findings |
|---|---|---|
| 1 | Age | Adult 18. Social Media Minimum Age: 16 (REPORTED, S20 titles only: eSafety "Social media age restrictions", compliance update March 2026, "Five social media platforms flagged for compliance issues"). Fine up to AUD 49.5m (recall, UNSURE). |
| 2 | Consent | Privacy Act APPs: collection notice and consent for sensitive information; no general opt-in for ads (recall). Reforms after 2024: statutory privacy tort (2025), children's online privacy code due by Dec 2026, automated decision transparency from Dec 2026 (recall, UNSURE dates). |
| 3 | Location | Personal information; consent for sensitive info. ACCC v Google location settings, penalty about AUD 60m (2022) (REPORTED `(recall)`). |
| 4 | Lead ads, panels | Counsel. |
| 5 | Dark patterns | Unfair trading practices prohibition proposed; not confirmed (UNSURE). |
| 6 | Disclosure | AANA Code and Ad Standards; ACL misleading conduct (recall). |
| 7 | Banned | Gambling ad limits; tobacco and vapes; therapeutic goods rules (recall). |
| 8 | Transfer | APP 8 accountability; no localisation (recall). |
| 9 | Regulator, fines | OAIC, eSafety, ACCC. OAIC v Meta (Facebook) settled AUD 50m, Dec 2024 (REPORTED `(recall)`). |
| 10 | Counsel | Whether Echo is an "age-restricted social media platform"; age assurance method. |

#### Inferences
- Treat Australia as "needs age assurance before open".

#### Gaps
- Covered-platform list, eSafety guidance and fines not fetched (fetch failed).

---


### MARKET ENTRY CHECKLIST AS CONFIGURATION

#### Design rules
1. **Effective feature state = flag AND market_ready AND consent tier.** The ADR 0015 rule ("every flag ships on") stays true: market config is a second layer (D09-25). A market with `status != READY` makes every ad, location and data feature OFF, whatever the flag says.
2. **Echo-wide stance is uniform opt-in** for personalised ads, so the same consent code works everywhere; market config changes wording, languages, age and what is OFF.
3. **Cell codes:** ON, OFF, CHG (on with the change in the note), GATE (off until counsel signs that row; D09-25 refuses to enable it).
4. New flags proposed (not in the files): `FF_ENDLESS_FEED`, `FF_AUTOPLAY` (A2), `FF_LEAD_ADS` (A9), `FF_LOCAL_ADS` (A10), `FF_PUBLIC_ACCOUNTS`, `FF_BRANDED_CONTENT` (A11), `FF_SHARE_TO_ECHO` (A12), `FF_CUSTOMER_LISTS` (B5), `FF_LOCATION_CONSENT` (B6), `FF_DATA_PANEL` (B9), `FF_SHOP_PARTNERS` (E2), `FF_SNAP_SHARE_OUT` (E7), `FF_DRAFT_DECK_ADS` (A3).

#### Per-country header config (what code enforces)

```yaml
# docs/legal/market_config.yaml  (one block per country; read by a build-time check and a runtime guard)
IN: { status: READY_AT_LAUNCH, min_age: 18, age_assurance: store_signal+declaration, personalised_basis: opt_in,
      languages: [en, te, hi, ta, kn], loc_ad_min_radius_km: 2, never_ad_categories: [sensitive, online_money_games, tobacco, political],
      data_region: in, rep_required: false, regulator: DPBI, commencement_check: dpdp_rules_in_force }
EU: { status: BLOCKED, min_age: 18, age_assurance: store_signal+declaration, personalised_basis: opt_in,
      autoplay_default: off, endless_feed: capped, transfer_tool: SCC+TIA, rep_required: true (GDPR27, DSA13), political_ads: off }
UK: { status: BLOCKED, min_age: 18, age_assurance: highly_effective_if_ofcom_requires, transfer_tool: IDTA, rep_required: true }
US: { status: BLOCKED, min_age: per_state(18; AL/NE 19, MS 21 UNSURE), honour_gpc: true, loc_sale: never,
      geofence_ban_wa: true, age_assurance: state_driven }
BR: { status: BLOCKED, min_age: 18, age_assurance: reliable_no_self_declaration, rep_required: true, loot_boxes: off }
ID: { status: BLOCKED, min_age: UNSURE(18|21), transfer: BLOCKED_until_agency, pse_registration: required }
AE: { status: BLOCKED, min_age: UNSURE(21), influencer_permit: required, all_gated: true }
SA: { status: BLOCKED, min_age: UNSURE, localisation: draft_art23_watch, all_gated: true }
KR: { status: BLOCKED, min_age: 19, lbs_filing: required_before_location, separate_marketing_consent: true, domestic_rep: required }
JP: { status: BLOCKED, min_age: 18, under16_gate: true (bill pending), stealth_marketing_check: true }
SG: { status: BLOCKED, min_age: UNSURE(18|21), pdpa_consent: true }
AU: { status: BLOCKED, min_age: 18, under16_ban_age_assurance: required, children_privacy_code: watch }
```

#### Feature matrix (target config when the market opens; India is the only one open at launch)

| Feature (flag) | IN | EU | UK | US | BR | ID | AE | SA | KR | JP | SG | AU |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| A1 sponsored feed cards (FF_ADS_SERVING) | ON | CHG-1 | CHG-1 | ON | ON | GATE | GATE | GATE | ON | ON | ON | ON |
| A2 endless feed + autoplay (FF_ENDLESS_FEED, FF_AUTOPLAY) | ON + break control | CHG-2 | ON + toggle | ON, adults only | ON, reliable age | GATE | GATE | GATE | ON | ON | ON | CHG-3 |
| A3 draft-deck ads (FF_DRAFT_DECK_ADS) | ON | GATE | GATE | GATE | GATE | OFF | OFF | OFF | GATE | GATE | GATE | GATE |
| A4 sponsored themes (FF_SPONSORED_THEMES) | ON | ON | ON | ON | ON | GATE | GATE | GATE | ON | ON | ON | ON |
| A5 moment auctions (FF_ADS_MOMENT_AUCTIONS) | ON | ON | ON | ON | ON | GATE | GATE | GATE | ON | ON | ON | ON |
| A6 catalogue (FF_ADS_CATALOG) | ON | CHG-1 | CHG-1 | ON | ON | GATE | GATE | GATE | ON | ON | ON | ON |
| A7 collision commerce (FF_COLLISION_COMMERCE) | ON | GATE | GATE | GATE | GATE | OFF | OFF | OFF | GATE | GATE | GATE | GATE |
| A8 sponsored Wrapped (FF_WRAPPED_SPONSOR) | ON | GATE | GATE | ON | GATE | OFF | OFF | OFF | GATE | GATE | GATE | GATE |
| A9 lead ads (FF_LEAD_ADS) | GATE until counsel (CHG-4) | GATE | GATE | GATE | GATE | OFF | OFF | OFF | GATE | GATE | GATE | GATE |
| A10 local ads (FF_LOCAL_ADS) | ON, min radius 2 km (CHG-5) | GATE | GATE | GATE | GATE | OFF | OFF | OFF | OFF | GATE | GATE | GATE |
| A11 public accounts, branded content (FF_PUBLIC_ACCOUNTS) | CHG-6 | CHG-6 | CHG-6 | CHG-6 | CHG-6 | GATE | OFF | OFF | CHG-6 | CHG-6 | CHG-6 | CHG-6 |
| A12 Share to Echo (FF_SHARE_TO_ECHO) | ON | ON | ON | ON | ON | GATE | GATE | GATE | ON | ON | ON | ON |
| B1 contextual targeting | ON | ON | ON | ON | ON | GATE | GATE | GATE | ON | ON | ON | ON |
| B2 personalised interest model (FF_ADS_AUDIENCES) | ON opt-in | ON opt-in | ON opt-in | ON opt-in + GPC | ON opt-in | OFF | OFF | OFF | ON opt-in | ON opt-in | ON opt-in | ON opt-in |
| B3 retargeting (FF_ADS_RETARGETING) | ON opt-in | ON opt-in | ON opt-in | ON opt-in | ON opt-in | OFF | OFF | OFF | ON opt-in | ON opt-in | ON opt-in | ON opt-in |
| B4 look-alikes (FF_ADS_AUDIENCES) | ON, >=100, CHG-7 | CHG-7 | CHG-7 | CHG-7 | CHG-7 | OFF | OFF | OFF | CHG-7 | CHG-7 | CHG-7 | CHG-7 |
| B5 customer lists (FF_CUSTOMER_LISTS) | GATE | OFF | OFF | OFF | OFF | OFF | OFF | OFF | OFF | OFF | OFF | OFF |
| B6 location consent (FF_LOCATION_CONSENT) | ON area-level | CHG-8 | CHG-8 | CHG-9 | ON | OFF | OFF | OFF | GATE (LBS filing) | ON | ON | ON |
| B7 Sandbox Topics / Protected Audience | OFF everywhere (dropped, D07-15) | OFF | OFF | OFF | OFF | OFF | OFF | OFF | OFF | OFF | OFF | OFF |
| B8 consent screen | ON, local language | ON | ON | ON | ON | ON | ON | ON | ON, separate marketing consent | ON | ON | ON |
| B9 paid data panel (FF_DATA_PANEL) | GATE | OFF | OFF | OFF | OFF | OFF | OFF | OFF | OFF | OFF | OFF | OFF |
| B10 ads + partner consent | ON | ON | ON | ON | ON | ON | ON | ON | ON | ON | ON | ON |
| B11 protected data never in ads | ON, market list | ON (Art 9) | ON | ON | ON | ON | ON | ON | ON | ON | ON | ON |
| E1 affiliate (FF_AFFILIATE) | ON + disclosure | CHG-10 | CHG-10 | CHG-10 | CHG-10 | GATE | GATE | GATE | CHG-10 | CHG-10 | CHG-10 | CHG-10 |
| E2 shopping partners (FF_SHOP_PARTNERS) | ON | ON | ON | ON | ON | GATE | GATE | GATE | ON | ON | ON | ON |
| E3 Culture Radar (FF_CULTURE_RADAR) | ON k>=25 + DP | ON | ON | ON | ON | GATE | GATE | GATE | ON | ON | ON | ON |
| E4 artist insights (FF_ARTIST_INSIGHTS) | ON | ON | ON | ON | ON | GATE | GATE | GATE | ON | ON | ON | ON |
| E5 paid extras (FF_PAID_EXTRAS) | OFF until owner (ADR 0017); store rules | same | same | same | same | OFF | OFF | OFF | CHG-11 | same | same | same |
| E6 partner exchange (FF_ADS_PARTNER_EXCHANGE) | OFF (last, D07-14) | OFF | OFF | OFF | OFF | OFF | OFF | OFF | OFF | OFF | OFF | OFF |
| E7 Snap share-out (FF_SNAP_SHARE_OUT) | ON | ON | ON | ON | ON | ON | ON | ON | ON | ON | ON | ON |

**Change notes.**
- CHG-1 (EU, UK): Art 26 DSA style label fields (advertiser, payer, main parameters) in "Why this ad?"; personalised only after opt-in; no profiling on special categories.
- CHG-2 (EU): autoplay default OFF, no unbroken endless scroll (continue step after N cards), "switch off compulsive-use features" setting visible; reason: Commission findings vs TikTok and Meta (S16, S17) and DFA proposal (S6).
- CHG-3 (AU): ON only after age assurance proves 16+ (Echo needs 18+ anyway), because of the under-16 ban (S20).
- CHG-4 (IN lead ads): pre-tap screen shows brand name, fields, purpose, retention, withdrawal and grievance contact; a separate consent, never bundled; no sensitive fields; brand privacy link required.
- CHG-5: local ads use an area cell with minimum radius 2 km (about 1.2 miles), which sits above the 1,750 ft (about 533 m) "precise geolocation" definition (S10) with a margin; sensitive-place exclusion list; never per-person sale.
- CHG-6: branded content tool, "Paid partnership" label in first line / persistent per ASCI (S5), DSA Art 26(2) declaration flow in EU, FTC clear-and-conspicuous in US, KFTC, stealth-marketing check in JP.
- CHG-7: special ad categories (housing, jobs, credit) excluded from look-alikes; cohorts below 100 refused in SQL (D07-12).
- CHG-8 (EU, UK): opt-in location; precise never for ads.
- CHG-9 (US): never a sale; no geofence near health facilities (WA); honour state sale bans (OR S10, MD recall).
- CHG-10: affiliate links labelled "Ad" or "Affiliate" per market rule.
- CHG-11 (KR and others): store billing law differs; owner decision and counsel before turning on.

#### Enforcement tests (what the code should prove)
- A build-time check fails if a market with `status != READY` has any feature ON (D09-25 test).
- A runtime guard (purpose check D09-21) refuses an ad, location or lead-ad call when `market_ready` is false.
- A property test: for every country and every feature, `effective = flag && market_ready && consent`, and it is false when any input is false.
- A table test that `min_age[KR] == 19`, and the signup path refuses 18-year-olds in KR (mutation: set to 18).

---


#### Inferences (overall)
- Only India should be READY at launch. Every other market is a build-for gate, and a single config check can stop it being opened by accident.
- The three decisions with the largest legal effect are: A2 in the EU (S16, S17), age assurance in Brazil and Australia (S7, S20), and localisation risk in Saudi Arabia and Indonesia (S12, S14).

#### Gaps (overall)
- Many `(recall)` claims need re-verification: DPDP penalty schedule, CPA s.21, CCPA Guidelines text, FTC cases, US state specifics, UAE, Singapore, Australian fine figures.
- Meta and Google columns in the mapping table are mostly recall without URLs; the writer should add engineering.fb.com, developers.facebook.com, support.google.com/google-ads sources.
- I did not research ASCI Code chapter numbers or any URL for them; do not cite chapter numbers.


## 7. Questions for counsel

Every question names the statute or rule as the notes give it. Items marked `(recall)` come from Part 8's background knowledge and need the primary text. Items are grouped by priority: A must be answered before the first ad serves in India; B before the first paid self-serve rupee; C before each gated feature; D before any other market opens.

### A. Before the first ad serves (India)

1. **DPDP Act s.9 (children).** Does a self-declared 18+ gate (D09-10, "Database refuses anyone under 18") satisfy s.9, given Echo has no age assurance yet (D09-11, NOT_STARTED)? Could a regulator treat the gate as weak if minors are evidently present? (Part 8, KQ1 item 1 and item 10a.)
2. **DPDP s.6 and s.7(a) (contextual serving).** Does serving contextual ads from an IP-derived coarse area and card content need s.6 consent, or can it sit under the "voluntary provision" use in s.7(a)? Is the T1 "card-entity" tier (the film on the card on screen) the person's personal data that needs a separate consent toggle? (Part 3 section 1; Part 8 KQ1 item 2 and item 10b; UNSURE.)
3. **DPDP Rules commencement.** Which date is in force today (2026-12-06)? The Rules were notified 13 or 14 November 2025 (one-day conflict between the PIB summary and Corpseed; the Gazette G.S.R. 846(E) was not fetched). Was the proposal to shorten the 18-month period to 12 months (13 Nov 2026) adopted? When does Rule 4 (consent managers) start? (Parts 3 and 8; UNSURE.)
4. **DPDP Rule 3 notice and Eighth Schedule languages.** Is the notice (separate, plain language, withdrawal and grievance channels) required from day one, and does a notice in English plus the listed languages meet s.5(3)? (Part 8.)
5. **Frequency counters for people without ads consent.** Can a per-person cap counter keyed to a rotating ad-subject id be treated as strictly necessary, and for how long may it be kept? (Parts 1 and 3; INFERRED.)
6. **Draft-deck ads and the DPDP notice.** Is the ADR 0023 design (ads between drafts, "no reflection") adequately covered by the notice? (Part 8 KQ1 item 10f.)
7. **Sensitive categories in India.** DPDP has no special category (INFERRED, `(recall)`). Echo's never-list is stricter. Which Indian-specific markers (caste markers in names, regional dietary markers) must be on the internal exclusion list? (Part 3 section 3; no published source.)
8. **ASCI and CCPA labelling.** Is the "Sponsored" label with "Why this ad?" and "Hide ad" enough under the CCPA Guidelines for Prevention and Regulation of Dark Patterns 2023 (notified 30 Nov 2023 under CPA 2019 s.18, Annexure 1, 13 patterns, `(recall)`) and the Guidelines for Prevention of Misleading Advertisements and Endorsements 2022 (`(recall)`)? What are the correct penalty amounts under CPA 2019 s.21 (sources conflict: "Rs 10 lakh, Rs 50 lakh for repeats" versus "Rs 10 lakh individuals, Rs 50 lakh entities")? (Part 8.)
9. **IT Rules 2021.** Grievance officer, 24-hour acknowledgement, 15-day resolution, and the 5 million user "significant social media intermediary" threshold (`(recall)`; INFERRED not yet triggered). Status of any IT Rules amendment on AI-generated content labels (UNSURE). (Part 8 KQ1 items 10g and 10i.)
10. **Online Gaming Act 2025 (Act No. 32 of 2025) s.6 and s.9(2), and Rules 2026.** Part 6 read the Act on India Code through a fetch summary: s.6 bans making or inducing an advertisement that "directly or indirectly promotes or induces any person to play any online money game"; s.2(1)(g) covers games "irrespective of whether such game is based on skill, chance, or both"; the s.9(2) penalty is a "fine which may extend to fifty lakh rupees or with both" (imprisonment term truncated, not verified); commencement footnote "1st day of May, 2026" (read through a summary, confirm on the raw PDF). Part 8 reports "up to 2 years' jail" via Mondaq. Confirm the jail term and the commencement, and any adjacent state betting laws and the Public Gambling Act 1867 (UNSURE, memory). (Parts 6 and 8.)

### B. Before the first paid self-serve rupee

11. **GST on ad services.** Rate, SAC code and time of supply on ad services and on prepaid top-ups; place of supply for advertisers in other states; credit notes for refunds. One secondary page says 18% and SAC 998365 ([taxgarden.in](https://taxgarden.in/blog/gst-on-advertising-services-google-meta-ads-rcm-india-2026)); counsel must confirm. Whether an export-of-services LUT zero-rating applies to non-resident advertisers (UNSURE). (Part 6.)
12. **TDS.** Which section applies to ad revenue under the Income-tax Act 2025 s.393 (applies from 2026-04-01; the only source is a TaxGuru TDS master sheet, REPORTED, which has "no advertising-specific row" and no s.393 sub-section numbers, per Part 6); whether TDS is computed on the GST-inclusive amount when GST is shown separately (invariant 21 in Part 6). (Part 6.)
13. **RBI payment rules.** Is the prepaid advertiser wallet a closed-system instrument? Does Echo need its own payment aggregator licence or only a licensed vendor? How do the 2025 RBI payment-aggregator directions and the 2026 e-mandate framework for UPI AutoPay apply? (Part 6.)
14. **Record retention.** How long must ledger entries and raw filtered events be kept under tax and other rules (period UNSURE)? How does this sit with the 90-day raw ad log and the one-year filtered-event retention? (Part 6.)
15. **DPDP treatment of advertiser KYC data** (GSTIN, identity documents). (Part 6.)
16. **Affiliate and the Amazon agreement.** Does a free app with optional cosmetic purchases satisfy Amazon Associates India agreement s.21 ("app must be free")? Get Amazon's written confirmation or counsel's view. Also the Consumer Protection Act and CCPA 2022 misleading-ads text as it applies to affiliate labels. (Part 5.)

### C. Before each gated feature

17. **Lead ads (A9).** DPDP s.5, s.6 and Rule 3: is the person's tap a s.6 consent given to the brand as a separate data fiduciary, and who owns the notice? Approve the pre-tap wording (brand name, fields, purpose, retention, withdrawal, grievance contact). Meta's actual lead ads terms wording was not retrievable. (Parts 2 and 8.)
18. **Paid data panel (B9).** Does a reward undermine "free" and "unconditional" consent under s.6? Do rewards trigger tax reporting or payments rules (UNSURE)? Design A (Echo-run panel, aggregate insight) or Design B (person-level fields to the brand)? (Part 3.)
19. **Customer lists (B5).** Processor duties under DPDP when Echo matches a hashed list; who attests consent. (Part 8.)
20. **Location (B6) and local ads (A10).** Retention for raw precise location (GUESS 24 hours); whether DPDP needs anything beyond s.6 and Rule 3 for area-level cells; Telecom and CERT-In rules (INFERRED, GUESS they do not apply). (Parts 3 and 8.)
21. **Creator payouts (A11, E4).** Whether TDS under s.194R or s.194O could apply (not verified), GST registration questions, KYC. (Part 5.)
22. **Culture Radar (E3).** Whether k ≥ 25 plus differential privacy output is outside DPDP only if irreversible; buyer contract clause against re-identification. (Part 5.)
23. **Data localisation and transfers.** DPDP s.16, Rule 13(4) (significant data fiduciaries) and Rule 15; MeitY's 23 Jan 2026 proposal to enforce them immediately had "no final notification" as of 2026-02-23 (REPORTED via Chambers). RBI payment-data localisation for E2 checkout. (Part 8.)
24. **Political ads and securities ads.** ECI pre-certification and the Meta and Google ad-library duties; Meta's 2025 verification rules for securities ads targeting India. Default decision is to refuse political ads (owner). (Part 6.)

### D. Before any other market opens (one line each; Part 8 gives the counsel row per market)

25. **EU.** DSA Art 19 exemption for micro and small enterprises from Arts 19 to 28 (`(recall)`), whether Arts 25 to 28 bind Echo at start, GDPR Art 27 representative, DSA Art 13 legal representative, SCC plus transfer impact assessment for India hosting, autoplay and endless-feed design, consent-or-pay for any paid tier.
26. **UK.** Art 27 UK GDPR representative, Online Safety Act risk assessment and age assurance, consent-or-pay, DMCC drip pricing and subscription rules.
27. **US.** State-by-state matrix, MHMDA applicability, age assurance per state, California ADMT and risk-assessment dates (`(recall)`, UNSURE). Do not launch without US counsel.
28. **Brazil.** Whether Echo is "probably accessed by minors" under ECA Digital (Law 15.211/2025), reliable age verification vendor, representative, DPO (encarregado).
29. **Indonesia, UAE, Saudi Arabia.** PSE registration and transfer legality; influencer permits and civil adult age; storage-in-Kingdom draft (Article 23) and local DPO.
30. **Korea, Japan, Singapore, Australia.** LBS registration, domestic representative, in-app payment law and age 19; APPI bill status and stealth-marketing check; adult age 18 versus 21; whether Echo is an "age-restricted social media platform" and which age-assurance method.


## 8. Owner decisions still needed

Each decision is blocking for the control shown. Proposed defaults are GUESS unless a source is named.

| # | Decision | Why it blocks | Proposed default | Source part |
|---|---|---|---|---|
| 1 | Deck daily sponsored-card cap per person (ADR 0023 gives no number) and all-surface daily cap | Mutant "cap off by one" cannot be killed without it (M-43, INV-29) | 3 per day in the deck and 10 per day across all surfaces until a long-term holdout says otherwise | Part 1 |
| 2 | Overspend policy: bill at most the stated daily budget (strict) or up to 1.25x with credit above | Ledger and pacing invariants (INV-16 to INV-22) | Strict: never bill above stated daily budget or prepaid balance; unbilled overdelivery capped at about 10% (Part 1 says 110% serve ceiling, GUESS) | Parts 1 and 6 |
| 3 | Adopt the calibration-ratio rule and 2,500-positive minimum; retire ECE 0.015 | Gate tests D07-07, D07-39 | Adopt (section 3.1 row 1) | Parts 1 and 4 |
| 4 | Adopt the single k-floor table and edit ADR 0024 §7 and F13 | INV-41 | Adopt (section 3.1 row 2) | Part 4 |
| 5 | Exploration revenue cost cap ("a set amount" in D07-32) | Simulation test needs a number | 5% of ad revenue | Part 1 |
| 6 | Exceptions to ME rule 1 for lead ads and the exchange | Both are blocked by rule 1 as written | Lead ads: only tapped fields to one brand. Exchange: contextual only, last | Parts 2, 5, 8 |
| 7 | Contextual tiers: ship T0 only, or T1 behind a separate toggle? Also reconcile ADR 0023 "no reflection" with ME §8 step 9 | Contextual serving law and consent screen | T0 for everyone; T1 as a separate toggle | Part 3 |
| 8 | Social graph never feeds ads | Feature table in Part 1 | Never (Part 1 recommendation; files silent) | Part 1 |
| 9 | ADR 0017: stay cosmetic only, or allow storage and AI plans? Define "core" | Subscription revenue and the Amazon free-app clause | Stay cosmetic only; Log export and deletion free | Part 5 |
| 10 | Sponsored Wrapped: keep the sponsor mark out of the exported image | A person who shares an ad-bearing card has not "consented to endorse" (INFERRED) | Sponsor on the in-app view only | Part 5 |
| 11 | Political ads yes or no | Refuse list and ad library | Refuse | Part 6 |
| 12 | Public Ad Library at launch | Transparency and trust | Decide; Part 6 asks | Part 6 |
| 13 | Postpaid credit lines for advertisers | Ledger and credit risk | No, prepaid only | Part 6 |
| 14 | Payment vendor | Payment port | Owner choice (Razorpay named as an example in Part 6) | Part 6 |
| 15 | Minimum daily budget (the prompt says INR 100) | Console and learning state | Set after measuring Echo's own CPM | Part 6 |
| 16 | Paid data panel design: A (Echo-run, aggregate) or B (person-level to brand) | Legal risk | A first | Part 3 |
| 17 | Click-to-message: in-app "Message this brand" thread, not WhatsApp link-out | Sending a person to WhatsApp lets the brand learn the number | In-app thread | Part 2 |
| 18 | Creator payouts: build only after about 1M users; start with tooling | Needs KYC, TDS, ledger | After 1M | Parts 2 and 5 |
| 19 | Hard timeout value and p99 target | Latency config | 70 ms p99, 80 ms hard (section 3.2 row 5) | Parts 1 and 7 |
| 20 | Hide and "Not interested" suppression window | Frequency rules | 30 days | Part 1 |
| 21 | Minimum-impression guarantee for new ads | Cold start | 500 viewable impressions | Part 1 |
| 22 | Raw precise-location retention and area-cell size | B6 | 24 hours server-side or on-device only; area cell at least 2 km radius; k ≥ 100 consented users | Part 3 |
| 23 | Radar: epsilon per query and daily cap per buyer and per person; first pilot at 100k users | Differential-privacy ledger | Owner and counsel set; Part 5 gives deployed epsilon ranges only as context | Part 5 |
| 24 | Frequency counters for non-consenting people: key to a rotating ad-subject id, delete after 7 days | DPDP and withdrawal | As stated, pending counsel | Parts 1 and 3 |
| 25 | EU or other markets: autoplay default off and capped endless scroll when opened | A2 is the top EU legal risk | Per market config (Part 8 CHG-2) | Part 8 |
| 26 | Store fee config per country and India price points | E5 | Fee as a config value; assume 15% for Apple's Small Business Program and Play subscription first USD 1M (Play figure UNSURE), 30% beyond | Part 5 |
| 27 | Which new flags to create (FF_ENDLESS_FEED, FF_AUTOPLAY, FF_LEAD_ADS, FF_LOCAL_ADS, FF_PUBLIC_ACCOUNTS, FF_BRANDED_CONTENT, FF_SHARE_TO_ECHO, FF_CUSTOMER_LISTS, FF_LOCATION_CONSENT, FF_DATA_PANEL, FF_SHOP_PARTNERS, FF_SNAP_SHARE_OUT, FF_DRAFT_DECK_ADS) and their default | ADR 0015 says every flag ships on except FF_PAID_EXTRAS; new gated features need market gating | Default OFF for GATE rows via market config | Part 8 |
| 28 | Assign matrix IDs to A9, A10, B5, B6, B9 (no IDs exist yet) | Mutants M-70 to M-72, M-76, M-77 are "ID pending" | Advisor assigns | Part 7 |
| 29 | Amend ADRs and docs: D07-05, D09-28, ME §2 rule 2, ADR 0017 and ADR 0024 §7 | Conflicts in section 3 | As in section 3 | Parts 1 to 8 |


## 9. What is not verified: one consolidated list to check before anything goes to the builder

How to use this section. Check the **priority list** first. It names the claims that most change the build or the law. The **blocked and partial sources** and **secondary-only sources** lists tell you where the notes could not reach a primary page. The **line-by-line extract** at the end lists every sentence in the eight notes that carries an UNSURE tag, a `(recall)` tag, a blocked, "title only", "not fetched" or "not retrieved" remark, or a conflict flag. It is machine-extracted, so some sentences are cut at a full stop or at 420 characters. Line numbers refer to the research note file for that part.

### 9.1 Priority list of unverified claims

**Meta and Google behaviour (Part 1, Part 2, Part 3, Part 4)**
- Meta "total value = advertiser bid x estimated action rates + ad quality" wording: Meta Help Center pages were robots-blocked. UNSURE as to exact wording.
- Whether Meta still uses VCG today: the only evidence is the 2013 to 2014 Varian and Harris paper. UNSURE for 2026.
- Meta learning phase (about 50 conversions a week), "Last Significant Edit" and "learning limited" rules: Meta pages blocked. UNSURE; the figure came from the task prompt.
- Frequency-cap documentation for both Google (answer 6034 failed to load) and Meta: not retrieved. Meta Reach and Frequency and YouTube caps: not verified.
- Google two-tower use and ScaNN use in ads retrieval: no primary source. UNSURE. DLRM (arXiv 1906.00091) and DHEN (arXiv 2203.11014) details, Google's current multi-task ads models, Ax and BoTorch, Chapelle's equations, Thompson sampling and UCB citations, Platt and isotonic calibration references: not fetched. UNSURE.
- Meta Lattice 2025 abstract was truncated: the "11.5% user [...]" item is incomplete.
- Google overspend: two URLs (answers 2375423 and 1704443) are cited for the same quote; only 2375423 is confirmed as fetched.
- Part 1 could not verify Meta's daily 25% overspend; Part 6 did. Treat Part 6 as the source.
- Meta lead ads terms wording and Instant Forms disclosure text: Meta Transparency Center page returned no body (Part 2). Meta's minimum radius for local ads and any "sensitive place" exclusion at either company: not verified. Moment buying at Meta and Google: no primary page. Group commerce, Pinduoduo, Meesho, Zomato group orders: no retrieved primary source. Gmail "not chosen from private mail since 2017" (cited by Echo ADR 0023): UNSURE.
- Google retired "similar audiences" (retirement dates): UNSURE. Google Opinion Rewards and Meta Pay-Study app details: UNSURE (recall).
- Meta Audience Network details, Prebid, sellers.json, ads.txt and app-ads.txt rules, OpenRTB device and user fields: not fetched; INFERRED only.

**Echo-specific numbers that are GUESS, not facts (replace with measurements)**
- All p99 and hard-timeout values, request rates per DAU, cost per 1,000 ad requests, HNSW thresholds (10k live ads, 2 to 5M ads), exploration cap 5%, minimum-impression guarantee 500, hide suppression 30 days, PID interval of 15 minutes with about 50 auctions, deck cap 3 and 10, area cell radius 2 km and k of 100, location retention 24 hours, feature-drift threshold PSI 0.2, subscription take-up 1% to 3%, and every "users needed" cell.
- INR per US dollar of about 88 used for the budget comparison in Part 7 is a GUESS; check the day's rate.

**Law and tax (Parts 3, 5, 6, 8)**
- All `(recall)` items in Part 8, including the DPDP Act s.6, s.7, s.9, s.16 text, the Penalty Schedule amounts, CPA 2019 s.21 amounts, CCPA 2022 and 2023 guideline text, COTPA, Drugs and Magic Remedies Act, IT Rules 2021 thresholds, GDPR, DSA Arts 19, 25 to 28, ePrivacy, UK PECR and DMCC, US state statutes, FTC cases, LGPD, UAE, Singapore and Australian details, and the case list (Meta EUR 1.2bn, TikTok EUR 530m, CNIL on Google and others).
- DPDP Rules commencement date and whether the 12-month proposal was adopted; Rule 4 consent-manager timing; Gazette notification date (13 or 14 Nov 2025).
- Whether the self-declared 18+ gate satisfies DPDP s.9; whether contextual serving needs consent; whether a reward undermines s.6 consent; whether DPDP location handling needs more than s.6.
- GST rate, SAC and place-of-supply on ad services (secondary page only), export-of-services LUT zero-rating, TDS section, GST registration thresholds, e-invoice thresholds, record-retention periods, RBI closed-system-instrument status. Whether NPCI restricted UPI "collect" from February 2026 (one payment-company blog only).
- Online Gaming Act jail term and commencement (see section 3.2 row 13). Securities-ad, political-ad and finfluencer rules: ECI, SEBI and RBI circulars are `(recall)` or UNSURE.
- Amazon Associates India: whether new associates need 3 qualifying sales in 180 days and whether the PA-API is being replaced; Flipkart per-category rates (not public); Myntra, Nykaa, Zomato, Swiggy, District affiliate terms (not researched); Instagram affiliate availability in India (US-only source).
- Apple and Google fee schedules for India beyond the older 15 to 30% structure; whether Google's 2026 settlement extends to India; Play 15% on first USD 1M subscriptions (UNSURE); Apple CCI probe (headlines only).
- Spotify, YouTube API, Reddit and Steam terms for ads use: only Spotify's was read; the others UNSURE and default to deny.

### 9.2 Blocked or partially loaded sources named in the notes

- Meta Business Help Center (facebook.com/business/help/...): robots-blocked in Parts 1 and 6, including pages on total value (430291176997542), learning phase (112167992830700), last significant edit (942374239243867), learning limited (269269737396981). Meta Ads Help overspend page blocked in Part 7.
- Instagram Help "How Instagram ads use machine learning" (help.instagram.com/119516847899397): metadata only. Instagram Explore engineering post: failed to load. DLRM engineering post: failed to load.
- Google Ads Help answer 6034 (frequency): failed. Google Ads Help 6167109: client error (Part 7). Part 7 also could not fetch "Hidden Technical Debt" and Google Vizier, although Part 1 fetched the Vizier page.
- Meta Transparency Center lead ads page: no body. NPR 2026-03-25 social media harms trial: fetch blocked, title only. Asia Economy 2022-09-14 (Korea fines): title only. eSafety Commissioner age-restriction pages: fetch failed, title only. Indiacode statute PDF for the Online Gaming Act: title only in Part 8 but read via summary in Part 6.
- Chapelle KDD 2014 page: metadata only, no abstract. Cited follow-up arXiv papers on delayed feedback (1802.00255, 2101.02284, 2011.11826, 1710.08583, 2002.02068): not opened.
- Part 6 "seen in search results, not read": Google Financial Services Verification, Google blog on fraudulent financial ads in India, Ads Transparency Center launch, Meta Ad Library tools, digitalpolicyalert Finance Act 2025 abolition, income-tax page s.393, GST Council advance ruling, MRC June 2020 PDF, Apple DCAppAttestService page, Expo app-integrity, DSA Art 39 mirror, WFA GARM framework, Bloomberg GARM.

### 9.3 Secondary-only or weak sources used for factual claims

Mondaq (Online Gaming Act summary; Google Play CCI article), Sansa Legal (ASCI 2026 influencer guidance, no effective date), TaxGarden (GST on advertising), TaxGuru (TDS master sheet), Corpseed and Baker Botts (DPDP Rules timing), PPC Land and TechCrunch and Engadget (Snap subscriptions), MacRumors and Fenwick (Epic v. Apple), TechCrunch (Google/Epic settlement), Euronews (EU findings against Meta), Clifford Chance, Hunton, Baker McKenzie, DFDL, Clyde & Co, Davis Wright Tremaine, Proskauer, ZwillGen (law-firm summaries), MediaPost (Instagram affiliate links, undated), Jon Loomer (Audience Insights), EarnKaro and Cuelinks (affiliate rates, self-conflicting), Social Media Today (Reels ads), Business Standard and ThePrint (Apple CCI headlines only), Adjust (ATT prompt consent about 35%), BEUC press release (title only). The trade summary of Snap's Q3 2026 release was not confirmed against the 8-K exhibit.

### 9.4 Line-by-line extract from the notes

#### Part 1: Serving brain (58 extracted items)

- Line 7: Source reliability note for the writer: Meta Business Help Center pages (facebook.com/business/help/...) and the Meta Explore engineering page were **blocked or failed to load** for my fetcher.
- Line 11: What Echo's files already say (so nothing is called a gap that is covered), and conflicts inside them
- Line 14: The real gaps are (a) no early-stage ranker between retrieval and the multi-task ranker, (b) no bidding strategies (tCPA, tROAS, cost cap, bid cap), (c) no overspend or served-versus-billed rule, (d) no per-campaign or per-creative frequency, (e) four internal numeric conflicts that would make tests disagree, and (f) a statistical flaw in "ECE under 0.015" at low CTR.
- Line 35: ### Inferences (internal conflicts the writer must settle; each would make two tests disagree)
- Line 58: My attempt to read the Instagram Explore engineering post (the clearest public multi-stage description for organic items) failed to load.
- Line 87: No public per-stage candidate counts or ms budgets for Meta or Google ads ranking; the Explore post failed to load.
- Line 100: Google two-tower production use for ads: I did not retrieve a Google primary source tying two-tower retrieval to ads.
- Line 100: [UNSURE, two-tower is Google's published recommender pattern (YouTube, 2019 RecSys paper by Yi et al., sampling-bias-corrected) but not fetched this session]
- Line 105: I did not fetch DigitalOcean prices, so no INR figure.
- Line 131: DLRM (2019) and DHEN (2022).** I could not load the DLRM engineering post, and did not fetch DHEN.
- Line 131: [UNSURE, DLRM: Naumov et al., arXiv 1906.00091, 2019;
- Line 131: DHEN: Zhang et al., arXiv 2203.11014, 2022; details not verified here]
- Line 152: DLRM, DHEN and Google current-model sources not fetched;
- Line 152: Chapelle abstract not fetched (see item 6).
- Line 165: The exact Meta formula "total value = advertiser bid × estimated action rates + ad quality (and relevance)" is stated in the task prompt and in Meta Business Help Center articles whose URLs appeared in search (for example facebook.com/business/help/430291176997542 was my fetch attempt) but those pages are robots-blocked, so I could not quote them.
- Line 165: [UNSURE as to exact wording; the formula is also repeated in Echo's own prompt]
- Line 193: [UNSURE, general ML literature: Platt 1999, Zadrozny and Elkan 2002; not fetched]
- Line 211: Part 4 owns the windows, and I could not retrieve Meta's current help text.
- Line 214: [PUBLISHED metadata; model details not retrieved] https://bibtex.github.io/KDD-2014-Chapelle.html
- Line 217: Google's search results surfaced follow-up arXiv work on delayed feedback (for example arXiv 1802.00255, 2101.02284, 2011.11826, 1710.08583, 2002.02068) but I did not open them.
- Line 217: [UNSURE, titles and claims unverified]
- Line 220: [INFERRED] Chapelle's model, from my memory of the paper (UNSURE, not re-read): two coupled models, a logistic model for whether a click ever converts and an exponential model for conversion delay with a feature-dependent rate, trained by treating not-yet-converted clicks as having an unknown label weighted by elapsed time.
- Line 222: [INFERRED] **Attribution windows for Echo:** default 7-day click and 1-day view as the prompt cites for Meta (UNSURE: not verified from Meta's page this session;
- Line 227: Chapelle's abstract and equations were not retrieved.
- Line 254: Business Help pages blocked.
- Line 255: Google Search's current pricing rule beyond "often lower": not retrieved.
- Line 269: Meta daily-budget overspend (I recall a "up to 25% more on a day" statement in Meta help): [UNSURE, not verified;
- Line 269: Meta help pages blocked].
- Line 272: [UNSURE; the LinkedIn and Yahoo papers are the public analogues, not Meta/Google]
- Line 286: Meta's daily overspend rule: not verified.
- Line 294: I could not retrieve Google's or Meta's cap documentation, so the comparison is thin.
- Line 310: Meta Reach and Frequency buying, YouTube per-user caps: not verified.
- Line 317: I could not load Meta's page to verify the number.
- Line 321: Meta learning phase: pages exist, "About the Learning Phase" (facebook.com/business/help/112167992830700), "Last Significant Edit" (facebook.com/business/help/942374239243867) and "About learning limited" (en-gb.facebook.com/business/help/269269737396981) appeared in search results, but they are robots-blocked for my fetcher, so I could not quote the threshold.
- Line 321: [UNSURE; treat as PUBLISHED-but-unverified]
- Line 324: Auer et al. 2002 for UCB): not fetched.
- Line 329: Use Google's published thresholds as defaults: 15 conversions in 30 days to enable tROAS-like strategies, 50 per week for aggressive optimization (Meta's figure, unverified).
- Line 335: Meta's learning phase threshold and reset rules not verified from a Meta page.
- Line 403: Instagram Explore post (multi-stage organic ranking with a value model): failed to load.
- Line 413: [INFERRED] **Firewall property tests:** D07-02 (random bids 0 to 10^6 change organic scores by exactly 0), plus (a) the organic list is byte-identical with the ad port disabled, (b) the port cannot read organic scores (dependency lint exists, D07-01), (c) ad impressions do not write to any table the organic ranker reads (a database-level test: organic features SELECT grants exclude ad tables).
- Line 424: I could not fetch those sources.
- Line 428: A later Vizier GP-bandit algorithm paper exists (arXiv 2408.11527, "The Vizier Gaussian Process Bandit Algorithm") but I did not open it.
- Line 429: Meta's constrained Bayesian optimization for online experiments; not fetched]
- Line 435: Optuna is an implementation suggestion (INFERRED; not fetched).
- Line 440: Ax, BoTorch and Meta's online tuning practice: not retrieved.
- Line 451: GEM teacher distilled to vertical models (PUBLISHED, 2025-11-10); total value includes quality (UNSURE, Meta help blocked)
- Line 453: Three thresholds conflict; absolute ECE 0.015 is meaningless at ~1% CTR; no per-segment fallback or drift alarm
- Line 454: Online joiner with fixed waiting window; bias in "decimal points" (PUBLISHED, He et al.); iOS windows (UNSURE, Part 4)
- Line 454: Smart Bidding conversion minimums per campaign type (PUBLISHED, answer 6268637); delayed-feedback modelling (UNSURE)
- Line 456: Standard pacing adjusts bid over the day; accelerated removes pacing; schedule uses audience time zone by default; no overspend figure on dev page (PUBLISHED, Meta developers); daily overspend rule (UNSURE)
- Line 458: Learning phase ~50 events/week (UNSURE, Meta help blocked; figure from the prompt)
- Line 460: FTRL (2013) (PUBLISHED); current models (UNSURE)
- Line 461: NE baseline per segment; calibration conflicts (see C4); minimum sample size
- Line 466: Multi-stage with a value model for organic (UNSURE, Explore post failed to load)
- Line 469: Not retrieved (separate teams; no public document)
- Line 472: Not retrieved (UNSURE 25%)
- Line 477: Ad explanation pages (UNSURE)
- Line 482: Items flagged UNSURE must be verified before the final merge: Meta total value wording, Meta VCG currency, Meta daily overspend (25%), learning phase threshold (50 events), frequency-cap docs for both, DLRM/DHEN details, Google two-tower in ads, Ax/BoTorch, Chapelle model equations, Thompson/UCB citations, and attribution-window changes (Part 4).

#### Part 2: Ad products, formats and surfaces (52 extracted items)

- Line 3: Labels: PUBLISHED (company's own page/filing), REPORTED (named press), INFERRED (my reasoning), GUESS, UNSURE (not verified; do not rely on it).
- Line 20: This is about reading location from other apps; the owner's phone-location unlock (B6) conflicts only partly.
- Line 40: Instagram Reels ads in the API docs: placement documented in [Meta, Reels ads (developers.facebook.com)](https://developers.facebook.com/documentation/ads-commerce/marketing-api/creative/reels-ads) (appeared in search; not fetched, so I give no field detail).
- Line 44: Company affiliation UNSURE.
- Line 50: INFERRED (Echo ad-load policy, scaled): Start with a fixed rule: first ad position no earlier than card 7 of a session (mirrors "none among the first two" in ADR 0023, tightened for an endless feed), minimum gap 6 organic cards (floor, never lower), maximum 1 ad per 6 (D07-26), plus a session cap (e.g. 4 ads per session) and a daily cap.
- Line 51: Skippable after 5 s mirrors Instagram's 5-second countdown (REPORTED above).
- Line 51: I did not find Meta/Google text for "sound off by default" (UNSURE).
- Line 59: Instagram help pages not retrieved.
- Line 80: I did NOT retrieve a Google page for Discovery-to-Demand Gen;
- Line 80: UNSURE about its 2024 rename.
- Line 85: Instagram Stories ad specifications and ad-load from a Meta primary source: not retrieved.
- Line 86: YouTube Discovery/Demand Gen: not retrieved.
- Line 100: Instagram "branded effects": I did not retrieve a Meta source in this pass (no public number).
- Line 105: That is a conflict inside Echo's own files: D07-19 uses 25 for Radar, ADR 0024 uses 50 for ads aggregates, §9 uses 100 for advertiser report breakdowns, D07-12 uses 100 for look-alikes.
- Line 111: Snap's 10-K line item for Sponsored Lenses: I did not open the 10-K body; the annual-report PDF was found in search but not fetched.
- Line 118: I found no Meta or Google primary page in this pass that documents "moment" buying, so claims about them stay INFERRED/UNSURE;
- Line 132: Primary sources for YouTube moment-based buying, Meta event/holiday targeting, Google contextual targeting policy: not retrieved.
- Line 132: Treat any "Meta does X for moments" claim as UNSURE.
- Line 145: Google "Free listings for products" exists in Merchant Center — [Merchant Center Help](https://support.google.com/merchants/answer/13889434?hl=en) (title only; not fetched).
- Line 153: Use a freshness SLA: price/stock older than 24 h is not shown (Meta's schedule is UNSURE;
- Line 190: Spotify newsroom page "Wrapped 2025 ... for artists, songwriters, creators, authors, advertisers" exists — [Spotify newsroom, 2025-12-03](https://newsroom.spotify.com/2025-12-03/wrapped-for-artists-songwriters-creators-authors-advertisers/) (title only; not fetched).
- Line 229: Meta's actual Lead Ads Terms wording and the exact Instant Forms disclosure text: not retrieved (Meta Transparency Center page returned no body).
- Line 238: I could not verify Meta's minimum radius or any "sensitive place" exclusion for either company from a primary page.
- Line 242: Google local inventory ads and Local campaigns pages exist — [Local inventory ads FAQs](https://support.google.com/google-ads/answer/7232982?hl=en), [About Local Ads](https://support.google.com/google-ads/answer/3246303?hl=en-AU) (titles only; not fetched).
- Line 244: Meta store traffic doc exists — [Meta developers, store traffic](https://developers.facebook.com/docs/marketing-api/guides/advantage-catalog-ads/store-traffic/) (title only; not fetched).
- Line 244: Meta minimum radius: UNSURE (third-party blogs say 1 mile/1 km; not verified).
- Line 256: Meta minimum radius and sensitive-place policy: not verified from primary source.
- Line 267: April 2025 update eased generic promotion rules and added qualification rules per press: [Business Standard](https://www.business-standard.com/india-news/influencers-get-leeway-as-ad-body-softens-generic-promotion-rules-125042801046_1.html), [Newslaundry, 2025-04-28](https://www.newslaundry.com/amp/story/2025%2F04%2F28%2Fasci-tweaks-guidelines-for-health-business-influencers-for-public-service-generic-messages) (titl
- Line 269: Meta partnership ads permissioning: account-level and post-level permissions exist in Marketing API — [Post-level permissioning](https://developers.facebook.com/documentation/ads-commerce/marketing-api/ad-creative/partnership-ads/post-level-permissioning), [Account-level](https://developers.facebook.com/documentation/ads-commerce/marketing-api/ad-creative/partnership-ads/account-level-permissioning) (titles only; not
- Line 272: PUBLISHED; flag as a 2026 announced change, UNSURE until confirmed on the page directly.
- Line 290: Instagram creator "Boost post" official page: not fetched.
- Line 297: Android receives shares through intent filters on text/*, image/*, video/* MIME types; iOS needs a Share Extension (not fetched this pass).
- Line 302: Android: receivers register intent filters for MIME types `text/*`, `image/*`, `video/*`; the "Send data to other apps" page covers sending and links to a separate "Receive simple data" page (not retrieved) — [Android Developers, Send data to other apps](https://developer.android.com/training/sharing/send) (fetch 2026-12-05).
- Line 303: Expo Sharing docs surfaced in search — [Expo Sharing](https://docs.expo.dev/versions/latest/sdk/sharing.md) (title only;
- Line 304: iOS Share Extension docs: not retrieved in this pass (no public number applies).
- Line 309: INFERRED: "on-device understanding" means the share extension runs a small classifier or parser, not a network call, before the app opens; an extension has tight memory limits (UNSURE; not retrieved).
- Line 310: UNSURE on Snap terms; check Snap's developer terms before downloading Snap media.
- Line 315: iOS Share Extension primary docs, Android "Receive simple data" page, Expo receive-share options, Snap developer terms on ads/analytics and on storing shared Snaps: not retrieved.
- Line 329: WhatsApp Business page on creating click-to-WhatsApp ads exists — [WhatsApp Business](https://whatsappbusiness.com/hi/products/create-ads-that-click-to-whatsapp/) (title only).
- Line 338: Meta's WhatsApp ad data-sharing rules: not retrieved.
- Line 349: Meta gen AI ad tools history: 2023-10 background generation, text variations, image expansion — [TechCrunch, 2023-10-04](https://techcrunch.com/2023/10/04/meta-debuts-generative-ai-features-for-advertisers); 2024-05 full new images — [TechCrunch, 2024-05-07](https://techcrunch.com/2024/05/07/metas-ai-tools-for-advertisers-can-now-create-full-new-images-not-just-new-backgrounds) (links from search; not fetched;
- Line 350: Also [Google blog, Gemini models are coming to Performance Max](https://blog.google/products/ads-commerce/gemini-models-are-coming-to-performance-max/) (title only).
- Line 356: INFERRED: if Echo generates ad images, label them as AI-generated where required by law (India's IT Rules amendments on synthetic media are a Part 8 topic; not verified here).
- Line 360: Meta primary pages for Advantage+ creative (not fetched);
- Line 375: Event/holiday targeting: not verified (UNSURE)
- Line 375: Contextual targeting and moment buying: not verified (UNSURE)
- Line 377: No Meta/Google precedent found (UNSURE)
- Line 380: Local awareness and store traffic objectives exist (title only); minimum radius UNSURE
- Line 380: No area unit, no sensitive-place geofence, D09-28 conflicts with B6
- Line 383: Instagram Stories sharing (not retrieved)
- Line 389: Not retrieved (Google page says nothing)
- Line 392: ## Cross-cutting conflicts found in Echo's own files

#### Part 3: Audiences, consent and data (42 extracted items)

- Line 3: REPORTED = named press or secondary legal commentary;
- Line 3: UNSURE = recalled from memory or only seen as a search-result title, not fetched.
- Line 18: [ECHO FILE] ADR 0023 decision 3 ("No reflection"): "An ad in the deck is never chosen from the drafts or captures on that screen, or from the batch's items." This conflicts in spirit with MONETIZATION_ENGINE §8 step 9 ("a match-day sponsor on a cricket collision card, chosen from the card alone") and with §5 "card entity and topic".
- Line 24: [UNSURE, recalled not fetched] Google's "non-personalized ads" are chosen from page/app content, coarse location from IP and time;
- Line 32: No fetch of GDPR Art. 4(4), ePrivacy Art. 5(3) or EDPB Guidelines 2/2023 this session (UNSURE).
- Line 33: Google's own contextual/NPA help page was not fetched.
- Line 53: Conflict of one day; the Gazette is authoritative and I did not fetch it.
- Line 55: [REPORTED] Consent manager: India-incorporated company, net worth at least INR 2 crore, independent certification of the platform's interoperability, conflict-of-interest governance, seven-year records; the Board registers only if Part A conditions are met.
- Line 72: [UNSURE] AppsFlyer press/trade headlines in April 2025 say "50% of app users now consent to tracking" (Advanced Television 2025-04-24, https://www.advanced-television.com/2025/04/24/data-50-of-app-users-now-consent-to-tracking/); only the headline was seen, different denominator likely.
- Line 82: Scale: 0: consent ledger, tests, port for Consent Manager (D09-22); 10k: log yes-rate per screen variant (honest A/B only on benefit wording, never on button asymmetry); 100k: run holdout on screen timing; 1M: add Consent Manager adapter once a registered one exists (none known as of today, UNSURE); 10M: language-specific copy tests (Eighth Schedule languages, s.6(3)).
- Line 98: "Catholic Church"), political beliefs, social issues, causes, organizations and figures; race or ethnicity named in the introduction; effective 19 Jan 2022 (Graph API, some ad sets can't be duplicated) and 17 Mar 2022 (options removed, edits blocked).
- Line 105: I found no special-category tier in the Act text I retrieved, and did not retrieve the full Act; the SPDI Rules 2011 status is UNSURE.
- Line 152: [UNSURE] Google ended Similar Audiences (announced 2023, retired in 2023-24) and replaced with optimized targeting/audience expansion; not fetched.
- Line 175: [Meta, privacy-enhancing technologies and ads, 2021-08, https://about.fb.com/news/2021/08/privacy-enhancing-technologies-and-ads/] Google's Private Join and Compute (2019): [UNSURE] the search result https://security.googleblog.com/2019/06/helping-organizations-do-more-without-collecting-more-data.html was listed but not fetched.
- Line 179: Echo is a Data Processor for the matching (DPDP s.8 text not retrieved, UNSURE) and, for matched users, a fiduciary of its own users' ads consent.
- Line 185: DPDP s.8 (processor duties) and Rules on processors not retrieved.
- Line 197: Finalized April 2024 per FTC title "FTC Finalizes Order with X-Mode and Successor Outlogic" (search result, not fetched: https://ftc.gov/news-events/news/press-releases/2024/04/ftc-finalizes-order-x-mode-successor-outlogic-prohibiting-it-sharing-or-selling-sensitive-location).
- Line 205: Meta/Google minimum radius for location ads: I could not retrieve it (search returned Google geography help but I did not fetch).
- Line 216: CCPA/CPRA 1,850-foot definition (UNSURE, recalled);
- Line 232: [UNSURE] Amazon Marketing Cloud: not researched (no fetch).
- Line 232: Google Private Join and Compute: search title only.
- Line 240: Amazon Marketing Cloud and Google PJC details not fetched.
- Line 240: Meta's Private Lift engineering details beyond the PET page not fetched.
- Line 247: Drop D07-15 formally, mark it "DROPPED, not blocked".
- Line 255: INFERRED: Status for D07-15: change from EXTERNAL_BLOCKED to DROPPED with the Google post as the evidence; the "check their status" line in ADR 0003 is now answered.
- Line 270: A reward to consent is the mirror image; the EDPB text I read does not cover it directly: INFERRED risk that a regulator treats a large reward as impairing freedom of consent.
- Line 274: TechCrunch 2019-06-11 "Study from Facebook", https://techcrunch.com/2019/06/11/study-from-facebook/] Only titles and snippets were seen; details UNSURE.
- Line 275: [UNSURE] Nielsen, Kantar and Ipsos run consented consumer panels with rewards;
- Line 275: I did not fetch sources for these this session.
- Line 279: Design B is a sale or disclosure by Echo and needs: per-brand consent screen listing fields; allowed fields whitelist (survey answers, declared interests, not captured behaviour); expiry (suggest 12 months, mirroring WA 9(2)(h)); one-tap revoke with downstream deletion obligation in the brand contract; consent record kept (s.6(10)); contract barring resale, re-identification and combining with other data (Kochava-typ
- Line 281: INFERRED: Money for the person: in India, a reward may trigger tax-reporting and payments rules (UNSURE; counsel) and may qualify as "consideration" (the s.6 "unconditional" question is whether the service is conditioned, not whether a reward exists).
- Line 300: I did not fetch the guideline text;
- Line 303: For Echo: Spotify = never in ads or ML (policy quote above), YouTube API Services (UNSURE; needs its own clause check), Reddit API (UNSURE), Steam (UNSURE), Zomato/Swiggy/BookMyShow/District = shares and receipts only, ad use limited to the public entity (restaurant, film) at coarse level after consent, plus counsel check on each partner's consumer terms.
- Line 308: Spotify Developer Terms (the definition of SDA types and user-data provisions), Swiggy, BookMyShow, District, JioSaavn, Gaana, YouTube API Services, Reddit, Letterboxd, Steam terms: not retrieved.
- Line 308: Zomato's consumer ToS on automated extraction: not retrieved.
- Line 319: ASCI codes and the CCPA 2023 dark-pattern guidelines: not fetched this session (UNSURE), quoted as constraints only from the prompt and D09-24 ("India's 13 listed dark patterns (CCPA guidelines 2023)").
- Line 322: Chrome Web Store Limited Use (cited in ADR 0003; not fetched).
- Line 327: [UNSURE, from ECHO FILE D09-21 only] Meta's Policy Zones: purpose check at the data-access boundary.
- Line 352: Low (IP is personal data in EU: UNSURE)
- Line 379: Labels inside cells: P = PUBLISHED, R = REPORTED, I = INFERRED, G = GUESS, U = UNSURE.
- Line 389: Status label "EXTERNAL_BLOCKED" stale
- Line 391: No spec, no counsel check, conflict with §2 rule 1

#### Part 4: Measurement and experiments (40 extracted items)

- Line 8: Meta's own Help Center page for attribution settings was blocked (robots), so Meta's 7-day-click/1-day-view default is sourced to a long-running practitioner guide (Jon Loomer, REPORTED) plus Meta's developer blog for the 2026 change (PUBLISHED).
- Line 10: Search results listed a few items I did not read (marked "unread lead").
- Line 11: They are marked UNSURE or "named in Echo's own register" and carry no URL.
- Line 24: UNSURE on dates) — [Google Ads Help](https://support.google.com/google-ads/answer/13427716)
- Line 27: The October 2025 announcement is titled "Update on Plans for Privacy Sandbox Technologies" — [privacysandbox.google.com blog](https://privacysandbox.google.com/blog/update-on-plans-for-privacy-sandbox-technologies) (title only read).
- Line 47: Meta's current official Help Center wording for the attribution setting (blocked by robots; only practitioner source).
- Line 47: UI behaviour not verified).
- Line 48: Google's DDA lookback window and Shapley-style method details: the fetched page points to a separate methodology PDF I could not read.
- Line 49: Android Attribution Reporting API technical limits (noise, report delay windows): not fetched, and the API is being phased out, so not worth more effort.
- Line 64: (PUBLISHED; titles confirmed in search, bodies not read, so no numbers claimed.)
- Line 66: (REPORTED via press summary, primary not fetched) — [PPC Land](https://ppc.land/meta-says-ad-sets-under-50-weekly-conversions-cost-28-more-per-purchase/)
- Line 78: I did not retrieve Meta's or Google's Brand Lift minimums (UNSURE; no number claimed).
- Line 91: Google Brand Lift minimums and Meta Brand Lift minimums: not retrieved.
- Line 105: The GA date: not found in the pages I read (2024-2026 CHANGE FLAG: GA status UNSURE).
- Line 109: I did not verify the length from a source, so treat as UNSURE).
- Line 115: Robyn's and Meridian's minimum data requirements (weeks, channels) from primary docs: not retrieved.
- Line 133: Unread leads (not used): arXiv 2608.08043 "Evaluating for the long term: Learnings from industry" (search result title only), arXiv 2102.12893 "Novelty and Primacy: A Long-Term Estimator for Online Experiments".
- Line 144: I did not retrieve a published Meta/Google source on budget-split or "ad-auction interference" designs.
- Line 144: UNSURE; recommend budget-split or time-based switchback for pacing/auction experiments (GUESS).
- Line 157: Meta's own experimentation platform papers (PlanOut, Ax) and Google's Overlapping Experiment Infrastructure (Tang et al., KDD 2010): named in Echo's register but I did not fetch the sources in this run (UNSURE on details; no numbers claimed).
- Line 170: (PUBLISHED title only; body not read) — [Large-scale Validation of Counterfactual Learning Methods: A Test-Bed](https://arxiv.org/pdf/1612.00367)
- Line 179: I did not retrieve that paper in this run (UNSURE).
- Line 191: UNSURE, not fetched, no URL).
- Line 192: Slate OPE (carousels) literature not retrieved.
- Line 234: Unread lead: arXiv 2512.03060, large-scale heterogeneous treatment effect framework at Snap (search result title only).
- Line 263: (PUBLISHED, via a mirror of the paper; the summarizer did NOT confirm a claim that "0.1% NE gain is significant", so I do not assert it: UNSURE.) — [Practical Lessons from Predicting Clicks on Ads at Facebook (mirror)](https://scispace.com/pdf/practical-lessons-from-predicting-clicks-on-ads-at-facebook-3v0cxs9foz.pdf);
- Line 263: Meta page [ai.meta.com](https://ai.meta.com/research/publications/practical-lessons-from-predicting-clicks-on-ads-at-facebook/) (title only).
- Line 268: INFERRED conflict to settle: three numbers for calibration (0.015, 2%, 5%).
- Line 272: Google's progressive validation as the online mirror).
- Line 301: INFERRED: Echo has an internal conflict: 100 (reports) vs 50 (ADR 0024 ads aggregates) vs 25 (Radar) vs 100 (look-alike D07-12) vs 50 (catalogue F13).
- Line 326: Google Ads thresholds for audience-segment reporting ("minimum 1,000 users" is in memory for audience lists, UNSURE, belongs to Part 3).
- Line 336: CAPI event-id dedupe details: UNSURE, not fetched.
- Line 336: Enhanced conversions: not fetched (Part 3).
- Line 338: UNSURE: Meta Horizon/ReAgent counterfactual evaluation not fetched.
- Line 338: YouTube top-K off-policy correction: UNSURE, not fetched.
- Line 339: PUBLISHED (named in Echo register, not re-fetched): overlapping experiment infrastructure and Ax adaptive experiments (UNSURE details).
- Line 340: Meta's own ego-cluster paper not fetched.
- Line 341: NE preferred over AUC ([He et al. 2014 mirror](https://scispace.com/pdf/practical-lessons-from-predicting-clicks-on-ads-at-facebook-3v0cxs9foz.pdf)).
- Line 341: Three conflicting calibration numbers; 100 clicks cannot verify 2% (SE about 10%; 2% needs about 2,500 clicks per slice); no paired-CI rule on NE;
- Line 345: UNSURE (Meta Brand Lift mechanics not fetched).

#### Part 5: Commerce, affiliate and paid extras (42 extracted items)

- Line 3: "headline only" = I saw only a search-result title, so treat as weak.
- Line 6: Evidence shows two different things: in 2023 Meta moved the OTHER way (killed Instagram live shopping in March 2023 and announced it would force checkout on Shops in April 2023, headlines only), and the actual wind-back of onsite checkout began June 2025 (see Q2).
- Line 23: CONFLICT inside Flipkart's own pages: FAQ says Rs 5,000 EFT threshold;
- Line 24: PUBLISHED by the network (self-conflicting).
- Line 28: Rakuten, LTK, ShopStyle, Amazon Associates US listed); creators must be transparent and follow FTC rules and Pinterest's Commercial and Branded Content guidelines; some link shorteners blocked.
- Line 44: Consumer Protection Act / CCPA 2022 misleading-ads guidelines text: not fetched; counsel item.
- Line 49: UPI intent (app-to-app, amount prefilled) is the dominant India pattern for merchants and removes typed VPAs; whether NPCI formally restricted "collect" from February 2026 is reported by one payment-company blog only and is UNSURE.
- Line 52: REPORTED (trade summary quoting Meta help text, published 2025-06-04).
- Line 53: 2023 context, headline only (not fetched): "Instagram is killing live shopping in March, will focus on ads instead" (2023-02-14) and "Instagram and Facebook will force their checkout experience on Shops soon" (2023-04-27).
- Line 90: Spotify for Artists, Google Trends, Spotify Wrapped data products, Nielsen syndicated pricing: not fetched.
- Line 104: Meta Verified for individuals in India launched at Rs 699 per month (headline only).
- Line 111: INFERRED legal: any creator payout needs KYC, TDS (s.194R/194O could apply, not verified here), GST registration questions, and a ledger account per creator (links to F2).
- Line 115: Instagram gifts, subscriptions, badges: not fetched; no claim.
- Line 116: YouTube Partner Program changes in 2026: a search hit titled "YouTube Partner Program updates 2027" exists (blog.youtube) but I did not read it; flag as possible 2026 to 2027 change.
- Line 127: "surpassed 30 million paid subscribers across Snapchat+, Memories Storage, and Lens+." REPORTED (trade summary of the release).
- Line 128: Subscriber count timing conflict: TechCrunch says "up 5 million since February, when it reported 25 million";
- Line 134: Apple in India: headlines only (not fetched) say CCI's probe against Apple advanced in 2026, Apple was warned over delay tactics, and the Delhi High Court allowed the CCI probe but paused a final order.
- Line 140: INFERRED: In India, until Play/Apple change, assume 15% for the Small Business Program (Apple) and 15% on Play subscriptions for first USD 1M (Play's own standard programme; not fetched this session, UNSURE), 30% beyond; build the price table so the store fee is a config value per country.
- Line 146: India rupee price-point tables and regional pricing for the App Store and Play: only search hits found (Deccan Herald, Business Standard on Apple's December 2022 pricing overhaul, Google 2021 sub-dollar pricing blog); not fetched.
- Line 153: A bid request leaks the person's signals by design, which conflicts with MONETIZATION_ENGINE rule 1; a small app should only run the exchange contextually until 1M users and only after the supply-chain files exist.
- Line 156: I did not retrieve the Device and User sections (page truncated), so claims about `device.ifa`, `device.lmt`, `user.consent` are not made from this source.
- Line 157: Google documents bid transparency with the SupplyChain object for buyers (search hit, not fetched): [Google, Bid transparency with the SupplyChain object](https://support.google.com/admanager/answer/10368261).
- Line 157: Also a trade note that SupplyChain 1.1 "ad buyers face longer supply chains" ([PPC Land](https://ppc.land/ad-buyers-face-longer-supply-chains-under-iab-tech-labs-schain-1-1/)), headline only.
- Line 161: INFERRED conflict inside Echo's own files: rule 2.1 ("never hands over data about a person") and engine 10 (exchange with partner consent) are contradictory unless the exchange is contextual only.
- Line 167: Prebid details, sellers.json schema, ads.txt/app-ads.txt syntax and hosting rules: not fetched; only inferred.
- Line 175: Snap Creative Kit terms were not read this session.
- Line 180: BeReal 2023 claim of 25M daily users: headline only.
- Line 189: Snap Kit Creative Kit terms (what a share-out can contain, whether Snap forbids ads in shared stickers, API availability in India): not fetched;
- Line 190: Instagram Stories share-sheet rules: not fetched.
- Line 196: I have not fetched DPDP, CPA or tax text this session (they appear in Echo's own files as DPDP Act s.4 to 7 and ASCI).
- Line 200: UNSURE: no Google affiliate source fetched;
- Line 201: PUBLISHED/REPORTED: Meta ran onsite checkout then discontinued it in 2025 (payments, returns, disputes dropped). 2023: forced checkout, killed live shopping (headlines only).
- Line 201: UNSURE: no source fetched on Google Pay/PhonePe handoff or Merchant Center checkout.
- Line 201: RBI payment rules (counsel, not fetched). \|
- Line 203: UNSURE: Instagram Insights exists; no source fetched.
- Line 203: UNSURE: YouTube Studio analytics not fetched.
- Line 205: UNSURE: Meta Audience Network details not fetched.
- Line 205: IP truncated; 60 ms timeout"; rule 2.1 vs engine 10 conflict as described.
- Line 205: `tmax` set by exchange, not Echo; no schain, sellers.json, app-ads.txt plan; user-level fields conflict with rule 2.1.
- Line 206: Snap Kit developer terms (unverified);
- Line 209: REPORTED: Instagram/Meta branded-content tools (not fetched);
- Line 211: UNSURE: YouTube Premium not researched.

#### Part 6: Advertiser side and money plumbing (74 extracted items)

- Line 3: Label key: PUBLISHED (company/regulator own text), REPORTED (named press or secondary summary of a primary text), INFERRED (my reasoning), GUESS, UNSURE (from training memory, NOT re-checked on a live page this session; verify before relying).
- Line 5: Quotes marked "(via fetch summary)" were relayed by that tool, not read raw by me.
- Line 5: Meta's help centre (facebook.com/business/help) blocked fetching (robots), so Meta review/appeal/IVT-refund behaviour is UNSURE except where noted.
- Line 33: Instagram/Facebook "Boost post" as one-tap path): UNSURE, training knowledge, not re-fetched.
- Line 33: Sources the writer should cite after checking: facebook.com/business/help (blocked from fetch) and support.google.com/google-ads.
- Line 34: Meta minimum daily budget in India (the owner's prompt says ₹100): I found secondary blog results (echai.ventures, tryvizup.com, vaizle) but did not open or verify them.
- Line 49: No primary-source verification this session of Meta's current simple-mode names (Advantage+ / "simplified campaign creation"), Google's current Smart/Performance Max naming, or Meta India minimum daily budget (Meta help centre blocked).
- Line 61: Google shows advertiser identity publicly: for verified advertisers "Google will display the advertiser's legal name ... as provided by the advertiser via the verification program"; for unverified: "the advertiser's payments profile name and location", with an "unverified" badge;
- Line 62: I did not read the financial-services pages or the blog; treat as pointers only.
- Line 65: India GST registration facts (threshold, mandatory registration for e-commerce operators, e-invoice turnover threshold) are UNSURE from memory; not re-fetched.
- Line 75: Scale: 0 users - manual KYC by staff; 10k - checklist plus GSTIN API lookup (if a licensed vendor is used, cost is UNSURE, no public number); 100k - automated tiering and risk score (model F16/E04 style); 1M - document verification vendor, reverification yearly (Google says verification "expires periodically" for election ads); 10M - continuous monitoring of advertiser accounts for category drift.
- Line 95: Rate: a secondary page states advertising services are "taxed at a flat 18%", SAC "998365" (sale of ad space or time), "998361" (agency/creative), and treats online advertising as "online information and database access service"; it says "since 1 October 2023, a foreign platform must charge and pay Indian GST itself when the advertiser is unregistered".
- Line 95: Secondary source, not CBIC.
- Line 95: Writer: treat the 18% rate and SAC as REPORTED until confirmed on CBIC's rate notification (Notification 11/2017-Central Tax (Rate), UNSURE from memory).
- Line 96: For Echo as seller to an Indian advertiser: CGST+SGST (same state) or IGST (other state) at the applicable rate on the ad service; invoice must carry GSTIN, place of supply, SAC, and be issued (time of supply of services is the earlier of invoice or payment receipt, CGST Act s.13(2), UNSURE from memory, hence tax on prepaid top-ups may arise at receipt).
- Line 96: A GST Council page on advance ruling (M/s Time Education Kolkata) came up in search about advance for services (https://www.gstcouncil.gov.in/hi/node/595) but I did not open it.
- Line 97: Credit notes for refunds: CGST Act s.34 (UNSURE from memory; not fetched).
- Line 100: A TDS master sheet (secondary) shows "Contractor Payment ... rate 1% / 2%, threshold ₹30k / ₹1L" (old 194C), "Technical fees: 2%, ₹50,000", "Professional fees: 10%, ₹50,000", "E-commerce Operator ... 0.1%, nil threshold".
- Line 100: Official page candidates (not read): https://www.incometaxindia.gov.in/w/section-393-6 and https://www.incometaxindia.gov.in/w/tds-rates-1 . 2026 CHANGE: section numbers moved from 194C etc. to s.393 table.
- Line 105: The exact statutory effective date (I recall 1 August 2024, Finance (No. 2) Act 2024) is UNSURE and not verified. 2024-2025 CHANGE.
- Line 109: Report existence is a 2025-2026 addition (title only; date not found).
- Line 110: Meta: no primary page read (help centre blocked).
- Line 110: Third-party posts claim Meta rarely refunds invalid clicks (REPORTED at best: e.g. https://seatext.com/blog/can-facebook-refund-for-fake-clicks), unverified.
- Line 115: Echo itself should not act as a payment aggregator; if advertiser balance is a prepaid wallet usable only on Echo's own services, it is a closed-system instrument, which my memory says RBI's PPI directions do not require authorisation for (UNSURE, counsel must confirm).
- Line 117: 10M: multi-currency and non-resident advertisers (export of services, LUT zero-rating is UNSURE, counsel).
- Line 123: Official CBIC notification text for 18% on ads and time-of-supply rule for prepaid ad credits: not fetched (only secondary page).
- Line 185: Retention: raw filtered events kept 1 year (D07-36) and ledger entries kept per tax record rules (period UNSURE; counsel).
- Line 189: Statutory record retention period for GST/ledger: not verified (UNSURE).
- Line 200: Meta and Google review flow (automated checks at submission, human review for escalations, "Request review"/appeal in Ads Manager and Google Ads policy manager): UNSURE, training knowledge.
- Line 200: Meta's help centre could not be fetched (robots).
- Line 205: The report describes duties of parties and candidates, not platform duties. 2026 CHANGE (earlier ECI guidance on digital pre-certification dates to 2019-2024; not verified).
- Line 208: Penalty for advertising, s.9(2): "fine which may extend to fifty lakh rupees or with both" (imprisonment term truncated in the fetch summary; not verified).
- Line 209: Betting and gambling: state laws and the Public Gambling Act 1867 (UNSURE, memory).
- Line 213: Surrogate alcohol/tobacco ads, crypto and financial promotion: ASCI codes, CCPA misleading-ad guidelines, SEBI finfluencer rules, and Meta's/Google's crypto and financial-services programmes: UNSURE, memory only; not fetched.
- Line 213: Google has a financial-services verification page (https://support.google.com/adspolicy/answer/13872758) not read.
- Line 216: Meta's "Ad Library tools" page exists (https://transparency.meta.com/hi-in/researchtools/ad-library-tools/), not read.
- Line 217: Launch blog: https://blog.google/technology/ads/announcing-the-launch-of-the-new-ads-transparency-center/ (not read; 2023-03 per TechCrunch URL date).
- Line 218: Also: Commission planned ad-library guidelines, per PPC Land headline "EU plans ad library guidelines for 2028 as feedback window shuts" (https://ppc.land/eu-plans-ad-library-guidelines-for-2028-as-feedback-window-shuts/; not read, date unknown).
- Line 218: A 2026 academic study "A Year Under the DSA: Ad Transparency's Uneven Landscape" exists (https://www.petsymposium.org/popets/2026/popets-2026-0059.php; not read).
- Line 219: Echo is not a VLOP (threshold is 45 million EU monthly users, UNSURE from memory), so Art. 39 does not bind Echo;
- Line 229: Meta and Google current human-review/appeal process pages: not verified (Meta blocked;
- Line 230: ASCI, CCPA, SEBI finfluencer, crypto, surrogate-ad primary texts: not fetched.
- Line 243: SIVT = needs advanced analytics, e.g. spoofing, hijacked devices, click farms: UNSURE, memory of MRC IVT 2.0; confirm in the MRC addendum PDF.
- Line 244: UNSURE (memory + prompt).
- Line 248: Click spam, click injection, SDK spoofing, emulator farms: definitions and Meta/Google filter details: UNSURE, memory; no primary source read this session.
- Line 258: MRC GIVT/SIVT definitions not read on the MRC page;
- Line 258: Meta's IVT systems and refund policy not read; no public click-fraud rate for Meta or Google found.
- Line 259: Expo-level support for App Attest/Play Integrity on Echo's SDK version: not verified (title of docs only).
- Line 269: Press: Bloomberg, "Advertising Group Shutters After Elon Musk's X Files Lawsuit", 2024-08-08, https://www.bloomberg.com/news/articles/2024-08-08/advertising-group-shuts-down-after-elon-musk-s-x-files-lawsuit (headline only;
- Line 269: Framework page: https://wfanet.org/knowledge/item/2022/06/17/GARM-Brand-Safety-Floor--Suitability-Framework-3 (not read).
- Line 270: Details of the GARM framework (a "floor" of content never monetised plus suitability tiers high/medium/low risk across 11 categories): UNSURE, memory; confirm on the WFA page.
- Line 270: Platform controls after GARM (Meta inventory filter and block lists, YouTube content suitability settings): UNSURE; not fetched.
- Line 279: GARM framework text and post-GARM industry replacements (e.g., Meta/YouTube/TikTok controls, any successor standard): not verified this session.
- Line 290: Campaign/ad set/ad tree, objectives, Boost post (UNSURE, memory).
- Line 290: Campaign/ad group/ad, Smart campaigns (UNSURE, memory).
- Line 291: Instagram/Facebook Boost post (UNSURE, memory).
- Line 291: Smart/Performance Max as simple paths (UNSURE, memory).
- Line 292: CGST Act invoicing and credit-note rules (s.34, s.13(2): UNSURE, counsel);
- Line 293: n/a (Meta invoices via local entity or foreign entity: UNSURE).
- Line 293: CGST Act ss.13, 31, 34 and IGST Act (UNSURE, counsel);
- Line 296: Business verification (UNSURE).
- Line 296: Property test: unverified advertiser cannot reach `active` ad state;
- Line 296: State machine allows `active` when verification is `pending`; payer name taken from user input not verified record.
- Line 296: DPDP Act for storing KYC data (UNSURE, Part 8). \|
- Line 297: Automated then human review, appeals (UNSURE;
- Line 297: Policy review, appeals (UNSURE).
- Line 297: Approved ad edited without re-review; refuse-list check applied to headline only, not image text or landing URL.
- Line 298: Financial services verification, election ads (PUBLISHED partly; financial page not read).
- Line 301: Detection at scale (UNSURE; no primary page read).
- Line 301: Replay of simulated bot traffic with known labels (precision/recall); ledger reconciliation of credits; forced race on late-credit double posting.
- Line 304: Platform controls post-GARM (UNSURE; not fetched).
- Line 304: YouTube suitability settings (UNSURE; not fetched).
- Line 324: Seen in search results, not read: Google Financial Services Verification https://support.google.com/adspolicy/answer/13872758 ;
- Line 324: DSA Art 39 mirror https://www.springlex.eu/en/packages/dsa/dsa-regulation/article-39/ ;

#### Part 7: Engineering and testing (24 extracted items)

- Line 10: I could not fetch: Meta's Ads Help page on daily-budget overspend (robots.txt blocked), Google Ads help 6167109 (client error), the "Hidden Technical Debt" paper, Google Vizier.
- Line 42: `ON CONFLICT DO NOTHING` returns "already seen".
- Line 76: Note a conflict inside Echo's files: D07-14 specifies a "60 ms timeout" for the OpenRTB exchange call, longer than the whole 40 ms ad-decision budget.
- Line 86: I did not retrieve managed-PG prices above 8 GiB; linear ×10 of the 100k stack is a GUESS
- Line 107: I did not read either (UNSURE what they say about ads).
- Line 135: Could not read: Meta "Holistic Configuration Management" (listed only), the 2026 arXiv health-check paper, Meta "f3 lightning" and "template driven ML ecosystem" posts (titles seen in search only; unread).
- Line 136: Google Vizier/Hidden Technical Debt not fetched (no URL verified).
- Line 170: An ineligible ad never wins (paused, review not passed, budget exhausted, capped, wrong consent tier, outside schedule, blocked)
- Line 217: No ad about or from a blocked/muted person or advertiser-person
- Line 259: Conflicting thresholds inside Echo's files that tests must resolve by a single config: ECE "under 0.015" (ME §7.3, D07-07) vs "at most 2%" (ADR 0024, D07-39); aggregate floors k ≥ 100 (ME §9; look-alikes D07-12), ≥ 25 (Radar), ≥ 50 (ADR 0024 §7, MODEL_CATALOGUE F13);
- Line 266: Use the weakest mechanism that makes the invariant true: (1) single-statement conditional `UPDATE`/`INSERT … ON CONFLICT DO UPDATE … WHERE` for budget and per-day frequency counters (Read Committed re-evaluates the WHERE on the latest row version);
- Line 275: Meta's Ads Help daily-budget page could not be fetched (robots blocked): any "up to 25% over daily budget" claim is UNSURE and must not be used without a source.
- Line 280: 4.1 Pattern per race (SQL are sketches to be validated by Echo's forced-race tests; they use only features documented above plus standard `INSERT … ON CONFLICT`, which I did not re-fetch)**
- Line 287: `INSERT INTO ads.frequency_counters(person_id,ad_id,day_ist,n) VALUES($1,$2,$3,1) ON CONFLICT (person_id,ad_id,day_ist) DO UPDATE SET n = ads.frequency_counters.n + 1 WHERE ads.frequency_counters.n < $cap RETURNING n;` no row ⇒ capped
- Line 293: `INSERT … SELECT … ON CONFLICT (campaign_id, day_ist, shard) DO NOTHING` for the new day, driven by `app.clock()`
- Line 307: "No public number" for Meta's overspend allowance: could not fetch the Meta help page.
- Line 308: `INSERT … ON CONFLICT DO UPDATE … WHERE` behaviour under concurrency and `hashtextextended` are standard PostgreSQL features I did not re-fetch in this run: verify against the 17 docs when the builder writes the migration.
- Line 359: D12-09 backups EXTERNAL_BLOCKED;
- Line 415: Whether Postgres 17 contains the upstream fix is UNSURE (page names no version).
- Line 425: The NOTIFY fix status in PG 17 is UNSURE (Recall.ai page names no version).
- Line 427: Meta/Google chaos practice (Google DiRT) detail not fetched in this run beyond the Echo file listing.
- Line 511: blocked advertiser-person served
- Line 635: DiRT (named in Echo file; not fetched)
- Line 662: Meta column is thin because Meta publishes ML-robustness and canary themes but not ads-billing or pacing-lock designs; the Meta daily-budget overspend percentage is UNSURE (page blocked).

#### Part 8: Law per market (175 extracted items)

- Line 7: A claim tagged `(recall)` comes from my background knowledge and was NOT re-fetched.
- Line 7: The report writer should treat `(recall)` as UNSURE until re-verified.
- Line 7: Where a fetch failed, I say "title only".
- Line 14: The statute PDF (title only) is https://www.indiacode.nic.in/bitstream/123456789/22148/1/a2025-32.pdf
- Line 28: S18: NPR, "Jury finds Meta and Google negligent in social media harms trial", 2026-03-25 (title only, fetch blocked). https://www.npr.org/2026/03/25/nx-s1-5746125/meta-youtube-social-media-trial-verdict
- Line 29: Google and Meta fined 100 billion KRW", 2022-09-14 (title only). https://www.asiae.co.kr/en/article/2022091414204845272
- Line 32: S22: ASCI/DoCA and others not fetched.
- Line 32: The CCPA dark-pattern Guidelines 2023 and the Consumer Protection Act 2019 are `(recall)`.
- Line 62: DPDP s.9 treats anyone under 18 as a child: verifiable parental consent, and no tracking, behavioural monitoring or targeted advertising aimed at children (PUBLISHED, DPDP Act 2023 s.9, section text `(recall)`;
- Line 63: DPDP s.6 consent must be free, specific, informed, unconditional, unambiguous, with clear affirmative action (PUBLISHED, Act text `(recall)`;
- Line 63: Echo's prompt quotes it). s.7 "legitimate uses" is a closed list with no advertising or "legitimate interest" ground (PUBLISHED `(recall)`).
- Line 63: Counsel question: does serving contextual ads using IP-derived coarse area need a s.6 consent, or can it sit under the "voluntary provision" use s.7(a)? UNSURE.
- Line 63: DPDP has no special "sensitive" category (INFERRED, `(recall)`), but Echo's own never-list is stricter.
- Line 66: CCPA "Guidelines for Prevention and Regulation of Dark Patterns, 2023", notified 30 Nov 2023 under the CPA 2019 s.18, Annexure 1 lists 13 patterns: false urgency, basket sneaking, confirm shaming, forced action, subscription trap, interface interference, bait and switch, drip pricing, disguised advertisement, nagging, trick question, SaaS billing, rogue malware (PUBLISHED `(recall)`; matches Echo's list).
- Line 67: Consumer Protection Act 2019: misleading ads, CCPA can fine up to Rs 10 lakh, and Rs 50 lakh for repeats; ban endorsers up to 1 and 3 years (PUBLISHED `(recall)`, s.21).
- Line 67: One source says "Rs 10 lakh for individuals and Rs 50 lakh for entities" (S5), which conflicts with my recall.
- Line 67: CCPA "Guidelines for Prevention of Misleading Advertisements and Endorsements, 2022" (PUBLISHED `(recall)`).
- Line 68: Act and Rules 2026 in force 1 May 2026; offshore operators reachable; payments blocked (REPORTED via S4; statute PDF title only, indiacode).
- Line 68: Tobacco: COTPA 2003 bans direct ads (recall).
- Line 68: Drugs and Magic Remedies (Objectionable Advertisements) Act 1954 health claims (recall).
- Line 68: Surrogate alcohol: ASCI code and state excise law; no central ban statute (recall).
- Line 68: Crypto/VDA: ASCI disclaimer rules since 2022 (recall).
- Line 68: Finance: SEBI limits on finfluencers, RBI digital-lending ad rules (recall, UNSURE on exact circulars).
- Line 68: Meta and Google keep ad libraries (recall).
- Line 69: DPDP s.16: transfers allowed except to countries the Centre restricts (negative list) (PUBLISHED `(recall)`).
- Line 69: RBI payment data localisation for payment systems (recall) matters for E2 checkout.
- Line 70: S2 gives the 18-month date as 13 May 2027, a one-day difference, so UNSURE.
- Line 70: I could not confirm whether it was adopted.
- Line 70: Rs 10,000 for a person's own duties (PUBLISHED, Act Schedule `(recall)`; re-check).
- Line 70: CCI v Google: Android and Play billing orders, and an ad-tech probe (recall, UNSURE on amounts and current status).
- Line 70: No India privacy fine on Snap or TikTok found (TikTok has been blocked since 2020 (recall)). \|
- Line 71: (i) IT Rules amendments on AI-generated content labels (UNSURE, status unknown). \|
- Line 95: GDPR Art 8 digital-consent age is 13 to 16 by state (PUBLISHED `(recall)`), irrelevant for 18+ but relevant to age-gate scope. \|
- Line 96: GDPR needs a lawful basis for profiling (PUBLISHED `(recall)`).
- Line 96: CJEU Meta v Bundeskartellamt (C-252/21, Jul 2023) held "legitimate interest" and "contract" do not carry personalised ads in that case (REPORTED `(recall)`).
- Line 96: EDPB Opinion 08/2024 (Apr 2024): "consent or pay" at large platforms usually fails valid-consent tests (REPORTED `(recall)`).
- Line 96: BEUC says the 2026 model is "still unlawful" (REPORTED, BEUC press release, 2026, title only).
- Line 97: Precise device location is personal data; ePrivacy Art 9 covers location data other than traffic data (recall).
- Line 97: DSA Art 26(3) bars profiling ads using special-category data (PUBLISHED `(recall)`;
- Line 98: EDPB consent guidance `(recall)`). \|
- Line 99: DSA Art 25 bans deceptive interface design on online platforms (PUBLISHED `(recall)`). **Commission preliminary findings, 6 Feb 2026: TikTok's addictive design, naming infinite scroll, autoplay, push notifications and the highly personalised recommender; remedies suggested include disabling infinite scroll over time and screen-time breaks (PUBLISHED, S16).
- Line 100: Art 26(2): a way for creators to declare commercial communications (PUBLISHED `(recall)`).
- Line 100: Political ads: Regulation (EU) 2024/900 applies from Oct 2025 and Meta and Google stopped political ads in the EU (REPORTED `(recall)`). \|
- Line 103: National DPAs plus EDPB; the Commission for DSA/DMA against large platforms; fines up to 4% or EUR 20m (GDPR), 6% (DSA), 10% (DMA) (PUBLISHED `(recall)`).
- Line 103: Cases (all REPORTED `(recall)`, re-verify): Meta EUR 1.2bn transfers (2023);
- Line 104: DSA scope.** Art 19 exempts micro and small enterprises from DSA Section 3 (Arts 19 to 28) (PUBLISHED `(recall)`);
- Line 111: Fine amounts and case details for Meta, TikTok, Google marked `(recall)` were not re-fetched.
- Line 126: Ofcom children's duties from Jul 2025 `(recall)`). \|
- Line 127: ICO "consent or pay" guidance Jan 2025 (recall). \|
- Line 128: PECR reg 14: location data other than traffic data only with consent or anonymised (recall). \|
- Line 129: Direct marketing needs PECR opt-in for electronic mail (recall). \|
- Line 131: CMA/ASA updated influencer guidance, Oct 2026 (REPORTED, Lewis Silkin title only);
- Line 132: HFSS and gambling restrictions, tobacco and vapes; political ads are legal with imprint rules (recall, UNSURE). \|
- Line 134: ICO fined TikTok GBP 12.7m (Apr 2023, recall).
- Line 141: ICO latest consent-or-pay stance not fetched.
- Line 154: Alabama and Nebraska are 19 (recall, UNSURE).
- Line 154: COPPA covers under 13 (recall).
- Line 155: State comprehensive laws are opt-out for targeted advertising and sale, opt-in for sensitive data, and require honouring universal opt-out signals in CA, CO (PUBLISHED `(recall)`).
- Line 156: S10 does not mention Maryland). **Washington My Health My Data Act:** consent for health data collection and a separate authorisation to sell; geofence ban around health facilities; private right of action (recall).
- Line 156: California: precise geolocation is "sensitive PI" with a right to limit (recall).
- Line 156: Texas and Virginia: consent for sensitive data incl. precise geolocation (recall).
- Line 156: FTC: X-Mode (2024), InMarket (2024), Kochava suit, Gravy Analytics and Mobilewalla (Dec 2024) on sensitive-location data (REPORTED `(recall)`). \|
- Line 157: CA "financial incentive" notice for data-for-reward; sharing at the person's direction is outside "sale" in most states (INFERRED from definitions, recall).
- Line 157: FTC treats undisclosed data resale as unfair or deceptive (recall). \|
- Line 158: FTC v Amazon Prime settlement 2025 (recall, UNSURE amount);
- Line 158: "click to cancel" rule was vacated in 2025 (recall, UNSURE).
- Line 158: California SB 976 (addictive feeds, minors), New York SAFE for Kids Act (addictive feeds, minors, rules in progress), Virginia law limiting minors' social media use effective 1 Jan 2026 (PUBLISHED that Virginia's law took effect, S15; the one-hour default for under-16s is `(recall)`).
- Line 158: Texas App Store Accountability Act (Jan 2026; court challenge, UNSURE).
- Line 158: These target minors, so for Echo the duty is the age gate. **2026 verdict: a Los Angeles jury found Meta and Google (YouTube) negligent in the first social-media-addiction trial, 25 Mar 2026 (REPORTED, S18, title only;
- Line 158: Snap and TikTok settling before trial is `(recall)`, UNSURE).** Design-defect liability is now a real US theory. \|
- Line 159: FTC Endorsement Guides (rev. 2023) and the Consumer Reviews Rule (2024): clear and conspicuous disclosure (recall). \|
- Line 160: Federal gambling, tobacco and pharma ad rules; state cannabis; political ad rules by state; special ad categories (housing, jobs, credit) drive Meta's targeting limits (recall). \|
- Line 161: DOJ bulk sensitive data rule (effective Apr 2025) restricts transfers to countries of concern, not India (recall, UNSURE). \|
- Line 162: Texas AG (Meta USD 1.4bn biometric 2024, Google USD 1.375bn 2025: recall, UNSURE);
- Line 162: Meta 2019 FTC USD 5bn (recall). \|
- Line 163: ADMT and risk-assessment regulations in California (recall, UNSURE dates).
- Line 165: State one-liners (all `(recall)` except OR): CA = opt-out plus GPC, sensitive PI limit right, CPPA enforcement;
- Line 165: NY = no comprehensive law known (UNSURE), SAFE for Kids;
- Line 186: LGPD lawful bases include consent and legitimate interest (Art 7) (recall).
- Line 187: LGPD sensitive data list (health, religion, political opinion and so on) does not include location or finances (recall). \|
- Line 188: LGPD Art 8 consent must be specific, highlighted, withdrawable (recall).
- Line 190: CDC Art 36 requires ads be identifiable (recall);
- Line 190: CONAR self-regulation incl. influencer guide (recall). \|
- Line 191: Regulated betting (Law 14.790/2023) with ad limits (recall, UNSURE). \|
- Line 192: ANPD international transfer regulation with standard clauses, 2024 (recall). \|
- Line 193: ANPD: LGPD fines up to 2% of Brazilian revenue, capped at BRL 50m per violation (recall). **ECA Digital: fines up to 10% of the group's prior-year Brazilian revenue, suspension or a ban; grace period ended 17 Mar 2026;
- Line 193: ANPD monitoring 37 companies; foreign firms must appoint a Brazilian legal representative (REPORTED via S7).** ANPD v Meta AI training suspension, Jul 2024 (recall). \|
- Line 200: ECA Digital final guidelines (expected Aug 2026) not retrieved;
- Line 213: Adult age UNSURE (18 or 21 under different statutes, recall).
- Line 213: PP Tunas (GR 17/2025) child online protection by age tier (recall, UNSURE). \|
- Line 218: Indonesian Advertising Ethics code (recall, UNSURE). \|
- Line 219: Online gambling is illegal and heavily blocked (recall).
- Line 220: GR 71/2019 lets private operators store offshore (recall).
- Line 221: KPPU fined Google for Play billing, 2025 (recall, UNSURE). \|
- Line 225: Indonesia is a "BLOCKED until agency and transfer tools exist" market for an India-hosted service.
- Line 235: UAE federal PDPL exists (Decree-Law 45/2021) but I could not confirm whether its executive regulations were issued.
- Line 241: Civil adult age reported as 21 (recall, UNSURE).
- Line 241: Federal child digital safety law (recall, UNSURE). \|
- Line 242: PDPL is consent-based with exceptions (recall).
- Line 242: Executive regulations status UNSURE; search returned no confirmation. \|
- Line 245: Federal Media Law (Decree-Law 55/2023) and an advertiser or influencer permit regime (recall, UNSURE). \|
- Line 247: Free zones DIFC and ADGM have own laws; sector rules (health, payments) localise (recall, UNSURE). \|
- Line 248: UAE Data Office; fines depend on the unissued regulations (UNSURE). \|
- Line 255: Almost all UAE facts are `(recall)`.
- Line 273: Media authority licensing for influencers (recall, UNSURE). \|
- Line 280: BLOCKED while the draft localisation rule is pending, because Echo's hosting is Indian.
- Line 283: Fine figures, adult age, and influencer licensing not verified.
- Line 296: PIPA needs guardian consent under 14 (recall). \|
- Line 297: PIPC fined Google and Meta KRW 100bn in total in Sep 2022 over personalised ads without consent (REPORTED, S19 title only; individual amounts are `(recall)`: Google about 69.2bn, Meta about 30.8bn). \|
- Line 298: Location Information Act: location-based service businesses must report or be licensed (recall). \|
- Line 299: Third-party provision needs separate consent under PIPA (recall).
- Line 299: Night-time electronic ads need separate consent (Network Act art 50, recall, UNSURE). \|
- Line 300: E-Commerce Act amendment banning dark patterns, effective Feb 2025 (recall, UNSURE). \|
- Line 301: KFTC endorsement guidelines on influencers (recall, UNSURE). \|
- Line 303: PIPA overseas transfer rules: consent, certification or adequacy; a domestic representative for large foreign firms (recall). \|
- Line 311: Individual 2022 fine amounts, the 2024 Meta sensitive-data fine, and the e-commerce dark-pattern law not verified.
- Line 324: Adult 18 (since 2022, recall).
- Line 325: Telecommunications Business Act external-transmission rule requires notice or opt-out for tracking (recall, UNSURE). \|
- Line 326: Treated as personal information; telecom guidance on location (recall, UNSURE). \|
- Line 329: Stealth marketing is a misleading representation under the Premiums and Representations Act since Oct 2023 (recall). \|
- Line 331: Consent or equivalent measures for overseas transfers (recall). \|
- Line 346: PDPA is consent plus deemed consent plus legitimate interests, with fines up to SGD 1m or 10% of Singapore turnover (recall).
- Line 352: Contract majority 21 (recall, UNSURE);
- Line 352: PDPC treats 13+ minors as able to consent in many cases (recall, UNSURE). \|
- Line 353: Consent, deemed consent, legitimate interests exceptions (PUBLISHED `(recall)`). \|
- Line 354: Personal data under PDPA (recall). \|
- Line 357: ASAS/SCAP codes require disclosing paid endorsements (recall, UNSURE). \|
- Line 359: Comparable-protection requirement; no localisation (recall). \|
- Line 360: PDPC, SGD 1m or 10% (recall).
- Line 360: Online Safety Commission under the Online Safety (Relief and Accountability) Act (recall, UNSURE on dates).
- Line 360: App-store age assurance code (recall, UNSURE). \|
- Line 367: All Singapore facts are `(recall)`; no current source.
- Line 380: Fine up to AUD 49.5m (recall, UNSURE). \|
- Line 381: Privacy Act APPs: collection notice and consent for sensitive information; no general opt-in for ads (recall).
- Line 381: Reforms after 2024: statutory privacy tort (2025), children's online privacy code due by Dec 2026, automated decision transparency from Dec 2026 (recall, UNSURE dates). \|
- Line 382: ACCC v Google location settings, penalty about AUD 60m (2022) (REPORTED `(recall)`). \|
- Line 384: Unfair trading practices prohibition proposed; not confirmed (UNSURE). \|
- Line 385: ACL misleading conduct (recall). \|
- Line 386: Gambling ad limits; tobacco and vapes; therapeutic goods rules (recall). \|
- Line 387: APP 8 accountability; no localisation (recall). \|
- Line 388: OAIC v Meta (Facebook) settled AUD 50m, Dec 2024 (REPORTED `(recall)`). \|
- Line 395: Covered-platform list, eSafety guidance and fines not fetched (fetch failed).
- Line 414: EU: { status: BLOCKED, min_age: 18, age_assurance: store_signal+declaration, personalised_basis: opt_in,
- Line 416: UK: { status: BLOCKED, min_age: 18, age_assurance: highly_effective_if_ofcom_requires, transfer_tool: IDTA, rep_required: true }
- Line 417: US: { status: BLOCKED, min_age: per_state(18;
- Line 417: AL/NE 19, MS 21 UNSURE), honour_gpc: true, loc_sale: never,
- Line 419: BR: { status: BLOCKED, min_age: 18, age_assurance: reliable_no_self_declaration, rep_required: true, loot_boxes: off }
- Line 420: ID: { status: BLOCKED, min_age: UNSURE(18\|21), transfer: BLOCKED_until_agency, pse_registration: required }
- Line 421: AE: { status: BLOCKED, min_age: UNSURE(21), influencer_permit: required, all_gated: true }
- Line 422: SA: { status: BLOCKED, min_age: UNSURE, localisation: draft_art23_watch, all_gated: true }
- Line 423: KR: { status: BLOCKED, min_age: 19, lbs_filing: required_before_location, separate_marketing_consent: true, domestic_rep: required }
- Line 424: JP: { status: BLOCKED, min_age: 18, under16_gate: true (bill pending), stealth_marketing_check: true }
- Line 425: SG: { status: BLOCKED, min_age: UNSURE(18\|21), pdpa_consent: true }
- Line 426: AU: { status: BLOCKED, min_age: 18, under16_ban_age_assurance: required, children_privacy_code: watch }
- Line 473: CHG-9 (US): never a sale; no geofence near health facilities (WA); honour state sale bans (OR S10, MD recall).
- Line 488: Meta and Google cells are `(recall)` unless a source key is given;
- Line 492: Personalised ads off for under 18 and for sensitive categories (recall, UNSURE)
- Line 494: Location sharing off by default; precise vs approximate (recall)
- Line 495: Instant forms: privacy policy link, custom disclaimer, prefill (recall)
- Line 495: Lead form assets with privacy link (recall)
- Line 495: MONETIZATION_ENGINE §2.1: "Advertisers never receive a person's id, handle, contact" (conflict named in prompt)
- Line 496: No Big Three panel at Meta (Meta Pay-Study app, 2019, recall, UNSURE)
- Line 496: Google Opinion Rewards survey rewards (recall)
- Line 496: CA incentive notice (recall) \|
- Line 497: Custom Audiences, hashing, advertiser attests consent (recall)
- Line 499: Branded content tool (recall)
- Line 499: YouTube paid promotion label (recall)
- Line 500: Share extensions (recall)
- Line 501: EU anti-steering rules (recall)
- Line 501: Korea billing law (recall) \|
- Line 502: Age checks via Yoti and teen accounts (recall)
- Line 503: Prohibited and restricted ads lists (recall)
- Line 504: Data transfer decisions (EU fines recall)
- Line 507: D09-18 counsel review blocked
- Line 519: Many `(recall)` claims need re-verification: DPDP penalty schedule, CPA s.21, CCPA Guidelines text, FTC cases, US state specifics, UAE, Singapore, Australian fine figures.


## 10. Sources list, grouped by part

Format: description as written in the notes | URL | date string found next to the source in the notes. The date is a publication date where the note gave one and otherwise a retrieval or fetch date; the notes do not always separate the two, so check before citing. Where a note gave only a bare URL, the description reads "no title in the notes". Part 7 also linked Echo's own uploaded files (MONETIZATION_ENGINE.md, DOMAIN_MASTERY_MATRIX.md, ADRs 0003, 0017, 0023, 0024, MODEL_CATALOGUE.md); those are the user's files and are not listed. No URL below was created by this report; each appeared in a note.

### Part 1: Serving brain (21 URLs)

| Description in the notes | URL | Date string |
|---|---|---|
| PUBLISHED, Meta, "Meta Andromeda: Supercharging Advantage+ automation with the next-gen personalized ads retrieval engine", engineering.fb.com, 2024-12-02 | https://engineering.fb.com/2024/12/02/production-engineering/meta-andromeda-advantage-automation-next-gen-personalized-ads-retrieval-engine/ | 2024-12-02 |
| PUBLISHED, He et al., "Practical Lessons from Predicting Clicks on Ads at Facebook", ADKDD 2014 | https://quinonero.net/Publications/predicting-clicks-facebook.pdf | not stated |
| PUBLISHED, Google Ads Help, "About Ad Rank", ad rank page answer 1722122, retrieved 2026-12-02 | https://support.google.com/google-ads/answer/1722122 | 2026-12-02 |
| PUBLISHED, Google Research, "Announcing ScaNN: Efficient Vector Similarity Search", 2020-07-28 | https://research.google/blog/announcing-scann-efficient-vector-similarity-search/ | 2020-07-28 |
| PUBLISHED, pgvector README, github.com/pgvector/pgvector, v0.8.7, fetched copy dated 2026-10-27 | https://github.com/pgvector/pgvector | 2026-10-27 |
| PUBLISHED, Google Research page | https://research.google/pubs/ad-click-prediction-a-view-from-the-trenches/ | not stated |
| PUBLISHED metadata | https://bibtex.github.io/KDD-2014-Chapelle.html | not stated |
| PUBLISHED | https://arxiv.org/abs/2403.02545 | not stated |
| PUBLISHED, ai.meta.com, 2023-05-11 | https://ai.meta.com/blog/ai-ads-performance-efficiency-meta-lattice/ | 2023-05-11 |
| PUBLISHED | https://arxiv.org/abs/2512.09200 | not stated |
| PUBLISHED | https://engineering.fb.com/2025/11/10/ml-applications/metas-generative-ads-model-gem-the-central-brain-accelerating-ads-recommendation-ai-innovation/ | not stated |
| PUBLISHED, Meta for Developers, Bidding overview | https://developers.facebook.com/documentation/ads-commerce/marketing-api/bidding/overview | not stated |
| PUBLISHED, Google Ads Help, answer 6268637, retrieved 2026-12-05 | https://support.google.com/google-ads/answer/6268637 | 2026-12-05 |
| PUBLISHED, Varian and Harris (Google), "The VCG Auction in Theory and Practice", AEA 2014 (conference copy) | https://aeaweb.org/conference/2014/retrieve.php?pdfid=494 | 3 May 2013 |
| PUBLISHED, Google, "Simplifying programmatic: first price auctions for Google Ad Manager", 2019-03-06 | https://blog.google/products/admanager/simplifying-programmatic-first-price-auctions-google-ad-manager/ | 2019-03-06 |
| PUBLISHED, Meta for Developers, Bid Strategy | https://developers.facebook.com/documentation/ads-commerce/marketing-api/bidding/overview/bid-strategy.md | not stated |
| PUBLISHED, Google Ads Help, "Why daily costs might exceed your average daily budget", answer 2375423 | https://support.google.com/google-ads/answer/2375423?hl=en | not stated |
| PUBLISHED, Google Ads Help "Changes to Google Ads budget pacing for Ad Scheduling", answer 16913225, retrieved 2026-12-06 | https://support.google.com/google-ads/answer/16913225 | 2026-12-06 |
| PUBLISHED, Meta for Developers, Pacing and Scheduling | https://developers.facebook.com/documentation/ads-commerce/marketing-api/bidding/overview/pacing-and-scheduling | not stated |
| PUBLISHED | https://arxiv.org/pdf/1506.05851 | not stated |
| PUBLISHED, Google Research | https://research.google/pubs/google-vizier-a-service-for-black-box-optimization/ | not stated |

### Part 2: Ad products, formats and surfaces (50 URLs)

| Description in the notes | URL | Date string |
|---|---|---|
| META Q3 2025 earnings call transcript | https://s21.q4cdn.com/399680738/files/doc_financials/2025/q3/META-Q3-2025-Earnings-Call-Transcript.pdf | 2026-12-05 |
| Social Media Today, "Instagram expands Reels post-view ads to all advertisers" | https://www.socialmediatoday.com/news/instagram-expands-reels-post-view-ads-to-all-advertisers/822317/ | 2026-12-06 |
| Meta, Reels ads (developers.facebook.com) | https://developers.facebook.com/documentation/ads-commerce/marketing-api/creative/reels-ads | not stated |
| YouTube Help, Shorts monetization policies | https://support.google.com/youtube/answer/12504220?hl=en | 2026-12-06 |
| Unofficial Google Data Science, "Experiment design and modeling for long-term studies in ads" | https://www.unofficialgoogledatascience.com/2015/10/experiment-design-and-modeling-for-long.html | 2026-12-05 |
| Google Research, "Focus on the Long-Term: It's better for Users and Business" | https://research.google/pubs/pub43887/ | 2026-12-05 |
| Sagtani, Jhawar, Mehrotra, Jeunen, "Ad-load Balancing via Off-policy Learning" | https://arxiv.org/abs/2309.11518 | 2026-10-07 |
| Google Ads Help, Understanding viewability and Active View | https://support.google.com/google-ads/answer/7029393 | 2026-11-11 |
| MRC Viewable Ad Impression Measurement Guideline (PDF) | https://www.iab.com/wp-content/uploads/2015/06/MRC-Viewable-Ad-Impression-Measurement-Guideline.pdf | not stated |
| Meta developers, Advantage+ catalog ads | https://developers.facebook.com/documentation/ads-commerce/marketing-api/advantage-catalog-ads | not stated |
| Snap Q4 2025 Investor Letter | https://s25.q4cdn.com/442043304/files/doc_financials/2025/q4/Snap-Inc-Q4-2025-Investor-Letter.pdf | 2026-12-05 |
| Digiday, "AR is the next internet: Snapchat gets $1 mil. a day for branded lenses" | https://digiday.com/marketing/ar-next-internet-snapchat-gets-1-mil-day-branded-lenses/ | 2017-12-08 |
| Snap newsroom, Sponsored AI Lenses | https://newsroom.snap.com/sponsored-ai-lenses | not stated |
| Google Ads Help, Target ads to geographic locations | https://support.google.com/google-ads/answer/1722043?hl=en | 2026-12-05 |
| Meta developers, Advantage+ Catalog Ads FAQ | https://developers.facebook.com/documentation/ads-commerce/marketing-api/advantage-catalog-ads/faq | 2026-10-27 |
| Google Ads Help, Requirements for Shopping ads | https://support.google.com/google-ads/answer/6275312/ | 2026-11-09 |
| Merchant Center Help | https://support.google.com/merchants/answer/13889434?hl=en | not stated |
| Google Ads Help, Build a Performance Max asset group using generative AI | https://support.google.com/google-ads/answer/14150602?hl=en | 2026-11-29 |
| Spotify Ads, Wrapped for Advertisers 2025 | https://ads.spotify.com/wrapped-for-advertisers/2025-wrapped | 2026-12-06 |
| Spotify newsroom, 2025-12-03 | https://newsroom.spotify.com/2025-12-03/wrapped-for-artists-songwriters-creators-authors-advertisers/ | 2025-12-03 |
| Jon Loomer, A Guide to Instant Forms | https://www.jonloomer.com/instant-forms/ | not stated |
| Meta developers, Lead Ads guide | https://developers.facebook.com/docs/marketing-api/guides/lead-ads/ | not stated |
| LeadEnforce, "About lead ads terms and security" | https://leadenforce.com/blog/about-lead-ads-terms-and-security-what-advertisers-must-know | 2026-12-05 |
| Meta Platform Terms | https://developers.facebook.com/terms/dfc_platform_terms/ | 2026-10-26 |
| Google Ads Help, About lead form assets | https://support.google.com/google-ads/answer/9423234?hl=en | 2026-12-05 |
| Google Ads Policy Help, Lead form requirements | https://support.google.com/adspolicy/answer/9472930?hl=en | 2026-12-05 |
| Khaitan & Co ERGO, DPDP Rules 2025 (15 Nov 2025) | https://www.khaitanco.com/sites/default/files/2025-11/ERGO%20-%20Digital%20Personal%20%20Data%20Protection%20Rules%20-%2015%20November%202025.pdf | 15 Nov 2025 |
| Local inventory ads FAQs | https://support.google.com/google-ads/answer/7232982?hl=en | not stated |
| About Local Ads | https://support.google.com/google-ads/answer/3246303?hl=en-AU | not stated |
| Meta developers, store traffic | https://developers.facebook.com/docs/marketing-api/guides/advantage-catalog-ads/store-traffic/ | not stated |
| ASCI, Guidelines for Influencer Advertising (Apr 2025 PDF) | https://www.ascionline.in/social/wp-content/uploads/2025/04/ASCI-Influencer-Guidelines.pdf | 2026-12-05 |
| Business Standard | https://www.business-standard.com/india-news/influencers-get-leeway-as-ad-body-softens-generic-promotion-rules-125042801046_1.html | 2025-04-28 |
| Newslaundry, 2025-04-28 | https://www.newslaundry.com/amp/story/2025%2F04%2F28%2Fasci-tweaks-guidelines-for-health-business-influencers-for-public-service-generic-messages | 2025-04-28 |
| Instagram for Creators, Branded content | https://creators.instagram.com/earn-money/branded-content | 2026-12-05 |
| Post-level permissioning | https://developers.facebook.com/documentation/ads-commerce/marketing-api/ad-creative/partnership-ads/post-level-permissioning | not stated |
| Account-level | https://developers.facebook.com/documentation/ads-commerce/marketing-api/ad-creative/partnership-ads/account-level-permissioning | not stated |
| Instagram for Creators blog, 2023-11-06 | https://creators.instagram.com/blog/giving-more-creators-around-the-world-ways-to-earn-money | 2023-11-06 |
| YouTube Help, Overview of the expanded YPP | https://support.google.com/youtube/answer/13429240?hl=en | 2026-12-06 |
| Snap Developers, Creative Kit | https://developers.snap.com/creative-kit | 2026-12-05 |
| Creative Kit overview | https://developers.snap.com/snap-kit/creative-kit/overview | not stated |
| app review and submission | https://developers.snap.com/snap-kit/app-review/submission-and-review | not stated |
| Creative Kit GitHub | https://github.com/Snapchat/creative-kit | not stated |
| Android Developers, Send data to other apps | https://developer.android.com/training/sharing/send | 2026-12-05 |
| Expo Sharing | https://docs.expo.dev/versions/latest/sdk/sharing.md | not stated |
| ...ds send people directly into a WhatsApp conversation with the business; image, video, carousel, slideshow; ad set `destination_type` WHATSAPP; the creative link is ` | https://api.whatsapp.com/send | not stated |
| Meta developers, Ads that Click to WhatsApp | https://developers.facebook.com/documentation/ads-commerce/marketing-api/ad-creative/messaging-ads/click-to-whatsapp | not stated |
| WhatsApp Business | https://whatsappbusiness.com/hi/products/create-ads-that-click-to-whatsapp/ | not stated |
| TechCrunch, 2023-10-04 | https://techcrunch.com/2023/10/04/meta-debuts-generative-ai-features-for-advertisers | 2023-10-04 |
| TechCrunch, 2024-05-07 | https://techcrunch.com/2024/05/07/metas-ai-tools-for-advertisers-can-now-create-full-new-images-not-just-new-backgrounds | 2024-05-07 |
| Google blog, Gemini models are coming to Performance Max | https://blog.google/products/ads-commerce/gemini-models-are-coming-to-performance-max/ | not stated |

### Part 3: Audiences, consent and data (43 URLs)

| Description in the notes | URL | Date string |
|---|---|---|
| ...a) is the voluntary-provision ground: "for the specified purpose for which the Data Principal has voluntarily provided her personal data". [MeitY, DPDP Act 2023 PDF, | https://www.meity.gov.in/static/uploads/2024/06/2bf1f0e9f04e6fb4f8fef35e82c42aa5.pdf | not stated |
| ...rtiser-curated audiences; the policy also says data segments can't target an "overly narrow or specific audience". [Restricted targeting in Personalized advertising, | https://support.google.com/adspolicy/answer/143465 | not stated |
| ...l information about the user or ad dominate other types of features". [Practical Lessons from Predicting Clicks on Ads at Facebook, ai.meta.com/research, 2014-08-24, | https://ai.meta.com/research/publications/practical-lessons-from-predicting-clicks-on-ads-at-facebook/ | 2014-08-24 |
| ...2 (para 77) of inferred religious beliefs from visits to places of worship or from food purchases. [EDPB Guidelines 3/2025 interplay DSA-GDPR v2, adopted 2026-09-17, | https://www.edpb.europa.eu/system/files/2026-09/edpb_guidelines_202503_interplay-dsa-gdpr_v2_en.pdf | 2026-09-17 |
| ...ffline properties for targeted advertising or advertising measurement purposes"; first-party use inside your own app needs no ATT. [Apple, User privacy and data use, | https://developer.apple.com/app-store/user-privacy-and-data-use/ | 2026-12-05 |
| [REPORTED] Notified 14 Nov 2025 per a PIB-hosted summary ( | https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf | 14 Nov 2025 |
| with an eighteen-month phased compliance period; another summary says published 13 Nov 2025 as G.S.R. 846(E) (Corpseed | https://www.corpseed.com/law-update/dpdp-consent-manager-rules-take-effect-13-november-2026 | 13 Nov 2025 |
| ...ing: Rules 1, 2, 17-21 immediate; Rule 4 (Consent Managers) one year after publication; Rules 3, 5-16, 22, 23 at 18 months. [Baker Botts, India notifies final rules, | https://ourtake.bakerbotts.com/post/102lund/india-notifies-final-rules-for-digital-data-protection-act | 13 Nov 2026 |
| ...) "It shall be as easy to withdraw as to give consent"; 7(4) conditionality weighs heavily against free consent when the service depends on unnecessary processing. [ | https://gdpr-info.eu/art-7-gdpr/ | 2026-12-05 |
| ...rsonal data cannot be treated as a tradeable commodity; para 117 consent-or-pay not prohibited in principle; para 125 the alternative must not be of lower quality. [ | https://www.edpb.europa.eu/system/files/2024-04/edpb_opinion_202408_consentorpay_en.pdf | not stated |
| ... (para 102); legitimate interest for personalised ads is generally overridden (para 117). Paragraph numbers are from a law-firm summary not the judgment. [DLA Piper, | https://dlapiper.com/insights/publications/2023/07/cjeus-landmark-decision-in-meta-vs-bundeskartellamt | not stated |
| ...s no fine amount); Meta undertook to offer "less personalised ads" and to present new options to EU users in January 2026. [European Commission DMA site, 2025-12-08, | https://digital-markets-act.ec.europa.eu/meta-commits-give-eu-users-choice-personalised-ads-under-digital-markets-act-2025-12-08_en | 2025-12-08 |
| ... revisiting harder, "less personalised" brings ad breaks (a degradation), and "free of charge" framing is misleading. Reports no consent percentages. [BEUC analysis, | https://storage02.forbrukerradet.no/media/2026/03/beuc-x-2026-021-analysis-of-meta-2026-changes-to-its-consent-for-ads-mechanism-against-eu-law.pdf | not stated |
| ... must not be used for ads personalization and ads measurement"; ads using personal and sensitive data must comply with the Ads policy. [Google Play User Data policy, | https://support.google.com/googleplay/android-developer/answer/10144311 | not stated |
| ... 14%, gaming sports 50%. Methodology beyond "users shown the prompt" not given. India not listed; no public number found. [Adjust, ATT opt-in rates 2025, 2025-07-15, | https://www.adjust.com/blog/att-opt-in-rates-2025 | 2025-07-15 |
| [UNSURE] AppsFlyer press/trade headlines in April 2025 say "50% of app users now consent to tracking" (Advanced Television 2025-04-24, | https://www.advanced-television.com/2025/04/24/data-50-of-app-users-now-consent-to-tracking/ | 2025-04-24 |
| ...PI, some ad sets can't be duplicated) and 17 Mar 2022 (options removed, edits blocked). [Meta for Developers, Updating Meta's detailed targeting options, 2021-12-08, | https://developers.facebook.com/blog/post/2021/12/08/updating-metas-detailed-targeting-options/ | 19 Jan 2022 |
| ...exclusion use only); IP and timestamp matching not supported in EEA, UK, Switzerland; "Only use Google's approved API or interface"; no data on customers under 13. [ | https://support.google.com/adspolicy/answer/6299717 | not stated |
| no title in the notes (bare URL list) | https://ftc.gov/news-events/news/press-releases/2024/01/ftc-order-prohibits-data-broker-x-mode-social-outlogic-selling-sensitive-location-data | 2024-01-09 |
| ...dience Terms must be accepted. Unused Customer File audiences flagged for deletion after two years; EXTERN_ID has a 90-day retention period. [Meta, Custom Audiences, | https://developers.facebook.com/docs/marketing-api/audiences/guides/custom-audiences | not stated |
| ... conversions"; the country flag needs at least 100 seed members from that country; recommended "200 or more members who converted". [Meta, Lookalike Audiences guide, | https://developers.facebook.com/docs/marketing-api/audiences/guides/lookalike-audiences | not stated |
| ...r from 25 Aug 2022; remaining ad sets paused from 12 Oct 2022; API change 13 Sep 2022; tied to the 21 Jun 2022 settlement with HUD. [Meta for Developers, 2022-08-15, | https://developers.facebook.com/blog/post/2022/08/15/updating-special-ad-audiences-for-housing-employment-and-credit-advertisers/ | 25 Aug 2022 |
| ...ize; no minimum match rate stated; lists older than 540 days or with too few uploads/updates in 540 days are ineligible. [Google Ads Help, Fix Customer Match issues, | https://support.google.com/google-ads/answer/7474166 | 2026-12-01 |
| ...`user_id` '0'; static checks block exporting user identifiers; disaggregating to defeat the threshold is a policy violation. [Google, Privacy checks in Ads Data Hub, | https://developers.google.com/ads-data-hub/guides/privacy-checks | 2026-12-06 |
| ... work together while limiting the information that either party can learn"; Private Lift Measurement uses it. [Meta, privacy-enhancing technologies and ads, 2021-08, | https://about.fb.com/news/2021/08/privacy-enhancing-technologies-and-ads/ | not stated |
| Google's Private Join and Compute (2019): [UNSURE] the search result | https://security.googleblog.com/2019/06/helping-organizations-do-more-without-collecting-more-data.html | not stated |
| ... to inform users that the location data will also be combined with other data" for targeted advertising; alleged five-year retention unnecessary. [FTC press release, | https://ftc.gov/news-events/news/press-releases/2024/01/ftc-order-will-ban-inmarket-selling-precise-consumer-location-data | not stated |
| ...ng or when consent records can't be verified. Finalized April 2024 per FTC title "FTC Finalizes Order with X-Mode and Successor Outlogic" (search result, not fetched | https://ftc.gov/news-events/news/press-releases/2024/04/ftc-finalizes-order-x-mode-successor-outlogic-prohibiting-it-sharing-or-selling-sensitive-location | not stated |
| ...ight to learn who bought their precise location and to withdraw easily, and a retention schedule; binding once the Idaho district court approves. [FTC press release, | https://www.ftc.gov/news-events/news/press-releases/2026/05/ftc-ban-kochava-subsidiary-selling-sensitive-location-data-settle-charges-they-sold-location-data | not stated |
| ...i)), and is invalid if goods or services are conditioned on signing (9(3)(e)); Sec. 11(2) private action via the Consumer Protection Act. [WA Legislature, ESHB 1155, | https://lawfilesext.leg.wa.gov/Biennium/2023-24/Htm/Bills/House%20Bills/1155-S.E.htm | not stated |
| ... HB 2008: from 1 Jan 2026 the "sale" of precise geolocation (and one other category) is prohibited; precise = identifies "within a radius of 1,750 feet". [Proskauer, | https://www.proskauer.com/blog/oregon-strengthens-geolocation-data-privacy-and-childrens-personal-data-protections-adding-to-compliance-for-data-brokers-and-others | 1 Jan 2026 |
| ... requested service, and restricts geofences within 1,750 feet of mental or reproductive/sexual health facilities; consent apparently does not save a sale. [ZwillGen, | https://www.zwillgen.com/privacy/maryland-disrupts-state-privacy-law-patchwork/ | not stated |
| [REPORTED] A 2026 EFF piece on enforceable location-data law exists ( | https://www.eff.org/deeplinks/2026/08/privacy-map-part-2-progress-pitfalls-and-fight-enforceable-location-data | not stated |
| ...ry code; db YYYYMMDD; country ISO alpha-2 always included); sending IP and user agent "may help improve event matching". [Meta, CAPI Customer Information Parameters, | https://developers.facebook.com/docs/marketing-api/conversions-api/parameters/customer-information-parameters | not stated |
| ...'t share your data with other advertisers"; if terms are not accepted the tag will not collect user-provided data. [Google, How Google uses enhanced conversion data, | https://support.google.com/adspolicy/answer/9755941 | 2026-12-06 |
| ...ll maintain our current approach to offering users third-party cookie choice". [Google Privacy Sandbox, Update on Plans for Privacy Sandbox Technologies, 2025-10-17, | https://privacysandbox.google.com/blog/update-on-plans-for-privacy-sandbox-technologies | 2025-10-17 |
| ...book relaunched as "Study from Facebook" in June 2019. [MIT Technology Review headline "Facebook is paying teens $20 a month to track their digital lives on phones", | https://technologyreview.com/the-download/612848/facebook-is-paying-teens-20-a-month-to-track-their-digital-lives-on-phones | 2019-01-30 |
| NPR 2019-01-30 | https://www.npr.org/2019/01/30/690172103/facebook-google-draw-scrutiny-over-apps-that-collected-data-from-teens | 2019-01-30 |
| TechCrunch 2019-01-30 "Apple bans Facebook VPN" | https://techcrunch.com/2019/01/30/apple-bans-facebook-vpn | 2019-01-30 |
| TechCrunch 2019-06-11 "Study from Facebook" | https://techcrunch.com/2019/06/11/study-from-facebook/ | 2019-01-30 |
| ...e used to promote the underlying content and not for personalization". III.12 "Do not generate news media, or commercial product offers." [Spotify, Developer Policy, | https://developer.spotify.com/policy | not stated |
| ...I key"; 8.viii no combining with third-party content; no advertising clause; page dated 22 April 2020; no consumer order-history API described. [Eternal, API policy, | https://www.eternal.com/policies/api-policy | 22 April 2020 |
| ...pps a person uses cannot be collected for analytics or ads (Echo D09-27 cites 5.1.2(iv); I did not fetch the guideline text; UNSURE). Apple's guideline page URL seen | https://developer.apple.com/app-store/review/guidelines/ | not stated |

### Part 4: Measurement and experiments (35 URLs)

| Description in the notes | URL | Date string |
|---|---|---|
| Jon Loomer, Meta Ads Attribution Setting: A Complete Guide | https://www.jonloomer.com/meta-ads-attribution-setting-a-complete-guide/ | not stated |
| Meta for Developers, "ads insights api metric availability updates" | https://developers.facebook.com/blog/post/2025/10/16/ads-insights-api-metric-availability-updates/ | not stated |
| Google Ads Help, About data-driven attribution | https://support.google.com/google-ads/answer/6394265 | not stated |
| Google Ads Help | https://support.google.com/google-ads/answer/13427716 | not stated |
| Apple, Measuring ad performance with AdAttributionKit | https://developer.apple.com/app-store/ad-attribution | not stated |
| Branch, Meta Aggregated Event Measurement | https://help.branch.io/marketer-hub/docs/meta-aggregated-event-measurement | not stated |
| Privacy Sandbox status | https://privacysandbox.google.com/overview/status | not stated |
| privacysandbox.google.com blog | https://privacysandbox.google.com/blog/update-on-plans-for-privacy-sandbox-technologies | not stated |
| Johnson, Lewis, Nubbemeyer, Ghost Ads: Improving the Economics of Measuring Online Ad Effectiveness (J. Marketing Research, 2017) | https://conference.nber.org/conf_papers/f84173.pdf | not stated |
| Kellogg | https://www.kellogg.northwestern.edu/faculty/research/detail/2017/ghost-ads-improving-the-economics-of-measuring-online-ad | not stated |
| Meta Marketing API, Lift Study | https://developers.facebook.com/docs/marketing-api/guides/lift-studies | not stated |
| Google Ads Help, Set up Conversion Lift based on users | https://support.google.com/google-ads/answer/12005564 | not stated |
| Google Ads Help, About Bayesian methodology in Conversion Lift | https://support.google.com/google-ads/answer/16627074 | not stated |
| Measuring Ad Effectiveness Using Geo Experiments | https://research.google/pubs/measuring-ad-effectiveness-using-geo-experiments/ | not stated |
| Estimating Ad Effectiveness using Geo Experiments in a Time-Based Regression Framework | https://research.google/pubs/estimating-ad-effectiveness-using-geo-experiments-in-a-time-based-regression-framework/ | not stated |
| GeoLift Walkthrough | https://rdrr.io/github/facebookincubator/GeoLift/f/vignettes/GeoLift_Walkthrough.md | not stated |
| PPC Land | https://ppc.land/meta-says-ad-sets-under-50-weekly-conversions-cost-28-more-per-purchase/ | not stated |
| Packaging Up Media Mix Modeling: An Introduction to Robyn's Open-Source Approach | https://arxiv.org/pdf/2403.14674v2 | not stated |
| Google, Meridian about the project | https://developers.google.com/meridian/docs/basics/about-the-project | not stated |
| Google blog, Meridian | https://blog.google/products/ads-commerce/meridian/ | not stated |
| Deng, Xu, Kohavi, Walker, Improving the Sensitivity of Online Controlled Experiments by Utilizing Pre-Experiment Data | https://exp-platform.com/cuped/ | not stated |
| Johari, Pekelis, Walsh, Always Valid Inference: Bringing Sequential Analysis to A/B Testing | https://arxiv.org/pdf/1512.04922 | not stated |
| Using Ego-Clusters to Measure Network Effects at LinkedIn | https://arxiv.org/pdf/1903.08755 | not stated |
| Focus on the Long-Term: It's better for Users and Business | https://research.google/pubs/pub43887/ | not stated |
| Experiment design and modeling for long-term studies in ads | https://www.unofficialgoogledatascience.com/2015/10/experiment-design-and-modeling-for-long.html | not stated |
| Meta Off-Policy Estimation (meta-analysis of OPE estimators) | https://arxiv.org/html/2508.07914v1 | not stated |
| Large-scale Validation of Counterfactual Learning Methods: A Test-Bed | https://arxiv.org/pdf/1612.00367 | not stated |
| Meta Engineering, Instagram notification management with machine learning | https://engineering.fb.com/2022/10/31/ml-applications/instagram-notification-management-machine-learning/ | not stated |
| Ad Click Prediction: a View from the Trenches | https://static.googleusercontent.com/media/research.google.com/en//pubs/archive/41159.pdf | not stated |
| A new ranking framework for better notification quality on Instagram | https://engineering.fb.com/2025/09/02/ml-applications/a-new-ranking-framework-for-better-notification-quality-on-instagram/ | not stated |
| Practical Lessons from Predicting Clicks on Ads at Facebook (mirror) | https://scispace.com/pdf/practical-lessons-from-predicting-clicks-on-ads-at-facebook-3v0cxs9foz.pdf | not stated |
| ai.meta.com | https://ai.meta.com/research/publications/practical-lessons-from-predicting-clicks-on-ads-at-facebook/ | not stated |
| Ads Data Hub, Privacy checks | https://developers.google.com/ads-data-hub/guides/privacy-checks | not stated |
| Improving the search terms report while maintaining user privacy | https://support.google.com/google-ads/answer/11127882 | not stated |
| GA4 About data thresholds | https://support.google.com/analytics/answer/9383630 | not stated |

### Part 5: Commerce, affiliate and paid extras (40 URLs)

| Description in the notes | URL | Date string |
|---|---|---|
| Amazon Associates India, Advertising Fee Schedule | https://affiliate-program.amazon.in/welcome/compensation | 2026-12-06 |
| Associates Program Operating Agreement (India), "Updated: November, 2021" per page | https://affiliate-program.amazon.in/gp/associates/agreement | not stated |
| Flipkart Affiliate FAQs | https://affiliate.flipkart.com/faqs | 2026-12-06 |
| Flipkart Affiliate Terms and Conditions | https://affiliate.Flipkart.Com/terms-and-conditions | not stated |
| Cuelinks Flipkart campaign | https://www.cuelinks.com/campaigns/flipkart | 2026-12-06 |
| Cuelinks BookMyShow | https://www.cuelinks.com/campaigns/bookmyshow-affiliate-program | not stated |
| EarnKaro | https://earnkaro.com/blog/bookmyshow-affiliate-program/ | not stated |
| MediaPost, Instagram Allows Creators To Add Amazon Affiliate Links To Reels, Feeds | https://mediapost.com/publications/article/419481/instagram-allows-creators-to-add-amazon-affiliate.html | not stated |
| Pinterest Create, Getting started with affiliate links | https://create.pinterest.com/en-au/blog/affiliate-marketing-link-basics/ | not stated |
| ASCI Influencer Guidelines PDF | https://www.ascionline.in/social/wp-content/uploads/2025/04/ASCI-Influencer-Guidelines.pdf | not stated |
| Value Added Resource, Meta Phases Out Native Checkout | https://www.valueaddedresource.net/meta-phases-out-native-checkout-facebook-instagram-shops/ | not stated |
| TechCrunch live shopping | https://techcrunch.com/2023/02/14/instagram-is-killing-live-shopping-in-march-will-focus-on-ads-instead | not stated |
| TechCrunch forced checkout | https://techcrunch.com/2023/04/27/instagram-facebook-force-checkout-experience-shops-soon/amp/ | not stated |
| Razorpay blog, UPI Intent vs Collect success rates | https://razorpay.com/blog/upi-intent-vs-collect-success-rates/ | 2026-04-09 |
| US Census Bureau press release, 2021-06-09 | https://www.census.gov/newsroom/press-releases/2021/2020-census-key-parameters.html | 2021-06-09 |
| Aktay et al., Google COVID-19 Community Mobility Reports: Anonymization Process Description, arXiv 2004.04145v2 | https://arxiv.org/pdf/2004.04145v2 | not stated |
| Apple, Differential Privacy Overview | https://www.apple.com/privacy/docs/Differential_Privacy_Overview.pdf | not stated |
| Jon Loomer, Yes, Facebook Audience Insights still exists | https://www.jonloomer.com/yes-facebook-audience-insights-still-exists/ | not stated |
| YouTube Help, YouTube partner earnings overview | https://support.google.com/youtube/answer/72902?hl=en-GB | not stated |
| Meta Newsroom | https://about.fb.com/news/2024/07/launching-meta-verified-subscription-plans-for-businesses-on-instagram-and-facebook-in-india/ | not stated |
| Inc42 | https://inc42.com/buzz/meta-rolls-out-meta-verified-service-in-india-for-inr-699-per-month | not stated |
| Snap Inc., Q3 2025 results | https://investor.snap.com/news/news-details/2025/Snap-Inc--Announces-Third-Quarter-2025-Financial-Results/ | 2025-11-05 |
| Snap Inc. Form 8-K exhibit 99.1 | https://www.sec.gov/Archives/edgar/data/0001564408/000156440826000063/snap-20261104xexx991pressr.htm | 2026-11-04 |
| PPC Land | https://ppc.land/snap-ad-revenue-gains-4-as-subscriptions-supply-74-of-q3-growth/ | not stated |
| TechCrunch, 2026-11-04 | https://techcrunch.com/2026/11/04/snapchat-surpasses-30m-paid-subscribers/ | 2026-11-04 |
| Engadget | https://engadget.com/2307356/snap-has-more-than-30-million-paid-subscribers-across-snapchat-and-other-plans/ | not stated |
| Apple Developer | https://developer.apple.com/app-store/small-business-program/?page=2 | not stated |
| Fenwick, 2025-12-22 | https://www.fenwick.com/insights/publications/ninth-circuit-largely-upholds-ruling-in-epic-v-apple | 2025-12-22 |
| MacRumors, 2026-04-29 | https://www.macrumors.com/2026/04/29/epic-games-wins-reversal-app-store-fee-battle/ | 2026-04-29 |
| TechCrunch, 2026-03-04 | https://techcrunch.com/2026/03/04/google-settles-with-epic-games-drops-its-play-store-commissions-to-20 | 2026-03-04 |
| Google India blog | https://blog.google/intl/en-in/products/platforms/upholding-a-fair-and-equitable-experience-for-indias-thriving-digital-ecosystem/ | not stated |
| Mondaq | https://www.mondaq.com/adjudication-or-legislation-googles-play-store-battle-before-the-cci-and-the-future-of-digital-competition-law-in-india/1852690 | not stated |
| Business Standard, 2026-06-04 | https://www.business-standard.com/amp/technology/tech-news/apple-vs-cci-india-s-probe-app-store-changes-126060400690_1.html | 2026-06-04 |
| ThePrint | https://theprint.in/judiciary/what-is-the-antitrust-case-against-apple-why-has-delhi-hc-allowed-cci-probe-but-paused-final-order/2934606/ | not stated |
| IAB Tech Lab, openrtb2.x 2.6.md | https://github.com/InteractiveAdvertisingBureau/openrtb2.x/blob/develop/2.6.md | not stated |
| Google, Bid transparency with the SupplyChain object | https://support.google.com/admanager/answer/10368261 | not stated |
| PPC Land | https://ppc.land/ad-buyers-face-longer-supply-chains-under-iab-tech-labs-schain-1-1/ | not stated |
| TechCrunch, 2025-12-04 | https://techcrunch.com/2025/12/04/spotify-says-wrapped-2025-is-its-biggest-yet-with-200m-users-in-its-first-day | 2025-12-04 |
| TechCrunch, 2022-10-10 | https://techcrunch.com/2022/10/10/bereal-tops-53m-installs-but-only-9-open-the-app-daily-estimates-claim/ | 2022-10-10 |
| TechCrunch, 2023-09-29 | https://techcrunch.com/2023/09/29/bereal-pushes-back-at-report-that-its-losing-steam-says-it-now-has-25m-daily-users | 2023-09-29 |

### Part 6: Advertiser side and money plumbing (44 URLs)

| Description in the notes | URL | Date string |
|---|---|---|
| ...mounts are in the account currency's "minimum denomination level, such as cents for USD". PUBLISHED, Meta for Developers, "Budgets" (Marketing API bidding overview), | https://developers.facebook.com/documentation/ads-commerce/marketing-api/bidding/overview/budgets | not stated |
| ...: For prepay accounts only, credits for costs that exceed your prepaid balance". PUBLISHED, Google Ads Help, "Understanding credits and adjustments to your account", | https://support.google.com/google-ads/answer/1704323 | 2026-11-28 |
| ...HED, Meta for Developers blog, "Verification and transparency requirements for advertisers targeting users in India with securities and investments ads", 2025-06-26, | https://developers.facebook.com/blog/post/2025/06/26/verification-and-transparency-requirements-for-advertisers-targeting-users-in-india-with-securities-and-investments-ads/ | 2025-06-26 |
| ...r account may be suspended"; accounts may be paused during verification. PUBLISHED, Google Advertising Policies Help, "About verification" (advertiser verification), | https://support.google.com/adspolicy/answer/9703665 | 2026-12-05 |
| no title in the notes (bare URL list) | https://support.google.com/adspolicy/answer/13733850 | 2026-12-04 |
| ...review "up to 5 business days"). I did not read the financial-services pages or the blog; treat as pointers only. PUBLISHED (election part), Google Ads India policy, | https://support.google.com/adspolicy/answer/10055043 | 2026-11-29 |
| ...influencer rules, and Meta's/Google's crypto and financial-services programmes: UNSURE, memory only; not fetched. Google has a financial-services verification page ( | https://support.google.com/adspolicy/answer/13872758 | not stated |
| and a blog "Expanding our efforts to fight fraudulent financial ads in India" | https://blog.google/intl/en-in/company-news/expanding-our-efforts-to-fight-fraudulent-financial-ads-in-india/ | not stated |
| ...ountry (GST certificate for India etc.): only third-party WhatsApp-provider pages found (docs.360dialog.com, support.wati.io); REPORTED at best, not Meta's own page. | https://docs.360dialog.com/docs/resources/meta-business-manager/gst-registration-number | not stated |
| ...s", recurring transactions "using cards / PPI / UPI" (clause 2); acquirers must ensure onboarded merchants comply (clause 10(c)). PUBLISHED (via fetch summary), RBI, | https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=13374 | 2026-04-21 |
| no title in the notes (bare URL list) | https://www.rbi.org.in/scripts/NotificationUser.aspx?Id=12896 | 2026-01-01 |
| ...atform must charge and pay Indian GST itself when the advertiser is unregistered". REPORTED, TaxGarden, "GST on advertising services Google Meta ads RCM India 2026", | https://taxgarden.in/blog/gst-on-advertising-services-google-meta-ads-rcm-india-2026 | 1 October 2023 |
| ...T and invoicing for ad sales" as a counsel question. A GST Council page on advance ruling (M/s Time Education Kolkata) came up in search about advance for services ( | https://www.gstcouncil.gov.in/hi/node/595 | not stated |
| ...ge "has no advertising-specific row" and gives no 393 sub-section numbers. REPORTED, TaxGuru, "TDS Master Sheet - Income Tax Act 2025 Applicable from 01 April 2026", | https://taxguru.in/income-tax/tds-rates-income-tax-act-2025-1-april-2026.html | 01 April 2026 |
| via fetch summary, retrieved 2026-12-06). Official page candidates (not read | https://www.incometaxindia.gov.in/w/section-393-6 | 01 April 2026 |
| no title in the notes (bare URL list) | https://www.incometaxindia.gov.in/w/tds-rates-1 | 2026-12-06 |
| no title in the notes (bare URL list) | https://www.business-standard.com/industry/news/india-equalisation-levy-removed-tax-impact-2025-125040100810_1.html | 2025-04-01 |
| via fetch summary). Finance Act 2025 (No. 7) abolition: Digital Policy Alert record | https://digitalpolicyalert.org/event/28853 | 2025-04-01 |
| ...ests, not to credits); "Google also says it won't confirm whether specific clicks were marked valid or invalid". PUBLISHED, Google Ads Help, "About invalid traffic", | https://support.google.com/google-ads/answer/11182074 | 2026-12-05 |
| ...rom just before the cycle closes "stays in its original month, while its credit appears in the following month"; available for Search and Performance Max. PUBLISHED, | https://support.google.com/google-ads/answer/16826168 | 2026-11-29 |
| Meta: no primary page read (help centre blocked). Third-party posts claim Meta rarely refunds invalid clicks (REPORTED at best: e.g. | https://seatext.com/blog/can-facebook-refund-for-fake-clicks | not stated |
| ...eal in Ads Manager and Google Ads policy manager): UNSURE, training knowledge. Meta's help centre could not be fetched (robots). Google's policy centre pages exist ( | https://support.google.com/adspolicy | not stated |
| ...usiness days"; Google can revoke for false information. PUBLISHED, Google Display & Video 360 Help, "Pre-certificate requirements for election advertising in India", | https://support.google.com/displayvideo/contact/precertificate_in | 2026-10-04 |
| no title in the notes (bare URL list) | https://transparency.meta.com/policies/ad-standards/siep-advertising/siep | not stated |
| ...ir social media accounts. REPORTED, All India Radio (newsonair.gov.in), "EC mandates pre-certification of political ads on electronic and digital media", 2026-03-21, | https://www.newsonair.gov.in/ec-mandates-pre-certification-of-political-ads-on-electronic-and-digital-media | 2026-03-21 |
| ...duties of parties and candidates, not platform duties. 2026 CHANGE (earlier ECI guidance on digital pre-certification dates to 2019-2024; not verified). Other copies | https://www.onmanorama.com/news/kerala/2026/03/20/election-commission-political-parties-candidates-advertisements-certification-assembly-polls.html | not stated |
| ...ation; the India Code footnote says "1st day of May, 2026, vide notifn. No. S.O. 1994 (E), dated 22th day of April, 2026". PUBLISHED (via fetch summary), India Code, | https://www.indiacode.nic.in/bitstream/123456789/22148/1/a2025-32.pdf | not stated |
| ...); s.7 penalties: first conviction up to 6 months imprisonment, fine or both; later conviction up to 1 year, fine or both. PUBLISHED (via fetch summary), India Code, | https://www.indiacode.nic.in/indiacode/bitstream/123456789/1412/1/A1954-21.pdf | not stated |
| Meta Ad Library tools | https://transparency.meta.com/hi-in/researchtools/ad-library-tools/ | not stated |
| via fetch summary). Launch blog | https://blog.google/technology/ads/announcing-the-launch-of-the-new-ads-transparency-center/ | not stated |
| ...s fields (a) to (c) are omitted and the Art 17(3)/9(2) info is included instead. PUBLISHED (via fetch summary), EU Regulation 2022/2065 Article 39 text via Prighter, | https://prighter.com/resources/laws/dsa/articles/article-39 | not stated |
| date not shown; OJ L 277, 27.10.2022 per a Springlex result | https://www.springlex.eu/en/packages/dsa/dsa-regulation/article-39/ | not stated |
| Also: Commission planned ad-library guidelines, per PPC Land headline "EU plans ad library guidelines for 2028 as feedback window shuts" | https://ppc.land/eu-plans-ad-library-guidelines-for-2028-as-feedback-window-shuts/ | not stated |
| not read, date unknown). A 2026 academic study "A Year Under the DSA: Ad Transparency's Uneven Landscape" exists | https://www.petsymposium.org/popets/2026/popets-2026-0059.php | not stated |
| ...y and decision rates by domain, sub-domain and app ID subject to minimum thresholds. PUBLISHED (via fetch summary), Media Rating Council, "2024 IVT Interim Updates", | https://www.mediaratingcouncil.org/sites/default/files/News/2024_IVT_Interim_Updates_FINAL.pdf | not stated |
| . 2024 CHANGE. Original June 2020 update ("Invalid Traffic Detection and Filtration Guidelines Addendum"): press page | https://www.mediaratingcouncil.org/sites/default/files/News/General-Announcements/062520%20Media%20Rating%20Council%20Issues%20Update%20To%20Invalid%20Traffic%20Detection%20and%20Filtration%20Standards_Final.pdf | not stated |
| ..., or transfers a device"; refresh only after the "Not Before" date and before expiry. PUBLISHED, Apple Developer Documentation, "Assessing fraud risk" (DeviceCheck), | https://developer.apple.com/documentation/devicecheck/assessing-fraud-risk | 2026-12-04 |
| via fetch, retrieved 2026-12-04). Related | https://developer.apple.com/documentation/devicecheck/dcappattestservice | 2026-12-04 |
| ...dict`, `playProtectVerdict`), `recentDeviceActivity` (levels 1 to 4 counting integrity token requests per hour). PUBLISHED, Android Developers, "Integrity verdicts", | https://developer.android.com/google/play/integrity/verdicts | 2026-12-06 |
| via fetch, retrieved 2026-12-06). Expo wraps this | https://docs.expo.dev/versions/latest/sdk/app-integrity | 2026-12-06 |
| ...ned its resources and finances" and calls GARM "a small, not-for-profit initiative". PUBLISHED, World Federation of Advertisers, "WFA discontinues GARM", 2024-08-09, | https://wfanet.org/knowledge/item/2024/08/09/wfa-discontinues-garm | 2024-08-09 |
| ...via fetch summary). The page did not say what happens to the framework. Press: Bloomberg, "Advertising Group Shutters After Elon Musk's X Files Lawsuit", 2024-08-08, | https://www.bloomberg.com/news/articles/2024-08-08/advertising-group-shuts-down-after-elon-musk-s-x-files-lawsuit | 2024-08-08 |
| headline only; X's lawsuit is REPORTED). Framework page | https://wfanet.org/knowledge/item/2022/06/17/GARM-Brand-Safety-Floor--Suitability-Framework-3 | 2024-08-08 |
| no title in the notes (bare URL list) | https://developer.apple.com/documentation/devicecheck/assessing-fraud-risk.md | not stated |

### Part 7: Engineering and testing (25 URLs)

| Description in the notes | URL | Date string |
|---|---|---|
| Photon, Google Research | https://research.google/pubs/pub41318/ | not stated |
| Stripe API: Idempotent requests | https://docs.stripe.com/api/idempotent_requests | not stated |
| paper copy | https://scispace.com/pdf/practical-lessons-from-predicting-clicks-on-ads-at-facebook-3v0cxs9foz.pdf | not stated |
| Meta AI publication page | https://ai.meta.com/research/publications/practical-lessons-from-predicting-clicks-on-ads-at-facebook/ | not stated |
| pgvector README | https://github.com/pgvector/pgvector | not stated |
| DO Managed Databases pricing | https://www.digitalocean.com/pricing/managed-databases | not stated |
| DO Droplet pricing | https://www.digitalocean.com/pricing/droplets | not stated |
| Meta's approach to ML prediction robustness | https://engineering.fb.com/2024/07/10/data-infrastructure/machine-learning-ml-prediction-robustness-meta/ | not stated |
| Trust but canary | https://engineering.fb.com/2026/04/08/security/trust-but-canary-configuration-safety-at-scale-meta-tech-podcast/ | not stated |
| Trenches | https://static.googleusercontent.com/media/research.google.com/en//pubs/archive/41159.pdf | not stated |
| landing | https://research.google/pubs/pub41159/ | not stated |
| arXiv 2209.05310 | https://ar5iv.labs.arxiv.org/html/2209.05310 | not stated |
| Rules of ML | https://developers.google.com/machine-learning/guides/rules-of-ml | not stated |
| ML Test Score PDF | https://static.googleusercontent.com/media/research.google.com/en//pubs/archive/aad9f93b86b7addfea4c419b9100c6cdd26cacea.pdf | not stated |
| landing | https://research.google/pubs/pub46555/ | not stated |
| TFDV get started | https://www.tensorflow.org/tfx/data_validation/get_started | not stated |
| Canarying Releases | https://sre.google/workbook/canarying-releases/ | not stated |
| fast-check: race conditions | https://fast-check.dev/docs/advanced/race-conditions/ | not stated |
| Google Ads: overdelivery | https://support.google.com/google-ads/answer/1704443 | not stated |
| PG 17 transaction isolation | https://www.postgresql.org/docs/17/transaction-iso.html | not stated |
| PG 17 explicit locking | https://www.postgresql.org/docs/17/explicit-locking.html | not stated |
| PG 17 admin functions | https://www.postgresql.org/docs/17/functions-admin.html | not stated |
| PG 17 SELECT | https://www.postgresql.org/docs/17/sql-select.html | not stated |
| Meta Marketing API: pacing | https://developers.facebook.com/documentation/ads-commerce/marketing-api/bidding/overview/pacing-and-scheduling | not stated |
| Recall.ai | https://recall.ai/blog/postgres-listen-notify-does-not-scale | not stated |

### Part 8: Law per market (22 URLs)

| Description in the notes | URL | Date string |
|---|---|---|
| S1: SCC Online, "Digital Personal Data Protection Rules 2025: key highlights", 2025-12-26. | https://www.scconline.com/blog/post/2025/12/26/digital-personal-data-protection-rules-2025-key-highlights/ | 2025-12-26 |
| S2: Chambers, "MeitY plans to cut short DPDP compliance timeline and notify cross-border restrictions for SDFs", 2026-02-23. | https://chambers.com/articles/meity-plans-to-cut-short-dpdp-compliance-timeline-and-notify-cross-border-restrictions-for-sdfs | 2026-02-23 |
| S3: Business Standard, NCLAT directions and Supreme Court, 2026-02-23. | https://www.business-standard.com/industry/news/nclat-directions-extend-privacy-guidelines-advertising-related-data-whatsapp-to-sc-126022300983_1.html | 2026-02-23 |
| S4: Mondaq (KS&K), "Online Gaming Act 2025 and Rules 2026". | https://www.mondaq.com/india/social-media/1785870/the-promotion-and-regulation-of-online-gaming-act-2025-and-the-promotion-and-regulation-of-online-gaming-rules-2026 | not stated |
| The statute PDF (title only) is | https://www.indiacode.nic.in/bitstream/123456789/22148/1/a2025-32.pdf | not stated |
| S5: Sansa Legal, "ASCI influencer advertising guidelines 2026", 2026-05-19. | https://www.sansalegal.com/post/asci-influencer-advertising-guidelines-2026-disclosure-rules-for-paid-content-and-ai-influencers | 2026-05-19 |
| S6: European Parliament Legislative Train, Digital Fairness Act. | https://www.europarl.europa.eu/legislative-train/package-consumer-protection/file-digital-fairness-act | not stated |
| S7: Mayer Brown, "Enforcement of Brazil's ECA Digital", 2026-04-23. | https://www.mayerbrown.com/en/insights/publications/2026/04/enforcement-of-brazils-eca-digital-introduces-new-obligations-for-companies | 2026-04-23 |
| S8: European Commission DMA site, "Meta commits to give EU users choice on personalised ads", 2025-12-08. | https://digital-markets-act.ec.europa.eu/meta-commits-give-eu-users-choice-personalised-ads-under-digital-markets-act-2025-12-08_en | 2025-12-08 |
| S9: Clifford Chance, "Key aspects of the Data (Use and Access) Act take effect", 2026-02. | https://www.cliffordchance.com/insights/resources/blogs/talking-tech/en/articles/2026/02/key-aspects-of-the-data--use-and-access--act-take-effect.html | not stated |
| S10: Davis Wright Tremaine, Oregon HB 2008, 2025-06. | https://www.dwt.com/blogs/privacy--security-law-blog/2025/06/oregon-teen-and-geolocation-privacy-law-2026 | not stated |
| S11: Hunton, "South Korea amends privacy law to authorize fines up to 10% of total revenue", 2026-02-13. | https://www.hunton.com/privacy-and-cybersecurity-law-blog/south-korea-amends-privacy-law-to-authorize-fines-of-up-to-10-of-total-revenue | 2026-02-13 |
| S12: DFDL, "Indonesia PDP Law: GR 33/2026". | https://www.dfdl.com/insights/content-hub/articles/indonesia-personal-data-protection-law-gr-33-2026/ | not stated |
| S13: Baker McKenzie, "Japan APPI reform: key changes", 2026-05-11. | https://www.bakermckenzie.com/en/insight/publications/2026/05/japan-appi-reform-key-changes | 2026-05-11 |
| S14: Clyde & Co, "SDAIA publishes draft amendments to the PDPL Implementing Regulations", 2026-10. | https://www.clydeco.com/en/insights/2026/10/sdaia-publishes-draft-amendments-to-the-pdpl | not stated |
| S15: Hunton, "New US state privacy, social media and AI laws take effect January 2026". | https://www.hunton.com/privacy-and-cybersecurity-law-blog/new-u-s-state-privacy-social-media-and-ai-laws-take-effect-in-january-2026.html | not stated |
| S16: European Commission, "Commission preliminarily finds TikTok's addictive design in breach of the DSA", 2026-02-06. | https://digital-strategy.ec.europa.eu/en/news/commission-preliminarily-finds-tiktoks-addictive-design-breach-digital-services-act | 2026-02-06 |
| S17: Euronews, "Instagram and Facebook hook users with addictive design, Commission finds", 2026-07-10. | https://euronews.com/next/2026/07/10/instagram-and-facebook-hook-users-with-addictive-design-commission-finds | 2026-07-10 |
| S18: NPR, "Jury finds Meta and Google negligent in social media harms trial", 2026-03-25 (title only, fetch blocked). | https://www.npr.org/2026/03/25/nx-s1-5746125/meta-youtube-social-media-trial-verdict | 2026-03-25 |
| S19: Asia Economy, "Personalized ads using personal data without user consent... Google and Meta fined 100 billion KRW", 2022-09-14 (title only). | https://www.asiae.co.kr/en/article/2022091414204845272 | 2022-09-14 |
| S20: eSafety Commissioner, social media age restrictions pages (search titles only, fetch failed). | https://www.esafety.gov.au/about-us/industry-regulation/social-media-age-restrictions | not stated |
| S21: Bar & Bench, NCLAT sets aside CCI ban on WhatsApp-Meta data sharing, upholds Rs 213 crore, 2025-11. | https://www.barandbench.com/news/litigation/nclat-sets-aside-cci-ban-on-whatsapp-meta-data-sharing-for-advertising-upholds-213-crore-penalty | not stated |
