# Echo: tracking everything, legally (research memo)

Written 2026-12-04 for the product owner and, later, Echo's lawyer. This is research, not legal advice: the author is
not a lawyer. Each verdict says how sure it is and what counsel must confirm. It supports ADR 0003 (Meta-grade
first-party telemetry) and the owner's 2026-12-04 decisions (all features and ads on by default, consent unchanged).

## 1. The idea

A widely shared reverse-engineering post (scalewithpb, Instagram, Nov 2026) shows Instagram's Android app computing
about 642 "session signals" (battery %, charging, low-power mode, dark mode, font size, phone temperature,
headphones, volume, scroll-backs, in-app screenshots, time since last touch including sleep, an "ad repetition
fatigue" counter) and attaching them to Reels ad requests. The post's claims are unverified by us, but they match
what Meta's own privacy policy discloses: it lists device characteristics such as battery level and signal strength.

The lesson is not "Instagram hides this". It is: **Meta collects this openly, discloses it, and gets consent where
the law asks**. Echo can do the same.

## 2. Verdicts

| # | Question | Research verdict | Confidence | Counsel must confirm |
|---|---|---|---|---|
| V1 | May Echo collect device and session signals at all? | Yes, inside its own app, for disclosed purposes. Nothing in DPDP, GDPR or store rules bans in-app context signals as such | High | Purposes and wording |
| V2 | Do they need consent? | **India (DPDP):** signals linked to a signed-in person are personal data; consent with an itemized notice, limited to what is necessary for the stated purpose. **EU (ePrivacy Art. 5(3)):** reading information from the device needs consent unless strictly necessary for the service the person asked for; EDPB Guidelines 2/2023 read this broadly. **So:** essential and security signals without consent; personalization and ads signals only after the person agrees | High for the rule, medium for "strictly necessary" edges | Which signals count as essential |
| V3 | May signals be attached to ad requests? | Yes for Echo's **own** ad system, under ads consent. Sending them to outside partners (OpenRTB) is "sharing" and, on iOS, can be "tracking", so it needs the partner purpose, `Sec-GPC` honoured, and Apple's App Tracking Transparency prompt | High | Partner contracts |
| V4 | Anything Apple forbids even with consent? | **Fingerprinting**: combining device signals to identify or re-identify a device or person is prohibited by Apple's developer agreement whatever the consent. Some APIs (system boot time, disk space, user defaults and others) are "Required Reason APIs" and must be declared in `PrivacyInfo.xcprivacy` with an approved reason; apps without it are rejected since 1 May 2024 | High | - |
| V5 | Anything Google forbids? | Linking persistent hardware ids (IMEI, IMSI, SIM serial) to personal data; collecting the installed-apps list without prominent disclosure and consent; mis-stating the Data safety form. Prominent in-app disclosure must come **before** consent, and tapping away is not consent | High | - |
| V6 | May signals feed ads about sensitive things? | No. Health, religion, sexuality, politics and similar may not be used for ad targeting (GDPR Art. 9, DSA Art. 26(3)); Echo's ADR 0003 already blocks it | High | - |
| V7 | How long may Echo keep them? | DPDP Rule 8 and its schedules: erase once the purpose is served, with a 48-hour notice before inactivity erasure; Rule 6: keep security logs at least one year. Rules 6 to 8 take full effect in May 2027 (rules notified 13 Nov 2025) | Medium (secondary sources disagree on details) | The exact periods from the Gazette text |
| V8 | Breach duty if signal data leaks? | DPDP Rule 7: tell affected people and the Data Protection Board without delay, detailed report within 72 hours; CERT-In's 6-hour rule for cyber incidents | Medium | Both clocks |
| V9 | What got Meta fined, so Echo avoids it? | Forcing consent for personalized ads into the terms (Irish DPC, EUR 390M, Jan 2023); "pay or consent" under the EU DMA (EUR 200M, Apr 2025). Both are about **how consent is obtained**, not about what is collected | High | - |

## 3. What Echo should collect

Values are **bucketed** (battery in 10% steps, volume in 5 steps), so they help ranking but cannot fingerprint a
device. Signals never build a device id. All are first-party, in Echo's own app, and appear in `export_me()`.

Tiers: **E** essential (no consent; reliability and security), **P** personalization consent, **A** ads consent
(first-party ads), **X** partner consent plus ATT on iOS (sent outside Echo).

| Signal (Instagram-style name) | Echo | Tier | iOS source | Android source | Notes |
|---|---|---|---|---|---|
| App version, OS version, device model class | Yes | E | Bundle, `UIDevice` | `Build` | Crash triage |
| Network class (wifi, cellular, offline) | Yes | E | `NWPathMonitor` | `ConnectivityManager` | Adapt media quality |
| Battery level (bucket), charging, low-power mode | Yes | P | `UIDevice.batteryLevel`, `ProcessInfo.isLowPowerModeEnabled` | `BatteryManager`, `PowerManager` | `expo-battery` works in Expo Go |
| Thermal state | Yes | P | `ProcessInfo.thermalState` | `PowerManager.getCurrentThermalStatus` | Needs a small native module |
| Dark mode, font scale, reduce motion | Yes | P | Trait collection, `UIContentSizeCategory` | `Configuration` | Also used to render correctly (E for that use) |
| Headphones connected, output route | Yes | P | `AVAudioSession.currentRoute` | `AudioManager.getDevices` | No permission needed |
| Output volume (bucket) | Yes | P | `AVAudioSession.outputVolume` | `AudioManager.getStreamVolume` | |
| Day of week, weekend, local hour | Yes | P | Server clock plus zone | Same | Computed on the server |
| Time since last engagement, including sleep | Yes | P | **Server timestamps** | Same | Compute on the server; avoids the boot-time Required Reason API |
| Scroll reversals, max scroll depth, dwell, pauses, replays, rapid surface switches, foreground resumes, background duration | Yes | P | App events | App events | Already in the event catalogue (D05); add the missing counters |
| In-app screenshots | Yes | P | `userDidTakeScreenshotNotification` | Android 14+ `ScreenCaptureCallback` (`DETECT_SCREEN_CAPTURE`, normal permission) | `expo-screen-capture` |
| Ad repetition fatigue, exits after an ad | Yes | A | App events | App events | Wave 4 |
| Session context attached to Echo's own ad requests | Yes | A | - | - | Wave 4 |
| Session context sent to outside ad partners | Coarse only | X | ATT prompt first | - | Wave 4, `FF_ADS_PARTNER_EXCHANGE` |
| Installed apps list, clipboard, contacts, precise location, microphone, IMEI | **No** | - | - | - | Store policy risk and not needed |
| Combining signals into a device fingerprint | **Never** | - | - | - | Apple bans it outright |

## 4. Wording to draft (for counsel to review)

**Privacy policy, "Device and session information":** "When you use Echo we collect information about your device
and how you use the app, such as app and OS version, connection type, battery level and charging state, power-saving
mode, device temperature state, display settings like dark mode and text size, whether headphones are connected and
the volume level, and how you interact with Echo (for example scrolling, pauses, replays, screenshots taken in Echo
and time between visits). We use essential items to run and secure Echo. With your permission, we use the rest to
personalize your feed and, if you allow ads personalization, the ads you see in Echo. We do not use them to identify
your device across other apps, and we never use sensitive topics for ads."

**Consent screen (equal buttons):** "Make Echo yours? Echo can use how you use the app and simple device details
(like battery, dark mode or headphones) to choose what to show you. [Allow] [Not now]". A second, separate choice for
ads personalization. Android: this disclosure appears before any permission prompt, and leaving the screen is not
consent.

**Store forms:** Play Data safety: "App activity" and "App info and performance", collected, not shared (unless the
partner exchange is on). Apple privacy label: "Usage Data" and "Diagnostics", linked to the person; "Used to track
you" only if partner sharing is on.

## 5. Build plan

| What | Wave | Matrix |
|---|---|---|
| Session and device context signals (tiers E and P), bucketed, consent-gated, exported | Wave 3 | New control D05-14 |
| Fingerprinting and prohibited-pattern guard: a test fails if signals are combined into a stable device key or sent raw, if anything is kept about people who are not Echo users, or if anything is sent to a partner without partner consent or under `Sec-GPC: 1` | Wave 3 | New control D05-15 |
| Ad fatigue counters and session context on Echo's own ad requests (tier A) | Wave 4 | D07-05, D07-11 |
| Coarse partner context behind ATT and `Sec-GPC` (tier X) | Wave 4 | D07-14 |
| Privacy policy, consent copy, store forms updated from the catalogue | Wave 5A | D09-06, D15-01, D15-02, D15-15 |
| Outside links open in the system browser view (`SFSafariViewController`, Chrome Custom Tabs, a new tab on the web); Echo never injects script into other sites and keeps no link history for ads | Wave 3 | New control D09-20 |
| Purpose check at the data-access boundary ("policy zones"): every read, write and outbound call names its purpose, and one without the matching consent is refused before any I/O | Wave 3, before ads in Wave 4 | New control D09-21 |
| DPDP Consent Manager port (Rule 4): a port, a local fake and a signed webhook; a withdrawal through a Consent Manager acts exactly like one in Echo | Wave 5A | New control D09-22 |
| Privacy notice available in English and the Eighth Schedule languages (DPDP s. 5(3)), Telugu, Hindi, Tamil and Kannada first | Wave 5A (texts after counsel) | New control D09-23 |

## 6. Questions for the lawyer

1. **First, before buying a domain, registering a company name or making store listings:** is the name "Echo" clear
   to use? Amazon's Echo marks are well known, and India's Trade Marks Act s. 29(4) lets owners of well-known marks
   act even across unrelated goods. Ask for a clearance search (India classes 9, 38, 41, 42, 45; USPTO; EUIPO) and
   keep a backup name ready.
2. Company type (Private Limited or LLP), D-U-N-S number, and the EU trader-status details Apple and Google publish on
   store pages (so a business address and phone, not personal ones).
3. Which signals count as essential (no consent) in India and the EU?
4. Exact DPDP retention and inactivity periods for Echo (Rule 8 and the Third Schedule: 3 years plus 48 hours' notice
   for social media with 2 crore or more Indian users; Echo plans to apply it from day one), and log retention (Rule 6).
5. Is the consent wording itemized enough under DPDP Section 5 and Rule 3, and which languages must it ship in?
6. Partner sharing: contracts and whether each partner is a processor or a separate fiduciary.
7. Whether to register with, or accept withdrawals from, DPDP Consent Managers (Rule 4).

## 7. What the owner's deep-research report (2026-12-04) changed

The owner shared a long AI deep-research report on Instagram and Meta tracking. It mostly **agrees** with this memo and
with controls Echo already has (consent ledger D09-05, itemized notice D09-06, Global Privacy Control shown to the
person D09-04, store forms generated from the event catalogue D15-01 and D15-02, inactivity erasure at 3 years D09-16,
Grievance Officer D15-12, adults only D09-10, Topics and Protected Audience already dropped D07-15). What it added is in
the build plan above (D09-20 to D09-23, the wider D05-15) and the lawyer questions (trademark first, company type).

Its useful "never do" list, now Echo policy: no script injected into other websites from an in-app browser; no
profiles of people who are not Echo users; no sending data server-to-server to get around an opt-out; no extension or
sensitive data in ads; no fingerprinting; no "pay or consent" and no lopsided consent buttons.

Treat with care: its project numbers are old (it says 57 of 227 controls and score 31; the matrix now has more
controls and a different score, so always read `npm run matrix`). Several of its late-2026 items (fine amounts,
settlement amounts, Meta engineering posts, court opinions) could not be checked by the author of this memo and must
not be quoted as fact without a source. Its SQL sketch is an idea for the builder, not a design decision. It also
confirms, from published audits, that Meta does not listen through the microphone: the "listening" effect comes from
partners sending purchase and website data. Echo does not ask for the microphone at all.

## Sources

- DPDP Rules 2025 summaries: seclore.com/fundamentals/dpdp-rules-2025-compliance-guide, cyberlawsindia.net/dpdp-rules-2025.html, perimattic.com/products/dpdp-compliance/dpdp-rules-2025
- Apple Required Reason APIs: developer.apple.com/news?id=z6fu1dcu, developer.apple.com/videos/play/wwdc2023/10060
- EDPB Guidelines 2/2023 on Art. 5(3) ePrivacy (v2.0, Oct 2024): edpb.europa.eu (file edpb_guidelines_202302_technical_scope_art_53_eprivacydirective_v2_en_0.pdf)
- Google Play User Data policy: support.google.com/googleplay/android-developer/answer/10144311; Data safety: answer/10787469
- Instagram signals: scalewithpb post (Instagram, 13 Nov 2026), unverified
