# Independent review: Wave 2B, final (after `1784d3a`)

Reviewer: a separate session that did not write this code. Scope: `1784d3a..80de8e3` (`a7177ac`, `f05f091`,
`af329b5`, `e77b1e4`, `8977eea`, `ca26eae`, `6d97c69`, `e700ca6`, `c7b5ea5`, `80de8e3`): the answers to
`docs/reviews/wave-2b-fixes.md` (ADR 0011), the expired-session and 30-day waiting-captures change, the master brief v2
and its crosswalk. Read against `CLAUDE.md`, `docs/BIGTECH_MASTER_PROMPT.md`, `docs/BRIEF_CROSSWALK.md`, the matrix
and `docs/scorecards/wave-2b.md`. Nothing in the code was changed. Date: 2026-12-04.

**How findings were checked.**

- **Suites, run here on `80de8e3` with a clean tree.** `npm run check` passed all 10 steps: Vitest 481 passed and 1
  skipped, Jest 109 passed, the build at 14.3 KB gzip, and audit clean. `npm run e2e` passed 35 of 35 in Chromium.
  Firefox and WebKit run only in CI. Postgres 17 came from Homebrew.
- **Mutations.** `MUTATE_DRY=1 node db/test/mutate.ts` lists 287 mutations, none stale. I then ran every mutation
  on the changed phone store, outbox, session, app, SSRF guard and PIN guard with `MUTATE_FILTER`: 84 of 84 were
  caught.
- **Scorecard.** I made a scratch worktree at `80de8e3` and put in it the twelve artifacts of CI run 47199487626 (12
  jobs, all green, push run on `80de8e3`). `node scripts/wave-score.ts --ci 47199487626` gives 100 / 100, with 33
  measured metrics and 6 not measured. It matches the CI run's own `scorecard` artifact line for line, except that
  the run now reads "completed, success" instead of "in_progress".
- **Matrix.** `node scripts/matrix-score.ts --check` exits 0.
- **Phone findings.** I ran `src/offline/db.ts` and `src/offline/outbox.ts` as they are, under Node's SQLite, through
  the same `serialize()` the phone uses (scripts in the appendix). Nothing was run on a phone.

Severity follows `docs/reviews/wave-2b.md`. **High** means real harm to a person's data, or a scorecard that can read
100 over failing evidence. **Medium** means a wrong result or wrong claim that a reader would rely on. **Low** means
a narrow, latent or documentation-only problem.

## Summary table

| # | Severity | Area | File:line | Verified |
|---|---|---|---|---|
| 1 | High | Phone data loss | `apps/mobile/src/offline/outbox.ts:97-98, 109`; `src/api.ts:38`; `src/screens.tsx:232` | Reproduced (Node SQLite) |
| 2 | Medium | Phone data loss (30-day rule) | `apps/mobile/src/offline/outbox.ts:95`; `src/offline/db.ts:94` | Reproduced (Node SQLite) |
| 3 | Medium | Privacy guard, regression of a `VERIFIED_100` control | `packages/shared/src/privacy/sensitiveCategoryGuard.ts:33-34` | Reproduced |
| 4 | Medium | Crosswalk and claims | `docs/BRIEF_CROSSWALK.md:74, 80, 81, 84, 92`; `docs/BIGTECH_MASTER_PROMPT.md:683` | Matrix read; card rebuilt |
| 5 | Low | Published scorecard | `docs/scorecards/wave-2b.md:3` | Rebuilt from CI |
| 6 | Low | Crosswalk mapping | `docs/BRIEF_CROSSWALK.md:58, 60, 84`; `scripts/crosswalk-check.ts:8-27` | Code and matrix read |
| 7 | Low | Matrix evidence text | `docs/DOMAIN_MASTERY_MATRIX.md:68, 287, 289` | Checked with `gh` |
| 8 | Low | Phone erasure | `apps/mobile/src/session.ts:54`; `packages/shared/src/contracts/errors.ts:4` | Code read |
| 9 | Low | Phone (30-day rule) | `apps/mobile/src/offline/db.ts:65`; `outbox.ts:51-53, 61` | Code read; test read |
| 10 | Low (nit) | Scorecard robustness | `scripts/report.ts:19` | Reproduced |

## Findings

### 1. High: captures made offline are silently dropped once they are a day old, including the ones ADR 0011 keeps

When the phone is offline, `api()` turns the failed `fetch` into status 0 (`src/api.ts:38`). `queue()` starts a
replay at once (`src/offline/index.ts:41`). So every capture made in airplane mode is tried once while offline. The
outbox counts that try as an attempt (`outbox.ts:109`: status 0 is retryable, so `attempts + 1`).

