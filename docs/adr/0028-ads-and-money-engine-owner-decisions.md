# ADR 0028: The ads and money engine: the owner's 29 decisions, 11 restrictions and what they amend

Status: Accepted, 2026-12-06 and 2026-12-07, product owner decisions. Recorded at the Wave 5A slice 2 boundary. It
amends ADR 0017 (ad spacing, products per card), ADR 0020 (endless feed and autoplay), ADR 0022 (location), ADR 0023
(deck spacing, daily cap) and rules 1 and 2 of `docs/MONETIZATION_ENGINE.md`. Every limit of ADR 0003 stands.

## Context

The owner asked for Meta-level engagement and Meta-level revenue, inside the law ("we 100 percent will not cross
rules"). Two deep-research reports were run from one frozen prompt: GPT's (161 mapped controls, mutants M-01 to M-122,
29 owner questions) and Gemini's (18 new controls, 45 fast-check properties, mutants M-AD-01 to M-AD-64, a 12-market
law table). They are kept, with the merge sheet that reconciles them, in `docs/research/ads-money/`. The owner's rule
for the merge: adding is fine, reducing or removing is not, and every new restriction comes back for sign-off.

Merge rules, in order: an owner decision beats both reports; where the reports overlap, the stricter test and the
larger feature set win; claims the advisor could not verify at the source stay labelled as claims until counsel or
the builder checks them (merge sheet section 4).

## Decision

### A. Engagement (amends ADR 0020)

1. **Endless feed and autoplay are allowed for adults** ("we need to hook the users ... insta like"). ADR 0020's line
   "no endless feed and no autoplay" is replaced. Its other lines stand: no fake alerts or countdowns, no shaming, no
   public ranks, no random or paid rewards, ADR 0018's notification caps.
2. **EU and any market whose regulator requires it:** autoplay off by default and the endless feed capped, per market
   in `markets.json` (D09-25).
3. **Age assurance (D09-11) is a launch blocker.** Echo is 18+ everywhere, and where a country's age of majority is
   higher (South Korea 19; Algeria 19; US Alabama and Nebraska 19; Mississippi 21 for contracts) that age applies,
   from a per-country age table with a test. The 2026 US addictive-design verdict (K.G.M. v. Meta and YouTube, Los
   Angeles, 25 March 2026) concerned a minor; endless feeds for adults rest on keeping minors out.

### B. Ad placement and formats (amends ADR 0017 decision 5, ADR 0023 decision 1, D07-05, D07-26, D07-31, D07-37)

4. **Feed:** one ad per 4 to 5 cards, in the Friends feed and in public feeds. An A/B test chooses 4 or 5 per
   person; the window rolls across pages; the first ad comes no earlier than card 5; at least 3 organic cards
   between two ads. Never in consent, settings, threads, delete or export.
5. **Draft deck:** also one ad per 4 to 5 drafts. A batch of fewer than 5 drafts carries none, and slots 1 to 4 are
   always clean. **No daily cap per person** ("there is no limit for ads"). ADR 0023's other rules stand: labelled
   and framed, the post gesture does nothing, never stored as a draft, never chosen from the drafts on screen, adults
   only.
6. **The same-ad repeat cap stays:** one ad at most 3 times a day and 7 times a week per person (D07-11).
7. **Products in one ad card: 1, 4 (2x2) or 6 (2x3).** Property: the count is always in {1, 4, 6}.
8. **Hide options:** "Hide for 30 days" and "Never show this advertiser", both reversible in Settings.

### C. Data and targeting (amends ADR 0022 decision 3, D09-28, `MONETIZATION_ENGINE.md` rule 1)

9. **Consent follows the law.** Where the law requires off by default, it stays off (personalised ads and partner
   sharing, ADR 0003). Contextual ads need no consent and stay on.
10. **Location is unlocked** ("Yes, unlock location"). Phone location with the operating system's permission, when
    in use first, background only if a feature truly needs it; its own consent purpose; advertisers get regions only
    (about 2 km areas or larger); precise location is deleted on the retention schedule. Hard lines: no inference or
    targeting near sensitive places (hospitals, clinics, places of worship, shelters); never sold per person; the US
    right to limit sensitive data; export and delete wired. Ride receipts may arrive by forwarded email (ADR 0022
    decision 7); Google Maps Timeline is read on the device only. Location leaves ADR 0022's never-read list.
11. **A person's own interests may target ads at that person.** Friends' identities never appear in or feed ads:
    never "Ravi likes X" (decision 8).
12. **Customer lists, retargeting and look-alikes:** hashed lists with a minimum match size, the advertiser never
    learns who matched; look-alike seeds and list audiences at least 100 people; retargeting lists kept at most 180
    days, restarted by a new interaction with that advertiser.
13. **Lead ads:** the person taps to send their own details to one named brand, with a review screen and an unticked
    consent box. Lead data is deleted after 30 days. This is an exception to rule 1, because the person sends it.
14. **The data panel has two tiers** (decision 16). Tier 1, the default, is aggregate and anonymised. Tier 2 is
    individual-level, only with that person's explicit opt-in for that brand, only where local law permits, and only
    after counsel approves. Tier 2 is a second exception to rule 1. Audience size never makes individual data lawful;
    only the person's specific yes does (DPDP s.6, GDPR). Small audiences get aggregate only.
15. **Advertiser reports:** any breakdown needs at least 100 people per cell, plus complementary suppression. Culture
    Radar: at least 25 with differential privacy; large groups near-exact, small groups rounded or suppressed, and the
    noise stays DP-compatible.

### D. Money (decisions 2, 13, 14, 15, 21)

