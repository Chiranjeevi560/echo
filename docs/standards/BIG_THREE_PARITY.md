# Big Three parity: the closed register of what Apple, Google, Meta and the industry publish

Version 1, 2026-12-05. Owner rule (2026-12-04): "add everything from those 3 companies combined", before any user
exists, so that a new chat or a new point of view does not keep adding items. Built from the advisor's list, then
checked by two independent deep-research audits (ChatGPT and Gemini, 2026-12-04/05). Their triage, with every
correction and rejection, is in [`REGISTER_GAPS.md`](REGISTER_GAPS.md).

## 1. How the register stays closed

Items used to be added whenever someone thought of them. That never finishes, because it depends on memory. Big
companies work from **written standards**, applied line by line, and so does Echo:

1. Every source below is in this register, with a **tier** and a **wave**.
2. **Tier 1 (launch)**: one file per source in `docs/standards/`, one row per requirement, before launch.
   **Tier 2 (market or scale)**: the same, created when Echo enters that market or passes that scale; until then
   the source is listed here with its trigger. **Tier 3 (reference)**: papers, books and internal systems of the
   three companies. They are not checklists. Each is mapped to the Echo design choice it informs, in one row.
3. Rows are **imported** from the publisher's own machine-readable list wherever one exists (D11-24), never typed
   from memory, and every version and date is re-checked on the publisher's site when its file is created. Both
   outside audits contained wrong dates and invented claims, so nothing from them is trusted unchecked.
4. `npm run check` fails if a Tier 1 file's row count differs from the count recorded at import, or if a row has no
   test, matrix control or written exception (D11-23, from Wave 5A).
5. After version 1, anything new is logged in `REGISTER_GAPS.md` as a **gap in the register** (which source was
   missed and why), never presented as a new idea. New sources enter only at a wave boundary, never into a running
   wave (`docs/WORKFLOW.md`).

## 2. What cannot be copied, honestly

- **Physical infrastructure**: data centres, private networks, custom chips. Out of scope by owner decision.
- **Their private internal rules**: Echo copies everything they publish, and the practices in their papers and books.
- **What only real users give**: model accuracy, tuning to real traffic, attacks nobody has invented yet. The
  pipelines, load tests, chaos tests and fuzzing that prepare for them are in scope and run before launch.

## 3. The register

Sizes marked "~" are fixed by the import. "Verify" means the audit's date or count could not be confirmed and
must be checked on the publisher's site at import.

### 3.1 Apple

| # | Source | Tier | Wave |
|---|---|---|---|
| A1 | Apple Platform Security Guide (keychain, Secure Enclave, data protection, passkeys) | 1 | 5A |
| A2 | App Store Review Guidelines, every section (pin the revision; 5.1.2(i) AI consent, 3.1.1 purchases, 1.2 UGC) | 1 | 5A |
| A3 | App privacy details and privacy manifests (required-reason APIs) | 1 | 5A |
| A4 | App Tracking Transparency | 1 | 4 |
| A5 | Human Interface Guidelines, every component Echo uses (current design language) | 1 | 2C → 6 |
| A6 | Apple accessibility guidance (VoiceOver, Dynamic Type, Reduce Motion, contrast) | 1 | 6 |
| A7 | App performance guidance (launch, hangs, memory, energy, MetricKit, Low Power Mode) | 1 | 6 |
| A8 | App Transport Security; Sign in with Apple | 1 | 5A |
| A9 | App Attest and DeviceCheck | 1 | 6 |
| A10 | Declared Age Range API | 1 | 5A |
| A11 | Apple Push Notification service (token auth, current root certificates) | 1 | 5A |
| A12 | StoreKit 2 and App Store Server API (paid extras); external-purchase rules where they apply | 2 (when paid extras turn on) | 5B |
| A13 | AdAttributionKit | 2 (when ads run) | 4 |
| A14 | Upcoming requirements and submission schedule (SDK minimums) | 1 | Every release |
| A15 | Swift API Design Guidelines (native modules) | 1 | 6 |
| A16 | Apple CryptoKit (on-device crypto) | 1 | 6 |

### 3.2 Google

