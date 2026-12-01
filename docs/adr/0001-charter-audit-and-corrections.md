# ADR 0001: Charter audit and corrections

Status: accepted; rows 3, 8 and 13 superseded by ADR 0003. Date: 2026-12-02.

The charter's sample code and some of its claims do not meet its own invariants.
This records each departure, so a reader comparing code to charter knows why they differ.

| # | Charter text | Problem | What we do |
|---|---|---|---|
| 1 | `FORCE ROW LEVEL SECURITY`, no policies | With no policy, every ordinary role is denied everything. `FORCE` affects table owners only; it does not stop a role with `BYPASSRLS`. | Explicit policies per table, and all requests run as the `NOBYPASSRLS` role `echo_authenticated`. |
| 2 | Audit trigger locks the previous row | The first two concurrent inserts have no row to lock and both chain from zero. `created_at` and `seq_id` are outside the hash, and `\|` separators are ambiguous. | Per-stream advisory lock; hash a JSON array that includes `seq` and `created_at`. |
| 3 | Guard blocks a list of categories | Unknown categories pass (fail-open), and the client supplies the category. | Superseded by ADR 0003: a blocklist, as the product owner decided, with the domain derived from the URL and never from the client. |
| 4 | Stacker keeps one card per friend per 72 hours | Dedupe runs before grouping, so a friend's lower-scored card can never collide. | One card per friend per local day, then group, with each friend shown once per stack. |
| 5 | Detector starts with variance 1.0 and a 1e-4 floor | Steady users get enormous z-scores from tiny changes, and outliers poison the baseline that judges them. Firing a spike leaves CUSUM loaded, so it fires again. | Variance floor scaled to counts, winsorized updates, CUSUM reset on any firing. |
| 6 | `publish_day DEFAULT CURRENT_DATE` | UTC day: the cap flips at 05:30 in India. | Publish day computed from the user's inferred zone and passed explicitly. |
| 7 | Drafts in `sessionStorage` | Closing the tab loses them. | Server-side drafts protected by RLS. |
| 8 | `FITNESS` baseline; shoe ads on step streaks | Step data is health data, which Part 0 hard-blocks. | Superseded by ADR 0003: fitness is captured. Apple Health and Health Connect data stay out of ads. |
| 9 | 14-bit HyperLogLog in 1.5 KB | 2^14 registers of 6 bits is 12 KB; 1.5 KB is 11 bits. | 14 bits, about 0.8% error; size documented as 12 KB packed, 16 KB as `Uint8Array`. |
| 10 | Deterministic Laplace noise gives differential privacy | Repeat queries are safe, but *different* overlapping queries still compose, and the guarantee rests on a secret key. | Budget charged per distinct query; documented as computational DP. |
| 11 | CAA `issuewild ";"` | Cloudflare Universal SSL can issue wildcard certificates, so this can break renewal. | Not adopted until the DNS host is chosen. |
| 12 | $0 with no card at hundreds of millions of users | Free tiers stop far below that. | $0 is a constraint on today's deployment only; the cost matrix must show where it ends. |
| 13 | Retargeting audience segments | Conflicts with "zero surveillance" and with moment targeting. | Superseded by ADR 0003: restored, scheduled for Wave 4. |

## Legal claims are unverified

Statutory deadlines (DPDP, IT Rules, DSA, DMCA) are the charter's numbers. They change by amendment
and must be confirmed by counsel before launch. No code here makes Echo compliant by itself.

## Consequences

Wave 1 is the first delivery. Waves 2 to 5 are not started until Wave 1 passes its checks.
Scores in `PROJECT_REPORT.md` rate what exists, and unbuilt subsystems score 0.
