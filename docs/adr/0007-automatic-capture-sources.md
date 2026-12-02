# ADR 0007: Automatic capture — what each platform allows, and the build order

Status: **proposed**. Needs the product owner's decision. Date: 2026-12-02.
Research done on 2026-12-02 with web search. Every claim marked *unverified* must be checked against the provider's
own current documentation before code depends on it.

## What the product owner asked for

Automatic capture of what a person watches and listens to: Netflix, Prime Video, YouTube videos, songs, and time
spent on Reels. Apple Health and Health Connect are set aside for a later phase.

## The short answer

| What | iPhone | Android | Computer (Chrome extension) |
|---|---|---|---|
| Songs | **Automatic** via Apple Music (MusicKit). Spotify only for 5 people for now (see Spotify) | **Automatic** for any player that publishes what it plays | **Automatic** (Spotify, YouTube Music: already built) |
| YouTube videos | **One tap** (Share button). Account route probably closed for India | **Automatic** if the YouTube app publishes the title (to test) | **Automatic** (already built) |
| Netflix | **One tap**, plus **history import** from Netflix's own download | **Automatic** if the Netflix app publishes the title (to test) | **Automatic** (already built) |
| Prime Video | **One tap**, plus history import if Amazon's download allows | **Automatic** if the app publishes the title (to test) | **Can be added** |
| Time on Reels | **Not possible to send to Echo.** Instagram time can only be *shown on the phone* | **Automatic: total Instagram time.** Reels alone: not allowed | **Can be added** for instagram.com/reels |

**iPhone is the limit, and it is Apple's rule, not an engineering gap.** Android and the computer cover nearly
everything. Every iPhone app faces the same rules; working around them (screen reading, device-management profiles,
VPN inspection) gets an app removed from the App Store.

## iPhone

- **No access to other apps.** iOS gives no app what is played inside YouTube, Netflix, Prime Video or Instagram.
- **Screen Time (DeviceActivity / Family Controls).** Apple states the report extension runs in a sandbox and its data
  does not leave it: the app can *display* usage, but cannot read it, save it or send it to a server. Developers
  confirm the numbers never reach shared storage. Using Family Controls also needs a special entitlement Apple must
  approve. **Use:** an optional on-phone "your week" view only. It cannot feed cards, drafts or friends.
- **Apple Music: automatic.** `GET /v1/me/recent/played/tracks` returns the person's recently played songs with their
  permission (a Music User Token). Needs the Apple Developer Program. *Unverified:* how far back history goes (forum
  reports suggest small pages, about 10 per request) and some storefront gaps reported by developers.
- **Share button (Share Extension): one tap** from YouTube, Spotify, Netflix, Prime Video and Safari, as the blueprint
  plans. Buildable in Expo with a config plugin (`expo-share-intent` or `expo-share-extension`) and an App Group.
  Needs a development build (EAS), not Expo Go. Known catch: EAS credential setup expects a single extension target.

## Android

- **What is playing: automatic.** With the person's permission for notification access, an app can read the active
  media sessions: app, title, artist, play/pause. Coverage depends on what each app publishes: Spotify and YouTube
  usually publish titles; **Netflix and Prime Video must be tested on real devices**. Google Play treats notification
  access as sensitive: the declaration form must tie it to Echo's core, visible purpose. *Unverified:* the exact Play
  policy text for notification access.
- **Time per app: automatic.** Usage access (`PACKAGE_USAGE_STATS`) gives minutes per app, so total Instagram time,
  YouTube time and so on. The person turns it on in system Settings, not an in-app prompt. Play requires a
  declaration for sensitive permissions. **Reels alone cannot be separated** from other Instagram time.
- **Screen reading is ruled out.** Google Play limits the Accessibility API to apps whose core purpose is helping
  people with disabilities, requires disclosure and consent otherwise, and suspends apps that hide their use. Using
  it to read Reels or titles would breach that.
- Testing needs an Android phone; an Android build installs directly from EAS without the Play Store.

## Computer (Chrome extension)

Already automatic on YouTube, YouTube Music, Spotify and Netflix (`apps/extension/src/manifest.json`). Can add
Prime Video and Instagram (time on `/reels`). ADR 0003 holds: the extension runs only on listed media sites and its
data never feeds ads (Chrome Web Store Limited Use).

## Account connections and history imports

