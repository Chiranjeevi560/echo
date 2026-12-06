# Ads and money engine: GPT + Gemini merge sheet

Date: 2026-12-06. Prepared by the advisor. Committed at the slice 2 boundary (`03fe663`). The owner's answers were given in the advisor chat of 2026-12-06 and 07; ADR 0028 decisions 1 to 29 and section G are the record.

## Files

| File | What it is |
|---|---|
| `merged-report-1.md` | GPT. 355 KB. Has 161 rows, mutants M-01..M-122, the top 25, 30 counsel questions and 29 owner decisions. GPT read the repo files. |
| `gemini-report-1.md` | Gemini, word for word. 155 KB. Has 18 new controls (NEW-AD-01..18), 45 fast-check properties, mutants M-AD-01..64, a 12-market law table and a `markets.json` gate. |

Gemini says it could not see `MONETIZATION_ENGINE.md`, `MODEL_CATALOGUE.md` or ADRs 0003, 0017, 0023 and 0024. Its picture of those files is second-hand. Where it disagrees with GPT about them, GPT wins.

## Rule for the merge

The owner's rule is: adding is fine, but reducing or removing is not.

1. Owner decisions beat both reports.
2. When both reports cover the same item, keep the stricter test and the larger feature set.
3. Every new restriction goes on the list in section 5 for the owner to sign off.

## 1. Where Gemini conflicts with owner decisions (the owner wins)

