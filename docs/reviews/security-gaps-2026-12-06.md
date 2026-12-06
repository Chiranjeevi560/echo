# Lock the repo, then fix sign-in's aftermath

**In plain English:** Echo's code is careful. The database refuses to show one person's data to another, sign-in uses passkeys with no passwords, and the web pages block the usual injection attacks. The weak points sit around the code. The first is the GitHub repository. It is public, anyone holding a stolen login could rewrite its history, and every free GitHub safety alarm is switched off. The coordinator confirmed this through the GitHub API on 2026-12-06. The second is what happens after someone signs in. Nobody can see or end their other signed-in devices. Using a recovery code does not lock out an intruder, and Echo has no way to warn a person that their account changed. The third is the new features planned for Wave 5A. Forwarded receipts, linked accounts and notification reading open new ways in, and their current specs have holes, one of them critical. The fourth is India's legal duties. Echo must report certain cyber incidents to CERT-In within 6 hours and keep 180 days of logs, and the logging, alerting and on-call systems that duty needs do not exist yet. Across five research notes this report counts **105 distinct gaps** against Apple, Google and Meta practice: **3 Critical, 37 High, 46 Medium, 7 Low-Medium and 12 Low**. **50 have no control in the plan at all**, 15 more have a control that misses the key point, and about a dozen planned controls are ranked too low or scheduled too late. Most of the top fixes are cheap. Several are a few switches in GitHub settings that only the owner can flip.

## Fix first: the top ten

1. **Turn on GitHub's free protections today** (owner, about 30 minutes). Add a ruleset on `feat/echo-foundation-wave-1` that requires CI, blocks force-push and blocks deletion. Enable secret scanning with push protection, Dependabot alerts and security updates, CodeQL default setup, private vulnerability reporting, and "require SHA pinning" for Actions. This closes SC-01, SC-02, SC-03, SC-04, SC-08 and part of PG-01.
2. **Put hardware security keys or passkeys on every owner account** (owner). That means GitHub, npm, Expo, Apple Developer, Google Play Console, the domain registrar and the future cloud account. The public repository's GitHub account is the root of trust for everything else (SC-07).
3. **Rewrite D05-22's acceptance rule before anyone builds forwarded receipts.** Require DMARC alignment (DKIM `d=` matching the listed sender), not just "SPF and DKIM passing". Add an ARC trust rule for Gmail and Outlook forwarding, and set safe MIME parsing rules: attachments refused, HTML never rendered, remote content never fetched (IN-01, IN-02, IN-03).
4. **Ship a session-safety bundle.** It has four parts: a list of signed-in devices with "sign out everywhere", recovery-code use that ends all other sessions and issues a fresh code, a screen to list and remove passkeys, and security alerts sent through the push tokens Echo already stores (ID-01 to ID-04).
5. **Move KMS envelope encryption (D08-22) from P3 to P1, and build it before D05-19 stores any linked-account token.** Pull the RFC 9700 OAuth controls (D08-23) forward from Wave 6 into Wave 5A as well (KD-01, IN-04).
6. **Give the 77 `SECURITY DEFINER` functions a dedicated owner** that is neither superuser nor login. Add a test that fails if any definer function is owned by a superuser (SW-01).
7. **Raise app attestation (D15-06) from P3 to P2.** Wire App Attest and Play Integrity into sign-up, sign-in, recovery, posting and ad events in shadow mode first. Pair it with the fake-account controls D10-16 and D10-11 (MO-01, AB-01).
8. **Build the CERT-In readiness chain.** That means the `app.security_events` log from ADR 0019, detection rules that page someone, an on-call rota, and a timed 6-hour drill. The owner names the Point of Contact (LR-01 to LR-04).
9. **Publish a vulnerability disclosure policy now, and book an independent penetration test before the India launch.** Add `SECURITY.md`, give `security.txt` a `Policy:` field and serve it by default, and add safe-harbour text (PG-01, PG-02).
10. **Lock down the moderator and staff plane before the first staff member joins.** Use time-limited moderator grants, require step-up before reading reported content, record every staff read where the affected person can see it (D08-20), and add a break-glass path for production database access (ST-01, ST-02).

## Echo already beats most startups on the code itself

Authorization lives in the database, not in hopeful route code. Every table has `FORCE ROW LEVEL SECURITY`, and request roles are `NOBYPASSRLS`. Identity is set per transaction, and a static test checks that every UPDATE and DELETE names its owner (D08-01, D08-02; `db/test/rls.test.ts`). Sign-in is **passkeys only, with user verification required**. There is no password and no SMS, so the commonest account-takeover routes, credential stuffing, password spraying and SIM swap, do not apply. Session tokens carry 256 bits, are stored only as hashes, and sit in `__Host-` HttpOnly SameSite=Lax cookies. Recovery codes carry 80 bits each, are hashed and work once, which meets NIST SP 800-63B-4's 64-bit floor ([NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html)).

