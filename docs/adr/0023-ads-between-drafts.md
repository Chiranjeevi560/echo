# ADR 0023: Ads between a person's drafts, like ads between Reels; three ad formats; draft accuracy

Status: Accepted, 2026-12-06, product owner decision ("the ads should be in between persons drafts only like ads
between reels"). It replaces one clause of ADR 0017 decision 5 ("no ads in private drafts ... never in drafts"). Every
other rule of ADR 0017 and every limit of ADR 0003 stands.

Amended by ADR 0028 (2026-12-07): one sponsored card per 4 to 5 drafts, none in batches under 5 or in slots 1 to 4, and no daily cap per person; the same-ad cap (D07-11) stays.

## Context

The draft deck is where people spend their time in Echo, so the owner wants ads there, the way Instagram places ads
between Reels. The owner showed the three formats Meta uses: a single image or video, a 4-image carousel grid, and a
6-image collection. The owner also asked that drafts always match what the person actually did, because a wrong draft
irritates people.

The advisor's caution, recorded with the decision: drafts are private and built from a person's own captures. An ad
that echoes the draft next to it ("you ordered biryani", then a food offer) feels like surveillance. Meta was sued over
exactly that feeling, and India's dark-pattern rules ban disguised ads. The closest Big Three precedent is Gmail.
Google places labelled ads between a person's private emails, and since 2017 has not chosen them from the content of
those emails. Echo follows that precedent.

## Decision

1. **Ads appear in the draft deck.** The limits:
   - at most one sponsored card per six drafts;
   - none among the first two drafts of a batch;
   - none when a batch has fewer than six drafts;
   - a daily cap per person.

   The rest of ADR 0017's placement rule stands: never in consent, settings or threads, and at most one per six cards
   in the Friends feed.
2. **An ad can never be mistaken for a draft or posted by accident.**
   - It is labelled "Sponsored" (ASCI, DSA Art. 26) and drawn with a visibly different frame.
   - The post gesture does nothing on it: swiping skips it.
   - It is never stored as a draft, in a wallet or on a feed card.

   This answers India's "disguised ads" dark pattern and the EU Digital Fairness Act direction.
3. **No reflection.** An ad in the deck is never chosen from the drafts or captures on that screen, or from the
   batch's items. Targeting follows ADR 0003 exactly:
   - personal interests only with ads consent, at the coarse level of the interest model;
   - contextual moments for everyone else;
   - never sensitive topics, extension data, health data, or forwarded-receipt details (ADR 0022).

   Ads never change which drafts are made or their order.
4. **Only for verified adults.** No ads reach a person whose adulthood is not established (D09-11).
5. **Three formats**, for the deck and the Friends feed: a single image or video, a 4-image carousel grid, and a
   6-image collection. Each has its own "Sponsored" label, a "Not interested" control, and an advertiser name.
6. **Draft accuracy.**
   - The facts in every draft come from the captured event itself (the title, the restaurant, the movie), never from a
     model's guess.
   - Models choose order and the fun line only, and drop the fun line below a confidence floor.
   - Every draft has a "This is wrong" control.
   - A template whose wrong-rate passes its limit turns itself off, and the rate is measured per template.

## Consequences

- **Changed controls:** D07-26 now covers the draft deck under decisions 1 to 4. ADR 0017 decision 5 keeps every other
  rule.
- **New controls:**
  - D07-37: ads in the draft deck (decisions 1 to 4, with tests for accidental posting, no reflection, the caps and
    the adult check);
  - D07-38: the three ad formats;
  - D06-27: draft accuracy (decision 6).
- **Waves:**
  - Ad serving is Wave 4 with the rest of the ad stack (R2 to R8).
  - Draft accuracy is Wave 5A, with the daily loop and the fun drafts (D05-24).
- **For counsel:** whether ads between private drafts change Echo's DPDP notice, and Apple's view under App Review
  5.1.1 and 5.1.2.
