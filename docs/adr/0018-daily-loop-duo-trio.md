# ADR 0018: The daily loop: draft batches through the day, a posting score, the 9 PM summary, Duo and Trio

Status: Accepted, 2026-12-05, product owner decision ("Yes, write ADR 0018"). Recorded at the Wave 2C to 5A
boundary. Changes the blueprint's "drafts open at 9 PM; post one today, or none" and the Tonight screen of
`prototype/echo.html`. ADR 0003 (consent, telemetry and ads limits) and ADR 0007 (capture sources, still proposed)
are unchanged.

## Context

The owner's words: "the day starts, echo tracks what the user is doing automatically and every 3 or 4 hours echo
automatically makes drafts and he gets a notification to review the drafts and post them to keep some score like
snap has ... at 9 PM he gets to post the summary drafts ... apart from these he will get [a notification] if any
friends collided with his drafts, and two friends can be duo and three friends can be trio." The aim is a loop that
brings people back through the day, not only at 9 PM. The advisor added guardrails from what Apple, Google and Meta
do, which the owner accepted with the decision.

## Decision

1. **Capture all day, only with consent.** Nothing is captured until the person turns on Personalization
   (ADR 0003); sources are those of ADR 0007.
2. **Draft batches.** Every 3 to 4 hours of the person's local day (four windows, for example about 12:00, 15:30 and
   19:00, then the 9 PM summary) Echo turns new captures into private drafts. A window with nothing new makes no
   batch and sends nothing. Drafts stay private until posted, and expire as today.
3. **One notification per batch**, never one per draft: "Your drafts are ready". The person posts what they like and
   skips the rest.
4. **The 9 PM summary.** A summary draft of the whole day is built before 9 PM and offered at 9 PM.
5. **The posting score.** Each day with at least one post adds to a score shown on the You page. It never punishes:
   a missed day can be restored (one free restore a week), no message shames a loss, the score is never shown to
   others as a ranking. Echo is for adults only (ADR 0006); if people under 18 are ever admitted, the score is off
   for them (DPDP Act s. 9: no tracking or behavioural monitoring of children), and the code checks this now.
6. **Social moments, each its own notification type:** a friend collision ("You and Rahul both started Prison
   Break"); **Duo** (two friends with matching taste; the feature called Taste Twin is renamed Duo everywhere); and
   **Trio** (three friends with matching taste). Duo and Trio keep Taste Twin's rules: mutual reveal, never with a
   blocked person, a 30-day cooldown, no re-match after a block (D06-08, D10-06, D10-15).
7. **Notification guardrails.** At most 5 notifications a day from all types together, except a collision with a
   friend the person chose to hear about; none in quiet hours (22:30 to 08:00 local by default, editable); after
   3 ignored in a row, batches stop notifying until the person opens Echo; each type can be turned off in Echo and in
   system Settings; no notification text names sensitive items. Later, an uplift model trims notifications that do
   not help (D06-15, D14-13).
8. **Friends' feed stays calm.** A person may post several times a day; the Friends feed shows one card per friend
   per day, with that day's posts stacked inside it. The charter invariant "one card per friend per local day"
   (ADR 0001 correction 4, D06-04, D11-06) now means one card in the feed, not one post. The database rule that
   allows one card a day per person (D06-04) is replaced in the same commit that builds stacking, with its own
   concurrency test; until then it stays as it is.
9. **Two wallets for posted cards** (owner, same day: "the posted cards are in their wallet and there are two
   wallets, one for the day and another one is all cards ... if a user wants to delete them they can too"). There is
   no limit on posts a day. Every card a person posts goes into both of their own wallets: **Today** holds that
   local day's posts and starts empty each local day; **All cards** keeps every card they have posted, for as long
   as they keep it. The wallets are private to their owner. A person can delete any card from either wallet;
   deleting removes the card everywhere it appears (Friends feed, collisions, share pages), with the five-second
   undo of D02-07, and the deletion reaches backups and search within the retention rules. A card that only leaves
   Today at the day's end is not deleted.

## Consequences

- New matrix controls: D01-15 draft batches by local time window; D01-16 the 9 PM summary; D01-17 the posting
  score with restore and the under-18 rule; D01-18 several posts a day, one feed card per friend per day; D01-19 the Today and All cards wallets with deletion; D02-23
  the notification policy (cap, quiet hours, back-off, per-type switches, one per batch); D06-22 Trio. D06-08,
  D10-06 and D10-15 are renamed from Taste Twin to Duo (D10-15 covers Trio too). D02-15 widens from the
  9 PM reminder to the notification policy. D09-24 (dark-pattern audit) now covers the score and every notification
  type, because "nagging" is one of India's 13 listed dark patterns.
- Waves: batches, the summary, the notification policy, the score, stacked feed cards and the wallets are launch work (Wave 5A,
  after the items already scheduled); Duo and Trio come with the taste model (Wave 3). Each is built behind a
  kill-switch flag that defaults on (ADR 0015), and every new table is wired into the six-gate checks (`CLAUDE.md`).
- The prototype's Tonight screen changes from "Drafts open at 9 PM" to the latest batch; the prototype is updated in
  the same commit as the screen, so the fidelity tests compare against the new design.
- Counsel checks the name "Duo" in the trademark search already planned for "Echo" (Google used Duo for a calling app
  until 2022).