The 23-hour rule (`outbox.ts:97-98`) then deletes any item with `attempts > 0` that is more than 23 hours old. It is
meant for a request that "may already have been applied", but a request that never left the phone cannot have been
applied. The deletion goes into `ReplayResult.expired`, and nothing shows it: the Log screen toasts only `rejected`
items (`screens.tsx:232`).

So someone who captures links on a trip with no signal, and reconnects a day later, loses all of them without a word.
This is also the exact case ADR 0011 section 1 was written for ("captures made offline were lost without a word when
a 30-day session ran out"). Its fix, not counting a 401 as an attempt, does not help, because the offline try was
already counted before the session expired. The test at `test/offline.test.ts:179` passes only because its capture
was never tried while offline.

**Reproduce.** Run `offline-loss.ts` from the appendix:

```
case 1: { sent: 0, expired: 1, left: 0, serverSaw: 0 }   // offline 30 h, same session
case 2: { sent: 0, expired: 1, left: 0, serverSaw: 0 }   // ADR 0011: kept on expiry, owner back after 48 h
```

On a device:
1. Turn on airplane mode.
2. Share a link into Echo.
3. Wait more than 23 hours, then reconnect.
4. The link never reaches the Log, and no message appears.

**What would close it.** Count an attempt only when the request may have reached the server: a timeout, a dropped
response or a 5xx, not a failure before connecting. Or show `expired` items to the person, as `rejected` ones are. Or
both.

### 2. Medium: the 30-day clock is cleared only for the items one replay reaches, so a later expiry can remove the owner's captures at once

ADR 0011 says that once the owner signs in again, "their captures are no longer waiting (`held_since` is cleared)
and neither rule touches them". The code clears `held_since` one item at a time, inside the send loop
(`outbox.ts:95`). The loop stops at the first failure, at the first item that is not yet due, and on a 401
(`outbox.ts:101, 107, 110`). Items after that point keep their old `held_since`.

At the next expiry, `wipe()` sets `held_since` only where it is NULL (`db.ts:94`), so those items keep the old date.
The next sign-in screen (`heldCaptures` → `pruneHeld`) then removes them as more than 30 days old, though their owner
was signed in two days earlier.

**Reproduce.** Run `stale-held.ts` from the appendix:
1. On day 0, A's session expires and 3 captures are kept.
2. On day 29, A signs in, but the phone is offline. The replay clears item 1 only.
3. On day 31, A's session is revoked.
4. The sign-in screen leaves 1 of A's 3 captures. Two were removed with no warning, because `endingSoon` was never
   shown for them.

No test covers more than one held item for the same owner.

**What would close it.** Clear `held_since` for all of the owner's rows in one statement when the replay starts, or
whenever `owner()` becomes non-null. Or have `wipe()` reset `held_since` for the owner's kept rows rather than set
only the NULL ones.

### 3. Medium: the postal-PIN exemption lets real PINs through, which regresses D05-04 ("never stored")

`8977eea` exempts these wordings from the credential word `pin` (`sensitiveCategoryGuard.ts:34`):

- "pin code" written with a hyphen, underscore or dot, whatever follows it;
- "pin no." or "pin number" before any six-digit number starting 1 to 9;
- "pin" before a 3 + 3 number.

The ADR says a bare PIN with a number "fails safe". These titles are now allowed by `guardCapture`, which I ran on
each:

| Title | `isSecretText` | `guardCapture` |
|---|---|---|
| `my debit card pin-code is 4821` | false | allowed |
| `upi pin-code 4821` | false | allowed |
| `UPI pin no 482913` | false | allowed |
| `my ATM pin number 482913` | false | allowed |
| `pin 482 913 for the card` | false | allowed |
| `UPI PIN 482913` (control) | true | refused |

The first two are plain bugs: a four-digit number is never an Indian postal code, yet `pin-code` is exempt whatever
follows it. The six-digit cases are a deliberate trade-off, but UPI PINs are 4 or 6 digits, and D05-04 is
`VERIFIED_100` with the gate "Passwords, codes, card numbers … never stored, in every supported language". Its
evidence was moved to run 47183935773 on `ca26eae`, after this change, without saying the guard was relaxed. CLAUDE.md
gate 1 allows no regression in a `VERIFIED_100` control.

**What would close it.** Exempt a `pin-code` form only when a postal code follows it (or nothing does). Refuse
"pin no./number + 6 digits" when a banking word (UPI, ATM, card, bank, debit, credit) appears in the same title.
Record the remaining trade-off in D05-04 as an owner decision.

### 4. Medium: the Wave 2B crosswalk rows are not proven, but the brief says "Done, verified; scorecard 100"

The crosswalk asks reviewers to check the wave's rows: "an item claimed but unproven … is a finding". Five rows name
Wave 2B, and none has a verified control:

| Ref | Item | Controls (matrix status) |
|---|---|---|
| P2.1 | Expo New Architecture, Hermes, EAS profiles | D02-01 PARTIAL, D02-02 PARTIAL, D11-11 EXTERNAL_BLOCKED |
| P2.5 | Encrypted SQLite WAL, outbox, backoff | D02-08 PARTIAL, D02-09 PARTIAL |
| P2.6a | iOS share extension, Android share receiver | D02-12 PARTIAL, D02-13 PARTIAL |
| P2.6d | Push with quiet hours | D02-15 PARTIAL, D14-13 NOT_STARTED |
| P2.10b | Expired-session captures kept, Discard, 30-day removal | ADR 0011, D02-09 PARTIAL (and findings 1 and 2) |

Only P3.T1 and P3.T2 (WebKit, axe, keyboard, Core Web Vitals) are fully verified among the 2B rows. Even so,
`BIGTECH_MASTER_PROMPT.md:683` (Part 13) says Wave 2B is "Done, verified; scorecard 100". The matrix is honest; the
brief is not.

The scorecard adds to the confusion. It reads 100 / 100 while every phone-on-device metric (native compile, Maestro
flows, cold start, screen readers, feel) is "not measured", and those are what the 2B controls' gates require. The
card follows its own rule (unmeasured is listed, not scored), but "scorecard 100" is being read as "the wave is
verified".

D02-02's gap ("needs EAS or a macOS runner") is not external under the Autonomy rule. GitHub-hosted macOS runners
can run `xcodebuild` without an Apple account, and Gradle runs on Linux.

**What would close it.** Change Part 13 to "Phone parts PARTIAL; on-device proof open (D02-01/02/08/09/12/13/15)".
Add an Xcode and Gradle compile job. State on the card which crosswalk rows its 100 covers.

### 5. Low: the published Wave 2B card is not for the current code

`docs/scorecards/wave-2b.md:3` names commit `ca26eae` and run 47183935773. That is before the 30-day change
(`e700ca6`) and before the crosswalk check step. It says 275 mutations, 99 Jest tests and 9 of 9 check steps. The
head has 287 mutations, 109 Jest tests and 10 steps.

A card rebuilt from run 47199487626 on `80de8e3` also reads 100, so the headline does not change. But the card no
longer describes the head, and work-log entry 23 does not republish it.

### 6. Low: crosswalk mapping errors, which the checker cannot see

- **P1.4a "One request clock"** maps to D05-05 (ingest clock clamp), not `app.clock()`. `app.clock()` is real and
  has mutations (`mutate.ts:73, 76`), but no matrix control names it, although gate 1 of CLAUDE.md lists it.
- **P2.6d** puts D14-13 (push gated by measured uplift, phase P3, also in P8.4 for Wave 5B) into Wave 2B scope.
- **P1.2** (Waves 2A and 5A) includes D15-06, whose gate is App Attest and Play Integrity on sensitive calls, which
  is Wave 6 by P2.7b.
- `scripts/crosswalk-check.ts` checks only that the controls and ADRs named exist. It cannot check the file's claim
  that "every item of Parts 4 to 8" has a row, or that a row names the right control.

### 7. Low: matrix evidence text is out of date for three process controls

The statuses still hold, but the evidence text no longer describes the current proof:

- D11-07 (`:287`) still says "189 of 189 in four shards" (run 47113903676). There are now 287 in 8 shards.
- D11-09 (`:289`) names a run on `8fc0bab` as "the latest commit".
- D01-12 (`:68`) says the index lists "ADRs 0001 to 0008". It now lists 0001 to 0011.

The earlier review's finding 13 was marked closed for the job count only.

### 8. Low: an account deleted on the web leaves its captures on the phone for 30 days, with a notice that cannot come true

Every 401 carries the same code (`SIGN_IN`, `errors.ts:4`). So the phone cannot tell an account deleted on the web
from an expired session, and treats it as `EXPIRED` (`session.ts:54`). The deleted person's captures are kept,
encrypted, for up to 30 days. The sign-in screen says they "will be sent when the person who saved them signs in
again", which can never happen.

ADR 0011 says account deletion removes all of the person's outbox items. That is true only when the deletion is done
on the phone. The data stays on the person's own device and Discard can remove it, so the harm is small.

**What would close it.** Have the server send a distinct reason for a deleted account, and have the phone treat it
as `SIGN_OUT`.

### 9. Low: captures kept under schema 2 never start their 30-day clock unless someone else signs in

The upgrade adds `held_since` as NULL (`db.ts:65`), which is right because it keeps them. But only a replay under
another person sets it (`outbox.ts:91`), and `pruneHeld` ignores NULL rows (`:52`). If nobody else uses the phone,
they wait forever.

Meanwhile `heldCaptures` counts them, because it counts every capture of others, held or not (`:61`), and never
warns about them. The test at `offline.test.ts:301` asserts the NULL and stops there.

### 10. Low (nit): the source fingerprint crashes on an untracked symlinked directory

`fingerprintOf` reads every untracked, non-ignored path with `readFileSync` (`report.ts:19`). A `node_modules`
symlink, which `.gitignore`'s `node_modules/` does not match, makes `wave-score.ts` throw `EISDIR` instead of
refusing cleanly. I hit this while rebuilding the card.

## Crosswalk check, Waves 2A and 2B

| Rows | Result |
|---|---|
| 2A: S13.1, P1.1, P1.3, P1.4b–g, P3.4, P3.5, P4.2, P4.3, P4.5, P4.6, P4.T, P5.1 | Every named control `VERIFIED_100` with a CI run. Each is backed by passing suites here (rls, api, ports, plans, upgrade, architecture tests; the e2e offline shell and nonce CSP). |
| 2A: P1.2 | Its 2A controls (D01-05, D01-13) are verified. The rest belong to 5A and 6 (finding 6). |
| 2A: P1.4a | Wrong control named (finding 6). The behaviour itself is mutation-tested. |
| 2B: P3.T1, P3.T2 | Verified in CI on three engines (61 of 61 axe scans; LCP 372 ms). |
| 2B: P2.1, P2.5, P2.6a, P2.6d, P2.10b | Not proven (finding 4). P2.10b is also contradicted by findings 1 and 2. |

## What held up

- **Scorecard.** It rebuilds from CI run 47199487626 exactly. The SHA-256 binding of tool outputs, the per-file
  completeness of Vitest and Jest, the `pull_request` merge check, no rounding up, and the self-scan for left-in
  markers each have tests and killed mutations.
- **SSRF guard.** It has one total deadline covering lookups, hops and bytes. The pinned lookup works on Node 24's
  `all: true` path, proven on a real TLS socket. The IPv4-translated range is refused. Every address must be public.
- **Session end.** The two-stage marker never touches a newer token. Captures are never sent under another account,
  and the property test holds.
- **Tables.** No new server table or route came after `1784d3a`, so RLS, export, delete, retention and continuity
  are unchanged and still 25 of 25.
- **CI.** All 12 jobs are green on the head. The Postgres cache key now rolls weekly and the installed versions are
  printed.

## Exit gates (CLAUDE.md), Wave 2B at `80de8e3`

| Gate | Score | Pass at 95? | Why |
|---|---|---|---|
| 1. Continuity, zero broken wiring | 90 | No | No server tables changed, and continuity is 25 of 25. But D05-04, a `VERIFIED_100` control, regressed (finding 3), and phone erasure by web deletion is incomplete (finding 8). |
| 2. Performance and scale | 95 | Yes, narrowly | Plans 8 of 8 under 50 ms at scale, bundle within 15 KB, Core Web Vitals green; no new hot server query. Phone performance on a device is not measured. |
| 3. Adversarial security and concurrency | 92 | No | The SSRF work is strong. The credential guard is bypassable by ordinary wordings (finding 3). |
| 4. Fail-closed mutations and invariants | 96 | Yes | 287 of 287 in CI. The filtered local re-run caught 84 of 84. But the invariant ADR 0011 states ("no capture is lost without a word") has no test, and findings 1 and 2 break it. |
| 5. Clean code and architecture | 97 | Yes | No left-in markers, lint clean, envelopes, OpenAPI current, ADR 0011 written. Stale evidence text (findings 5, 7). |
| 6. Hostile self-audit and clean diff | 85 | No | The self-audit missed a High and three Mediums. The published card is not for the head. The brief claims "Done, verified" for unproven rows (finding 4). |

**Verdict: Wave 2B does not pass all six exit gates at 95 or better.** It fails gates 1, 3 and 6. The first step is
finding 1: it loses real people's captures today, on the exact path ADR 0011 was written to protect. Then findings 2
and 3, then honest wording for finding 4. The CI-measured scorecard of 100 is reproducible and accurate for what it
measures. It does not measure the phone on a device, and it does not cover the defects above.

## Appendix: reproduction scripts

Save each script outside the repository and run it with `node --experimental-transform-types --no-warnings <file>`.
Both use the store and outbox code as it is.

`offline-loss.ts` (finding 1):

```ts
import { DatabaseSync } from 'node:sqlite';
const M = '/Users/Chiranjeevi/echo/apps/mobile/src/offline/';
const { SCHEMA, SCHEMA_VERSION, serialize, wipe } = await import(M + 'db.ts');
const { Outbox } = await import(M + 'outbox.ts');
function store() { const d = new DatabaseSync(':memory:'); d.exec(SCHEMA); d.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
  return serialize({ exec: async (s: string) => { d.exec(s); }, run: async (s: string, p: any[] = []) => ({ changes: Number(d.prepare(s).run(...p).changes) }), all: async (s: string, p: any[] = []) => d.prepare(s).all(...p) as any }); }
const H = 3_600_000; let n = 0; const key = () => `k${String(++n).padStart(20, '0')}`;
const offline = async () => { throw Object.assign(new Error('OFFLINE'), { status: 0 }); }; // what api() throws when fetch fails (api.ts:38)
const saved: unknown[] = []; const online = async (_m: string, _p: string, b: unknown) => { saved.push(b); };
// 1. Offline for 30 hours, no session change: queue() replays at once (offline), the phone reconnects a day later.
{ let t = 0; const db = store(), ob = new Outbox(db, key, () => t);
  await ob.enqueue('101', 'POST', '/v1/capture', { title: 'trek link' }); await ob.replay(offline, () => '101');
  t = 30 * H; const r = await ob.replay(online, () => '101');
  console.log('case 1:', { sent: r.sent, expired: r.expired.length, left: (await ob.pending()).length, serverSaw: saved.length }); }
// 2. ADR 0011's own case: offline capture, session expires, same person signs back in two days later.
{ let t = 0; const db = store(), ob = new Outbox(db, key, () => t);
  await ob.enqueue('101', 'POST', '/v1/capture', { title: 'kept for me' }); await ob.replay(offline, () => '101');
  t = 20 * H; await ob.replay(async () => { throw Object.assign(new Error('401'), { status: 401 }); }, () => '101');
  await wipe(db, { owner: '101', keepCaptures: true }, t);           // endSession('EXPIRED'): kept for 101
  t = 48 * H; const r = await ob.replay(online, () => '101');       // 101 signs in again
  console.log('case 2:', { sent: r.sent, expired: r.expired.length, left: (await ob.pending()).length, serverSaw: saved.length }); }
```

`stale-held.ts` (finding 2):

```ts
import { DatabaseSync } from 'node:sqlite';
const M = '/Users/Chiranjeevi/echo/apps/mobile/src/offline/';
const { SCHEMA, SCHEMA_VERSION, serialize, wipe } = await import(M + 'db.ts');
const { Outbox } = await import(M + 'outbox.ts');
const d = new DatabaseSync(':memory:'); d.exec(SCHEMA); d.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`);
const db = serialize({ exec: async (s: string) => { d.exec(s); }, run: async (s: string, p: any[] = []) => ({ changes: Number(d.prepare(s).run(...p).changes) }), all: async (s: string, p: any[] = []) => d.prepare(s).all(...p) as any });
const DAY = 86_400_000; let t = 1_000_000_000, n = 0;
const ob = new Outbox(db, () => `k${String(++n).padStart(20, '0')}`, () => t);
const A = '101';
for (const i of [1, 2, 3]) await ob.enqueue(A, 'POST', '/v1/capture', { i });
await wipe(db, { owner: A, keepCaptures: true }, t);          // day 0: A's session expires, 3 captures kept
t += 29 * DAY;                                                 // day 29: A signs in again, but the phone is offline
await ob.replay(async () => { throw Object.assign(new Error('offline'), { status: 0 }); }, () => A);
console.log('after A is back:', d.prepare('SELECT id, held_since FROM outbox').all());
t += 2 * DAY;                                                  // day 31: A's session is revoked before reconnecting
await wipe(db, { owner: A, keepCaptures: true }, t);
console.log('sign-in screen:', await ob.heldCaptures(null));  // prunes
console.log('left:', d.prepare('SELECT id FROM outbox').all());
// after A is back: ids 2 and 3 still hold day 0; left: [ { id: 1 } ]
```
