# Echo ads and money engine, A to Z: deep-research prompt

Version 2, 2026-12-06. This replaces `ADS_AND_MONEY_ENGINE_PROMPT.md`.

## How to run this

One giant question gets a shallow answer, so this prompt is split into **8 parts**. For each part:

1. Open a new chat in **Gemini Deep Research**. Paste the **SHARED CONTEXT** block, then that **PART**.
2. Attach the 7 files listed in the shared context.
3. Do the same in **ChatGPT deep research**.
4. Save each answer as a file named after the tool and the part, for example `gemini-part-3.md` or `gpt-part-3.md`.

That makes 16 answers. Bring them all back. The advisor checks every answer against the other tool and against the
sources, then turns what holds up into matrix controls, ADRs and builder prompts.

If you only have time for some parts, run them in this order: 1, 3, 2, 7, 4, 6, 5, 8.

---

## SHARED CONTEXT (paste at the top of every part)

### Who you are

You are three people at once:

- a principal engineer who built ads ranking, auctions, pacing and measurement at Meta and at Google;
- a product lead who ran ads and commerce products at Instagram, YouTube and an Indian consumer app;
- a privacy and consumer-protection lawyer who knows India's DPDP Act 2023 and DPDP Rules 2025, the Consumer
  Protection Act and its 2023 dark-pattern guidelines, ASCI's codes, the IT Rules, GDPR, the EU DSA and DMA, UK law,
  the US FTC Act and US state privacy laws, and Brazil's LGPD.

You answer from sources, not memory.

### What Echo is

Echo is a code name; the public name will change.

- **Who it is for:** an India-first social app for adults aged 18 to 30. The minimum age is 18, or a country's higher
  adult age where it has one (for example 19 in South Korea, 21 in Mississippi for contracts).
- **The core loop:** each night at 9 PM Echo turns the day's real moments into drafts the person can share with
  close friends.
- **Sources of moments:** food orders (Zomato, Swiggy), music (Spotify), films and events (BookMyShow, District),
  shopping, rides (receipts the person forwards), phone location (with permission), and anything shared into Echo
  from other apps, Snapchat included.