16. **Prepaid only**, minimum ₹100 a day.
17. **Daily budgets are averaged** (decision 2). One day may spend up to 75% over the daily budget when a better
    opportunity comes; a week never exceeds 7 times the daily budget; the campaign total is never exceeded; the
    prepaid wallet never goes below zero. The budget screen says so ("₹100 a day can be up to ₹175 on one day").
    This follows Meta's rule; the 75% figure is only partly verified (see Consequences).
18. **Learning:** a Learning Calibration Engine decides when an ad leaves learning, from advertiser history, budget,
    audience, category, model confidence and past CTR and CVR; no fixed impression count is written into the docs.
    Learning-phase variance is disclosed and not refunded. New and small advertisers get a learning allowance booked
    as promotional credit in the ledger; trusted advertisers pay normal rates from the start.
19. **A payment port.** Razorpay at launch; Stripe, Cashfree, PayPal or Adyen later as adapters with no change to the
    ads code.
20. **Billing only on viewable impressions** (MRC): display at least 50% visible for 1 second, video at least 50% for
    2 seconds.
21. **Store fees per country** are configuration, not code.

### E. Products (decisions 9, 10, 12, 17, 18)

22. **Premium** may be cosmetic and functional (AI, storage, analytics, customisation, early access). Export, delete
    and every privacy control stay free forever. ADR 0017's "cosmetic only" is widened.
23. **Sponsor branding appears only inside Echo** and is stripped automatically when a card is exported.
24. **A public ad library at launch.**
25. **"Contact brand"** sends the person to the advertiser's choice of WhatsApp, email, website, phone, support page
    or booking page. An in-app Echo chat can be added later.
26. **Creator payouts** (sponsored, premium and branded cards, brand partnerships, revenue share; cards, not short
    video): the infrastructure, with KYC, TDS and a ledger account per creator, is built before launch and switched on
    when the creator side is mature.

### F. Safety and serving (decisions 11, 19, 20, 27)

27. **Political ads are deferred** and not built before launch.
28. **Fast timeout:** when an ad is slow, skip the ad, never slow the feed; under load, ads are shed first.
29. **Every new flag ships on as a kill switch** (ADR 0015), with a per-country switch. Consent decides data, not
    flags.

### G. The eleven restrictions (owner answers, 2026-12-07)

| # | Restriction | Kind |
|---|---|---|
| 1 | Crypto and VDA ads off until 1 million users, then on with full legal compliance | Owner choice |
| 2 | Housing, job, credit and insurance ads follow each country's law: no look-alikes, age, gender or pin-code targeting where restricted; geographic limits per country in `markets.json` | Law |
| 3 | Billing on viewable impressions only (decision 20) | Industry standard |
| 4 | New-ad testing volume and its revenue cost are set by the Learning Calibration Engine, not by fixed limits | Owner choice |
| 5 | Lead-form data deleted after 30 days | Owner choice |
| 6 | Retargeting lists at most 180 days, restarted by a new interaction | Owner choice |
| 7 | The outside ad exchange (OpenRTB) off until 1 million users; until then Echo sells every ad directly | Owner choice |
| 8 | Food and health ads need every legally required certificate (India: the self-declaration certificate) before approval | Law |
| 9 | Creator posts carry the country's paid-post label automatically (#Ad, #ad, #publi, PR) | Law |
| 10 | AI-made ads carry a visible label where the law requires it, and C2PA metadata where supported | Law and owner choice |
| 11 | A long-term holdout, its size chosen by the Calibration Engine as the smallest statistically valid group | Owner choice |

Where the engine chooses a number (restrictions 4 and 11, decision 18), the code still holds a safety bound derived
from the engine's own confidence, so a bug or bad data cannot send most traffic to untested ads or most people into
the holdout. Each bound has planted-bug tests (Gate 4). Holdout size comes from a recorded power calculation.

### H. Technical defaults the advisor keeps

The owner's answers to questions 3, 4 and 24 addressed the learning engine; three technical defaults from the reports
stand until the owner changes them: the calibration gate (calibration error and slice ratio, D07-07, D07-39), one
k-floor table in configuration that every report reads, and frequency counting for people without ads consent keyed
to a rotating ad-subject id deleted after 7 days. Contextual tiers: T0 (the moment only) for everyone, T1 behind its
own toggle.

## Consequences

- **Amended text.** ADR 0017 decision 5, ADR 0020 decision 3's first line, ADR 0022 decision 3's location line, ADR
  0023 decision 1 and `MONETIZATION_ENGINE.md` rules 1 and 2 now point here. Matrix rows D07-05, D07-09, D07-26,
  D07-31, D07-37 and D09-28 are reworded in this commit; none changes status.
- **Code that disagrees is changed in its wave, not now.** The source registry's never-read list and any test that
  refuses location change in the wave that builds D09-28. Gemini's property 11 and mutant M-AD-17 are rewritten so the
  planted bugs are "one ad per 3 cards" and "first ad at card 2" (`docs/standards/proposed/ml-ads/M10`, `M11`).
- **New controls.** The 161 mapped rows and NEW-AD-01 to 18 become matrix controls in the commit that starts Wave 4;
  until then they live in `docs/standards/proposed/ml-ads/M9-ads-controls.md` (ADR 0029).
- **Counsel first.** Tier 2 of the data panel, lead ads, location, special ad categories, creator labels, the AI-label
  rule and every market other than India go to counsel before code that depends on them ships. The questions are in
  `docs/research/ads-money/merged-report-1.md` section 7.
- **Not verified yet.** Meta's 75% daily figure appears in Meta's current help text as quoted by others; Meta's older
  Marketing API page says 25%. The builder confirms the current figure before D07-09 is built; the 7x weekly cap is in
  every source. The other unverified claims are listed in the merge sheet section 4.
