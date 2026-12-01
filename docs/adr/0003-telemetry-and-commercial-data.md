# ADR 0003: Telemetry and commercial data

Status: accepted by the product owner. Date: 2026-12-02. Supersedes ADR 0001 rows 3, 8 and 13.

## Decision

Two layers. Friends see only approved cards, at most one a day. Internally, Echo records full first-party
behavior: impressions, dwell, scroll, replays, pauses, searches, visits, taps, saves, shares, hides, device,
session and coarse region, plus every routine and unusual capture, linked across a person's signed-in devices.
Retargeting, custom and look-alike audiences, conversions API, OpenRTB, bidding, calibration, pacing and lift
measurement are back on the roadmap (Wave 4).

## Purposes

| Purpose | Covers | Default |
|---|---|---|
| Essential | Sign-in, security, rate limits | Always on |
| Personalization | Behavior events, captures, baselines, drafts | Off |
| Ads | Using eligible events for first-party personalized ads | Off |
| Partner | Cross-platform exchange, partner conversions, audiences | Off; `Sec-GPC: 1` turns it off |
| Sensitive | Storing special-category items | Off; never used for ads |

## Limits that follow from the stated compliance goals

Each is enforced in code. Removing one means dropping the matching goal.

| Limit | Source |
|---|---|
| Extension data never feeds ads, and the extension runs only on listed media sites | Chrome Web Store Limited Use policy |
| Special-category items need their own consent and never reach ads | GDPR Art. 9, DSA Art. 26(3) |
| Apple Health and Health Connect data never reach ads | Apple and Google developer policies |
| Personalization needs consent, and refusing is as easy as accepting | GDPR, EU regulator guidance, DPDP |
| Adults only, by self-declaration | DPDP Act s. 9 |
| iOS cross-app tracking needs the App Tracking Transparency prompt | Apple policy; native app only |

The author is not a lawyer and did not check current text for this ADR. Counsel must confirm before launch.
Google has announced it is retiring Topics and Protected Audience; check their status before Wave 4 builds on them.

## Blocklist

Never stored, whatever the consent: credentials, one-time codes, card numbers, banking and payment pages,
medical record portals, and private or local network addresses.
