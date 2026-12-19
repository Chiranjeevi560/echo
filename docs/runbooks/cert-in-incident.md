# Runbook: security incident and the CERT-In 6-hour report

Owner: the person on call (`docs/runbooks/on-call.json`). Sources: CERT-In Directions under section 70B(6) of the IT
Act, 28 April 2022, and CERT-In's FAQs (read 2026-12-05); ADR 0019; DPDP Act 2023 s. 8(6) and the DPDP Rules (72 hours
to the Board). Google's SRE book (incident command) and its incident-management guide are the model for the roles.

## The clock

| Time from noticing | What must be done |
|---|---|
| 0 | A page arrives (detection rule) or a report comes in (security.txt, a person, a partner). That moment is "noticed". |
| 0 to 15 min | The person on call acknowledges and opens the incident: `SELECT app.incident_open('<Annexure I type>', '<short title>', '<noticed at>')` as a member of `echo_security_reader`. The database sets the CERT-In deadline (noticed + 6 h) and the DPDP one (+72 h). |
| 15 min to 2 h | Contain: tighten the rate limits (`limits`), turn the feature off with its flag, revoke sessions. Pull the evidence (below). |
| 2 h to 5 h | Draft the CERT-In form with what is known. FAQ Q30 allows a first report that is completed later. |
| before 6 h | Send the form and the logs to **incident@cert-in.org.in**; then `SELECT app.incident_reported(<id>)`, which records whether it was on time. |
| before 72 h | If personal data was breached: the Data Protection Board and the people affected (D09-19, with counsel). |
| within 5 working days | A blameless postmortem (template below), and a fix for each cause. |

## Roles (Google's incident command)

- **Incident commander**: the person on call until they hand over. Decides; keeps the clock.
- **Operations**: contains and fixes. In a one-person rota the commander does this too; a second person is needed
  before launch (see `on-call.json`).
- **Communications**: CERT-In, the Board, people affected, the status page.

## Evidence: the security log

1. As a member of `echo_security_reader`, ask for the window with a written reason, then read it with the ticket that
   comes back. The request is written to the audit chain and must be committed before the ticket works, so a read
   always leaves its trace (a ticket is yours alone and lasts an hour):
   `SELECT app.security_events_open('<from>', '<to>', 'CERT-In incident <id>: <why>')` (at most 31 days at a time), then
   `SELECT * FROM app.security_events_read('<ticket>')`.
2. Unseal addresses and user agents only for the incident's window: take the day keys the same way
   (`app.security_keys_open(<days>, <reason>)`, then `app.security_keys('<ticket>')`),
   unwrap them through the KMS, and open the sealed fields (`unseal` in `apps/api/src/domain/securityEvents.ts`).
   `scripts/incident-drill.ts` shows every step. Keys older than 180 days are destroyed: those fields cannot be read.
3. Attach the rows (time in UTC, type, route, status, request id, and the addresses where readable) to the report.
   The request id joins each row to the request log.

## Annexure I types

ADR 0019 lists the types Echo can expect: iii, iv, vii, viii, xi, xii, xv, xvi, xvii, xviii and xx. Choose the type
from the official Annexure I text of the Directions (https://www.cert-in.org.in/Directions70B.jsp), not from memory.
The database accepts only i to xx. The drill uses xi for credential stuffing; check that choice against the text
before the first real report.

## Detection rules that page

`apps/api/src/domain/detection.ts` (`RULES`): failed sign-in bursts, repeated step-up failures on one account,
recovery-code bursts, one account refused again and again, rate-limit floods, server errors, any blocked
server-side request or forged webhook (page); staff actions and flag changes (notify). Each window is judged once
(`app.security_detect_claim`); a page that fails is retried on the next tick.

## Drills

A drill runs before the India launch and every 6 months after (ADR 0019). The automated drill
(`node scripts/incident-drill.ts`, and `db/test/drill.test.ts` on every push) proves the chain works end to end. The
person on call also runs a timed tabletop: start a clock, follow this runbook from a fake page to a drafted report, and
record the result in `docs/runbooks/drills/`.

## Postmortem template

- Summary, impact (people, data, minutes), and the timeline from noticing to resolution.
- Root causes and contributing factors (no blame).
- What went well, what went badly, where we were lucky.
- Actions: each with an owner and a date, tracked in `docs/BACKLOG.md`.