| # | Source | Tier | Wave |
|---|---|---|---|
| G1 | *Site Reliability Engineering*, *The SRE Workbook*, production readiness review | 1 | 5A → launch |
| G2 | *Building Secure and Reliable Systems* | 1 | 6 |
| G3 | *Software Engineering at Google*; Google engineering practices (code review guides) | 1 | 5A |
| G4 | API Improvement Proposals (AIPs) that apply to Echo's routes | 1 | 5A |
| G5 | SLSA (current version, Build and Source tracks) | 1 | 5A → 6 |
| G6 | OpenSSF Scorecard; OpenSSF OSPS Baseline; OpenSSF npm best practices and Sigstore | 1 | 5A |
| G7 | Rules of Machine Learning | 3 | 3 |
| G8 | *The ML Test Score* | 1 (per model) | 3 |
| G9 | *Hidden Technical Debt in ML Systems* | 3 | 3 |
| G10 | Core Web Vitals and the W3C web performance APIs behind them | 1 | 2C → 6 |
| G11 | Google Search Essentials and structured data (public pages only, never private surfaces) | 1 | 5A |
| G12 | Android core app quality, Android vitals, power guides (Doze, App Standby) | 1 | 6 |
| G13 | Google Play Developer Policy (incl. payments), Play Integrity, target API and page-size rules, Play Age Signals | 1 | 5A |
| G14 | Material 3 (current version) for components Echo uses on Android | 1 | 6 |
| G15 | Chrome Web Store policies (Limited Use); Manifest V3 security architecture | 1 | 5A |
| G16 | Tink and Google's crypto guidance | 1 | 6 |
| G17 | BeyondCorp (now Chrome Enterprise Premium) for admin and moderator access; BeyondProd for service-to-service | 1 | 6 |
| G18 | *Overlapping Experiment Infrastructure* | 3 | 3 |
| G19 | Firebase Cloud Messaging HTTP v1 | 1 | 5A |
| G20 | Google Cloud Architecture Framework (reliability, operations); CRE guide to SLOs with dependencies | 1 | 5A |
| G21 | DORA metrics (five, incl. rework rate) | 1 | 5A |
| G22 | Google TypeScript Style Guide | 1 | 5A |
| G23 | Papers: Borg, Spanner, Dapper, Monarch, YouTube DNN recommendations, Wide & Deep | 3 | 3 → scale |
| G24 | Google People + AI Guidebook | 3 | 3 |
| G25 | Secure AI Framework (SAIF) | 3 | 3 |

### 3.3 Meta

Meta's systems (TAO, Scribe, PrivacyLib, Andromeda, GEM) are internal; Echo cannot install them. They are Tier 3
patterns, each mapped to Echo's own open equivalent (as `docs/MONETIZATION_ENGINE.md` already does).