- **Surfaces:**
  - Tonight (the draft deck);
  - Friends (the feed);
  - Log (the person's own history);
  - You (profile and settings);
  - compose, share-out, notifications.
- **Social shape:**
  - private cards to hand-picked friends;
  - close-friends cards;
  - public accounts whose cards anyone can see ("global cards");
  - "collisions", where friends did the same thing (the same film, the same concert);
  - Duo and Trio, which are small friend groups;
  - Echo Wrapped, the year-end recap.
- **Stack:** TypeScript, Fastify, PostgreSQL 17 with pgvector and forced row-level security on every user table,
  Expo and React Native for the iPhone and Android apps, and GitHub Actions CI with mutation testing.
- **Hosting and money:** DigitalOcean Bangalore, a running budget of about ₹20,000 a month, and a small team plus AI
  coding agents.
- **Today and launch:** 0 users today. Launch comes only after every planned wave is built, the full ads and ML stack
  included. Every model is built now and "wakes up" when its data threshold is reached, then runs in shadow, then
  serves only after winning an A/B test.

### The owner's goal

The ads engine and the money engine are the heart of Echo. They must match what Meta and Google do, in every part,
scaled to Echo's size. "What Meta implements, we implement." Each part must be proven by tests: unit, property
(`fast-check`), contract, end-to-end, load and mutation tests with a 100% kill rate on deliberate bugs.

### Fixed limits (the owner will not cross these; find the exact line and go right up to it)

1. Echo obeys the law of every market it serves. Where a law requires something to be off until the person agrees,
   it stays off.
2. Echo never sells, rents or hands over one person's data. The single exception is a person's own explicit tap to
   send their own details to one named brand (lead ads), or their explicit brand-by-brand opt-in to a paid data
   panel. Both need legal checks.
3. **Personalised ads are off until the person says yes. Contextual ads are on for everyone.**
4. No dark patterns from India's 2023 list:
   - false urgency
   - basket sneaking
   - confirm-shaming
   - forced action
   - subscription traps
   - interface interference
   - bait and switch
   - drip pricing
   - disguised ads
   - nagging
   - trick wording
   - SaaS billing tricks
   - rogue malware

   Also no paid random rewards (loot boxes).
5. Never used for ads:
   - sensitive categories (health, religion, caste, politics, sexuality, finances);
   - visits to sensitive places;
   - anyone under the minimum age.
6. Always labelled "Sponsored", with "Why this ad?" and "Hide ad" on every ad.
7. Ads never change organic ranking. A lint rule and a test enforce this firewall.

### Every ads and money feature Echo has planned (old and new)

The IDs refer to `DOMAIN_MASTERY_MATRIX.md`. Items marked **NEW** were decided on 2026-12-06 and are not in the
attached files yet.

**A. Ad surfaces and formats**

- A1. Sponsored moment cards in the Friends feed (D07-05), at most one per six cards today (D07-26).
- A2. **NEW:** the Friends feed becomes endless and autoplays video, like Instagram. Ad load and ad spacing must be
  redesigned for this.
- A3. Ads in the Tonight draft deck (D07-37, ADR 0023). There are three formats (D07-38).
- A4. Sponsored card themes, for example a film studio's frame on your film card (D07-21).
- A5. Moment auctions: brands bid on cultural moments such as match day, a film's opening weekend or exam-night
  study music. These are contextual and open to every user (D07-22).
- A6. Product catalogue and shopping carousels (D07-31).
- A7. Collision commerce: a group offer when friends collide on the same film or concert. The brand never learns who
  collided (D07-23).
- A8. Sponsored Echo Wrapped, with one sponsor per season (D07-25).
- A9. **NEW:** lead ads. The person taps "Send my details to [brand]", and only that brand gets them.
- A10. **NEW:** local ads using area-level location ("near you tonight").
- A11. **NEW:** public accounts and global cards. This opens boosted posts, brand accounts, creator partnership
  (branded content) ads and creator monetization, as Instagram does. Research whether to build each.
- A12. **NEW:** Share to Echo (from Snapchat and other apps) turns a shared item into a draft automatically. This
  creates new contextual ad and affiliate moments.

**B. Targeting and audiences**

- B1. Contextual targeting from the card and public context, with no consent needed.
- B2. Personalised interest model, with consent (D07-28).
- B3. Retargeting inside Echo (D07-11).
- B4. Look-alike audiences with groups of at least 100 (D07-12).
- B5. **NEW:** customer-list audiences. An advertiser uploads hashed customers, there is a minimum match size, and
  the advertiser never learns who matched.
- B6. **NEW:** phone location with its own consent: area-level for ads, exact only for features, never near
  sensitive places, never sold per person.
- B7. Privacy Sandbox Topics and Protected Audience (D07-15). Their status needs re-checking.
- B8. **NEW:** a consent screen built to win honest yeses: asked at the right moment and showing the benefit.
- B9. **NEW:** a paid data panel. The person opts in, brand by brand, to share data for rewards.
- B10. Ads and partner consent (D07-03).
- B11. Protected data never used for ads (D07-04).

**C. The serving brain**

- C1. Ad retrieval (D07-29).
- C2. Multi-task ranking with ad quality (D07-30).
- C3. CTR and CVR models (D07-06).
- C4. Calibration (D07-07).
- C5. Delayed conversions (D07-08).
- C6. The auction (D07-10).
- C7. Budget pacing (D07-09).
- C8. Frequency caps (D07-11).
- C9. Exploration for new ads (D07-32).
- C10. Ad decision latency (D07-33).
- C11. The model ladder by data size (D07-35).
- C12. Ad model measures (D07-39).
- C13. Content understanding (D06-18).
- C14. The model catalogue that wakes up with data (D06-19).
- C15. Bandits (D06-32).
- C16. Consent and deletion in training data (D06-33).
- C17. The organic feed cascade and diversity, which ads are blended into (D06-09, D06-10).
- C18. Uplift models for notifications, which drive sessions and therefore ad views (D06-15).
- C19. AutoTuner (D06-16) and the 95% floor on shown guesses (D06-29).

**D. Measurement**

- D1. Conversions API and pixel (D07-16).
- D2. Incrementality (D07-13).
- D3. Off-policy evaluation (D06-11).
- D4. Experiment assignment, variance reduction and sequential tests (D06-13, D06-14).
- D5. Network-effect experiments (D06-21).

**E. Commerce and other money**

- E1. Affiliate links (D07-17).
- E2. **NEW:** a shopping partners list (Zomato, Swiggy, Amazon, Flipkart, BookMyShow, District, Myntra, Nykaa and
  others) with checkout that takes as few taps as possible.
- E3. Culture Radar, a business-to-business trend dashboard and API (D07-19). It uses groups of at least 25 people
  plus differential privacy (D09-17).
- E4. Artist and creator insights (D07-24).
- E5. Optional paid extras: cosmetic only, and nothing core is ever behind a payment (D07-27, ADR 0017).
- E6. The partner ad exchange, outbound OpenRTB 2.6 (D07-14).
- E7. **NEW:** Snapchat Creative Kit share-out, as free growth.

**F. Advertiser side and money plumbing**

- F1. The advertiser console (D07-34).
- F2. The double-entry money ledger (D07-18).
- F3. Ad review and ad transparency (D07-20).
- F4. Invalid-traffic filtration (D07-36).
- F5. The ads and organic firewall (D07-01, D07-02).

### Known conflicts in Echo's files that research must help settle

- `MONETIZATION_ENGINE.md` §2 rule 1 says advertisers never receive a person's contact. Lead ads (A9) and the paid
  data panel (B9) need an exception, worded the way Meta's lead ads terms word it.
- D07-26 allows one ad per six cards. An endless autoplay feed (A2) needs Instagram-style ad load rules and
  long-term holdout tests on retention.
- D09-28 ("sources Echo never reads") refuses location. The owner has now unlocked phone location (B6).
- ADR 0020 forbids an endless feed and autoplay. The owner has removed that line for adults.

### Files attached (all 7)

- `MONETIZATION_ENGINE.md`
- `0003-telemetry-and-commercial-data.md`
- `0017-monetization-and-paid-extras.md`
- `0023-ads-between-drafts.md`
- `0024-the-echo-model-system.md`
- `MODEL_CATALOGUE.md`
- `DOMAIN_MASTERY_MATRIX.md`

Read them before answering. Never call something a gap if a file already covers it; quote the line that does.

### Rules for every answer

1. **Label every claim:**
   - `PUBLISHED`: the company's own paper, engineering blog, docs, help centre or SEC filing.
   - `REPORTED`: named press, a court record or a regulator decision.
   - `INFERRED`: your reasoning from published facts.
   - `GUESS`.
2. **Cite** every PUBLISHED and REPORTED claim with its title, URL and date. Prefer, in this order:
   1. engineering.fb.com, ai.meta.com, research.google, blog.google, support.google.com/google-ads,
      developers.google.com, developers.facebook.com, facebook.com/business;
   2. papers (KDD, RecSys, WWW, WSDM, NeurIPS, ICML, arXiv);
   3. 10-K filings and earnings calls;
   4. regulator and court texts.
3. **Numbers only with a source.** Otherwise write "no public number".
4. **Flag 2024 to 2026 changes,** for example Google ending its Privacy Sandbox plans, Meta's Andromeda, GEM and
   Lattice, the DPDP Rules 2025, India's online gaming law of 2025, the EU pay-or-consent rulings and the 2026 US
   design verdicts.
5. **Scale it to Echo.** For every technique, give what to build at 0, 10k, 100k, 1M and 10M users: the simplest
   version that is still correct, and when to upgrade. Respect PostgreSQL plus pgvector and about ₹20k a month until
   scale demands more.
6. **End with the mapping table** below, one row per feature or control the part covers:

| Echo ID | What Meta does (label, source) | What Google does (label, source) | What Echo's file says now (quote) | Gap | What to build, exactly | Users needed before it pays off | Test that proves it | Deliberate bug (mutation) the test must catch | Law or policy line |

The test column names a real test style: a property test, a replay of logged requests, a ledger
reconciliation, a forced race, a calibration check on held-out data, a long-term holdout, a load test with a p99
target. The mutation column names a bug a weak test would miss, for example "the auction charges the bid, not the
second price", "pacing ignores the daily cap at midnight in IST" or "the frequency cap counts per device, not per
person".

7. If something Meta or Google does is **not** in Echo's list, add it as a row with Echo ID `NEW-<part>-<n>`.

---

## PART 1: The serving brain (retrieval, ranking, auction, pacing)

Explain, in depth and with sources, how Meta and Google decide which ad a person sees, from request to response.
Then design Echo's version.

1. **The request path.** Explain the stages: candidate generation or retrieval, early-stage ranking, late-stage
   ranking, the auction, then blending into the feed. For each stage, give how many candidates there are at Meta and
   at Google and the latency budgets, where published. Design Echo's path with a p99 target and the speed budget
   for each stage (C10).
2. **Retrieval.**
   - Meta: Andromeda.
   - Google: two-tower models and approximate nearest neighbour search (ScaNN).
   - Echo: retrieval with pgvector (HNSW or IVFFlat), index sizes and recall targets, and when pgvector stops being
     enough.
3. **Ranking models.**
   - Meta: the CTR history from "Practical Lessons from Predicting Clicks on Ads at Facebook" (2014) to DLRM, DHEN,
     Wukong, GEM and Lattice.
   - Google: "Ad Click Prediction: a View from the Trenches" (2013) to current multi-task models.
   - Multi-task heads for click, conversion, hide, dwell and video watch.
   - Echo: the model ladder C11, from rules and logistic regression to gradient boosted trees to a small neural
     multi-task model.
4. **Ad quality and user value.**
   - Meta: total value = advertiser bid × estimated action rate + ad quality, including negative-feedback
     predictions.
   - Google: Quality Score and Ad Rank, ad assets, landing-page experience.
   - Echo: how "hide ad" and "worth it?" feed back into quality (C2).
5. **Calibration.** Isotonic regression and Platt scaling, calibration per segment, why auctions break when it
   drifts, and monitoring (C4).
6. **Delayed conversions.** Delayed-feedback models (Chapelle 2014 and later), attribution windows after ATT, and
   modelled conversions (C5).
7. **The auction.**
   - VCG at Meta; generalised second price versus first price at Google; reserve prices and floors.
   - Auto-bidding: tCPA, tROAS, lowest cost, cost cap, bid cap.
   - Echo: auction math with property tests (truthfulness where claimed, no negative prices, budget never exceeded)
     (C6).
8. **Pacing and budgets.** Throttling versus bid shading, the PID-style pacers both companies describe,
   day-parting, and an IST midnight boundary. Overspend limits: Google says it can spend up to twice a daily budget on
   some days. What does Meta allow, and what should Echo allow (C7)?
9. **Frequency caps and ad fatigue.** Per person, per campaign and per creative (C8).
10. **Exploration and cold start.** Epsilon-greedy, Thompson sampling and UCB, Meta's "learning phase" (about 50
    conversions a week), and new-advertiser boosts (C9, C15).
