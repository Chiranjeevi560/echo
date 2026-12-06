# Register gaps log

Every source that entered `BIG_THREE_PARITY.md` from outside research, and every one that was rejected, with the
reason. After version 1 of the register (2026-12-05), each new source is logged here as a **gap in the register**:
which source was missed and why. New sources are added only at a wave boundary (`docs/WORKFLOW.md`).

## Round 1: ChatGPT deep research (2026-12-04), triaged by the advisor

Verdicts: **Accept** (real gap, add), **Merge** (already covered by a register entry; note the extra source),
**Watch** (not normative yet, or applies only if Echo enters that market), **Reject** (does not apply, or unverifiable).

| Source | Verdict | Correction or reason | Wave |
|---|---|---|---|
| OWASP WSTG v4.2 | Accept | Released Dec 2020, not 2024. The testing companion to ASVS. | 5A |
| ISO/IEC 27002:2022 | Merge into S7 | Same 93 controls as ISO 27001 Annex A; it is the guidance text for them. | Launch |
| NIST SP 800-92 | Accept | Log management. A Rev. 1 draft exists; use the current final. | 6 |
| W3C WebAuthn | Accept | Cite Level 3 (current), not "2.0, Dec 2019". Passkeys on web; Apple side is already in A1. | 6 |
| UK GDPR and Data Protection Act 2018 | Accept | Also check the Data (Use and Access) Act 2025 amendments. | 5A |
| UK Online Safety Act 2023 | Accept | Real gap for a social platform with UK users; Ofcom codes. | 5B |
| Brazil LGPD | Accept | Applies once Echo serves Brazil. | Before scale |
| China PIPL and Cybersecurity Law | Watch | Only if Echo launches in China. The PIPL URL given is not an official source. | — |
| Section 508 | Reject | Binds US federal agencies, not Echo. WCAG 2.2 AA already covers the substance. | — |
| WCAG 3 | Watch | Still a working draft, not normative; the "Sep 2026" date is unverified. | — |
| NIST SP 800-61 Rev. 3 | Accept | Correct: final April 2025, Rev. 2 withdrawn. The URL given was a placeholder. | 5A |
| ISO 22301:2019 | Accept | Business continuity; pairs with G1 disaster recovery. | Launch |
| NIST SP 800-34 Rev. 1 | Merge into ISO 22301 row | Contingency planning, same area. | Launch |
| NIST SP 800-161 Rev. 1 | Accept (partial) | Supply-chain risk; only the parts for a software producer. | 6 |
| SPDX License List | Merge into E14 | Licence scanning is already planned; SPDX is the identifier list it uses. Version 3.22 is outdated. | 5A |
| NIST SP 800-57 Part 1 Rev. 5 | Accept | Key management. | 6 |
| NIST SP 800-131A | Accept | Approved algorithms; Rev. 3 is in draft, track it. | 6 |
| NIST SP 800-63A | Correct the register | The 800-63 suite is now revision 4 (63-4, 2025). S6 now names the 63-4 suite. Identity proofing (63A) mostly does not apply: Echo does not verify legal identity. | 6 |
| "W3C OpenAPI 3.1.0" | Already covered | Wrong publisher (OpenAPI Initiative, not W3C) and outdated version (3.1.1 / 3.2 exist). Echo already keeps an OpenAPI spec (E3). | — |
| NIST AI RMF 1.0 | Accept | Governance for ranking and ads models. | 3 |
| IEEE 7001 | Watch | Published 2021 as IEEE 7001-2021, not "P7001 (2016)". Nice-to-have. | — |
| IAB ads.txt / app-ads.txt / sellers.json | Accept | Current ads.txt is 1.1. Applies only when `FF_ADS_PARTNER_EXCHANGE` sells through exchanges. | 4 |
| Coalition for Better Ads standards | Accept | Matches D07-26 ad load limits. | 4 |
| "Spain/France cookie rules" | Reject as written | No source given. ePrivacy 5(3) is in L9; add the CNIL and EDPB cookie guidance there instead. | 5A |
| COPPA | Keep in L15 | The report says it does not apply. Not quite: COPPA still applies on actual knowledge of an under-13 user, so the age gate and deletion flow stay. | Launch |
| ADA Title III | Merge into E1 | Courts look to WCAG; covered. | — |
| Google Play Payments policy | Already covered | Part of the Play Developer Policy (G13); Apple's side is App Review 3.1.1 (A2). Tag both for paid extras. | 5A |
| EN 301 549 and the European Accessibility Act | Accept | The EAA applies from June 2025 to e-commerce services, which covers paid extras. | 6 |
| "India draft children's code" | Reject | Unverifiable source. DPDP's children's rules are already in S13. | — |
| Green Software Principles | Watch | Nice-to-have. | — |

