# ADR 0022: Capture sources for young adults: four ways in, the app list, and what Echo never reads

Status: Accepted, 2026-12-06, product owner decision ("we add some other apps like Reddit, Letterboxd, BMS,
District, Zomato, Swiggy, FB ... write"), amended the same day ("the echo should track and automatically draft
accurate fun drafts"; "ok remove instagram"; "fb also remove ... email also no problem"): decision 7. Recorded before the rest of Wave 5A starts. It decides the source list that
ADR 0007 left open. ADR 0007 stays proposed for the parts that need accounts and the owner: the Apple and Google
developer programs, EAS builds, and the Play declaration for notification access.

Amended by ADR 0028 (2026-12-07): location leaves the never-read list, under the rules of ADR 0028 decision 10.

## Context

Echo is for adults only (ADR 0006). Its core audience is people aged 18 to 24, not teenagers. Most of them do not
mainly watch Netflix or Prime Video: their day is YouTube, Reels, music, food orders and movie tickets. The owner wants
these to become drafts too.

No phone lets one app read another. iOS blocks it entirely, and App Review 5.1.2(iv) bars even collecting which apps
a person uses. Android allows only what a person grants, under Play's sensitive-permission rules. Screen reading
through Accessibility is ruled out (ADR 0007). Apple, Google and Meta all use the same four doors, so Echo uses
exactly those.

## Decision

1. **Five ways in, and no others** (the fifth is decision 7).
   1. **Share to Echo:** the system share sheet, from any app, on iPhone, Android and the web. This is the universal
      default: no policy risk, no partner approval.
   2. **Account linking** through an official API, with the person's sign-in.
   3. **Now playing** on Android, from media sessions the person grants (ADR 0007).
   4. **Import** of an export file the person downloads from the service.
2. **The source list, verified per source when it is built** (marked *verify* where the research is from
   2026-12-06 and not re-checked against the provider's own documentation):

   | Source | Share | Link | Now playing | Import |
   |---|---|---|---|---|
   | YouTube | Yes | Liked videos and subscriptions only; the Data API has no watch history | Android | Google Takeout watch history |
   | Instagram | Not a source (owner, 2026-12-06): Meta gives no live access to any app; a shared Instagram link becomes a plain link draft | — | — | — |
   | Facebook | Not a source (owner, 2026-12-06), for the same reason as Instagram; a shared link becomes a plain link draft | — | — | — |
   | Songs | Yes | Apple Music (MusicKit), Spotify (5 testers, then 250k MAU; no training or ads, D09-26) | Android, any player that publishes (JioSaavn, Gaana, YouTube Music, Spotify) | Spotify data download |
   | Reddit | Yes | Saved and upvoted posts by OAuth; commercial use needs Reddit's agreement (*verify*) | No | Reddit data request |
   | Letterboxd | Yes | The API is invite-only; the person's public diary feed, after they prove it is theirs | No | Letterboxd export |
   | BookMyShow, District | Yes | No public API | Booking notifications (decision 7) | Forwarded ticket emails (decision 7) |
   | Zomato, Swiggy, Blinkit | Yes | No public API | Order notifications (decision 7) | Forwarded order emails (decision 7) |
   | JioHotstar (cricket, IPL), Netflix, Prime Video | Yes | No public API | Android (*verify* which apps publish titles) | Netflix viewing-activity CSV |
   | Steam | Yes | Steam Web API, public profile | No | No |
   | Podcasts, books, games such as BGMI or Valorant | Yes | No | Android (podcasts) | No |

3. **Never read:**
   - email inboxes: Gmail's restricted scope needs a paid security assessment, and an inbox holds far more than Echo
     needs (the only email Echo receives is what the person forwards under decision 7);
   - location, from Uber, Rapido or Google Maps;
   - health or fitness data, from Strava or Health apps;
   - SMS;
   - the screen, through Accessibility;
   - which other apps a person has or uses, for analytics or ads (Apple 5.1.2(iv)).

   A source registry refuses these, with a test.
4. **One source registry.** Each source is listed with:
   - its allowed ways in;
   - its data-use rules (D09-26);
   - whether its items can ever feed ads (ADR 0003);
   - its retention;
   - its sensitivity.

   Food orders, for example, can hint at religion or health. Echo never infers those (D05-04 and D09-02), and food
   orders feed ads only in aggregate, as ADR 0003 allows.
5. **Safety of every way in:**
   - **Share payloads** are parsed per source and never fetched blindly. Any server-side fetch goes through the SSRF
     guard (D08-13).
   - **Imported files** are bounded and checked for zip bombs and malformed data. The raw file is deleted after
     parsing.
   - **Linked accounts** store encrypted tokens, can be revoked in one tap, and are cleared by `delete_me`.
   - **A public feed** such as Letterboxd's is used only after the person proves it is theirs, with a one-time code
     placed in their profile, so no one can attach someone else's diary.
6. **Consent and the bar.** Every way in is behind Personalization consent (ADR 0003), stops in Ghost Mode, and is
   listed in `export_me`. All of it is built behind ports with local fakes (the autonomy rule), so real keys drop in
   with no code change. It follows Apple's App Review 5.1.1 and 5.1.2, Google Play's User Data and permissions
   policies, and each provider's developer terms.

7. **Automatic orders and tickets: a "Connect your apps" screen** (owner amendment). One screen in Echo turns each source on
   once; after that, drafts appear with no tap.
   - **Reddit:** sign in once; saved and upvoted posts arrive through Reddit's API, on every platform.
   - **Forwarded receipts (the fifth way in), on iPhone, Android and the web:** Echo gives each person a private
     forwarding address and guides them, in about three taps, to add one email filter that forwards only order and
     ticket emails from Zomato, Swiggy, Blinkit, BookMyShow and District (sender list *verify* per app). The pattern is
     TripIt's and Expensify's "forward your plans or receipts to us". Echo:
     - never sees the inbox;
     - accepts mail only from the listed senders, with SPF and DKIM passing; *(amended by ADR 0026 decision 7: aligned DKIM is required, SPF alone is never enough, ARC only from an allowlisted sealer, manual forwards refused; amended again by ADR 0034, 2026-12-22: no ARC seal counts)*
     - keeps only the fields a draft needs (restaurant, dish, movie, show time, seats), never the address, payment or
       phone number;
     - deletes the raw email at once;
     - shows the provider's forwarding confirmation code to the person;
     - lets the person rotate or turn off the address in one tap;
     - clears the address and every forwarded item on `delete_me`.
   - **Android order and booking notifications:** with the notification access already asked for now playing, Echo
     reads notifications only from an allowlist of apps. Everything else (messages, one-time codes, banking) is dropped
     on the device and never stored or sent.
   - **Fun drafts:** each source has tested copy templates ("Biryani #3 this week. Paradise owns you."). The copy
     follows these rules:
     - it never guesses health, religion or other sensitive traits from orders (D05-04, D09-02);
     - it never shames (D09-24);
     - every draft stays private until posted and can be edited or skipped.
   - **Not automatic:** YouTube on iPhone covers liked videos only. Instagram and Facebook are not sources.

## Consequences

- **New matrix controls:**
  - D05-17 Share to Echo from the listed apps;
  - D05-18 the source registry;
  - D05-19 account linking;
  - D05-20 history imports;
  - D05-21 proven public feeds;
  - D09-28 sources Echo never reads;
  - D05-22 forwarded receipts, D05-23 Android notification allowlist, D05-24 the "Connect your apps" screen and fun
    draft copy.

  D02-12, D02-13 and D03-06 (the share receivers) are the platform half of D05-17.
- **Waves:**
  - The parsers, the registry, the imports and the linking port with fakes are Wave 5A, after card styles.
  - Real accounts, real keys and device testing wait for the owner's accounts (ADR 0007's build order, step 1).
- **For counsel:** Reddit's commercial terms, Letterboxd's API access, and whether Meta's and Google's export files
  may be parsed for drafts. All of these are covered by law map question 17 (other apps' data).
