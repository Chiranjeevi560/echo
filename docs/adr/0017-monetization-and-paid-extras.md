# ADR 0017: Monetization engines, a free launch, and optional paid extras later

Status: Accepted, 2026-12-04, product owner decision (his words: "allow paid extras but first lets launch as free and
implement all these"). Recorded 2026-12-05 at the Wave 2C boundary. Narrows the blueprint's Layer 10. Makes one
exception to ADR 0015 section 2. ADR 0003's purposes, consent defaults and limits are unchanged.

Amended by ADR 0028 (2026-12-07): ad spacing (one per 4 to 5 cards), products per card (1, 4 or 6) and premium (cosmetic and functional; export, delete and privacy free forever).

## Context

The blueprint (Layer 10) promised that consumers pay nothing, ever, and that all revenue comes from businesses
(Layers 53, 59 and 60). The owner asked for the most efficient monetization Echo can have, Instagram-style ads
included, within the law, and appointed the advisor chat as monetization officer. Echo sells attention, moments and
aggregate insight; it never sells or hands over data about a person (DPDP Act, ADR 0003). The full design is
`docs/MONETIZATION_ENGINE.md`; the legal basis for session signals is `docs/legal/SESSION_SIGNALS.md`.

## Decision

1. **Launch free.** Echo launches with every feature free. No purchase exists at launch.
2. **Optional paid extras after launch.** Cosmetic only (premium card themes, extra Echo Wrapped styles and similar).
   Posting, friends, collisions, threads, privacy controls, export and deletion are never behind a payment. Bought
   through Apple and Google in-app purchase, as their rules require for digital goods. This narrows Layer 10 from
   "users never pay" to "users never have to pay".
3. **The one exception to "flags default on" (ADR 0015).** `FF_PAID_EXTRAS` ships with an explicit off row, because
   the owner's same-day instruction "first launch as free" is the more specific decision. A test proves a fresh
   database has it off while every other flag is on. Only the owner turns it on. No other flag may copy this
   exception without its own owner decision in an ADR.
4. **Ten revenue engines are built**, each in its wave and behind its kill switch (on by default under ADR 0015,
   each still needing the person's consent where it uses personal data): affiliate links (D07-17), sponsored card
   themes (D07-21), sponsored cards in the Friends feed (D07-05, D07-26), moment auctions for every user (D07-22),
   product catalogue ads (D07-31), collision commerce (D07-23), personalised ads with consent (D07-11, D07-12,
   D07-28), Culture Radar (D07-19), artist insights and sponsored Echo Wrapped (D07-24, D07-25) and the partner
   exchange (D07-14). The machine learning behind them (content understanding, interest model, retrieval, ranking,
   exploration, the model ladder) is D06-18, D06-19 and D07-28 to D07-35; each model sleeps until its data threshold
   is met, then runs in shadow, then serves only after it wins an A/B test.
5. **Rules that never bend:** at most one sponsored item per six feed cards and never in consent, settings or
   threads (D07-26); ads in the draft deck only as ADR 0023 allows (owner decision 2026-12-06, replacing "no ads in
   private drafts"); ads never change organic ranking (D07-01, D07-02); never sensitive
   topics, extension data or health data; always labelled "Sponsored" (ASCI); personal targeting only with ads
   consent and contextual moment ads for everyone else; nothing about a person leaves Echo except to a partner under
   partner consent, without `Sec-GPC: 1`, and with Apple's tracking permission on iOS; never fingerprinting.

## Consequences

New matrix controls D05-14 to D05-16, D06-18, D06-19, D07-21 to D07-36 and D09-20 to D09-23; crosswalk rows R1 to
R12. The privacy policy and store labels must list purchases once paid extras turn on. Apple and Google keep 15 to 30
percent of in-app purchases. Open questions for counsel and the owner are in `docs/MONETIZATION_ENGINE.md` §15 and
`docs/legal/SESSION_SIGNALS.md` §6.