**Factual errors in the report to keep in mind:**
- "EU AI Act is still in draft" is wrong. It entered into force on 1 August 2024, with obligations phasing in
  from February 2025 to August 2026. It stays in the register as a known gap.
- "TLS 1.2 is superseded" is too strong. TLS 1.3 is preferred, and TLS 1.2 with strong suites is still allowed
  (NIST SP 800-52 Rev. 2).
- Several dates and versions were wrong (WSTG, WebAuthn, IEEE 7001, SPDX, OpenAPI). Every row is re-checked
  against the publisher's site when its file is created.

**Areas the report did not cover** (check against Gemini's report before adding): email sender rules (SPF,
DKIM, DMARC, Google and Yahoo bulk-sender requirements), HTTP security headers, `security.txt` (RFC 9116),
Apple push (APNs) and Firebase messaging rules, Unicode CLDR for i18n, StoreKit rules.

Totals for round 1: 15 accept, 7 merge or already covered, 4 watch, 3 reject, plus 1 correction to the register itself (800-63B → the 800-63-4 suite).

## Round 2: Gemini deep research (2026-12-05), triaged by the advisor

Gemini listed 217 sources across 40 areas, 20 outdated entries and 9 entries it judged not to apply. It is far more
complete than round 1, and most of its additions are real. It also has the same weakness: many dates, counts and
version numbers fall after the advisor's knowledge and could not be confirmed here. **Every one is re-checked on the
publisher's site at import** (register rule 3), so nothing below is quoted as fact.

**Accepted and placed in the register by tier** (section numbers of `BIG_THREE_PARITY.md`):
- India launch path, Tier 1: CERT-In Directions (L3), IT Rules as amended in 2026 for synthetic media (L2), CCPA dark
  patterns and e-commerce rules (L4), RPwD and IS 17802 (L5), POCSO (L6), TRAI DLT if Echo sends SMS (L7), C2PA (L20),
  age assurance ISO/IEC 27566-1 (L21).
- Engineering, Tier 1: PostgreSQL 17 row security docs and advisories (S10), CI/CD security (S12), SBOM formats (S13),
  vulnerability triage (S14), key management and algorithms (S16), certificate lifetimes and ACME (S24), browser
  security specs (S25), OAuth and OpenID Connect (S26), WebAuthn and FIDO (S27), HTTP RFCs (E2), OpenTelemetry (E4),
  Unicode security and CLDR (E5), email authentication (E6), robots and store metadata (E7), incident response and
  continuity (E8), chaos engineering (E9), ML security (E10), MLOps (E11), experiment validity (E12), ads integrity
  (E13), licensing (E14), language conventions (E15), WCAG2ICT, ARIA and ATAG (E1), App Attest, age APIs, push
  services, StoreKit (A9 to A13, G13, G19).
- Every other market's law, Tier 2 with its trigger (L8 to L16).
- Papers and frameworks, Tier 3 (G23 to G25, M5 to M12, E17, E18).

**Corrections to Gemini's report:**
- "React and React Native guidance does not apply": wrong. Echo's phone app is Expo / React Native (`apps/mobile`).
  Kept as M8, Tier 1.
- "TAO, Scribe, PrivacyLib, Andromeda and GEM do not apply": half right. They cannot be installed, but Echo never
  meant to install them; they are patterns mapped to Echo's own equivalents. Moved to Tier 3, as section 3.3 says.
- "BeyondCorp does not apply to a consumer app": Echo uses it only for admin and moderator access, which is what it
  is for. Kept as G17 with BeyondProd added for service-to-service.
- COPPA: Gemini says it does not apply if age assurance works. Kept in L15: the duty starts on actual knowledge of an
  under-13 user, so the deletion flow stays.
- Several items it called missing were already controls or brief items (list in `BIG_THREE_PARITY.md` section 4).
- Dates the advisor could not confirm, to verify at import: WebAuthn Level 3 as a Recommendation (Aug 2026), the
  browser-based apps OAuth RFC number, the DMARCbis RFC numbers (May 2026), CISA's 2026 SBOM minimum elements, OWASP
  AISVS 1.01, NIST IR 8547 final, ENISA ACM v3.0, CIS PostgreSQL 17 benchmark v2.0, India's 2026 e-commerce
  amendment rules, Meta's 2026 Andromeda and GEM updates, CA/B Forum lifetime steps after March 2026.

**Rejected:**
- Section 508 (binds US federal agencies; WCAG covers the substance).
- WCAG 3 (a working draft; watch only).
- China PIPL and Cybersecurity Law, Saudi PDPL, Indonesia, Mexico, South Africa (only if Echo enters those markets;
  add as Tier 2 then).
- Google Privacy Sandbox ad APIs: Echo had already dropped Topics and Protected Audience (D07-15); Gemini's report
  that Google retired them is a further reason, to confirm at Wave 4.

