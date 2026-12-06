# AI panel gaps, merged and checked (2026-12-06)

Four outside answers to the same prompt were merged here. Rows are grouped by theme and duplicates are removed. **A** = the 33-row answer, **B** = the 103-row answer, **C** = the 61-row answer, **D** = the 20-row answer.

**How each was judged:**
- **B and C are strong.** They checked Echo's matrix, gave a source for each row, and marked what they were unsure of.
- **A is good but smaller**, and almost all of it overlaps with B and C.
- **D is rejected.** It has no source links, and most of its "MISSING" rows are false:
  - dark mode is D02-17;
  - the offline outbox is D02-09;
  - A/B testing is D06-13;
  - JSON-LD is D14-04 and Open Graph is D14-06;
  - crash reporting is D13-05;
  - axe and ZAP are already planned.

  D's "36 h takedown" is also out of date: C reports a 3 h rule from February 2026.

## Claims about Echo's own files, checked in the repo

| Claim | Result |
|---|---|
| Master prompt line 658 says "16 KB pages ... by Feb 1, 2027" (B) | **True, and the doc is wrong.** Play has required 16 KB support for new apps and updates targeting Android 15+ since 1 Nov 2025. Fix the doc. |
| D06-24 is "Taste labels", not a non-profiled feed (B) | True |
| D14-15 hashes contacts on the device, with no OPRF/PSI (A, C) | True |
| D09-12 uses the old timers: 24 h, 72 h, 15 days (C) | True |
| D14-01 (`noindex`) and D14-02 (robots disallow) contradict each other (B) | True. A crawler blocked by robots never sees `noindex`. |
| D02-07 undo is a fixed 5 seconds (B) | True |
| D11-17 fuzzing is P4 (A, B, C) | True; also in the security report |
| No DPDP section 14 "nominate" control (A, C) | True: the word appears nowhere in the matrix or law map |
| D09-14 covers US DMCA only (C) | True |
| D02-04 swipe is tested on the web build only (B) | True |

**External facts that need confirming:**
- IT Rules amendment of February 2026 (G.S.R. 120(E)): takedown cut to 3 h, NCII to 2 h, mandatory declarations for synthetic content. C cites MeitY's PDF. **Counsel must confirm before code.**
- The Android Vitals memory and bitmap thresholds for 2027.

## Merged list by theme (each row is a backlog candidate)

### 1. Accessibility and the draft deck (highest product risk)
1. A button and screen-reader action as an alternative to swipe-to-post and swipe-to-discard (WCAG 2.5.7). A2, B1, C2. **Critical**
2. Undo time that extends for screen-reader users and system timeout settings, and is announced (WCAG 2.2.1). B2. High
3. Focus grouping for feed cards, so one card is 2 stops instead of 10 or more (Instagram pattern). B3. High
4. A stacked layout at the largest text sizes, Bold Text support, and no `fontScale` arithmetic. B4, B9, B14. High
5. Voice Control and Switch Control labels; 44 pt / 48 dp touch targets on native; keyboard support. B5, B16, B17. High
6. Never rely on colour alone across the 28 card colours and the rings; forced-colours mode; Smart Invert exclusions. A3, B15, C3. Medium
7. Spoken announcements (post done, Ghost on, outbox failed); a per-language voice (`accessibilityLanguage`) for Indic titles. B10, B11, C2. Medium
8. Apple Accessibility Nutrition Labels backed by evidence. B19, C8. Medium
9. A native accessibility audit in CI (XCUITest `performAccessibilityAudit` and Espresso AccessibilityChecks). A-T4, B-T1, C-T8. High

