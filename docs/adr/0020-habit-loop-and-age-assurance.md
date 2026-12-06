# ADR 0020: The habit loop: seventeen small mechanics, the guardrails that keep them lawful, and age assurance as a launch blocker

Status: Accepted, 2026-12-05, product owner decision ("all six and make something new ... these should not clutter the
UI"; "here onwards everything should be Apple and Google and Meta standard"). Recorded at the Wave 5A boundary
(after slice 3). Builds on ADR 0018 (the daily loop). ADR 0003 (consent, telemetry and ads limits), ADR 0015 (flags
default on) and ADR 0017 (monetization) are unchanged.

Amended by ADR 0028 (2026-12-07): the line "no endless feed and no autoplay" is replaced for adults (EU and similar markets keep autoplay off and the feed capped); the other lines stand.

## Context

The owner wants Echo to be as habit-forming as the best consumer apps, through many small mechanics, none of which
clutters the interface. Retention is the base of the revenue plan (ADR 0017). The advisor proposed six mechanics and
the owner accepted all six and asked for more; the advisor added eleven, all built from the person's own real
activity.

The same day, the verified world law map (`docs/legal/GLOBAL_LAW_MAP.md`) showed that the legal room for these
mechanics depends on age. Streaks and engagement-driving notifications are what Brazil's ECA Digital, the UK Online
Safety Act children's codes, Australia's minimum-age law and the proposed EU KIDS Act (Art. 8 and 9) target. An 18+
app escapes that scope only if it can show its users are adults. A self-declared checkbox no longer does (Brazil bans
it; Australia, Indonesia, Turkey and the UAE expect real age assurance; California treats the app-store age signal as
actual knowledge from 1 January 2027). The juries that found Meta and YouTube negligent in 2026 ruled on design, not
age, so the guardrails below apply to adults too.

## Decision

1. **Seventeen mechanics, each in a surface that already exists.**
   - From the advisor's first six:
     - **friend streaks:** two friends who both post on the same day; a missed day can be restored, and no copy
       shames a loss;
     - **reactions:** "echoed your card";
     - **the 9 PM collision reveal;**
     - **milestones** at 7, 30, 100 and 365 days, with a shareable card;
     - **a weekly recap and a monthly Wrapped** from the All cards wallet;
     - **contact-based invites** at sign-up.
   - The eleven added:
     - **Echoes:** influence credit, for example "Rahul started Prison Break after your card";
     - **daily rings:** Post, React and Collide, on the Tonight tab icon;
     - **rare cards:** earned from real data, never random and never paid. Examples are a first listen to an artist,
       a 100th play, and a 3 AM session;
     - **taste sky:** a small ring per card on the You header;
     - **On this day:** a memory from the All cards wallet;
     - **Waves:** three or more friends on the same thing;
     - **the 9 PM guess:** guess a friend's top moment before the reveal;
     - **monthly taste labels,** such as "Night-owl listener";
     - **Duo chemistry:** a level that grows with time;
     - **free festival card frames;**
     - **the post reward moment:** ring pulse, haptic and sound.
2. **No clutter.**
   - No new tab.
   - At most one badge dot on the whole app.
   - Every mechanic lives in a surface that already exists: Tonight, Friends, Log, You, compose, share, or the
     notification policy.
3. **Lines that never bend:**
   - no endless feed and no autoplay;
   - no fake alerts or fake countdowns;
   - no copy that punishes or shames a loss;
   - no public ranks or leaderboards;
   - no random or paid rewards (no loot boxes; Brazil's ECA Digital bans them, and Apple requires disclosed odds);
   - every notification stays inside ADR 0018's cap, quiet hours and back-off.

   These lines follow India's 13 listed dark patterns (nagging, false urgency, confirm-shaming), the 2026 US jury
   verdicts on design, the EU Digital Fairness Act direction, and App Store and Play review. They stay even if
   pressed, and `D09-24` audits each mechanic against them.
4. **Each mechanic is a kill switch and an experiment.**
   - Each mechanic sits behind its own flag, on by default (ADR 0015).
   - Each is A/B tested against D1, D7 and D30 retention, with a guardrail metric: a periodic "Was today's Echo worth
     it?" prompt, and a stop rule if it falls.
   - A mechanic that raises opens but lowers "worth it" is turned off. This is how Meta's "meaningful social
     interactions" change and Google's Digital Wellbeing work judge engagement.
5. **Standards for the craft:**
   - **Motion:** WWDC *Designing Fluid Interfaces* (interruptible springs that start from the on-screen value and
     carry velocity) and the Material 3 motion system.
   - **Haptics:** Apple HIG *Playing haptics*, Core Haptics, and Android's haptics design principles.
   - **Sound with haptics:** the audio-haptic rules of causality, harmony (same frame) and utility.
   - **Reduced motion:** cross-fades instead of motion when reduced motion is on.
   - **Models:** Google's *Rules of Machine Learning*. Each model-backed mechanic (Echoes, taste labels, Duo
     chemistry) launches first as a simple, tested heuristic, logs its features, and is replaced by a model only after
     an A/B win, with training-serving skew checks.
   - **Recommender explanation:** EU DSA Art. 27 and 38: each card and label can say why it was shown.
   - **Contacts:** Apple 5.1.1 and Google Play's User Data policy. Show a prominent disclosure first; upload only
     hashed numbers; never store anyone who is not a user; delete matches that are not used.
6. **Age assurance becomes a launch blocker.** D09-11 changes from "blocked on a decision" to work. The decision
   (adults only, ADR 0006) stands; what changes is that adulthood must be shown, not declared. The port has layers:
   - the store signal first: Apple's Declared Age Range and Google's Play Age Signals;
   - then the 18+ declaration;
   - then stronger checks where a market requires them, such as facial age estimation, ID or eKYC (e-Devlet in
     Turkey).

   The port also follows these rules:
   - Any internal sign of a minor overrides the store signal and stops processing.
   - Age data is walled off from ML, analytics and ads, and deleted after use (Google's Play terms, Texas SB 2420).
   - It follows ISO/IEC 27566-1:2025.
   - It is built behind a port with a local fake (the autonomy rule in `CLAUDE.md`); vendors come later.
   - No mechanic in decision 1 reaches a person whose adulthood is not established. They get the calm defaults.
7. **Data from other apps and services.**
   - **A per-source data-use matrix governs every capture source:**
     - Spotify's Developer Terms v10 ban training models on Spotify content and building ad profiles from it, and
       extended access needs 250,000 monthly users;
     - Apple Music artwork may be shown only in playback contexts;
     - Apple 5.1.2(iv) bars collecting which other apps a person uses for analytics or ads.

     Captured items are tagged with their source, and the purpose check (D09-21) refuses a use the source forbids.
   - **Counsel confirms that reading now-playing data is allowed** (law map question 17) before capture ships beyond
     the local fake.

## Consequences

- **New matrix controls:**
  - mechanics D01-20 to D01-32, and the guardrails D01-34 (D01-33 is ADR 0021);
  - models D06-23 Echoes, D06-24 taste labels, D06-25 Duo chemistry, D06-26 the Rules of ML discipline;
  - D14-15 contact invites; D02-24 motion and haptics;
  - D09-25 the global law map and market entry gate, D09-26 the per-source data-use matrix, D09-27 capture within
    store rules.
- **Changed controls:**
  - D09-11 moves from `EXTERNAL_BLOCKED` to `NOT_STARTED` as the layered age-assurance port;
  - D09-24 covers every mechanic;
  - D13-12 follows ADR 0019.
- **Waves:**
  - All of it is Wave 5A, after the review findings and the items already scheduled, with D09-11 first because the
    mechanics depend on it.
  - Duo chemistry needs Duo (Wave 3), so D06-25 is Wave 3.
  - The heuristic versions of Echoes and taste labels are Wave 5A; their models come later.
- **The prototype** gains each mechanic in the same commit as the screen, so the fidelity tests compare against the
  new design.
- **For counsel:**
  - whether the 18+ app with working age assurance is outside "likely to be accessed by minors" in Brazil, the UK and
    Australia (law map question 7);
  - whether streaks survive the KIDS Act if it passes.