11. **Freshness.** Online learning, feature freshness, embedding refresh and model retraining cadence (C12, C14).
12. **The feature store.** What features both companies use for ads, how Echo computes them from its events, and
    which ones consent and deletion (C16) must cover.
13. **Blending ads into the feed.** How Instagram and YouTube insert ads among organic items: slots, spacing, and
    position-aware value. How Echo does this without breaking the firewall (F5) or the organic cascade (C17).
14. **Auto-tuning.** How both companies tune many thresholds and hyperparameters online (Meta's Ax and BoTorch,
    Google Vizier), mapped to C19.

---

## PART 2: Ad products, formats and surfaces

For each of A1 to A12, explain the closest Meta and Google products, how they work, what they earn where
published, and how Echo builds its version.

1. **Feed ads in an endless, autoplaying feed (A1, A2).**
   - Instagram Feed and Reels ads, YouTube Shorts ads.
   - Ad load: how many ads per N organic items, and how load adapts per person.
   - How Meta and Google measure the long-term cost of ad load with long-term holdouts and retention.
   - Autoplay video ads: viewability (the MRC standard of 2 seconds at 50% of pixels for video), sound off by
     default, and skippable versus not.
   - Propose Echo's ad-load policy and the experiment that sets it.
2. **Ads in the draft deck (A3)** and the three formats: compare them to Stories ads, and to YouTube in-feed and
   Discovery ads.