On the web side, every SQL query is parameterised. The browser client never uses `innerHTML` or `eval`. Each page gets a fresh nonce CSP with `object-src 'none'` and `base-uri 'none'`. Response headers meet nearly every OWASP ASVS 5.0 Level 2 header rule: HSTS for 2 years with preload, COOP, CORP, nosniff, Referrer-Policy, frame-ancestors and no CORS ([OWASP ASVS 5.0 V3](https://github.com/OWASP/ASVS/blob/master/5.0/en/0x12-V3-Web-Frontend-Security.md)). The SSRF guard pins DNS and re-checks every redirect, with 60 tests and 14 mutations behind it (D08-13). Logs drop headers, IPs and query strings (D13-01), and the audit chain is tamper-evident (D08-14).

The CI pipeline follows GitHub's own hardening guide. Every action is SHA-pinned, the token is read-only, checkouts use `persist-credentials: false`, installs run `npm ci --ignore-scripts`, a `npm audit` high gate runs, and each build produces a CycloneDX SBOM ([GitHub Docs](https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions)). On the phone, the offline store is SQLCipher with a device-only key, `allowBackup` is false, a CI check enforces a permission allowlist, and the app uses no WebView. Echo deliberately does not pin certificates. That matches Apple's and Google's current advice: Apple says pinning "should be avoided" in most cases ([Apple Developer](https://developer.apple.com/news/?id=g9ejcf8y)), and Android now enforces Certificate Transparency by default from API 37 ([Android](https://developer.android.com/privacy-and-security/security-config)). The CERT-In logging design in ADR 0019 is sound. It uses per-day keys that are destroyed at 180 days, rows kept for a year, and a clock synced to NIC/NPL. A regex sweep of all 82 commits found **no committed secrets**.

## A public repository with every free alarm switched off

The only gaps that can be exploited today, before launch, are on GitHub. The coordinator's API check matches the infrastructure notes on every point. **`Chiranjeevi560/echo` is public. Its default branch `feat/echo-foundation-wave-1` has no protection and no rulesets.** Secret scanning, push protection, Dependabot alerts and Dependabot security updates are all disabled. CodeQL default setup is "not-configured", even though GitHub already detects JavaScript/TypeScript, Kotlin, Swift and Actions. Private vulnerability reporting is off. The Actions policy allows any action from any publisher and does not require SHA pinning, although GitHub has offered that enforcement since August 2025 ([GitHub changelog](https://github.blog/changelog/2025-08-15-github-actions-policy-now-supports-blocking-and-sha-pinning-actions/)).

This matters more for Echo than for most projects, because **CI results are the proof behind every `VERIFIED_100` score**. Anyone who can force-push the default branch can rewrite the history that CI vouches for. The npm ecosystem is actively hostile. The Shai-Hulud worm of September 2025 spread through stolen npm tokens and install scripts to between 180 and 500 packages, and New Zealand's NCSC advised branch protection and secret scanning in response ([Help Net Security](https://www.helpnetsecurity.com/2025/09/16/self-replicating-worm-hits-180-npm-packages-in-largely-automated-supply-chain-attack/?web_view=true); [NZ NCSC](https://www.ncsc.govt.nz/alerts/widespread-supply-chain-compromise-impacting-npm-ecosystem/)). Echo's `--ignore-scripts` blunts the install-script route. Nothing yet stops a stolen token or a leaked key.

The plan covers most of these gaps on paper. Branch protection and CODEOWNERS are D11-19, secret scanning is D11-14, SAST and DAST are D11-20, and provenance is D11-13. But **D11-14 is rated P1 and has not started**. The GitHub switches themselves are not controls anywhere in the matrix. They are owner settings, which is why they lead this report. Big Three practice runs well beyond them. Meta's Zoncolan taint analysis covers more than 100 million lines and runs on thousands of code changes a day ([Meta Engineering](https://engineering.fb.com/2019/08/15/security/zoncolan/)). Meta found that diff-time reports get a fix rate near 70%, against close to 0% for batch bug lists ([CACM](https://cacm.acm.org/magazines/2019/8/238344-scaling-static-analyses-at-facebook/pdf)). So Echo's SAST should comment on each pull request, not just fill a dashboard.

## Sign-in is strong; what happens after sign-in is not

The identity notes and the server notes agree on the core gap. After a person signs in, Echo gives them no tools and keeps no watch. Sessions last a **fixed 30 days with no idle timeout**. Step-up re-authentication refreshes the same token instead of issuing a new one, which fails ASVS 5.0 requirement 7.2.4, a Level 1 rule ([OWASP ASVS 5.0 V7](https://github.com/OWASP/ASVS/blob/master/5.0/en/0x16-V7-Session-Management.md)). NIST's Level 2 guidance suggests an overall limit of 24 hours or less and an inactivity limit of 1 hour or less ([NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html)). Consumer apps routinely run longer sessions, so this report rates the lifetime Medium. The missing controls around it are rated High.

**The notes contradicted each other, and the repo settles it.** The server notes say people can already list and end their sessions, citing `app.my_sessions` and `app.unlink_device`. A direct read of `db/migrations/0007_platform.sql` shows `my_sessions` groups analytics events by client session, and `unlink_device` removes a telemetry device. **Neither touches a sign-in session.** The identity notes are correct: no one can see where they are signed in or sign out other devices. NIST requires a way to invalidate a lost authenticator immediately. When a recovery code is used, NIST requires that code to be invalidated, a new one issued, and a recovery notice sent to the account holder (NIST SP 800-63B-4 sections 3.2.1, 4.2 and 4.6). Echo's recovery path deletes the code and writes an audit row. It **leaves every other session alive and tells no one**, so an intruder who already holds a session keeps it. There is no route to list or remove a passkey. Echo also has no channel for security notices of any kind: no email column, and its push tokens are not used for alerts. Google, by comparison, lets a user remove a lost device's passkey from another signed-in device ([Google Account Help](https://support.google.com/accounts/answer/13548313)). Google also runs Recovery Contacts for locked-out users ([Google blog](https://blog.google/technology/safety-security/recovery-contacts-verify-google-account/)) and is rolling out Device Bound Session Credentials, which bind cookies to the device so stolen ones cannot be replayed ([Chrome developers](https://developer.chrome.com/blog/dbsc-windows-announcement)).

Key management is the second half of this story. **There is no KMS port in the code** (`grep` finds no `KmsPort`), no envelope or field-level encryption, and no rotation runbook. OAuth client secrets sit in plain environment variables. D08-22 plans envelope encryption, but at P3, **while D05-19 (encrypted linked-account tokens, Wave 5A) and ADR 0019 (KMS-wrapped day keys) both depend on it**. The plan has the order backwards. Staff access has the same shape. Moderators are permanent rows in `app.moderators`, added by a raw insert from the database owner. Reading the report queue needs no step-up. The database owner role bypasses row-level security entirely. Google's BeyondProd states that "direct human intervention to our infrastructure should be by exception, not routine" ([Google Cloud, BeyondProd](https://docs.cloud.google.com/docs/security/beyondprod)). Google Cloud also logs and gates staff access through Access Transparency and Key Access Justifications ([Access Transparency](https://cloud.google.com/access-transparency); [KAJ](https://docs.cloud.google.com/assured-workloads/key-access-justifications)).

The single most serious database finding is **SW-01**. All 77 `SECURITY DEFINER` functions run as the migration owner. That owner is a superuser in tests, and no one has defined who it will be in production. A logic bug in any one of those functions therefore becomes a full row-level-security bypass, and no test checks who owns them.

## Wave 5A's new inputs carry the only Critical code-level finding

ADR 0022 adds forwarded receipts (D05-22), a notification allowlist (D05-23), account linking (D05-19) and Share to Echo (D05-17). These are the riskiest new surfaces in the plan. D05-22 accepts mail "with SPF and DKIM passing". **An attacker's own domain passes both checks.** The rule has to require DKIM alignment with the listed sender's domain, or a DMARC pass. Without that, spoofed receipts become drafts, and those drafts train the models. Gmail itself has enforced DMARC alignment on bulk senders since February 2024 ([Google sender guidelines](https://support.google.com/a/answer/14229414)).

Forwarding also normally breaks SPF, and the notes found no rule for ARC-sealed mail from Gmail or Outlook. (This ARC point comes from general knowledge; the RFC was not fetched.) The spec also has no rule for MIME depth, charsets, attachments or remote images. The model catalogue repeats the weak rule: E06 "Receipt spoof and fraud" lists "SPF and DKIM rules first".

On the phone, D05-23 plans an Android NotificationListenerService. **`BIND_NOTIFICATION_LISTENER_SERVICE` is on Echo's own restricted-permission list (`plugins/native.json`)**, which CI enforces. That design conflict is unresolved, and reading other apps' notifications is the largest new privacy surface on the device. Elsewhere in Wave 5A, account linking stores OAuth tokens before the RFC 9700 controls (D08-23, Wave 6) or KMS exist. The ML security tests (D06-20) are scheduled for Wave 3 at P3, after the Wave 5A model families ship. Parser fuzzing (D11-17) sits at P4, even though four new parsers arrive in 5A. Google's OSS-Fuzz has helped fix more than 13,000 vulnerabilities across about 1,000 projects ([OSS-Fuzz](https://google.github.io/oss-fuzz/)).

## Abuse defences stop at per-person rate limits

Echo's rate limits are counted per class and per person (D08-09). Meta says rate and data limits are only a "first layer" against scrapers, which spread their traffic across many simulated devices ([Meta, How We Combat Scraping](https://about.fb.com/news/2021/04/how-we-combat-scraping/)). Meta also runs a dedicated anti-scraping team of more than 100 people ([Meta](https://about.fb.com/news/2021/05/scraping-by-the-numbers/)). Echo's value is its friend graph and taste data, so scraping friend lists, collisions and Duo/Trio matches is its version of Facebook's 2019–2021 scraping incidents. **No control in the matrix covers anti-scraping, malicious-link scanning, sextortion protections or coordinated-behaviour detection.** For link scanning, Google's Safe Browsing API is "for non-commercial use only", so Echo needs Web Risk or an equivalent behind a port ([Google Safe Browsing](https://developers.google.com/safe-browsing)). Sextortion is a live threat to Echo's 18–24 audience. In July 2024 Meta removed about 63,000 Instagram accounts tied to financial sextortion from Nigeria ([Meta](https://about.fb.com/news/2024/07/combating-financial-sextortion-scams-from-nigeria/)).

Fake-account defences (D10-11, D10-16) and app attestation (D15-06) are planned, but none has started, and attestation sits at P3. Google's own guidance for Play Integrity is to decide on the server and bind each verdict to the request hash. It recommends tiered responses rather than a simple yes or no, and a period of collecting signals before enforcing anything ([Play Integrity overview](https://developer.android.com/google/play/integrity/overview)). ADR 0023 turns ads on by default, but `/v1/events` trusts a device id the client chooses for itself, so ad impressions can be forged from day one.

## India launch duties hinge on systems not yet built

The CERT-In Directions have been in force since June 2022. They require reporting specified incidents within **6 hours**, a named Point of Contact, logs from all ICT systems kept for **180 days in India**, and clocks synced to NIC/NPL ([Internet Society](https://www.internetsociety.org/wp-content/uploads/2022/06/IIB-India-CERT-In-Directions-2022.pdf); [Linklaters](https://www.linklaters.com/en/insights/blogs/digilinks/2022/may/india-new-and-onerous-cyber-security-framework-and-breach-reporting-obligations)). Echo's design (ADR 0019) is good, but `app.security_events` exists in no migration. Several pieces are missing in full. No detection rule pages anyone (the matrix has no control for this). Incident response (D12-14), the breach workflow (D09-19) and runbooks (D12-12) have not started. The 180-day duty also covers the new mail-ingress server, and D05-22 does not say so. DPDP Rules 2025 add a 72-hour detailed breach report to the Data Protection Board ([dpdpa.com Rule 7](https://dpdpa.com/dpdparules/rule7.html)) and security safeguards that include one-year logs ([dpdpa.com Rule 6](https://www.dpdpa.com/dpdparules/rule6.html)), reportedly from about May 2027. The IT Rules require a Grievance Officer to acknowledge complaints within 24 hours and resolve them within 15 days ([PRS India](https://prsindia.org/files/bills_acts/bills_parliament/2021/Rules%20and%20Regulations%20Review-IT%20Rules_2021.pdf)).

Backups have their own gap. D12-09 plans point-in-time restore but nothing about isolation or immutability. CISA tells organisations to keep offline, encrypted backups and to test restores ([CISA StopRansomware Guide](https://www.cisa.gov/stopransomware/ransomware-guide)). An object-locked backup cannot be edited, so erasure has to work by destroying per-user keys. That ties backups back to KMS.

## Master gap table

Severity: **Critical** = serious breach, account takeover at scale, or a legal violation at India launch. **High** = a likely exploit path or a missing core programme the Big Three treat as mandatory. **Medium** = weaker than parity. **Low** = maturity. "MISSING" means no matrix control covers it. "partial" means a control exists but misses the point named. Gaps that more than one note reported appear once.

| ID | Gap | Area | Severity | Big Three practice | Echo evidence | Planned control or MISSING |
|---|---|---|---|---|---|---|
| SC-01 | Default branch unprotected, no rulesets, force-push possible on a public repo whose CI is the proof source | Repo | **Critical** | Mandatory review and verified source (SLSA Source, Google) | `gh api`: "Branch not protected", rulesets `[]` (coordinator re-confirmed 2026-12-06) | D11-19 |
| SC-02 | Secret scanning, push protection and validity checks off; no full-history scanner (gitleaks/trufflehog) in CI | Repo | High | Server-side secret scanning | `security_and_analysis` all disabled; D11-14 P1 not started | D11-14; GitHub setting MISSING |
| SC-03 | Dependabot alerts and updates off; no Renovate; no dependency-review action on PRs | Repo | High | Scorecard "Dependency-Update-Tool" rated High ([OpenSSF](https://github.com/ossf/scorecard/blob/main/docs/checks.md)) | `/vulnerability-alerts` 404 | D11-19, D11-21 |
| SC-04 | No SAST/taint analysis; CodeQL default setup not configured | Repo | High | Zoncolan, Pysa, Infer on every diff | `code-scanning/default-setup: not-configured` | D11-20 |
| SC-05 | No CODEOWNERS for migrations, scripts, workflows, security code | Repo | High | Owner review required | `.github/` holds only `workflows/` | D11-19 |
| SC-06 | No build provenance or artifact signing (below SLSA Build L1) | Supply chain | High (pre-deploy) | SLSA L3, Binary Authorization ([SLSA](https://slsa.dev/spec/v1.1/levels)) | None | D11-13 |
| SC-07 | No phishing-resistant MFA policy for owner's GitHub, npm, Expo, store, registrar, cloud accounts | Repo/accounts | High | Google mandatory security keys for staff ([Krebs](https://krebsonsecurity.com/2018/07/google-security-keys-neutralized-employee-phishing/)) | Not documented; account 2FA type not visible via API | MISSING |
| SC-08 | SHA pinning not enforced by policy; `allowed_actions: all` | Repo | Medium | Publisher allowlists | `actions/permissions` response | MISSING (D11-02 covers the file only) |
| SC-09 | No `npm audit signatures`, `lockfile-lint`, typosquat or new-package-age gate | Supply chain | Medium | Verified inputs | `--ignore-scripts` + `npm audit` only | D11-21 partial |
| SC-10 | `node_modules` restored from cache unverified; cached `.deb` installed without apt signature check; `playwright install --with-deps` unpinned | Supply chain | Medium | Hermetic builds | `ci.yml`, `install-postgres.sh` | MISSING |
| SC-11 | No OpenSSF Scorecard run (Echo's CI "scorecard" job is its own quality score) | Supply chain | Medium | OpenSSF (Google co-founder) | `ci.yml` scorecard runs `wave-score.ts` | G6/D11-24 list only; CI job MISSING |
| SC-12 | No DAST (ZAP baseline) | Repo | Medium | Dynamic scanning | None | D11-20 |
| SC-13 | No workflow linting (zizmor/actionlint/CodeQL-actions) | Repo | Medium | Scorecard "Dangerous-Workflow" rated Critical | `run: ${{ matrix.run }}` safe today, unchecked | MISSING |
| SC-14 | Unsigned commits, no vigilant mode | Repo | Medium | Verified source | `git log %G?` = N for 20 commits | MISSING (master prompt mention only) |
| SC-15 | No Gradle or CocoaPods dependency verification; SBOM covers npm only and is unsigned | Supply chain | Medium | Signed, complete SBOMs | `npm sbom` only | MISSING (D11-12 scope) |
| SC-16 | No parser fuzzing (share payloads, URL normaliser, mail, OAuth params) | Supply chain | Medium (High once 5A parsers land) | OSS-Fuzz/ClusterFuzz | None | D11-17 (P4, too low) |
| SC-17 | No reproducible-build check | Supply chain | Low | Reproducible builds | None | Blueprint only |
| ID-01 | No list of sign-in sessions; no per-session or "sign out everywhere" revoke | Identity | High | Google, Apple, Meta "where you're logged in"; NIST 3.2.1; ASVS 7.5.2 | Only `app.end_session` of current token; `my_sessions` is analytics (verified in `0007_platform.sql`) | MISSING |
| ID-02 | Recovery-code use keeps other sessions alive, sends no notice, issues no replacement | Identity | High | NIST 4.2 reissue + 4.6 notice | `use_recovery_code` deletes code, audits only | MISSING (D08-06 scope) |
| ID-03 | No passkey list, rename or remove; no `last_used_at`, AAGUID, backup flags | Identity | High | Google remove lost-device passkey | Only `/v1/auth/passkey/add/*` | MISSING |
| ID-04 | No security notification channel (new sign-in, new passkey, recovery, codes regenerated) | Identity | High | NIST 4.6 two addresses; Google critical alerts (unsourced) | No email; push tokens not used | MISSING |
| ID-05 | No risk-based challenge on sign-in or recovery (new device, ASN, velocity) | Identity | High | Google/Meta login risk engines (unsourced in notes) | Rate limit only | MISSING |
| ID-06 | 30-day fixed session, no idle timeout, no token rotation on step-up, policy undocumented | Identity | Medium | NIST AAL2 ≤24 h / ≤1 h idle; ASVS 7.2.4 (L1), 7.3.1, 7.1.1 | `0002_identity_telemetry.sql` 98-104 | MISSING (D08-17 would surface) |
| ID-07 | Bearer sessions not device-bound (DBSC on web, key-bound or DPoP on mobile and extension) | Identity | Medium | Google DBSC GA on Windows 2026 | Bearer tokens only | MISSING (D08-23 covers outbound OAuth only) |
| ID-08 | No recovery contacts; lost passkeys plus lost codes means permanent loss | Identity | Medium | Google Recovery Contacts (Oct 2025) | 10 codes, manual regenerate | MISSING |
| ID-09 | Passkey add/remove not audited | Identity | Medium | ADR 0019 lists it | `add_passkey` writes no audit | D13-12 / ADR 0019 |
| ID-10 | No RISC/CAEP receiver for Google or Apple account events | Identity | Medium | Google Cross-Account Protection ([Google](https://developers.google.com/identity/protocols/risc)) | OIDC adapter only | MISSING |
| ID-11 | No lockdown mode (freeze recovery, revoke all, require fresh passkey) | Identity | Medium | Google Advanced Protection, Apple Lockdown Mode | None | MISSING |
| ID-12 | Recovery and sign-up exposed to distributed attack: no per-ASN signal; anonymous rate key is full IPv6 address, not /64 | Identity | Medium | Edge bucketing (unverified) | `i<sha256(ip)>` key | D08-09 partial; MISSING |
| ID-13 | No staff "end all sessions for user X" | Identity | Low | ASVS 7.4.5 (L2) | None | MISSING |
| KD-01 | No KMS port or envelope encryption; ranked P3 while 5A features depend on it | Keys | High (Critical when D05-19 tokens land) | Cloud KMS, HSM key vaults | No `KmsPort` in code | D08-22 (P3, wrong order) |
| KD-02 | No key versioning, rotation or runbook | Keys | Medium | KMS automatic rotation | None | D08-22, D12-12 |
| KD-03 | Per-user crypto-shredding for backups not designed; erasure leaves plaintext in backups | Keys | Medium | Per-user/per-file keys | ADR 0019 security log only, unbuilt | D13-12 partial; MISSING for backups |
| KD-04 | No field-level encryption of drafts, captures, age data; no ADR on whether drafts are ever E2EE | Keys | Medium | Apple Standard vs Advanced Data Protection ([Apple](https://support.apple.com/102651)) | RLS only | MISSING |
| KD-05 | Secrets in plain env vars; no secret manager; no OIDC-only rule for future CI deploys | Keys | Medium (High at first deploy) | Secret Manager; GitHub OIDC | `.env.example` `OAUTH_CLIENT_SECRET` | D12-12 partial; MISSING |
| KD-06 | DB transport TLS (`verify-full`) and separate roles per process not specified | Keys | Medium | Service identity per workload | `DATABASE_URL` without sslmode | MISSING |
| KD-07 | No crypto inventory or hybrid ML-KEM requirement at the edge | Keys | Low-Medium | Chrome/Google Cloud X25519MLKEM768 ([Google](https://security.googleblog.com/2024/09/a-new-path-for-kyber-on-web.html)); Apple PQ3 | S17 "Scale" only | MISSING |
| KD-08 | If DMs or private groups are added, E2EE with key transparency becomes the baseline | Keys | High (conditional) | Messenger key transparency ([Meta](https://engineering.fb.com/2025/11/20/security/key-transparency-comes-to-messenger/)) | No DMs planned | MISSING |
| SW-01 | 77 `SECURITY DEFINER` functions owned by a superuser (tests) or an undefined owner (production); no ownership test | Server/DB | High | Least-privilege owners; CIS Postgres | `db/test/pg.ts` `initdb -U owner`; no `prosecdef` test | MISSING |
| SW-02 | User identity in a GUC the request role can overwrite; one SQL injection reads any account | Server/DB | Medium | BeyondProd integrity-protected end-user tickets | `set_config('app.current_user_id')` | MISSING |
| SW-03 | Trusted Types not enforced | Web | Medium | Google Trusted Types + nonce CSP ([Google Security Blog](https://security.googleblog.com/2020/07)) | No `require-trusted-types-for` | MISSING (S25 source only) |
| SW-04 | DOM helper `h()` accepts a `javascript:` URL in `href` | Web | Medium | Safe-by-construction URL types | Generic `setAttribute` | MISSING |
| SW-05 | No HTTP server timeouts (slowloris) | Server | Medium | — | Node/Fastify defaults | D12-04 (P1, not started) |
| SW-06 | Rate check runs after a DB session lookup; no in-memory pre-filter; no overload shedding | Server | Medium | Edge-tier rejection | D12-07 PARTIAL | D12-07 partial; pre-filter MISSING |
| SW-07 | No Fetch Metadata resource isolation policy | Web | Low-Medium | Google Fetch Metadata ([web.dev](https://web.dev/articles/fetch-metadata)) | `Sec-Fetch-Site` never read | MISSING |
| SW-08 | 500-path logs raw error messages (Postgres can embed input values) | Server | Low-Medium | Policy-zoned logs | `LOG_SERIALIZERS` logs `message`, `stack` | MISSING |
| SW-09 | No CSP violation reporting, no COEP, HSTS preload not submitted | Web | Low | ASVS 3.4.7, 3.7.4 (L3) | Headers in `server.ts` | MISSING; preload needs domain (D08-16) |
| SW-10 | Ajv `coerceTypes: 'array'` loosens body typing | Server | Low | Strict typing | `server.ts` | MISSING |
| SW-11 | Idempotency-store failures swallowed silently | Server | Low | — | `.catch(() => undefined)` | MISSING |
| SW-12 | No upload pipeline policy or separate user-content origin | Web | Low now, High when uploads ship | `*.googleusercontent.com` pattern; ASVS 3.5.4 | No uploads yet | MISSING |
| ST-01 | Moderators: standing privilege, raw-INSERT provisioning, queue read without step-up, same origin and passkey as personal account, no two-person approval, no user-visible staff-read log | Staff access | High | BeyondProd "by exception"; Access Transparency | `0005_sprint1.sql:47`; `safety/http.ts:12` | D08-20 partial; JIT, separate origin MISSING |
| ST-02 | No limit on privileged runtime and database-owner access to production; no break-glass with alerting | Staff access | High | Apple PCC "no privileged runtime access" ([Apple](https://security.apple.com/blog/private-cloud-compute/)) | Owner role bypasses RLS | MISSING |
| ST-03 | No staff device posture or hardware-key requirement for admin access | Staff access | Medium | BeyondCorp; Meta YubiKeys (vendor source) | Master prompt "later" | G17 (no control ID) |
| MO-01 | No App Attest or Play Integrity on sign-up, sign-in, recovery, posting, ad events | Mobile/abuse | High | Server-side tiered verdicts bound to request hash | No attestation code; self-asserted `x-echo-device` | D15-06 (P3, raise to P2) |
| MO-02 | Notification listener planned while its permission is on Echo's CI-enforced restricted list; no threat model | Mobile | High (design) | Play restricted-permission policy | ADR 0022 decision 7 vs `plugins/native.json` | D05-23 partial; conflict MISSING |
| MO-03 | OTA update plan lacks code signing | Mobile | High (when enabled) | EAS Update code signing ([Expo](https://docs.expo.dev/eas-update/code-signing/)) | No `expo-updates` yet | D15-16 partial; signing MISSING |
| MO-04 | Session token stored `WHEN_UNLOCKED`, not `THIS_DEVICE_ONLY`; travels in iOS backups | Mobile | Medium | Keychain accessibility classes ([Expo](https://docs.expo.dev/versions/latest/sdk/securestore/)) | `src/api.ts` no options | D02-10 (defect unrecorded) |
| MO-05 | iOS keychain token survives reinstall; no first-run purge | Mobile | Medium | Session hygiene | `session.ts` wipe covers crashes only | MISSING |
| MO-06 | No `network_security_config` (CT opt-in on API 36, no user CAs, explicit no-cleartext) | Mobile | Medium | Android NSC guidance | Platform defaults only | MISSING |
| MO-07 | No `FLAG_SECURE` or app-switcher cover on recovery-code, export, delete screens | Mobile | Medium | MASVS-PLATFORM-3 | None found | MISSING |
| MO-08 | Privacy manifest declares no collected data despite telemetry; SDK manifests unaudited; store labels not started | Mobile | Medium | Apple privacy manifest, Play Data safety | `NSPrivacyCollectedDataTypes: []` | D15-15, D15-01, D15-02 |
| MO-09 | Custom `echo://` scheme claimable by any app; no test that no route changes state without confirmation | Mobile | Medium | Verified Universal/App Links | D02-16 EXTERNAL_BLOCKED | D02-16; test MISSING |
| MO-10 | `NSAllowsLocalNetworking=true` in release plist; `http://` API fallback with no release guard | Mobile | Low-Medium | ATS | Info.plist, `api.ts` | MISSING |
| MO-11 | `exp+echo` dev-client scheme and `expo-dev-client` in release | Mobile | Low-Medium | Release hygiene | `package.json`, manifest | MISSING |
| MO-12 | Biometric step-up is a UI boolean, not a key-bound signature | Mobile | Low-Medium | Key-bound biometrics (MAS-L2) | `biometric.ts` | MISSING (server step-up mitigates) |
| MO-13 | Low items: no StrongBox/Secure Enclave keys; no release check for debuggable, `get-task-allow` or shipped source maps; recovery field allows keyboard learning; no DeviceCheck/deviceRecall repeat-abuser bits; no store-signing-key custody runbook | Mobile | Low | MAS-L2 / store practice | Various | MISSING |
| AB-01 | No fake-account or Sybil defence at launch (sign-up velocity, attestation, graph) | Abuse | High | Meta fake-account ML; App Attest; Play Integrity | D10-11, D10-16 not started; E04 unbuilt | D10-11, D10-16, D15-06 |
| AB-02 | No anti-scraping beyond count-based limits (no data-volume budgets, no graph-traversal limits, no taint check) | Abuse | High | Meta 100+ person anti-scraping team; Pysa/Zoncolan ([Meta](https://engineering.fb.com/2025/02/18/security/protecting-user-data-through-source-code-analysis/)) | D08-09 count-only | MISSING |
| AB-03 | No malicious-URL scanning on shared links, takes, threads, receipt fields | Abuse | High | Google Web Risk; Meta link shim | None | MISSING |
| AB-04 | No sextortion-specific protections for 18–24 users | Abuse | High (Critical if media in messages ships) | Meta 2024 Nigeria takedown | Block/report only | MISSING |
| AB-05 | Impersonation and confusable handles (UTS #39) | Abuse | Medium | Meta impersonation reports | Not started | D10-16, D10-18 |
| AB-06 | Ad and engagement fraud; client-chosen device id on `/v1/events` | Abuse/ads | Medium (High once ads ship) | MRC invalid-traffic filtration | ADR 0023 ads on by default | D07-36, D10-12, D15-06 partial |
| AB-07 | No coordinated-behaviour detection or transparency/threat report | Abuse | Medium (Low at launch) | Meta quarterly Adversarial Threat Reports ([Meta](https://transparency.meta.com/metasecurity/threat-reporting/)) | Deferred to 1M users | MISSING |
| IN-01 | Forwarded receipts accept "SPF and DKIM passing" without DMARC/DKIM alignment to the listed sender | Inbound | **Critical** | Gmail DMARC alignment | D05-22 text; E06 repeats it | D05-22 (criterion wrong) |
| IN-02 | No ARC trust for forwarded mail (forwarding breaks SPF) | Inbound | High | Google/Microsoft ARC sealing (unverified) | Not mentioned | MISSING |
| IN-03 | No safe MIME/HTML parsing rules (depth, charset, attachments, no rendering, no remote fetch) | Inbound | High | Gmail sandboxing, image proxy | Only "oversized mail refused" | MISSING |
| IN-04 | Linked-account OAuth tokens (5A) stored before RFC 9700 controls (Wave 6) and KMS | Inbound | High | Google/Apple OAuth best practice | D05-19 5A; D08-23 Wave 6 | Planned, wrong order |
| IN-05 | Poisoning, evasion and extraction tests come after the models ship | ML | High | Google SAIF, MITRE ATLAS | D06-20 P3, Wave 3 | D06-20 (too late) |
| IN-06 | Forwarding-confirmation mail comes from the mailbox provider, not a listed sender; no narrow tested path | Inbound | Medium | — | "code shown" only | MISSING |
| IN-07 | Forwarding address is a bearer secret; no per-sender caps or binding to the verified mailbox | Inbound | Medium | — | Rotation planned | D05-22 partial |
| IN-08 | Notification spoofing: allowlist should check package name plus signing-certificate digest | Inbound | Medium | Android package signing | Detail unspecified | D05-23 partial |
| IN-09 | Indirect prompt injection if a generative model is ever added | ML | Low (Medium if an LLM ships) | OWASP LLM01 2025 | ADR 0024 uses templates/encoders | S3 conditional |
| LR-01 | Cannot meet CERT-In 6-hour reporting: no detection, IR or named Point of Contact | India law | **Critical** (at launch) | Big Three 24/7 IR | D13-12, D12-14 not started | D13-12, D12-14 |
| LR-02 | Security event log, 180-day India logs for all ICT systems (incl. mail ingress, OAuth callbacks), log access control not built | India law | High | Centralised security logging | `security_events` absent | D13-12, D13-10; all-systems scope partial |
| LR-03 | No detection rules or alerting on security events; no SIEM adapter | Detection | High | Detection engineering; Meta security on-call | Not designed | MISSING |
| LR-04 | No on-call, IR runbook, DPDP 72-hour breach workflow | Detection | High | 24/7 IR | `docs/runbooks/` has no IR runbook | D12-14, D12-12, D09-19 |
| LR-05 | Backups not isolated or immutable; restore untested; erasure interplay undesigned | Resilience | High (launch) | CISA offline, tested backups | D12-09 EXTERNAL_BLOCKED, PITR only | D12-09; immutability MISSING |
| LR-06 | Grievance Officer and 24-hour/15-day timers | India law | High (launch) | IT Rules 2021 r.3(2) | Not started / blocked | D09-12, D15-12 |
| LR-07 | No recurring tabletop exercises | Detection | Medium | Regular drills | "one drill" | D12-14 partial |
| LR-08 | DPDP Rule 6 evidence; no security clauses in processor contracts (mail, push, Web Risk) | India law | Medium | — | No control | D08-22, D08-20 partial; contracts MISSING |
| LR-09 | Audit chain not anchored outside the database | Detection | Medium | Transparency-log anchoring | D08-21 not started | D08-21 |
| LR-10 | No honeytokens or canaries | Detection | Low-Medium | Deception tooling | None | MISSING |
| LR-11 | Status page, postmortem template, GDPR/CRA drills, possible Significant Data Fiduciary duties | India/EU law | Low | — | Not started | D12-14, D08-24, D09-15 partial |
| IF-01 | No managed DDoS/WAF edge; origin not locked to edge IPs or origin mTLS | Infrastructure | High (at launch) | Google front end stopped a 398M rps attack ([Google Cloud](https://cloud.google.com/blog/products/identity-security/google-cloud-mitigated-largest-ddos-attack-peaking-above-398-million-rps)) | Boolean `ECHO_TRUST_PROXY`, `0.0.0.0` listen | MISSING (D12-13 is caching only) |
| IF-02 | No hardened image spec, image scanning, admission policy, or Node/OS patch SLA | Infrastructure | Medium (High at deploy) | gVisor, Binary Authorization | No Dockerfile; Node 24 floating | D08-24 partial; MISSING |
| IF-03 | TLS configuration untested; certificate automation; TLS minimum version | Infrastructure | Medium | Mozilla TLS guidance | S23 Wave 6 | D12-15; test MISSING (no ID) |
| IF-04 | No security criteria for choosing a host (SOC 2/ISO, India region, private DB network, PITR) | Infrastructure | Medium | — | Runbook "free tier first" | D12-09, D13-12 partial |
| IF-05 | Service mTLS and workload identity for future services | Infrastructure | Low now | ALTS, BeyondProd | Single process | G17 (no ID) |
| PG-01 | No disclosure policy or safe harbour; `security.txt` off by default without `Policy:`; no `SECURITY.md`; private vulnerability reporting off | Programme | High | Meta, Google, Apple public disclosure policies | D08-10 PARTIAL; GitHub `enabled:false` | D08-10, D08-24; GitHub setting MISSING |
| PG-02 | No independent pen test or red team before launch (only a multi-agent self-audit) | Programme | High | Google, Meta red teams | D08-19 P4 | D08-19 (P4, too low) |
| PG-03 | No per-feature STRIDE + LINDDUN threat-model and privacy-review gate checked in CI | Programme | High | FTC-ordered privacy review of every Meta product ([FTC](https://www.ftc.gov/node/80949)) | Prose in master prompt; D04-14, D09-15 not started | MISSING as a gate |
| PG-04 | Verification maps rated too low or aimed at the wrong level: ASVS 5.0 L2 map P3; MASVS target L1 only, no MAS-R or MASVS-PRIVACY | Programme | High | ASVS/MASVS traceability | D08-17 P3; D08-18 L1 P3 | D08-17, D08-18 (scope) |
| PG-05 | Bug bounty parked | Programme | Medium | Apple top award $2M ([Apple](https://security.apple.com/blog/apple-security-bounty-evolved/)) | D15-13 EXTERNAL_BLOCKED P4 | D15-13 |
| PG-06 | No security champion or second reviewer on security code | Programme | Low | Mandatory security review | Solo owner | D11-19 partial |
| PG-07 | ISO 27001 / SOC 2 | Programme | Low (Medium if Culture Radar B2B sells) | Big Three certifications | S7, S8 | D15-13 |

## The plan covers less than half the gaps on time

The matrix names a control for 55 of the 105 gaps, and for 15 of those the control misses the key point. Many of those are ranked too low or scheduled after the features that depend on them. **D11-14 (secret scanning) is P1 and has not started.** **D08-22 (KMS) is P3**, though D05-19 and ADR 0019 need it first. **D15-06 (attestation) is P3**, though fake-account defence and ad integrity rely on it. **D08-19 (independent audit) and D11-17 (fuzzing) are P4.** **D06-20 (ML security) is Wave 3**, after the 5A models ship, and **D08-23 (RFC 9700) is Wave 6**, after 5A stores tokens. D08-18 aims at MASVS L1, while a social app holding private drafts warrants L2 plus resilience testing. (One secondary source places social apps at L2+P+R. The OWASP table itself was not confirmed.)

D15-13 is labelled EXTERNAL_BLOCKED. That sits badly with CLAUDE.md's Autonomy rule, which says not to pause for a security contact. The disclosure policy, intake port, triage SLA and `security.txt` refresh test can all be built now.

The matrix also lags the code in three places. D15-05 is NOT_STARTED, but a CI permission check already exists. D02-10 claims "device-only access", but the token is stored `WHEN_UNLOCKED`, and the defect is not recorded against it. D11-02 is VERIFIED_100 for the pinned workflow file, but GitHub does not enforce pinning on the repository.

The **50 gaps with no control at all** cluster in four places. The first is life after sign-in (ID-01 to ID-05, ID-07, ID-08, ID-10, ID-11). The second is platform integrity: anti-scraping, link scanning and sextortion (AB-02 to AB-04). The third is the forwarded-mail details: ARC, MIME rules and the confirmation path. The fourth is operator and database privilege (SW-01, SW-02, ST-02), plus detection rules (LR-03), the edge (IF-01), and the threat-model gate (PG-03).

## Only the owner can do these

Several items need the owner's GitHub admin rights, accounts or money, so no builder agent can close them. On **GitHub** (Settings, admin rights), the owner needs to:

- add a ruleset on the default branch requiring CI, blocking force-push and deletion, and requiring review once a second reviewer exists;
- enable secret scanning with push protection and validity checks;
- enable Dependabot alerts and security updates;
- run CodeQL default setup;
- enable private vulnerability reporting;
- set Actions to allowed publishers only, with SHA pinning required;
- create a signing key and turn on vigilant mode.

Whether the repository should stay public is the owner's decision. The notes did not assess the trade-off.

On **accounts**, the owner needs to:

- register hardware security keys or passkeys on GitHub, npm, Expo, Apple Developer, Google Play Console, the registrar and the cloud host;
- buy a domain, which unblocks phone passkeys (D08-08), verified app links (D02-16), DNSSEC/CAA/DMARC (D08-16), HSTS preload and certificate automation (D12-15);
- choose a host with an India region, private database networking and isolated backups;
- enrol in Play Integrity and App Attest;
- set `ECHO_SECURITY_CONTACT` to a real mailbox;
- register the CERT-In Point of Contact;
- set up the legal entity and Grievance Officer (D15-12);
- engage counsel (D09-18), who should also confirm the DPDP Rule 6 and 7 start dates.

On **money**, the owner needs to budget for:

- an independent penetration test before the India launch;
- a bug bounty after launch, through a hosted platform, once a disclosure policy is live;
- a paid Expo plan if OTA updates are enabled, because EAS Update code signing requires Production or Enterprise;
- a commercial Web Risk (or equivalent) account for link scanning;
- possibly a managed edge or WAF tier.

## Caveats and unverified claims

Some claims in the notes are second-hand or unverified, and the report keeps them marked:

- The ARC behaviour in IN-02 comes from general knowledge. RFC 8617 was not fetched.
- Apple's App Attest page did not render. Its details come from Apple's documented API shape.
- Google's risk-based login challenges and critical security alerts, and Meta's login alerts and checkpoint flow, are well known but had no fetched source.
- GitHub Actions workflow lockfiles reaching general availability in November 2026 rests on a search-result title only.
- The zero-DOM-XSS figure for Google Photos after Trusted Types comes from secondary coverage.
- Meta's $300,000 maximum bounty comes from a secondary source.
- The Meta YubiKey case study is vendor marketing.
- The /64 IPv6 bucketing practice is not sourced.
- The multi-party-authorisation wording for ST-01 comes from general knowledge of Google's *Building Secure and Reliable Systems*.
- Hermes decompilation tooling was not checked.
- The secrets sweep was a regex pass, not a gitleaks or trufflehog run.
- Who owns the production database is unknown. If it is a dedicated non-superuser, SW-01 drops toward Medium.
- DPDP Rule 7 timing is contested between sources: 13 or 14 November 2025 notification, about May 2027 effect, and whether the 72 hours also applies to notices to individuals.
- No uncommitted working-tree changes were checked for new dependencies such as `expo-updates`.

The count of 105 is this report's own deduplication. MO-13 bundles six low-severity mobile hygiene items, so a finer split would give a higher number.

## Conclusion

Echo's code-level security is not the problem. The database-enforced authorization, passkey-only sign-in and strict web headers are the work of a team that copies the Big Three's patterns. The gaps sit in three layers the matrix treats as later or external: the platform the code lives on (GitHub, owner accounts, the future host and edge), the life of an account after sign-in, and the operational machinery (detection, on-call, disclosure) that the 6-hour CERT-In clock assumes already exists. The most useful change to the plan is about order, not new work. KMS, RFC 9700, attestation, fuzzing and ML security tests need to come before the Wave 5A features that depend on them, not after.

The cheapest wins are the largest. About thirty minutes in GitHub settings closes the only Critical gap that can be exploited today. A one-line Keychain option fixes MO-04. Correcting one acceptance criterion in D05-22 removes the only Critical code-level risk before any of that code exists.