| Topic | Gemini says | Owner decision | What changes in the merge |
|---|---|---|---|
| Feed ad load | At most 1 per 6, and start at 1 in 8 or 10. Its mutant M-AD-17 treats "1 per 5" as a bug. | 1 ad per 4–5 cards. A/B tests pick 4 or 5 for each person. The window rolls across pages. The first ad comes no earlier than card 5. | Rewrite property #11 as: gap ≥ 3 cards, average 1 per 4–5, first ad ≥ card 5. Rewrite M-AD-17 so it plants "1 per 3" and "first ad at card 2" as the bugs. |
| Draft deck | 1 per 6. No ads if the batch has fewer than 6. Slots 1–2 stay clean. Daily cap. | 1 per 4–5 drafts. No daily cap. The same-ad repeat cap (3 a day, 7 a week) stays. | Batch floor becomes 5. Slots 1–4 stay clean, because the first ad comes at card 5 or later. Drop the daily cap. Keep the no-reflection rule, the post-gesture no-op and the 18+ gate. |
| Products per ad card | Carousel of 4 to 6 | 1, 4 (2×2) or 6 (2×3) | Property: the product count is always in {1, 4, 6}. Mutant: 5 products. |
| Daily budget | Hard daily cap by default. Overspend only as an opt-in for big spenders. | (#2) Daily spend may go over when a better chance comes. The weekly or campaign total is never exceeded. The advertiser is told that budgets are averaged. | Use Meta's current rule: up to 75% over on one day, and never more than 7× the daily budget in a week (partly verified, see section 4). The prepaid wallet can never go below zero. The race test M-AD-39 still applies at the weekly and lifetime level. |
| Location | Treats GPS as banned (old D09-28). Minimum ad radius of 5 km. | Location unlocked: OS permission, its own consent, about 2 km areas for ads, and no sensitive places. | 2 km is legal. The geofence laws Gemini cites are Washington's 2,000 ft (about 610 m) and Maryland's 1,750 ft (about 533 m), both far smaller. Keep Gemini's sensitive-place exclusion and its rule against selling per person. |
| Paid data panel | "Do not build" or defer indefinitely | (#16) Built in two tiers. Tier 1 is aggregate. Tier 2 is individual-level, only with explicit opt-in, where the law allows it and after counsel approves. | Build it behind counsel. US release needs the CCPA §7016 financial-incentive notice. |
| Endless feed and autoplay | Warns about US addictive-design verdicts | Allowed for adults. EU: autoplay off and the endless feed capped. | Keep the owner's decision. The verdicts concern children, and Echo is 18+. This makes age assurance (D09-11) a launch blocker. |
| Political ads | Banned until 1M users | (#11) Deferred, not built before launch | Same result. Record it as "deferred". |
| Ad-report privacy floor | At least 50 users per row (Google Ads Data Hub) | `MONETIZATION_ENGINE.md` and GPT already say k ≥ 100 for any breakdown | Keep 100: it is the stricter rule and already committed, so lowering it would be a reduction. Add Gemini's complementary suppression on top. Look-alikes stay ≥ 100. Culture Radar stays ≥ 25 with DP, and the hybrid display follows the owner's #23. |

## 2. Where both reports agree (keep)

- **Firewall and consent:**
  - firewall with a zero-delta property;
  - contextual moment auctions with no personal fields;
  - personalised ads and partner sharing off until the person says yes;
  - Sec-GPC override.
- **Auction and money:**
  - second-price/VCG auction on total value;
  - PAVA calibration with both gates (ECE ≤ 0.015 and slice ratio 0.98–1.02);
  - pacing on the IST clock;
  - integer-paise double-entry ledger;
  - GST 18% (998365) and TDS 194C on the amount before GST;
  - Razorpay first (Stripe India is invite-only, verified);
  - prepaid only.
- **Fraud:** signed impression tokens, App Attest and Play Integrity, invalid-traffic filters, and a 1-year audit log.
- **India refuse list:** online money gaming (PROG Act s.6, verified), Drugs and Magic Remedies, surrogate ads.
- **Models:** FTRL → GBT → two-tower/MMoE ladder, Thompson exploration, and Chapelle delayed-conversion correction.
- **Measurement:** ghost-ad holdouts, CUPED and mSPRT, SRM halt.
- **Never build:**
  - Privacy Sandbox APIs, which Google retired;
  - native in-app checkout (Meta dropped it in 2025, verified). The owner never asked for this; shopping partners link out.

## 3. What Gemini adds that GPT lacks (all go in)

- **New controls NEW-AD-01..18:**
  - lead ads with a review screen;
  - coarse-area ads;
  - creator Partnership Ads with locale labels (#Ad India, #ad UK, #publi Brazil, PR Japan);
  - Click-to-WhatsApp, which fits the owner's #17 contact options;
  - AI-creative labels and C2PA;
  - MRC viewability billing (50% for 1 s display, 50% for 2 s video);
  - Special Ad Category locks;
  - the India tax and RBI e-mandate spec;
  - the India banned-category gate;
  - Apple AdAttributionKit;
  - the 50-user report floor;
  - Echo's own brand-suitability policy (GARM, the industry body, closed in Aug 2024, so Echo writes its own using the same 11 categories);
  - Web Risk and anti-cloaking checks;
  - a Hohnhold long-term ad-load holdout;
  - a Robyn/Meridian MMM export;
  - an OPRF/PSI clean room for customer lists;
  - a public ad library (owner #12);
  - SRE load shedding (ads are dropped first, which fits owner #19).
- **Security work to pull forward** before Wave 5A tokens and Wave 4 billing:
  - D08-22 KMS;
  - D08-23 RFC 9700;
  - D15-06 attestation raised to P2;
  - D06-20 ML security;
  - D05-22 DMARC alignment, ARC and safe MIME.
- **Tests:** 45 fast-check properties and 64 mutants (M-AD-01..64). At merge, dedupe them against GPT's M-01..M-122 by target and bug. The union keeps every distinct bug, and the numbers are mapped in the batch.
- **12-market law table and a machine-checked `markets.json` market gate (D09-25).** The owner's per-country age table goes into this file. Gemini says Korea needs counsel to confirm 18 vs 19; we keep 19.
- **Costs:** an infrastructure cost ladder that reaches ₹20,084/month ($216) at 100k MAU. That is ₹84 over the ₹20k budget, so the budget is met only if the FX rate (₹92.98, unverified) or a line item moves slightly. This is Gemini's model and is unverified.

## 4. Claims checked at the source

| Claim | Result |
|---|---|
| LA jury verdict, K.G.M. v. Meta and YouTube, 25 Mar 2026: $6M, negligent design, the plaintiff was a minor when harmed | **Verified.** Several outlets report it; some give only $3M compensatory. Meta is appealing. |
| Meta daily budget: up to 75% over on a day, 7× in a week | **Partly verified.** Meta's help text, as quoted by Jon Loomer, says 75%. The older Marketing API page still says 25%. The 7× weekly cap appears in every source. |
| PROG Act 2025 s.6 bans ads for online money games: up to 2 years and/or ₹50 lakh | **Verified** in the India Code PDF and in commentary. The repeat-offence terms are not confirmed. |
| Meta ended native Shops checkout June–Sept 2025 | **Verified** |
| Stripe India invite-only since May 2024 | **Verified.** Still shown on Stripe's page; I could not confirm whether it has been lifted in Dec 2026. |
| Google Privacy Sandbox retired 17 Oct 2025 | Verified earlier this session |

**Not verified, so it stays labelled as a claim:**
- the 2026 Meta engineering posts: Andromeda upgrade, GEM, F3 Lightning, PrivacyLib, Long Memory Search;
- Snap's 30M subscribers in Q3 2026;
- New Mexico's $375M verdict;
- UAE age of majority falling to 18 on 1 Jun 2026;
- the exact DPDP Rule dates and Gazette numbers;
- the Meta Viewpoints shutdown (its source is a Reddit thread);
- the FX rate ₹92.98;
- the affiliate rate cards;
- the RBI e-mandate 2026 details.

Counsel or the builder checks these before any of them becomes a hard number in a control.

## 5. New restrictions for the owner to sign off

Items marked **law** are required by law. Items marked **choice** are Gemini's or GPT's suggestion, and the owner may say no.

1. Crypto/VDA ads banned until 1M users (**choice**; ASCI and FIU rules make them costly).
2. Housing, job, credit and insurance ads (**law** in the US through anti-discrimination law and Meta's settlement with the US government; Meta and Google policy):
   - no look-alikes;
   - no age or gender narrowing;
   - no pin-code targeting;
   - radius at least 15 miles (about 25 km), Meta's rule.
3. CPM is billed only on viewable impressions, by the MRC standard (**industry standard**, which advertisers expect).
4. Exploration stays at or under 8% of impressions and 2% of lost revenue (**choice**).
5. Lead-form personal data is deleted after 30–60 days (**choice**). Google keeps leads 30 days for CSV and 60 days for its API; Meta keeps them 90 days, so this is stricter than Meta.
6. Retargeting lists are kept at most 180 days (**choice**, matching Meta's website-audience limit; Google allows 540). This one is the advisor's addition, not from either report.
7. The OpenRTB partner exchange stays off until 1M users (**choice**; it carries a data-leak risk).
8. Food and health ads in India need the MIB self-declaration certificate (**law**).
9. Creator posts carry the local paid-post label: #Ad, #ad, #publi, PR (**law**).
10. AI-made ads carry a visible label (**law**: India IT Rules amendment of Feb 2026 and EU AI Act Art. 50) and C2PA metadata (**choice** of method).
11. A long-term holdout: 2–5% of people see a lower ad load so Echo can measure whether ads slowly push people away (**choice**; Google's Hohnhold 2015 method). This costs a little revenue on those people.

## 6. Owner decisions now complete (all 29)

- **#2:** daily flex; the weekly or campaign total is never exceeded; disclosed.
- **#8:** a person's own interests may target ads at them. Never "Ravi likes X" shown to others, and friend identity is never used.
- **#9:** cosmetic and functional premium. Export, delete and privacy controls stay free forever.
- **#10:** sponsor branding appears only inside Echo. It is stripped automatically on export.
- **#11:** political ads deferred and not built.
- **#14:** a modular payment port. Razorpay at launch; Stripe, Cashfree, PayPal or Adyen later as adapters.
- **#16:** two-tier data panel. Tier 2 is individual-level, only with opt-in, where the law allows it and with counsel approval.
- **#17:** "Contact brand" sends the person to WhatsApp, email, website, phone, support or booking, as the advertiser chooses. Echo Chat can be added later.
- **#18:** payout infrastructure is built before launch and switched on when the creator side is mature. It covers sponsored, premium and branded cards, partnerships and revenue share.

The rest are in the "Echo Default Decisions (Final)" list.

### Advisor notes on these answers

- **#16, Tier 2:** this reverses the current `MONETIZATION_ENGINE.md` rule 1 ("advertisers never receive a person's id…"). It needs an amending ADR. Consent is per person and per brand. Under DPDP s.6 and GDPR, audience size does not make individual data lawful; only that person's specific yes does. Counsel must approve before it is switched on.
- **#2:** the ₹100/day minimum and prepaid wallets mean one day can reach ₹175. Show this on the budget screen. That is what Meta does, and it avoids the dark-pattern "hidden charge" problem.

## 7. Owner answers on the 11 restrictions (2026-12-06, final)

These replace the section 5 wording.

1. **Crypto ads:** off until 1M users, then on with full legal compliance.
2. **Housing, job, credit and insurance ads:** follow each country's law. No forbidden targeting (look-alikes, age, gender, pin code) where the law restricts it. Geographic limits follow each country's rules, kept in a per-country config (`markets.json`).
3. **Billing:** viewable impressions only. Display: at least 50% visible for 1 s. Video: at least 50% visible for 2 s.
4. **New-ad testing:** the Echo Learning Calibration Engine sets learning time, test volume and acceptable revenue cost. No fixed 8%/2% limits.
5. **Lead-form data:** deleted automatically after 30 days.
6. **Retargeting lists:** kept at most 180 days. A new interaction with that advertiser restarts the 180 days (Meta's rolling window).
7. **Outside ad exchange:** off until 1M users. Until then Echo sells all ads directly.
8. **Food and health ads:** every legally required certificate (India: the self-declaration certificate) before the campaign is approved.
9. **Creator posts:** the legal label for each country is added automatically (#Ad, #ad, #publi, PR).
10. **AI-made ads:** visible label where the law requires it; C2PA metadata where supported.
11. **Long-term holdout:** the Calibration Engine picks the smallest holdout that still gives a statistically valid answer, to keep revenue loss low.

### Advisor notes for the build (no change to the owner's answers)

- **#4 and #11:** "no fixed limit" means the engine chooses the number. The engine's output still needs a safety bound in code, so a bug or bad data cannot send most traffic to untested ads, or put most people in the holdout. Gate 4 requires that bound to have planted-bug tests. The engine sets the bound from its confidence; it is not a fixed number in the docs.
- **#11:** "statistically valid" means a power calculation: a fixed minimum detectable effect and power set by the engine, recorded with each run.
- **#2:** India has no housing or job ad-targeting law today, so these locks switch on per country. Record the rules per country in `markets.json`.