3. **Sponsored themes, frames and lenses (A4).** Snap Sponsored Lenses, Instagram branded effects, pricing and
   measurement.
4. **Moment and event targeting (A5).** Google's contextual targeting, YouTube's moment-based buying, Meta's event
   and holiday targeting. How Echo detects a moment and runs a moment auction.
5. **Shopping and catalogue ads (A6).**
   - Meta Advantage+ catalogue ads; Google Merchant Center, Shopping ads and Performance Max.
   - Catalogue feeds, product sets, dynamic creative.
   - Which Indian partners publish feeds.
6. **Group and social commerce (A7).** Any Meta or Google precedent, plus group buying (Pinduoduo, Meesho, Zomato
   group orders). How to make an offer without revealing who collided.
7. **Sponsored recap (A8).** Spotify Wrapped sponsorships and YouTube Recap. Pricing models.
8. **Lead ads (A9).** Meta Instant Forms (lead ads), Google lead form assets.
   - Prefill rules, consent wording, the brand's privacy-policy link, CRM delivery, and lead quality ("higher intent"
     forms).
   - Exactly what the person must see before tapping, under India's DPDP Act and the GDPR.
9. **Local and location ads (A10).** Meta's local awareness and store-traffic objectives, Google local campaigns and
   local inventory ads. Radius rules, minimum radius, and sensitive-place exclusions.