### 2. India language craft
10. Indic text height on Android 16 (`elegantTextHeight`) and per-script line heights. B6. High
11. Character counting by grapheme cluster (UAX #29, `Intl.Segmenter`), so limits never split a Telugu or Hindi letter. C6. High
12. CLDR plural rules (Hindi uses `one` for 0 and 1) and Hindi grammatical gender. B12, B22. Medium
13. Store listings in te, hi, ta and kn. B58. High

### 3. Android platform blockers
14. **16 KB page alignment of every native `.so`, and correcting the date in the doc.** B30, C21. **Critical**
15. Wake-lock and battery vitals; foreground-service timeouts; standby buckets; exact alarms denied on Android 14+. The 9 PM drop must be pushed from the server, not set as a phone alarm. A10, B31-33, C18-19. **High to Critical**
16. Memory and LMK limits on 2–4 GB phones; bitmap downsampling; `ApplicationExitInfo`. A12, C18. High
17. Download-size budget, R8 full mode, Baseline Profiles. A9, B35, B38, C20. High
18. Large screens and foldables (window size classes; API 36 ignores orientation locks). A1, B7, C4. Medium to High
19. The haptics API (`performAndroidHapticsAsync`, not buzzy `Vibrator`); the post sound must not stop the person's music (`AVAudioSession .ambient`, Android audio focus). A4, B8, C1. High
20. Credential Manager passkeys and Restore Credentials for a new phone. B100, C38. High
21. Back handling on API 36; system photo picker with no `READ_MEDIA_*`; Direct Share targets; Glance widgets; a Quick Settings tile for Ghost Mode. B13, B29, B103, B77, C13, C59, C60. Medium

### 4. Reliability at 9 PM
22. **Protection against everyone opening the app at 9 PM:**
    - staggered, jittered pushes;
    - client-side adaptive throttling;
    - a 10% retry budget;
    - criticality tiers;
    - a k6 test at 10x load.

    A11, C23, C-T2. **Critical**
23. Collapse and expiry on pushes (`apns-collapse-id`, `ttl`); APNs broadcast push for the 9 PM Live Activity. C39, C61. Medium
24. A fault-injection chaos test (Toxiproxy) and multi-device offline conflict rules (a draft discarded on web must never post from the phone). C26, C-T3, C-T14. High
25. Postgres: lock-safe migration lint (squawk), vacuum and wraparound monitoring, `pg_stat_statements`, pgvector iterative scan under filters. A32, C24, C25, C52. High
26. A statistical performance lab (A/A tested), canary against control, test size rules. B39, B41, B45. Medium

### 5. Privacy
27. **Contact discovery with OPRF/PSI** instead of plain hashes (India's 10-digit numbers can be reversed). A6, C9. **High to Critical**
28. Deletion that reaches every store and revokes Sign in with Apple and linked OAuth grants (Meta DELF pattern). B23, B24. High
29. Public `/c/{id}` must strip private co-friends and image EXIF data. A7, C13. High
30. The MV3 extension must never run in Incognito (`"incognito": "not_allowed"`). A8, C11. High
31. Sensitive clipboard flag for recovery codes and the forwarding address. B27, C10. Medium
32. Encrypted push payloads (decrypted on the device). C16. High
33. A differential-privacy audit (NIST SP 800-226, DP-Auditorium); unlearning for online models. C14, C15. Medium
34. A data-leak sniffer in CI: seeded fake PII must never leave the device or reach a log. B-T9, C-T11. High
35. Server-side state machines for business rules (streak restores, pre-9 PM reveal). C17. Medium

### 6. Law (counsel to confirm each one)
36. **DPDP section 14, right to nominate.** A24, C47. High (Critical by May 2027)
37. **IT Rules February 2026 amendment:** a 3 h takedown clock, the NCII clock, synthetic-content declarations, Grievance Appellate Committee appeals. C46. **Critical if confirmed**
38. A 90-day clock on rights requests, correction, and a processor register; cleanup when a minor is detected. B92, B93. Medium
39. India Copyright Act section 52(1)(c) alongside DMCA. C48. High
40. A guard that masks full Aadhaar numbers. C49. High
41. The UK Children's Access Assessment before any UK launch. C50. High (UK market gate)
42. EU: DSA transparency report template, out-of-court disputes, GDPR article 22 human review. B97-99. Medium

### 7. Safety
43. **Crisis support:** suicide and self-harm signals show Tele-MANAS 14416 and other helplines, never punishment. A25. **Critical**
44. Hidden Words (including Hinglish), Restrict, blocking someone's future accounts, StopNCII, Santa Clara appeals. A26, B94, B95, C51. High
45. On-device nudity blur before media arrives in threads. B96. Medium (when media ships)

### 8. Search, store and AI search (SEO, ASO, GEO)
46. **Fix the `noindex` and robots.txt contradiction: private pages must be protected by sign-in, not robots.txt.** B47. High
47. Deleted cards return 410 and are removed from the index; `rel="ugc"`; canonical rules; hreflang. A13, B49-53, C30, C31. High
48. Separate AI search bots from AI training bots; `data-nosnippet`; treat llms.txt as optional only. A15, B48, B54, B57, C28. High
49. `sameAs` entity links in JSON-LD; Open Graph image width, height and alt text. A16, B56, C29. Medium
50. Custom Product Pages, store A/B tests, In-App Events, keyword lint. A14, B59-64, C32. Medium
51. App Clips for shared links; View Transitions; Speculation Rules. A30, A5, A33, C37. Medium

### 9. Onboarding and notifications
52. Ask for permissions only at first use; time to first draft as the gate; never auto-send SMS invites. A19, B65, B67, B74, B-T38. High
53. Fixed Android notification channels (they can't be changed after release), interruption levels, provisional push, diversity rules. A20, B66, B69-72, C39. High
54. Verify App Links with `assetlinks.json`; Install Referrer. B68, B75. High
55. Tips (TipKit) shown sparingly; a voluntary Quiet Mode that pauses streaks. A31, C40, C41. Low to Medium

### 10. ML, experiments and ads
56. A non-profiled (chronological) feed option (DSA); "reset suggestions". B78, B80. High
57. A long-term holdout for ad load and novelty decay; surrogate metrics; checks for experiments that interact. A17, B79, B82, B83, C33, C36. High
58. A named list of sensitive ad categories (alcohol on Blinkit, betting, money trouble). B86. High
59. MRC viewability and OM SDK; AdAttributionKit; a public ad archive; destination-cloaking checks; political ads policy. A22, A23, B87-90, C42-45. High before Wave 4
60. An on-device ML runtime for Android (LiteRT), not Core ML only; fairness checks across all 13 languages. C34, C58. High
61. Same-session negative feedback; long-memory taste. A18, C35. Medium

### 11. Release engineering and tools
62. An API backward-compatibility check against older app versions (oasdiff N-2). A28. High
63. Fuzzing on every PR (Jazzer.js with ClusterFuzzLite). A-T6, B40, C-T1. High (same as security report)
64. CI upload of crash symbols, In-App Updates, rollback for a crashing OTA update. C56. High
65. External black-box probes from India; continuous profiling; tail sampling. A27, C54, C55. Medium
66. Play Policy Insights lint; pre-launch reports (Firebase Test Lab shuts down in 2027). B43, B44. Medium
67. React Compiler, a stale-flag TTL, the five DORA metrics. C22, C53, C57, A29. Low to Medium

## The toughest CI tests to add (merged from A, B and C)

| # | Test | Fails when |
|---|---|---|
| T1 | Native accessibility audit at the largest text size, light and dark | Any audit issue |
| T2 | Drag-alternative parity | A swipe has no button or screen-reader action |
| T3 | Low-end Android Macrobenchmark plus iOS XCTest metrics | Cold start over 600 ms, jank over 1%, or memory over budget |
| T4 | 16 KB ELF alignment plus download-size gate | Any `.so` below 16384, or size over budget |
| T5 | Wake-lock, standby bucket and exact-alarm torture | A wake lock is held too long, or a SecurityException |
| T6 | 9 PM thundering-herd at 10x (k6) | p95 over budget, retries over 10%, or no 503 shedding |
| T7 | Chaos: Toxiproxy faults during the outbox and idempotency | A duplicate or lost event |
| T8 | Parser fuzzing on every PR | A crash, hang, out-of-memory or zip bomb |
| T9 | PII leak sniffer (mitmproxy, MASTG-TEST-0206) | Any seeded canary leaves the device or reaches a log |
| T10 | Deletion completeness (DELF) plus Sign in with Apple revoke | Anything about the user remains in any store |
| T11 | Crawler private-route leak plus robots truth table | A private route returns 2xx, or the wrong bot is allowed |
| T12 | API N-2 backward compatibility (oasdiff) | A breaking change for an older app |
| T13 | Multi-device offline state-machine property test | A discarded draft posts, or data flows after consent is withdrawn |
| T14 | Sensitive-category ad leakage property test | Alcohol, betting or pharmacy data reaches ads |
| T15 | Non-profiled mode reads nothing | Any taste, embedding or bandit read |
| T16 | India statutory clock drill (time-warped `app.clock()`) | A takedown or grievance clock is missed without paging |
| T17 | Native visual regression: Indic, RTL, 200% text, forced colours | Text is clipped or a card can't be told apart |
| T18 | Taint analysis: privacy sources to ads and logs (CodeQL) | A restricted source reaches a forbidden sink |
| T19 | Experiment validity Monte Carlo (A/A, SRM, spillover) | False positives over 5% |
| T20 | Postgres lock lint plus RLS bypass plus filtered vector recall | Unsafe DDL, a bypass, or recall below 0.95 |
