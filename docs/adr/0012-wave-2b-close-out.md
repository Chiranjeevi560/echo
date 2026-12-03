# ADR 0012: Wave 2B close-out (final review findings)

Status: Accepted, 2026-12-04. Answers `docs/reviews/wave-2b-final.md`. Builds on ADR 0011.

## 1. The 23-hour rule starts only when the server may have applied a request

**Problem.** A capture made in airplane mode was tried once while offline (`queue()` replays at once), the failed
try counted as an attempt, and a day later the 23-hour rule dropped it without a word. That also defeated ADR 0011's
own case: captures kept on an expired session were dropped when their owner signed back in a day later.

**Decision.** Each outbox item records `reached_at`: the first time an answer proved the server saw the request and
may have applied it (408, 409 or a 5xx: `mayHaveApplied` in `apps/mobile/src/offline/outbox.ts`). The item is given
up 23 hours after that, never counted from when it was queued. A failure with no answer at all (status 0), a 401,
425 or 429 never starts the clock. `attempts` still counts every retryable failure, for backoff only. An item that is
given up is shown on the Log screen ("Could not confirm … was saved"), so nothing is removed without a word.

**Cost, accepted.** `fetch` cannot tell "never connected" from "sent, then lost the answer". A request that reached
the server and lost its answer, followed by 23 hours in which the phone gets no answer of any kind, is sent again
with its old key after the server forgot it, and the capture shows twice in the Log, where it can be deleted. Losing
a capture silently is worse than a visible duplicate (owner decision of 2026-12-04: captures are kept for their
owner). Stores from schema 3 and earlier gain `reached_at` as NULL: whether an old item ever reached the server is
unknown, so it is kept.

## 2. Waiting captures: one clock per person, reset when they are back

- When a replay starts with someone signed in, all of that person's captures stop waiting at once
  (`held_since = NULL` in one statement), not one by one inside the send loop, which missed every item after the
  first that could not be sent (finding 2).
- When a session expires, all of that person's kept captures start waiting from that moment; nobody else's clock
  is moved.
- A capture of someone else's with no clock (a wipe that never ran, or a store upgraded from schema 2) starts
  waiting the first time the sign-in screen or a replay sees it, so it is counted, warned about and removed like the
  others (finding 9).

## 3. Postal PIN wordings never shelter a banking PIN

The postal exemptions of ADR 0011 stay, narrowed (finding 3):

- "pin code", "pincode", "pin-code" (and the Indic forms) are an address only when a six-digit postal code, or no
  number at all, follows. "upi pin-code 4821" is a credential.
- No exemption holds in a title that also names a bank, a card, UPI, an ATM, a wallet or a payment app, in English
  or the supported Indian languages: "UPI pin no 482913" and "my ATM pin number 482913" are credentials.
- **Trade-off left (owner decision, recorded in D05-04):** "pin no. 482913" with no banking word reads as a postal
  code and is allowed. Refusing it would refuse ordinary Indian addresses.

## 4. A deleted account is told apart from an expired session

Every 401 said `SIGN_IN`, so a phone kept a deleted person's captures for 30 days with a promise that could not come
true (finding 8). Migration `0009_deleted_sessions.sql` keeps the SHA-256 hashes of a deleted account's live session
tokens for 31 days, with nothing else (no user id, device or time of use), written by a trigger on every deletion of
an account row. A request presenting one of them gets 401 with `reason: ACCOUNT_DELETED`; the phone then ends the
session as `DELETED`, which removes everything of that person (kept captures included) and calls nothing on the
server.

- **Data class:** not personal (a hash of a dead random token). **Who can read it:** nobody signed in (RLS forced,
  no policy, no grant); only `app.session_gone_reason()` for the API role. **Retention:** 31 days
  (`PURGE_DELETED_SESSIONS`). **Export / erasure:** not a person's record, and created by the erasure itself.
- **STRIDE.** Information disclosure: the answer only says the presented token belonged to a deleted account, which
  only its holder can ask. Spoofing: a guessed token hash never matches (256-bit random tokens). Denial of service:
  one indexed lookup, only after a token failed. Tampering: no role but the owner writes the table.

## 5. Honest claims

- Part 13 of the brief, the crosswalk and the scorecard say "proven" only where a CI test proves the row: the
  published card lists the wave's crosswalk rows and the status of each named control, computed from the matrix.
- The one request clock (`app.clock()`) gets its own control, D01-14, so the crosswalk row P1.4a names what proves
  it; P2.6d no longer pulls D14-13 (Wave 5B) into Wave 2B; P1.2's App Attest control is listed under Wave 6.
- `scripts/crosswalk-check.ts` now also checks completeness: every stage of Part 4, every phase of Part 5 and every
  numbered build item of a phase has a row. Whether a row names the right control stays a review question.
- The phone's native compile (D02-02) is not external: GitHub-hosted macOS runners can build without an Apple
  account. It stays open under crosswalk row P2.1.
- The source fingerprint hashes an untracked link by where it points instead of following it (finding 10).