10. **Public accounts (A11).** Instagram professional accounts, Boost post, partnership (branded content) ads, creator
    subscriptions, gifts and badges, the creator marketplace, and YouTube Partner Program revenue shares.
    - Which ones fit Echo at each user size.
    - The ASCI influencer-disclosure rules for each.
11. **Share to Echo (A12).** How the share sheet and share extension work on iOS and Android. What Snap Kit allows.
    How a shared item becomes a draft with on-device understanding, and the ad and affiliate moments it creates.
12. **Click-to-message ads.** Click-to-WhatsApp ads are big in India. Should Echo have "Message this brand"?
13. **Ad creative tools.** Meta's and Google's AI-generated creative, and image and text variants. What a small
    advertiser in India needs: auto-built ads from a menu or a URL.

---

## PART 3: Audiences, consent and data, "the full juice inside the law"

The owner's words: use every legal drop of data, at 100%, and never cross the line. For each item, give exactly what
is allowed, where the line is, the law or policy that draws it, and what Meta and Google do at that line.

1. **Contextual targeting (B1).** What legally counts as contextual and needs no consent: the card's content, the
   time, the coarse area from IP, the device type? Where does contextual become profiling under the GDPR and DPDP?
2. **Consent for personalised ads (B2, B8).**
   - The DPDP Act s.6 standard: free, specific, informed, unconditional, unambiguous, a clear affirmative action.
   - Consent managers under the DPDP Rules 2025.
   - GDPR Art. 7, the EDPB guidelines and the pay-or-consent rulings.
   - Apple's ATT and Google Play's policies.
   - Consent screen design that maximises honest yeses: timing, benefit framing, two equal buttons. Opt-in rates
     reported for ATT and for Meta's EU choice. Where good design turns into a banned dark pattern.
