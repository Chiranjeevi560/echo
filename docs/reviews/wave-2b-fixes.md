# Independent review: Wave 2B review fixes and Wave 5 part 1

Reviewer: a separate session that did not write this code. Scope: `18b1115..1784d3a` (`82d8e5a`, `4672ff7`,
`cafc2ab`, `07da551`, `1784d3a`). That covers the fixes for `docs/reviews/wave-2b.md`, migration 0008, the SSRF guard
(`safeFetch.ts`), the multi-language guard, the feed query, and the CI and scorecard changes. Special brief: can
`scripts/wave-score.ts` still report a higher score than the evidence supports, and does each fix really close its
finding? Nothing was fixed. Date: 2026-12-03.

**How findings were checked.** Scorecard checks ran in a scratch git worktree at `07da551`, the commit the
published card was scored on, using the reports downloaded from CI run 47136139649. Before any change, those reports
rebuild `docs/scorecards/wave-2b.md` exactly: 100 / 100, 33 measured metrics. Each experiment changed one report
and re-ran `node scripts/wave-score.ts --gate --ci 47136139649`. The phone fix was re-checked by running the outbox
and store code under Node's SQLite. The SSRF guard was checked in two ways: its test file was run with parts of the
guard removed, and a local server tested the exact request options it uses. Nothing was run on a phone, and the
full suites were not run.

## Do the fixes close the Wave 2B findings?

| # | Finding (Wave 2B review) | Status | How checked |
|---|---|---|---|
| 1 | 401 left the outbox, snapshots, shares and push token for the next person | **Closed** | Re-ran the reproduction: B's replay sends nothing (`foreign: 1`), B's snapshot read is empty, and `wipe` clears both tables in one transaction. Migration 0008 cascades push tokens when their session is deleted, and logout does delete it. New issues 4 and 9 below. |
| 2 | Deleting a failing report raised the card to 100 | **Closed** | Deleting `plans`, `continuity`, `native`, `axe`, `vitals`, `playwright` or `jest` now gives 82–97 and exit 1. One remaining gap, issue 1 below. |
| 3 | `--ci` accepted a run for other code | **Mostly closed** | A wrong-commit run gives "WRONG COMMIT", a score of 0 and exit 1. Bypass: issue 5. |
| 4 | Crashed Vitest file not counted | **Closed** | Counted as a failed test, and the gate fails. The headline can still round to 100: issue 6. |
| 5 | Docs edits left OpenAPI and matrix passes current | **Closed** | `report.ts:12` now excludes only `reports/`. |
| 6 | Mixed shard counts combined | **Closed** | A forged `1-of-4` mixed with seven `of-8` shards fails: "no complete set". |
| 7 | TODO scan skipped the Swift and Kotlin sources | **Closed** | A TODO added to the Swift file shows as 1 and fails the gate. |
| 8 | "Exploit tests" count was a word match | **Closed** | Whole-word regex. The metric is relabelled "tests named for an attack" and makes no per-route claim. |
| 9 | Phone `tx()` ran outside its transaction | **Closed** | Code read: `serialize()` runs `BEGIN IMMEDIATE … COMMIT` on the one keyed connection, and the Node tests go through the same code. Not run on a device. |
| 10 | Check-steps score divided by a fixed 9 | **Closed** | Scored against `STEPS` from `check-steps.ts`. |
| 11 | Skips allowed by name alone | **Closed** | A skipped "pgvector screenshots" test in the wrong file fails the gate. |
| 12 | `--no-prebuild` native runs counted | **Closed** | `prebuild: false` gives 0 and exit 1. |
| 13 | "Nine jobs" | **Closed** | Corrected in the log and the matrix. Run 47136139649 has 12 jobs, as stated. |
| 14 | Continuity missed tables holding ids in values | **Closed** | Every `app` table must now be classified. `rate_windows` and `auth_flows` are checked as held briefly. |
| 15 | CSP test could not tell the new policy from the old | **Closed** | `'strict-dynamic'` is removed. The test now needs a script with the response's nonce to run, which the old policy blocked. |
| 16 | Offline shell kept the first `index.html` | **Closed** | Code read: the cache is named per build, pages are written back, and offline navigations get the saved page or an offline page. |
| 17 | Swift data race | **Closed** | Code read: results go into a locked box. Not compiled here. |

## New findings

