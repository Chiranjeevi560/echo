# ADR 0011: An expired session keeps its captures for the same person; the scorecard and SSRF guard tightened

Status: Accepted (2026-12-04). Answers the independent review `docs/reviews/wave-2b-fixes.md` (4 Medium, 7 Low).
Amends ADR 0010 section 1 (what a session's end removes) and section 3 (the scorecard).

## 1. Expired sessions keep the person's unsent captures (finding 4, owner decision)

**Decision (product owner, 2026-12-04).** When a session expires, keep that person's unsent offline captures, tagged
to their user id, and send them only after the same person signs in again; tell them they are waiting. Never send
them to another account.

Before: every 401 wiped the whole outbox, so captures made offline were lost without a word when a 30-day session
ran out before the phone reconnected.

Now (`apps/mobile/src/session.ts`, `src/offline/db.ts`, `src/offline/outbox.ts`):
- **What each ending removes.** Sign out and account deletion remove all of the person's outbox items. An expiry or
  revocation (any 401) removes the person's other queued requests but keeps their captures (`POST /v1/capture`, the
  only thing the app queues today). Cached screens (snapshots) always go. Captures another person left waiting are
  never removed by someone else's ending. One SQL statement in one transaction.
- **Whose.** The user id comes from `/v1/me`, kept in memory and in the keychain beside the token (`echo-owner`), so
  a 401 at start, before `/v1/me` answers, still knows whose captures to keep.
- **Never under another account.** A replay sends only items whose owner is the signed-in person, re-checked before
  each send. Anyone else's are skipped and kept (they were deleted before this decision). A property test drives
  random sequences of people, captures and expiries and checks no item is ever sent under anyone but its owner.
- **The 23-hour rule does not start on a 401.** That rule gives up an item that may already have been applied once
  its idempotency key is about to expire. A 401 is refused before anything is applied, so it is no longer counted as
  an attempt; otherwise a capture whose owner signed back in after a day would have been dropped.
- **Telling them.** The sign-in screen shows how many captures are waiting and that they go only to the person who
  saved them, never their titles (the phone may be shared). Once that person is back, the Log screen lists them under
  "Waiting to send" as before.
- **30 days, then removed; Discard any time (owner decisions, 2026-12-04).** Kept captures wait at most 30 days
  from when they started waiting (`held_since`, set when the expiry keeps them, or when a replay first skips them
  if that wipe never ran), and are removed at the next sign-in screen or replay after that. From 28 days the sign-in
  screen says how many will be removed within 2 days. Its Discard button removes all waiting captures after a
  confirm step that says they will never be sent and it cannot be undone. Once the owner signs in again their
  captures are no longer waiting (`held_since` is cleared) and neither rule touches them, nor the signed-in person's
  own captures at any time. Store schema 3 adds the column in place, so captures waiting under schema 2 are kept.
- **Known limit, by owner decision.** iOS shares still in the App Group when the session ends carry no user id and
  are deleted as before; shares are normally moved into the outbox each time the app opens while signed in.

## 2. A wipe that keeps failing no longer signs everyone out (finding 9)

The crash marker now has two stages: `TOKEN` until the token is cleared, then `DATA`. At start, a `TOKEN` marker
finishes the whole ending, and a failure keeps the phone signed out, as before. A `DATA` marker only retries the
data steps; if one fails again the marker stays for the next start and sign-in goes ahead, because finishing it never
touches the token. The marker written by the previous version (`'1'`) is finished as the full wipe it stood for.

## 3. The scorecard (findings 1, 5, 6, 11)

- Vitest and Jest reports must have results for every test file their runner finds (`testFiles` in
  `scripts/check-steps.ts`, which `vitest.config.ts` also uses), and `check.json` records the SHA-256 of every tool
  output it vouches for; a file cut down or rewritten after the run is refused.
- `GITHUB_RUN_ID` no longer selects or vouches for a run. A run counts for the code being scored when its commit is
  HEAD, or, for a `pull_request` run, when git shows HEAD is the clean merge of the head the run names (its tree
  equals `git merge-tree` of its two parents). The scorecard job checks out full history for this. A finished run
  that ended red fails, whatever its jobs say.
- Scores are floored to one decimal, never rounded up, and no metric, category or total shows 100 while it fails or
  while any part of it is below 100.
- The scorecard's own files are scanned for left-in markers; the words are spelled in pieces there instead.
- CI's Postgres package cache key names the ISO week, so minor and security releases arrive within a week
  (finding 10); the installed versions are printed.

## 4. The SSRF guard (findings 2, 3, 7)

- One total deadline covers the whole fetch: each lookup, every redirect and every byte. A server that drips a byte
  inside each idle window is cut off. The idle timeout stays as well.
- The real connector is tested on a real socket against a local TLS server whose certificate is for `rebind.test`,
  a name no DNS answers, so only the pinned lookup can reach it. That test found the pin did not work on Node 24:
  Node asks the lookup for every address (`all: true`), and the old callback threw `Invalid IP address: undefined`
  on every real fetch. It failed closed (nothing was fetched) and no production code calls `safeFetch` yet.
- `::ffff:0:0:0/96` (IPv4-translated, such as `::ffff:0:7f00:1` for 127.0.0.1) is refused.

## 5. Postal PIN codes are not credentials (finding 8)

"PIN" is also India's postal code. The credential word `pin` no longer matches in "pin code" written with a hyphen,
underscore or dot, after "postal", "area" or "zip", in "pin no." or "pin number" before a six-digit postal code
(first digit 1 to 9), or before a postal code written 3 + 3 ("500 001"). A bare PIN with a number ("PIN 4821",
"PIN: 482913") is still refused: it fails safe. The Indian-script forms accept a hyphen before "code" as well.