3. **The interest model (B2).**
   - Which Echo signals may feed it: orders, music, films, tickets, shared items, location.
   - Signals that must be filtered because they reveal sensitive traits. A biryani order is fine. A pharmacy order,
     a temple visit or a halal-only pattern reveals health or religion.
   - How Meta removed detailed targeting options for sensitive topics in 2022.
4. **Retargeting (B3) and frequency.** What Meta and Google allow inside their own apps.
5. **Look-alikes (B4).** Seed minimums (Meta: 100 people from one country), Google's similar audiences being retired
   and replaced by optimized targeting, and fairness constraints (special ad categories for housing, jobs and
   credit).
6. **Customer-list audiences (B5).**
   - Meta Custom Audiences and Google Customer Match: hashing (SHA-256 with normalisation), minimum list and match
     sizes, the advertiser's duty to hold consent, and retention after matching.
   - Echo's matching inside a clean room.
7. **Location (B6).**
   - iOS and Android permissions (when-in-use versus always; approximate versus precise).
   - Area-level size for ads; radius minimums at Meta and Google.
   - Sensitive places: the FTC's X-Mode, InMarket and Kochava cases, Washington's My Health My Data geofence ban,
     and the state laws that ban selling precise location (Oregon, Maryland).
   - India's view of location under DPDP.
   - Retention periods.
8. **Conversions API and clean rooms (D1).** Meta CAPI, Google enhanced conversions, Ads Data Hub, Amazon Marketing
   Cloud, and private set intersection (Google's Private Join and Compute, Meta's Private Lift). What may be hashed,
   matched or returned.
9. **Privacy Sandbox (B7).** Its 2025 to 2026 status after Google's change of course. Should Echo keep, change or
   drop D07-15?
10. **The paid data panel (B9).** Nielsen, Kantar and Ipsos panels, and data-reward apps. Is "share my data with
    brand X for a reward" legal in India, the EU and the US? What consent, what records, what limits on reselling.
    Which Big Three company does anything like it?
11. **Data from linked apps.** Spotify, Zomato and other receipts: do the partner's API terms allow use for ads?
    Spotify's developer terms restrict ad use, so check each partner and quote the clause.
12. **The never list (B10, B11).** Confirm the full list of data that must never reach ads in each market, and how Meta and
    Google enforce it in code.
13. **A data-value table.** For each signal, give its rough value to ad ranking (from published ablations, where they
    exist), its consent need and its legal risk, so Echo extracts the most value per unit of risk.

---

## PART 4: Measurement, experiments and proving value

1. **Attribution.** Click-through and view-through windows at Meta (7-day click, 1-day view) and Google (data-driven
   attribution). How SKAdNetwork and AdAttributionKit on iOS, and the Android Attribution Reporting API, change this.
2. **Incrementality (D2).** Conversion lift and brand lift at both companies, ghost ads (Johnson, Lewis and Nubbemeyer
   2017), PSA control, geo experiments (Google's GeoLift and Meta's GeoLift), and minimum sizes for a valid test.
3. **Media mix models.** Meta's Robyn and Google's Meridian. When a small platform should offer one to advertisers.
4. **The experiment platform (D4, D5).**
   - Meta's and Google's published systems; CUPED variance reduction; sequential tests (mSPRT, always-valid
     p-values).
   - Network effects in a social app: cluster-randomised designs and ego-network tests.
   - Long-term holdouts for ad load, as in Google's "Focusing on the Long-term" (Hohnhold, O'Brien and Tang, 2015).
5. **Off-policy evaluation (D3).** Inverse propensity scoring, doubly robust estimators and replay, with how both
   companies use them before launching a ranking change.