| # | Severity | Area | File:line | Verified |
|---|---|---|---|---|
| 1 | Medium | Scorecard | `scripts/wave-score.ts:112-113` | Reproduced |
| 2 | Medium | SSRF guard tests | `apps/api/test/ssrf.test.ts`; `safeFetch.ts:35-48` | Reproduced (guard edited, 52 of 52 still pass) |
| 3 | Medium | SSRF guard | `safeFetch.ts:37, 45` | Reproduced (same request options, local drip server) |
| 4 | Medium | Phone data loss | `apps/mobile/App.tsx:29-45`; `src/session.ts:25-36` | Code read |
| 5 | Low | Scorecard | `scripts/score-rules.ts:59`; `wave-score.ts:239` | Reproduced with `gh` |
| 6 | Low | Scorecard | `scripts/wave-score.ts:285` | Reproduced |
| 7 | Low | SSRF guard | `safeFetch.ts:17-18` | Reproduced |
| 8 | Low | Multi-language guard | `packages/shared/src/privacy/sensitiveCategoryGuard.ts` (`SECRET_WORD`) | Reproduced |
| 9 | Low | Phone session end | `apps/mobile/src/session.ts:25-42` | Code read; plausible |
| 10 | Low | CI | `.github/workflows/ci.yml` (Postgres cache key) | Code read |
| 11 | Low (nit) | Scorecard | `scripts/score-rules.ts:80` | Code read |

### 1. Medium: a cut-down Vitest or Jest report still scores 100

For browser results, the scorer checks that every spec file has Chromium results and that every requested engine
has results (`wave-score.ts:115-121`). For the two largest suites it checks nothing like that: any `vitest.json` or
`jest.json` sitting next to a current `check.json` is taken as complete. I cut the CI `vitest.json` from 16 test
files down to 4 (rls, api, ports, continuity). The card read "Backend … | 171 passed, 0 failed | 100", overall
100 / 100, exit 0. I cut `jest.json` from 9 files to 2, and the card read "41 passed, 0 failed | 100", exit 0. The
dropped files include `ssrf.test.ts`, `upgrade.test.ts`, `plans.test.ts`, `multilingual.test.ts` and both scorecard
test files. Neither report is stamped, so overwriting either one after `npm run check` (for example
`npx vitest run db/test/rls.test.ts --reporter=json --outputFile.json=reports/vitest.json`) still counts as current.

**Reproduce.**
1. Check out `07da551` in a worktree and copy in the CI reports from run 47136139649.
2. Remove all but four entries from `testResults` in `reports/vitest.json`.
3. Run `node scripts/wave-score.ts --gate --ci 47136139649`.

### 2. Medium: the SSRF guard's real connector is never tested; removing the DNS pin and the timeout passes 52 of 52

Every test in `ssrf.test.ts` that reaches a connection passes its own `connect`. The one test that uses the real
`httpsConnect` (`:63`, `https://localhost/`) is refused before it connects. So nothing exercises:
- the `lookup` override that pins the socket to the checked address, which is the DNS-rebinding defence;
- the streaming size cap;
- the timeout.

In the worktree I deleted the `lookup:` line and the `req.on('timeout', …)` line from `safeFetch.ts` and ran
`npx vitest run apps/api/test/ssrf.test.ts`: 52 passed. None of the 8 SSRF mutations in `db/test/mutate.ts` targets
`httpsConnect`. The DNS-rebinding test (`:41-44`) proves that `safeFetch` passes the checked address to whatever
`connect` it is given, not that the real connector uses it.

`safeFetch` also has no caller in production code yet (`grep -rl safeFetch apps packages` finds only the guard and
its test). So D08-13, "Any server-side fetch blocks private, local and metadata addresses", is currently true only
because no such fetch exists. That is fine as a port, but its matrix evidence lists "lookup pinned against DNS
rebinding; … time, size and type limits" as verified.

### 3. Medium: the "time limit" is an idle timeout, so a slow server can hold a fetch open almost indefinitely

`httpsConnect` passes `timeout: timeoutMs` to `https.request` (`:37`) and destroys the request on `'timeout'`
(`:45`). In Node, that option is a socket idle timeout: it fires only when no bytes arrive for `timeoutMs`. A server
that sends one byte just inside each window keeps the request alive until `maxBytes` (512 KB) is reached. At one
byte every 4.9 s, that is about 29 days per fetch. Reproduced with the same `request` options over plain HTTP: a
local server sends 12 bytes, 400 ms apart, to a request with `timeout: 1000`. The output was
`finished after 4831 ms with timeout 1000 ms`. Once link previews call `safeFetch`, a few such URLs would tie up the
workers. A total deadline (an `AbortSignal.timeout`, or a timer started before `request`) would bound it.

### 4. Medium: an expired session silently deletes the person's own unsent captures

On any 401, `boot` and `run` call `endSession('EXPIRED')`, which wipes the whole outbox (`session.ts:33`) without
telling the person. Example: someone captures links while offline. Their 30-day session expires before they
reconnect. On the next start, `/v1/me` returns 401 and the queued captures are deleted. When they sign in again,
nothing they made offline is sent, and no message says so. The owner column added for finding 1 already stops
those items from going out under another account. They could be kept for the same owner and sent after that
person signs in again, or the person could at least be told what was dropped. ADR 0010 describes the wipe but not
this loss.