**Register entries Gemini flagged as outdated or unversioned** were updated in version 1: OWASP Top 10 to 2025, the
NIST 800-63 suite to revision 4, SLSA with the Source track, MASVS to 2.1, ISO 27001 with Amd 1:2024, DORA to five
metrics, BeyondCorp's new name, Material 3's current version, the 2026 amendment to India's IT Rules, CCPA's 2025
regulations, the 2025 COPPA rule, and the withdrawal of the draft ePrivacy Regulation (the Directive stays). Every
Tier 1 file pins its source's version and date when it is created.

Totals for round 2: about 190 sources accepted into the register (most as Tier 2 or 3), 6 corrections to the
report, 4 rejected groups, 12 new matrix controls.

## Round 3: the habit loop and the world law map (2026-12-05), Wave 5A boundary

Sources the owner's question "on which standard?" showed the register was missing, and sources from the verified
world law map. All accepted; each is a gap in the register until it is imported (D11-23, D11-24).

| Source | Verdict | Correction or reason | Wave |
|---|---|---|---|
| WWDC 2018 "Designing Fluid Interfaces" | Accept (tier 2) | Interruptible springs, velocity handoff, momentum projection; D02-24 | 5A |
| Material 3 motion | Accept | Google's motion system for Android and web; D02-24 | 5A |
| Apple HIG "Playing haptics" and Core Haptics | Accept | Haptic patterns and when to play them; D02-24, D01-32 | 5A |
| Android haptics design principles | Accept | Android's haptic guidance; D02-24 | 5A |
| WWDC 2019 "Designing Audio-Haptic Experiences" | Accept (tier 2) | Causality, harmony and utility; D01-32 | 5A |
| Google "Rules of Machine Learning" | Accept | Heuristics first, logged features, skew checks; D06-26 | 5A |
| EU DSA Art. 27 and 38 | Accept | Recommender transparency; Echo is exempt as a small enterprise today but builds to it; D06-24 | 5A |
| Apple App Review 5.1.1 and Google Play User Data policy (contacts) | Accept | Prominent disclosure, hashed upload, no storage of non-users; D14-15 | 5A |
| Apple App Review 5.1.2(iv) | Accept | No collection of which other apps a person uses for analytics or ads; D09-27 | 5A |
| Spotify Developer Terms v10 | Accept | No model training or ad targeting on Spotify data; extended quota at 250,000 MAU; D09-26 | 5A |
| ISO/IEC 27566-1:2025 | Accept | Age assurance framework; D09-11 | 5A |
| Apple Declared Age Range and Google Play Age Signals | Accept | Store age signals; Play's is in beta and bars use for ads, profiling or analytics; D09-11 | 5A |
| C2PA specification | Accept | Provenance for AI card art; D10-17 | 5A |
| DPDP Rules 2025, Rule 8(3) | Accept | Processing logs at least one year; meets ADR 0019's row period | 5A |

## Round 4: the ML and ads gate register (2026-12-07), Wave 5A slice 2 boundary

The owner asked for the toughest gates for Waves 3, 4 and 5 (ADR 0029). These sources were imported line by line into
`docs/standards/proposed/ml-ads/`; the builder turns each into an enforced register at the Wave 3 boundary.

| Source | Verdict | Correction or reason | Wave |
|---|---|---|---|
| Google, *The ML Test Score* (Breck et al., 2017) | Imported (M1) | Already row G8; 28 tests, paraphrased (not openly licensed) | 3 |
| Google, *Rules of Machine Learning* | Imported (M2) | Accepted in round 3 but never added to `BIG_THREE_PARITY.md`; 43 rules | 3 |
| NIST AI RMF 1.0 playbook | Imported (M3) | Already row L18; 72 subcategories from NIST's JSON | 3 |
| OWASP AISVS 1.01 | Imported (M4) | Already row E10; 213 requirements (10.2.6 removed in the source) | 3 |
| OWASP Machine Learning Security Top 10 (2023) | Imported (M5) | Already row E10 | 3 |
| MITRE ATLAS v2026.11 | Imported (M6, M7) | Already row E10; 44 mitigations, 235 techniques as the threat-model checklist | 3 |
| Google SRE launch coordination checklist | Imported (M8) | Already row G1; paraphrased (CC BY-NC-ND) | 3 and 4 |
| ISO/IEC 42001 Annex A | Gap | Paid standard; bought before the ISO 27001 work | Launch |
| NIST AI 100-2 (adversarial ML taxonomy) | Gap | PDF only; ATLAS covers most of it meanwhile | 3 |
| MRC viewability and IVT 2.0 guidelines | Gap | PDF only; their numbers are already properties P-19, P-38 and P-39 | 4 |
| IAB Tech Lab (ads.txt, sellers.json, OpenRTB 2.6, content taxonomy) | Gap | Only when the exchange turns on at 1 million users (ADR 0028) | 4 |
