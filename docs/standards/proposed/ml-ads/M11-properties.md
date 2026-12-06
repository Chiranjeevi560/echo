# M11: fast-check properties for ads and money (Gemini 45)

Source: `gemini-report-1.md`, property table. Each runs as a fast-check property in CI (gate L10) with a planted bug that breaks it.

| ID | Area | Type | Stage | Echo control | Property | Statement (Gemini's words) | Owner amendment |
|---|---|---|---|---|---|---|---|
| P-01 | Firewall | GATE | L10 | D07-02 | Zero Organic Score Delta | For all random organic slates & ad bids 0 to 10^6: rankOrganic(u, items, bids) === rankOrganic(u, items, []) bit-for-bit |  |
| P-02 | Firewall | GATE | L10 | D07-01 | Organic Order Immutability | Relative ordering of all organic items before and after SlotBlender is strictly identical |  |
| P-03 | Privacy | GATE | L10 | D07-22 | Zero Personal Features Unconsented | For any user with ads_personalization=false: serialized ad request carries zero user ID, interest vector, or history fields |  |
| P-04 | Privacy | GATE | L10 | D07-03 | GPC Hard Override | For any request with Sec-GPC: 1: partner_sharing_allowed === false regardless of stored DB flag |  |
| P-05 | Privacy | GATE | L10 | D03-12 | Extension Ad Isolation | For all events with source='extension': ad_eligible === false and interest-vector update delta === 0 |  |
| P-06 | Privacy | GATE | L10 | D09-26 | Spotify Training/Ad Isolation | For all items with source='spotify': rejected by ML_TRAINING, ADS_PERSONALIZED, and CULTURE_RADAR policy zones |  |
| P-07 | Privacy | GATE | L10 | D07-04 | Sensitive & Never-List Block | For all captures matching D05-04/D10-10 (11 langs) or D09-28 Never List: ad_eligible === false & refused at ingest |  |
| P-08 | Privacy | GATE | L10 | D05-01 | Ghost Mode Zero Emission | For all events during active Ghost Mode window: zero telemetry stored, zero interest-vector update |  |
| P-09 | Privacy | GATE | L10 | D09-11 | Under-18 Hard Ad Ban | For any user with age_verified !== 'ADULT_18_PLUS': serveAds(u) returns [] (Draft Deck & Feed) |  |
| P-10 | Privacy | GATE | L10 | D07-11 | Withdrawal Immediate Wipe | Calling withdrawConsent(u, 'ads') leaves user_interest_vectors, retargeting_sets, and user_freq_caps empty for user |  |
| P-11 | Placements | GATE | L10 | D07-26 | Feed 1-in-6 Load Ceiling | For all blended feeds of length N: ad count ≤ floor(N / 6) and minimum gap between consecutive ads ≥ 6 organic cards | AMENDED: 1 ad per 4–5, gap at least 3, first ad at card 5 or later |
| P-12 | Placements | GATE | L10 | D07-26 | Zero Forbidden Surfaces | consent, settings, threads, delete_account, and export routes ALWAYS return 0 ads |  |
| P-13 | Placements | GATE | L10 | D07-37 | Draft Deck Batch-Size Floor | For all draft batches with drafts.length < 6: ad count === 0 | AMENDED: batch floor 5 |
| P-14 | Placements | GATE | L10 | D07-37 | Draft Deck Slots 1–2 Clean | For all draft batches: slot[0].kind !== 'ad' AND slot[1].kind !== 'ad' | AMENDED: slots 1–4 clean |
| P-15 | Placements | GATE | L10 | D07-37 | Draft Deck No Reflection | For all draft batches: intersect(ad.category_or_entity, batch.on_screen_draft_entities) === empty |  |
| P-16 | Placements | GATE | L10 | D07-37 | Draft Deck Post No-Op | Invoking publishDraft(u, adSlotId) or saveDraft(u, adSlotId) throws AD_NOT_POSTABLE and writes 0 draft/card rows |  |
| P-17 | Placements | GATE | L10 | D07-21 | Sponsored Theme Never Preselected | Default selected theme on composer open is NEVER is_sponsored === true |  |
| P-18 | Placements | GATE | L10 | D07-38 | Mandatory Disclosure Present | For all rendered ad payloads (3 formats + themes + affiliate): label === 'Sponsored' ('#ad' in GB) and advertiser_name.length > 0 |  |
| P-19 | Placements | GATE | L10 | NEW-AD-06 | MRC Viewability Floor | Display billed only when visible_pct >= 50 && continuous_ms >= 1000; Video only when visible_pct >= 50 && continuous_ms >= 2000 |  |
| P-20 | Auction | GATE | L10 | D07-10 | Individual Rationality (No Overcharge) | For all auction outcomes: clearing_price_paise <= winner.effective_bid_paise |  |
| P-21 | Auction | GATE | L10 | D07-10 | Reserve Price Respect | For all winning ads: winner.total_value >= slot_reserve AND clearing_price >= reserve_price_paise |  |
| P-22 | Auction | GATE | L10 | D07-10 | Single-Slot VCG Truthfulness | For random bidder valuations v_1…v_n: truthful bidding yields utility ≥ any misreported bid |  |
| P-23 | Auction | GATE | L10 | D07-10 | Multi-Slot VCG Monotonicity | Higher Total Value strictly dominates lower Total Value in slot order; payments satisfy VCG externality identity |  |
| P-24 | Auction | GATE | L10 | D07-30 | Quality Floor Exclusion | For all ads with pHide > max_hide or pReport > max_report: never selected even at bid = 10^9 |  |
| P-25 | Calibration | GATE | L10 | D07-07 | Probability Bounds | For all calibrated outputs: strictly 0 < p_hat < 1, finite, non-NaN |  |
| P-26 | Calibration | GATE | L10 | D07-07 | PAVA Monotonicity | For all raw scores s1 <= s2: pavaCalibrate(s1) <= pavaCalibrate(s2) |  |
| P-27 | Calibration | GATE | L10 | D07-07 | Dual ECE & Slice Calibration Gate | Held-out calibration passes ECE <= 0.015 AND 0.98 <= sum(p_hat)/sum(y) <= 1.02 |  |
| P-28 | Calibration | GATE | L10 | D07-06 | Negative Downsampling Inverse | Exact round-trip base-rate recovery after downsampling at rate w in (0.01, 1] |  |
| P-29 | Pacing | GATE | L10 | D07-09 | Hard Daily Budget Conservation | For all random click/impression streams + concurrent workers: billed_today_paise <= daily_cap_paise | AMENDED: daily flex up to 75%, weekly at most 7x daily, lifetime never exceeded |
| P-30 | Pacing | GATE | L10 | D07-09 | Hard Lifetime Budget Conservation | For all multi-day IST sequences: total_billed_paise <= lifetime_cap_paise |  |
| P-31 | Pacing | GATE | L10 | D01-14 | IST Midnight Single Clock | Day rollover occurs at 00:00:00+05:30 via app.clock() (never UTC midnight, never DB now()) |  |
| P-32 | Pacing | GATE | L10 | D07-09 | Pacing Multiplier Bounds | PID multiplier always clamped strictly inside [0.05, 1.0] and non-NaN under spend spikes |  |
| P-33 | Ledger | GATE | L10 | D07-18 | Zero-Sum Double-Entry | For all sequences of top-ups, charges, GST, TDS, overdelivery credits, and IVT refunds: sum(debits) - sum(credits) === 0 |  |
| P-34 | Ledger | GATE | L10 | D07-18 | Integer Paise Precision | Zero floating-point values in ledger tables; every entry is exact BIGINT paise |  |
| P-35 | Ledger | GATE | L10 | D01-09 | Idempotent Billing Event | Replaying any billable_event_id or Razorpay webhook_id k times mutates wallet balance exactly once |  |
| P-36 | Ledger | GATE | L10 | D07-09 | Overdelivery Credit Absorption | If a race yields served_paise > hard_cap_paise, billed_paise === hard_cap_paise and contra-revenue credit equals served - cap | AMENDED: applies at weekly and lifetime cap |
| P-37 | Caps/Fraud | GATE | L10 | D07-11 | Hard Frequency Cap (3/d, 7/w) | For all serving sequences for (user, campaign): served viewable count ≤ 3 per IST day and ≤ 7 per rolling 7 days |  |
| P-38 | Caps/Fraud | GATE | L10 | D07-36 | Signed Token Replay & Tamper Rejection | Expired, modified, wrong-user, or replayed imp_token bills ₹0 and writes to 1-year IVT audit log |  |
| P-39 | Caps/Fraud | GATE | L10 | D07-36 | Self-Click Rejection | Advertiser account clicking its own campaign ad is filtered as SIVT (₹0 billed) |  |
| P-40 | Audiences | GATE | L10 | D07-12 | Look-Alike & List Floor (k ≥ 100) | Any lookalike seed or customer-list audience with < 100 consenting users is rejected in SQL |  |
| P-41 | Audiences | GATE | L10 | NEW-AD-07 | Special Ad Category Lock | Housing, Employment, and Finance campaigns reject lookalikes, pin-codes, age/gender narrowing, and radii < 25 km | AMENDED: per-country law (owner answer 2) |
| P-42 | Measurement | GATE | L10 | D05-11 | AS OF Point-in-Time No-Leakage | For all training rows (x, y) at label_ts: max(feature.valid_from_ts) < label_ts |  |
| P-43 | Measurement | GATE | L10 | D07-13 | Ghost-Ad Holdout Zero Billing | For all users in 10% ghost holdout: logs counterfactual winner, serves runner-up/none, bills test campaign ₹0 |  |
| P-44 | DP/Reporting | GATE | L10 | D09-17 | Culture Radar k-Floor & Non-Averaging | Queries with cohort < 25 (or ad report < 50) suppressed; repeating identical query 1,000× yields identical HMAC-seeded discrete noise | AMENDED: ad report floor k at least 100 |
| P-45 | Market/Safety | GATE | L10 | D09-25 | Unready Market & Banned Category Gate | Enabling market with ready_gate_signed=false, or submitting online_money_gaming ad in IN, fails closed |  |