### 5. Low: setting `GITHUB_RUN_ID` turns off the same-commit check

`ciMetric` treats a run as the same code if `r.headSha === head` or if `thisRun === id` (`score-rules.ts:59`), and
`thisRun` comes from `process.env.GITHUB_RUN_ID` (`wave-score.ts:239`). Locally,
`GITHUB_RUN_ID=47133150531 node scripts/wave-score.ts --gate --ci 47133150531` at `07da551` accepted a run for
`cafc2ab`. The card read "11 of 11 expected jobs green (completed, failure) | 100" and "Overall 100 / 100", with
exit 0. Without the variable, the same command gives "WRONG COMMIT" and exit 1. The run's own conclusion,
"failure", is also not part of the check. Exploiting this needs a deliberate environment variable, so the severity
is Low.

### 6. Low: the headline can read 100 / 100 while a gate fails

The total is rounded to one decimal (`:285`). With one crashed test file among about 330 tests, Correctness is
99.9 and the mean of the nine categories rounds to 100. The card printed "Overall 100 / 100 … 1 gate failing". The
gate is right, but the headline number claims more than the evidence. One option is to never print 100 while any
gate fails.

### 7. Low: one IPv6 form that embeds an IPv4 address is treated as public

`isPublicAddress('::ffff:0:7f00:1')` returns `true`. That is the IPv4-translated form `::ffff:0:0/96`, here
embedding 127.0.0.1. The mapped (`::ffff:127.0.0.1`), compatible, NAT64, 6to4 and Teredo forms are all refused. On
Linux this address is unlikely to route to loopback, so the risk is small. But the guard's header promises that
"IPv6 forms that embed IPv4 … are refused".

### 8. Low: the guard blocks common postal-code wordings as credentials

`isSecretText` returns `true` for `PIN-code 500001`, `pin-code 560001`, `Pin no. 500001 Hyderabad`,
`PIN: 500 001 Hyderabad` and `postal pin 500001`. The exclusion `pin(?!\s?code)` covers only "pin code" and
"pincode". The work log says that postal "PIN code" is not flagged. Captures with these titles are refused as
`CREDENTIAL`. This fails safe, but it blocks ordinary Indian addresses and shop pages.

### 9. Low (plausible): a wipe step that keeps failing signs every later session out at start

`finish()` clears the token (`:32`) before `wipeOffline` and `clearSharedFiles`. It removes the marker only if both
succeed. If one of them throws every time (for example an App Group file that cannot be deleted), each start runs
`finishPendingWipe` → `endSession`, which clears the token again. So nobody can stay signed in across a restart. A
person who signs in during the same app run, after a failed wipe, is also signed out at the next start. Not
reproduced: there is no device, and no fault was injected.

### 10. Low: the Postgres package cache never refreshes

The cache key is the constant `pg17-pgvector-…-v1` (`ci.yml`), and the install script installs whatever `.deb` files
are cached. Postgres 17 and pgvector minor releases, including security fixes, are therefore frozen at the first
cached version until someone edits the key. The version is not part of the fingerprint either.

### 11. Low (nit): the two scorecard files are left out of the TODO scan

`countIn` skips `scripts/score-rules.ts` and `scripts/wave-score.ts` (`score-rules.ts:80`). The point is to let them
mention the words, but a real TODO in either file is never counted.

## What held up

- **Migration 0008.** Logout and purge delete the session row (`0002:106`, `0007:236`), so the cascade really
  removes push tokens. `register_push_token` requires the caller's own live session, and `push_targets` joins only
  live sessions. Old tokens are dropped, and phones register again on their next start.
- **Feed query.** It reads authors as "the viewer plus the owners whose circle the viewer is in". That is exactly
  the `visible` policy on `published_cards` (`0001:231-232`), and no later migration changes the policy. RLS still
  applies, so blocks and mutes behave as before. The plan test now measures the route's own `FEED_SQL`.
- **Scorecard.** Missing, stale, filtered and incomplete evidence now fails, except for issues 1, 5 and 6 above. The
  published card rebuilds exactly from its CI reports.
- **Multi-language guard.** NFKC runs before matching, so mathematical and full-width digits become ASCII, and
  `asciiDigits` handles every decimal digit block it is tested on. Inputs are bounded by the API schema (title 500,
  URL 2,000 characters), so the guard's quadratic cost on long digit runs (3 s at 40,000 digits) is not reachable on
  the server.
- **CI.** Every new action is pinned by commit SHA. The `node_modules` cache is keyed on the lockfile, and
  `--ignore-scripts` is kept.