| # | Source | Tier | Wave |
|---|---|---|---|
| M1 | Ranking and recommendation papers: DLRM, two-tower retrieval, multi-task ranking, HSTU generative recommenders, Andromeda, GEM | 3 | 3 → 4 |
| M2 | Ads auction and delivery practice (total value, pacing, calibration, frequency, lift tests) | 3 | 4 |
| M3 | Scribe logging practice (mapped to Echo's consent-gated event pipeline) | 3 | 3 |
| M4 | PrivacyLib and Policy Zones (mapped to the purpose check at the data-access boundary, D09-21) | 3 | 3 |
| M5 | TAO and *Scaling Memcache at Facebook* (lease tokens, look-aside caching) | 3 | 6 → scale |
| M6 | Integrity papers; Community Standards; Oversight Board charter | 3 | 5B |
| M7 | Ax adaptive experiments; graph cluster randomization for network effects | 3 | 3 |
| M8 | React and React Native performance guidance (Echo's phone app is Expo / React Native) | 1 | 6 |
| M9 | Canopy end-to-end performance tracing | 3 | 5A |
| M10 | Open Graph protocol (link previews) | 1 | 5A |
| M11 | Meta Advertising Standards (benchmark for Echo's ad review) | 1 | 4 |
| M12 | AI System Cards (transparency pattern for ranking) | 3 | 3 |

### 3.4 Security, supply chain and cryptography

| # | Source | Tier | Wave |
|---|---|---|---|
| S1 | OWASP ASVS 5.0, level 2 (level 3 for auth, crypto, data protection) | 1 | 5A → 6 |
| S2 | OWASP MASVS 2.1, MASTG, MASWE | 1 | 5A → 6 |
| S3 | OWASP Top 10 (2025), API Security Top 10 (2023), Mobile Top 10 (2024); LLM Top 10 only if Echo adds language models | 1 | 5A |
| S4 | CWE Top 25 (current edition) | 1 | 5A |
| S5 | NIST SP 800-218 SSDF (track version 1.2) | 1 | 5A |
| S6 | NIST SP 800-63-4 suite (63B-4 authentication; 63C-4 federation; 63A-4 mostly does not apply) | 1 | 6 |
| S7 | ISO/IEC 27001:2022 with Amd 1:2024, Annex A and its guidance ISO/IEC 27002:2022 | 2 (B2B sales) | Launch |
| S8 | SOC 2 Trust Services Criteria | 2 (B2B sales) | Launch |
| S9 | CIS PostgreSQL benchmark (version for Postgres 17) | 1 | 6 |
| S10 | PostgreSQL 17 row security documentation and security advisories (patch policy, RLS regression tests) | 1 | 5A |
| S11 | OWASP WSTG (web testing guide) | 1 | 6 |
| S12 | OWASP Top 10 CI/CD Security Risks; OWASP SPVS; NIST SP 800-204D | 1 | 5A |
| S13 | SBOM: CISA minimum elements, CycloneDX, SPDX; OWASP SCVS | 1 | 5A |
| S14 | Vulnerability triage: CVSS 4.0, EPSS, CISA KEV | 1 | 6 |
| S15 | RFC 9116 `security.txt` and a disclosure policy | 1 | 5A |
| S16 | NIST SP 800-57 (key management); SP 800-131A (algorithms); RFC 9106 (Argon2) | 1 | 6 |
| S17 | Post-quantum: FIPS 203/204/205 and NIST's transition guidance | 2 (crypto agility) | Scale |
| S18 | NIST CSF 2.0; CIS Controls v8.1 | 2 | Launch |
| S19 | NIST SP 800-53, CSA CCM, ISO/IEC 27017/27018, NIST SP 800-207 zero trust, CNCF cloud native security | 2 | Scale |
| S20 | NIST SP 800-88 (media sanitization, cloud erasure evidence) | 1 | 6 |
| S21 | OWASP SAMM; OpenChain ISO/IEC 18974; OpenSSF Best Practices badge | 2 | Scale |
| S22 | OWASP Cheat Sheet Series (as the how-to for S1) | 1 | 5A |
| S23 | Mozilla server-side TLS guidelines; NIST SP 800-52; RFC 8446 TLS 1.3; certificate transparency | 1 | 6 |
| S24 | CA/Browser Forum baseline requirements (shrinking certificate lifetimes); ACME automation | 1 | 6 |
| S25 | W3C CSP 3, Trusted Types, Permissions Policy, Fetch Metadata, Reporting API, SRI | 1 | 5A |
| S26 | OAuth: RFC 9700 security BCP, browser-based apps BCP, RFC 8252 native apps, DPoP; OpenID Connect Core | 1 | 6 |
| S27 | W3C WebAuthn (current level); FIDO CTAP; FIDO passkey UX guidelines | 1 | 6 |
| S28 | Kafka or queue security model, CloudEvents (if a queue adapter is added) | 2 | Scale |

### 3.5 Privacy, consumer and content law

| # | Source | Tier | Wave |
|---|---|---|---|
| L1 | India DPDP Act 2023 and Rules 2025 | 1 | 5A |
| L2 | India IT Act 2000, IT Rules 2021 **as amended in 2026** (synthetic media labels, short takedown clocks) | 1 | 5A |
| L3 | CERT-In Directions 2022 (6-hour reporting, 180-day logs, clock sync) | 1 | 5A |
| L4 | India CCPA Dark Patterns Guidelines 2023; misleading-ads guidelines; e-commerce rules (when paid extras turn on) | 1 | 5A |
| L5 | India RPwD Act 2016 and IS 17802 (digital accessibility) | 1 | 6 |
| L6 | India POCSO Act; Bharatiya Nyaya Sanhita; Copyright Act | 1 | 5A |
| L7 | TRAI commercial communications rules (DLT), if Echo sends SMS | 1 (if SMS) | 5A |
| L8 | RBI payment directions (advertiser billing in India) | 2 (when billing starts) | 4 |
| L9 | GDPR; ePrivacy Directive Art. 5(3); EDPB guidelines (2/2023 technical scope, deceptive design, targeting) | 2 (EU) | 5A for design |
| L10 | EU DSA, its Art. 28 minors guidelines, codes of conduct; Terrorist Content Online regulation; political ads regulation | 2 (EU) | Before EU |
| L11 | EU AI Act (transparency duties) | 2 (EU) | Before EU |
| L12 | EU Cyber Resilience Act (vulnerability reporting) | 2 (EU) | Before EU |
| L13 | European Accessibility Act and EN 301 549 | 2 (EU) | Before EU |
| L14 | UK GDPR, DPA 2018, Data (Use and Access) Act 2025; Online Safety Act and Ofcom codes | 2 (UK) | Before UK |
| L15 | US: CCPA/CPRA and its 2025 regulations; other state privacy laws; COPPA (actual knowledge); 18 U.S.C. § 2258A and the REPORT Act; TAKE IT DOWN Act; DMCA § 512; ADA; FTC endorsement and native-ad guides; state app-store age laws | 2 (US) | Before US |
| L16 | Brazil LGPD; Canada PIPEDA and Quebec Law 25; Singapore PDPA; Australia Privacy Act and minimum-age law; Japan APPI; Korea PIPA and AI Basic Act; New Zealand; UAE | 2 (each market) | Before that market |
| L17 | NIST Privacy Framework; ISO/IEC 27701:2025; ENISA data protection engineering; W3C Privacy Principles; W3C Global Privacy Control | 1 (GPC) / 2 (rest) | 5A / scale |
| L18 | India AI Governance Guidelines; NIST AI RMF 1.0; ISO/IEC 42001 | 1 (AI RMF for ranking) / 2 (rest) | 3 |
| L19 | Santa Clara Principles 2.0 (moderation notices and appeals) | 1 | 5B |
| L20 | C2PA content credentials (keep provenance through the media pipeline) | 1 | 5A |
| L21 | ISO/IEC 27566-1 age assurance | 1 | 5A |

### 3.6 Engineering practice

| # | Source | Tier | Wave |
|---|---|---|---|
| E1 | WCAG 2.2 A and AA; WAI-ARIA 1.2; WCAG2ICT (native apps); ATAG 2.0 (Echo's composer is an authoring tool); WCAG-EM | 1 | 2C → 6 |
| E2 | HTTP: RFC 9110 semantics, RFC 9111 caching (private responses never shared), RFC 9457 problem details, RFC 9113/9114 | 1 | 5A |
| E3 | OpenAPI (current version) | 1 | All |
| E4 | OpenTelemetry, W3C Trace Context, W3C Baggage | 1 | 5A |
| E5 | Unicode: UTS #39 confusables (handles), CLDR and MessageFormat 2 (22 Indian languages) | 1 | 5A |
| E6 | Email: SPF, DKIM, DMARC (current RFCs), RFC 8058 one-click unsubscribe, mailbox-provider sender rules | 1 | 5A |
| E7 | RFC 9309 robots; Schema.org; store listing metadata rules (Apple and Google) | 1 | 5A |
| E8 | ISO/IEC 27031:2025, ISO 22301, NIST SP 800-34; NIST SP 800-61 Rev. 3 and ISO/IEC 27035 (incident response) | 1 (800-61r3, 27031) / 2 (rest) | 5A → 6 |
| E9 | Principles of Chaos Engineering; Google DiRT practice | 1 | 6 |
| E10 | ML security: OWASP ML Security Top 10, OWASP AISVS, NIST AI 100-2, MITRE ATLAS | 1 | 3 |
| E11 | MLOps: Google MLOps maturity levels, data validation (TFDV pattern), OpenLineage | 1 | 3 |
| E12 | Experiments: *Trustworthy Online Controlled Experiments*; SRM diagnosis; graph cluster randomization | 1 | 3 |
| E13 | Ads industry: MRC viewability, MRC invalid traffic (IVT 2.0), IAB TCF and GPP, IAB content taxonomy, ads.txt/app-ads.txt/sellers.json, OpenRTB 2.6, OM SDK, Coalition for Better Ads, TAG, ASCI code | 1 (viewability, IVT, ASCI, Better Ads) / 2 (exchange items) | 4 |
| E14 | Licensing: OpenChain ISO/IEC 5230, SPDX licence list, REUSE | 1 | 5A |
| E15 | Kotlin coding conventions; OpenJS Node.js security guidance | 1 | 5A |
| E16 | W3C Design Tokens format | 2 | Scale |
| E17 | W3C Web Sustainability Guidelines; Green Software principles; SCI | 3 | Later |
| E18 | ISO/IEC 25010 quality model; ISO 9241-210 human-centred design | 3 | Later |

**Size**: about 2,500 Tier 1 and Tier 2 rows once imported, against 288 matrix controls. The matrix stays the
scoreboard; these files are the line-by-line proof underneath it.

## 4. Matrix rows this register adds

D11-23 (register complete and enforced), D11-24 (imported, not typed), and the controls for Tier 1 sources that had
none: D04-15, D06-20, D06-21, D07-36, D08-23, D08-24, D09-24, D10-17, D10-18, D12-15, D13-12, D15-17. Several sources
the audits called "missing" were already controls: CSP and `security.txt` (D08-10), SBOM (D11-12), SPF and DMARC
(D08-16), age assurance (D09-10, D09-11), CSAM scanning and reporting (D10-14), OAuth PKCE (D08-04), SRM checks
(D06-13), CERT-In's 6-hour clock (D09-19), Global Privacy Control (D09-04), Topics and Protected Audience dropped
(D07-15), DMCA agent and NCMEC onboarding (brief Part 8).

## 5. What "done" looks like

Echo matches the published practice of the Big Three, before users, when every Tier 1 row is mapped and its proof
passes in CI, apart from rows that need outside accounts (`EXTERNAL_BLOCKED`) and rows that need real users, which
say so. Tier 2 files are created, and finished, before the market or scale that triggers them.