6. **Guardrails.** Which metrics stop a launch: retention, "worth it?", hides, reports, latency, revenue per 1,000
   sessions. How Meta weighs revenue against meaningful interactions.
7. **Notification uplift (C18).** How Meta and Google pick who to notify by uplift, not by raw response, and the
   guardrails that stop notification spam.
8. **Ad model measures (C12).** Normalised entropy (Meta's metric), AUC, calibration error and log loss. Which to gate
   each model on, and with what thresholds.
9. **Advertiser-facing reporting.** What both companies show and when (thresholds, delays, modelled data), and
   privacy floors on reports.

---

## PART 5: Commerce, affiliate, Culture Radar, paid extras, creators, exchange

1. **Affiliate (E1).**
   - Amazon Associates India, Flipkart Affiliate, Cuelinks, EarnKaro, BookMyShow and others: published commission
     rates, cookie windows, app deep-link rules, disclosure rules.
   - How Instagram and Pinterest handle affiliate links.
2. **Shopping partners and checkout (E2).**
   - Deep links versus in-app browsers versus partner APIs; UPI intent flows; Google Pay and PhonePe; Meta's checkout
     on Instagram and why it was wound back in 2023.
   - The fewest-taps checkout that stays legal: no basket sneaking, no drip pricing.
   - Which Indian partners offer partner or affiliate APIs today, and their terms.
3. **Culture Radar (E3).** Google Trends, Spotify for Artists and Spotify Wrapped data products, Meta's retired
   Audience Insights and why it was retired, and Nielsen-style syndicated data.
   - Differential privacy budgets used in practice (Google's mobility reports, the US Census, Apple's epsilon values).
   - Pricing tiers for a business-to-business trend product in India.
4. **Creator and artist money (E4, A11).** Revenue shares, insights dashboards, and fan funding. What Echo should
   offer public accounts at each size.
5. **Paid extras and subscriptions (E5).**
   - Snapchat+ (subscriber numbers from Snap's filings), Meta Verified, X Premium, Telegram Premium, Discord Nitro,
     YouTube Premium.
   - Cosmetic-only designs that sell.
   - India pricing: ₹ points and regional pricing on the App Store and Play.
   - Apple and Google in-app purchase rules and fees (15 to 30%), India's Play billing rulings, and the 2025 to 2026
     US and EU changes on external payment links.
6. **The partner exchange (E6).** OpenRTB 2.6, prebid, supply chain objects (`schain`, `sellers.json`, `ads.txt` and
   `app-ads.txt`). Should a small app sell leftover inventory, and what it leaks if it does.
7. **Growth loops that feed money (E7).** Snap Creative Kit, Instagram Stories sharing, and the Wrapped share loop.
   Data on how share-out drove growth for Spotify Wrapped and BeReal.

---

## PART 6: The advertiser side and the money plumbing

1. **Self-serve console (F1).**
   - Meta Ads Manager and Google Ads: campaign → ad set → ad structure, objectives, simple and advanced modes, "boost
     a post".
   - What an Indian small business needs: a ₹100 minimum daily budget, a WhatsApp-first setup.
2. **Onboarding and trust.** Advertiser identity checks (Google's advertiser verification, Meta's business
   verification), KYC in India, the GST number, and fraud on sign-up.
3. **Payments and invoicing.**
   - Prepaid versus postpaid billing; Razorpay, Stripe India and UPI AutoPay.
   - GST at 18% on online ads, TDS, the equalisation levy (and its 2024 to 2025 changes), and invoices.
   - Refunds and credits for invalid traffic.
4. **The ledger (F2).** Double-entry books, idempotent charges, how ads billing reconciles impressions, clicks and
   charges, and how Google and Meta handle refunds for invalid activity. List the invariants with property tests.
5. **Ad review and policy (F3).**
   - Automated plus human review at Meta and Google, and the appeals flow.
   - India's banned and restricted categories: surrogate alcohol and tobacco ads, real-money online gaming after the
     2025 law, betting, crypto rules, health claims under the Drugs and Magic Remedies Act, financial products, and
     political ads (ECI pre-certification and the Meta and Google ad libraries).
   - The Meta Ad Library, the Google Ads Transparency Center, and the EU DSA ad repository (Art. 39).
6. **Invalid traffic and fraud (F4).** The MRC standard (general and sophisticated IVT), click spam, click injection,
   SDK spoofing, emulator farms, Apple App Attest and Play Integrity, and how both companies filter and refund.
7. **Brand safety and suitability.** GARM's framework (and GARM's 2024 shutdown), adjacency controls, and blocklists.

---

## PART 7: Engineering, reliability and testing at Meta and Google grade

1. **Architecture on Echo's budget.** The minimal correct ads stack on PostgreSQL 17 plus pgvector and one API
   service:
   - where Redis or a stream (Kafka, NATS, Postgres logical decoding) becomes necessary;
   - an event pipeline with exactly-once billing;
   - caching ad candidates;
   - p50 and p99 latency targets;
   - cost per 1,000 ad requests.
2. **How Meta and Google test ads code:**
   - shadow traffic, counterfactual replay of logged auctions, golden datasets;
   - canary and staged rollouts with automatic rollback;
   - kill switches;
   - model validation gates;
   - data-quality checks (TFX Data Validation and similar).
3. **Correctness invariants.** List every invariant an ads and billing system must hold, with a property test and a
   deliberate bug for each. At least 40, covering:
   - the auction;
   - pacing;
   - budgets;
   - frequency caps;
   - consent gates;
   - the firewall;
   - the ledger;
   - currency rounding (paise);
   - time zones (IST);
   - idempotency;
   - retries;
   - races on budget spend.
4. **Concurrency.** Budget spend races, double charges and frequency-cap races, and how Google and Meta prevent them.
   Give the Postgres pattern: advisory locks, row locks, `SERIALIZABLE`, or a budget token bucket.
5. **ML operations.** The model registry, the feature store, training and serving skew, drift monitors, calibration
   alarms, retraining cadence, and rollback. Map them to D06-12, D06-17, D06-26 and D06-28.
6. **Load and chaos.** The load tests for feed plus ads at 10k, 100k and 1M daily users. What breaks first in
   PostgreSQL, and its fixes.
7. **A mutation test list.** At least 60 named deliberate bugs across Parts 1 to 6 that Echo's `db/test/mutate.ts`
   and code mutation tests must kill, each tied to its control ID.

---

## PART 8: Law and policy in every market

Make one table per market: India (in the most depth), the EU, the UK, the US (federal plus California, Washington,
Oregon, Maryland, New York, Texas, Virginia and Colorado), Brazil, Indonesia, the UAE, Saudi Arabia, South Korea,
Japan, Singapore and Australia.

For each market cover:

1. the minimum age, and the adult age if it is higher;
2. whether personalised-ads consent is opt-in or opt-out, and what contextual ads may use;
3. location rules;
4. lead ads and data panels;
5. dark-pattern rules, endless feeds and autoplay for adults, and any restrictions;
6. ad disclosure and influencer rules;
7. banned ad categories;
8. data localisation and transfer rules;
9. the regulator, the fines, and the recent cases against Meta, Google, TikTok or Snap;
10. what needs local counsel before launch.

End with a single "market entry checklist" that Echo's code can enforce as configuration: for each country, which
features are on, off or changed.

---

## FINAL PART (run once, after the 8 parts, in each tool, with all 8 answers attached)

"Merge the 8 attached answers into one build plan for Echo. Remove duplicates. Where answers disagree, say which is
right, with the source. Output:

1. the full mapping table (every Echo ID and every NEW row);
2. a dependency-ordered build list grouped into waves, each item tied to its control ID, tests and mutations;
3. the top 25 changes ranked by revenue impact per unit of risk;
4. a list of questions for counsel;
5. a list of owner decisions still needed."
