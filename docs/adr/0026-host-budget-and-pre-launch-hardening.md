# ADR 0026: Host, budget, certificates and pre-launch hardening

Status: Accepted by the product owner, 2026-12-06. Recorded by the advisor at the boundary after Wave 5A slice 1.

## Context

On 2026-12-06 the advisor ran two reviews, both now in `docs/reviews/`:

- `security-gaps-2026-12-06.md`: five research notes against Apple, Google and Meta practice. They found
  105 gaps (3 Critical, 37 High, 46 Medium, 7 Low-Medium, 12 Low), and 50 of them have no control in the matrix.
- `ai-panel-gaps-2026-12-06.md`: four outside AI answers, merged into 67 gaps in 11 themes plus 20 tough CI tests
  (T1 to T20). One answer was rejected because it gave no sources and its "missing" rows were false. The claims
  about Echo's own files were checked in the repository.

The reviews raised questions that only the owner can answer: where Echo runs, what it may cost, when certificates
are bought, and whether any gap may wait until after launch. ADR 0002 picked no host.

## Decision

1. **Host: DigitalOcean, Bangalore region (BLR1).** The start is a small droplet for the API plus managed
   PostgreSQL 17 with pgvector, private networking between them, and backups. That is about ₹2,300 a month at
   2026-12 list prices; prices are rechecked before purchase. ADR 0019's India security log
   (`SECURITY_LOG_REGION`) is satisfied by the same region. The plan grows with users. The host stays behind ports
   and typed environment variables (Autonomy rule), so a later move to AWS or Google Cloud needs no rewrite.
2. **Budget: at most about ₹20,000 a month running cost.** One-time costs (store accounts, the penetration test,
   devices) are acceptable. The lean launch run rate is about ₹3,500 a month: host, Apple Developer, paid GitHub,
   the domain and a KMS.
3. **Certificates: ISO 27001 at about 100,000 users**, or earlier if a large advertiser or partner asks for it.
   SOC 2 is skipped unless Echo sells to US enterprises. D15-13's SOC 2 half follows this decision.
4. **Every gap is fixed before launch.** All 105 security gaps, all 67 panel gaps and tests T1 to T20 are scheduled
   into pre-launch waves, Critical first (`docs/BACKLOG.md`). None is parked for after launch.
   - Law items still go to counsel before code.
   - Items that need money or accounts are built behind ports now and listed as owner tasks.
5. **The phone app is priority one.** Before launch, every factor already planned must be proven on real iPhone
   and Android devices, not only in the Expo web build that `e2e/mobile.spec.ts` drives: UI, security,
   accessibility, performance, battery, privacy and notifications. The native device proof wave in
   `docs/BACKLOG.md` is the first pre-launch item after Wave 5A.
6. **The repository stays public until shortly before launch** to keep CI free. The owner then moves to a paid
   plan and makes it private. GitHub's free protections (rulesets, secret scanning with push protection,
   Dependabot, CodeQL default setup, private vulnerability reporting) are switched on now, because they cost
   nothing on a public repository.
7. **Amendment to ADR 0022 decision 7 (forwarded receipts).** "SPF and DKIM passing" is replaced by a rule that
   proves the mail really came from the listed sender:
   - **Aligned DKIM.** A DKIM signature verifies with `d=` aligned (RFC 7489) to the `From:` domain, and that
     domain is on the source registry's list (for example `zomato.com`).
   - **SPF is never enough on its own,** because forwarding breaks it.
   - **ARC only with a trusted sealer.** An ARC chain (RFC 8617) counts only if it is sealed by an allowlisted
     forwarder (Gmail, Outlook) and its recorded results show an aligned DKIM pass.
     *(Amended by ADR 0034, 2026-12-22: no ARC seal counts, whoever sealed it. Only the sender's own aligned DKIM signature,
     intact on the mail as it arrives, proves the sender. The text above is kept as it was decided.)*
   - **Manual forwards are refused,** because the original sender cannot be proven from them.
   - **Safe MIME parsing:** depth and size limits, attachments refused, HTML never rendered, remote content never
     fetched.

   With this rule a fake "Zomato" mail never becomes a draft. D05-22's acceptance text is updated in the same
   commit as this ADR.
8. **Launch comes after every wave (owner, 2026-12-06, amends ADR 0015 decision 1).** Waves 2C, 5A, the native device
   proof wave, 6, 3, 4 and 5B are all built, with ads and every ML engine, and every gap of decision 4 closed,
   before launch. Nothing is built or fixed "after launch". The owner's words: "every feature security we discussed
   those are before launch only not anything after launch". The order of the waves is unchanged.

## Consequences

- Wave 5A's remaining slices add four urgent fixes before forwarded receipts (D05-22) and account linking (D05-19)
  are built:
  - the D05-22 rule above;
  - a dedicated non-superuser, non-login owner for every `SECURITY DEFINER` function, with a test;
  - KMS envelope encryption (D08-22);
  - the RFC 9700 OAuth controls (D08-23).
- Launch follows Wave 5B (decision 8). The native device proof wave is scheduled ahead of Waves 6, 3, 4 and 5B. Its simulator half needs no account.
  Its real-device half starts when the owner buys the Apple Developer account and has the test phones.
- Gaps with no matrix control become controls in the commit that starts the wave they are scheduled in. Scores are
  never typed (`npm run matrix -- --write`).
- **Owner tasks:** GitHub protections; hardware keys on owner accounts; the domain; DigitalOcean; store accounts;
  counsel; the CERT-In Point of Contact; the penetration test; the security contact mailbox; making the repository
  private before launch.