| Service | Automatic connection | Import of past history |
|---|---|---|
| Spotify | Development mode: **5 allowlisted people**, and the app owner needs Premium. Wider access since May 2025 only for registered businesses with **250,000+ monthly active users** (reported; *verify*). So: owner and testers only, until Echo is large | Spotify's own data download (manual) |
| YouTube | The YouTube Data API **cannot read watch history** (Google says so). The Data Portability API can (`myactivity.youtube`, renewable 30 or 180 days, one export per day), but launched for the **EEA only** under the DMA. *Verify* whether India is now included | Google Takeout file (manual) |
| Netflix | **No public API.** Unofficial tools scrape internal endpoints; that likely breaks Netflix's terms, so Echo will not | **Yes:** "Download all" on each profile's Viewing activity page gives a CSV |
| Prime Video | No public API found | Amazon's data request (manual; *verify* contents) |
| Instagram | No API for viewing or Reels time | Meta "Download your information" (manual; *verify* contents) |

**History import** (a person uploads the file a service gave them) works on every platform, needs no partner
approval, and gives Echo months of past behavior to learn a person's usual pattern from on day one.

## Proposed build order

1. **Real builds.** Hosting and a domain; Apple Developer Program ($99 a year); Google Play account ($25 once);
   EAS development builds on the owner's phones. Needed by everything below.
2. **Android capture.** Media sessions and usage time, behind Personalization consent, with the Play declarations.
   Test which apps publish titles. Biggest automatic coverage.
3. **iPhone.** Share Extension (one tap) and Apple Music (automatic).
4. **History imports.** Netflix CSV and Google Takeout first; Spotify, Amazon and Meta files after checking their formats.
5. **Extension.** Add Prime Video and Instagram Reels time.
6. **Later, if allowed:** Spotify beyond 5 people; YouTube Data Portability if available where Echo's users live;
   an on-phone Screen Time view.

## Rules that follow (ADR 0003 still applies)

- Nothing is captured until the person turns on Personalization; refusing stays as easy as accepting.
- Each permission (notification access, usage access, Apple Music) is asked at the moment its feature is turned on,
  with a plain explanation, and can be turned off in Echo and in system Settings.
- The blocklist applies to every source. Sensitive items need their own consent and never reach ads.
- No scraping of private endpoints, no screen reading, no device-management or VPN tricks.
- App Tracking Transparency is needed only if this data is linked with other companies' data for ads (Partner purpose).

## Decisions needed from the product owner

1. Accept this build order, or change it.
2. Start step 1 (hosting, domain, Apple Developer Program, Google Play account), which costs money and needs your accounts.
3. Get an Android phone for testing step 2 (any recent one), or test Android in a cloud device service.

## Sources

- Apple Screen Time report sandbox: [Apple forums: is Screen Time trapped inside DeviceActivityReport](https://developer.apple.com/forums/thread/817516), [Time After (Screen) Time, part 2](https://letvar.medium.com/time-after-screen-time-part-2-the-device-activity-report-extension-10eeeb595fbd), [DEV: a 4 MB app blocker](https://dev.to/diana_novas/how-i-built-a-4mb-ios-app-blocker-to-stop-doomscrolling-2hkp)
- Apple Music history: [Apple Music API: get recently played tracks](https://developer.apple.com/tutorials/data/documentation/applemusicapi/get-v1-me-recent-played-tracks.md), [Apple forums: tracks missing from history](https://developer.apple.com/forums/thread/845320)
- Spotify limits: [Spotify: updating the criteria for extended access](https://community.spotify.com/t5/Spotify-for-Developers/Updating-the-Criteria-for-Web-API-Extended-Access/td-p/6920661), [iTechGuides: Premium owner and 5-user limit](https://www.itechguides.com/spotify-changes-developer-mode-api-to-require-premium-accounts-and-limit-test-users/)
- YouTube: [YouTube Data API revision history](https://developers.google.com/youtube/v3/revision_history?hl=en), [Data Portability: My Activity schema](https://developers.google.com/data-portability/schema-reference/my_activity), [Data Portability: time-based access](https://developers.google.com/data-portability/user-guide/time-based), [MSPowerUser: launched for the EEA](https://mspoweruser.com/google-launching-its-data-portability-api-for-dma-easy-transfer-of-data-to-third-party-apps-and-services/)
- Android: [NotificationListenerService reference](https://developer.android.com/reference/android/service/notification/NotificationListenerService), [Play: permissions that access sensitive information](https://support.google.com/googleplay/android-developer/answer/16558241?hl=en), [Manifest.permission reference](https://developer.android.com/reference/android/Manifest.permission), [Play: Accessibility API policy](https://support.google.com/googleplay/android-developer/answer/10964491?hl=en)
- Netflix: [Netflix help: viewing history](https://help.netflix.com/en/node/101917)
- Share extension in Expo: [expo-share-intent](https://npmjs.com/package/expo-share-intent), [expo-share-extension docs](https://docsearch.algolia.com/mcp/docs/repo/maxast/expo-share-extension)
