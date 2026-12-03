# Independent review: Wave 2B

Reviewer: a separate session that did not write this code. Scope: the Wave 2B commits named in `docs/WORK_LOG.md`
entries 17 and 18, `77ebe83..18b1115` (`02bb440`, `0b889e8`, `64b0e4e`, `8fc0bab`, `b75eb85`, `18b1115`), read
against `CLAUDE.md` and `docs/scorecards/wave-2b.md`. Special brief: can `scripts/wave-score.ts` report a higher
score than the evidence supports? Nothing was fixed. Date: 2026-12-03.

**How findings were checked.** Scorecard findings were reproduced in a scratch git worktree checked out at `b75eb85`
(the commit the published card was measured on), using a copy of the real `reports/` from CI run 47116991629. Before
any change, that copy rebuilds the published card exactly: 100 / 100, 31 measured metrics (32 with `--ci`). Each
experiment then changed one report file and re-ran `node scripts/wave-score.ts --gate`. The phone findings were
checked by running the outbox and store code under Node's SQLite, and by reading the `expo-sqlite` source that is
installed. Nothing was run on a real phone. Each finding below says how it was checked.

Severity: **High** means real harm to a person's data, or a scorecard that can read 100 over failing evidence.
**Medium** means a wrong result or wrong claim that a reader would rely on. **Low** means a narrow, latent or
documentation-only problem.

## Summary table

| # | Severity | Area | File:line | Verified |
|---|---|---|---|---|
| 1 | High | Privacy (phone) | `apps/mobile/App.tsx:28-35` | Reproduced (Node, store level) |
| 2 | High | Scorecard | `scripts/wave-score.ts:68-71, 229-231` | Reproduced (5 of 5 reports) |
| 3 | Medium | Scorecard | `scripts/wave-score.ts:171-176` | Reproduced with `gh` |
| 4 | Medium | Scorecard | `scripts/wave-score.ts:49-51` | Reproduced (real Vitest JSON) |
| 5 | Medium | Scorecard | `scripts/report.ts:10`, `scripts/wave-score.ts:198-201` | Reproduced |
| 6 | Medium | Scorecard | `scripts/wave-score.ts:87-93` | Reproduced |
| 7 | Medium | Scorecard | `scripts/wave-score.ts:218` | Reproduced |
| 8 | Medium | Scorecard and claims | `scripts/wave-score.ts:119` | Reproduced (list of matched tests) |
| 9 | Medium | Phone store | `apps/mobile/src/offline/sqlite.native.ts:37` | Library source read; not run on a device |
| 10 | Low | Scorecard (latent) | `scripts/wave-score.ts:168` | Reproduced |
| 11 | Low | Scorecard | `scripts/wave-score.ts:96-100` | Reproduced |
| 12 | Low | Native check evidence | `scripts/native-check.ts:18-21, 66` | Code read |
| 13 | Low | Docs claims | `docs/WORK_LOG.md` entry 18; `docs/DOMAIN_MASTERY_MATRIX.md:85-280` | Checked with `gh` |
| 14 | Low | Continuity gate claim | `db/test/continuity.test.ts:44-50` | Code and migrations read |
| 15 | Low | CSP test strength | `e2e/web.spec.ts:399-420` | Code read |
| 16 | Low | Service worker | `apps/web/src/sw.ts:4, 29-31` | Code read |
| 17 | Low | iOS share extension | `apps/mobile/plugins/ios/ShareViewController.swift:16-31` | Plausible; code read |

## Findings

### 1. High: an expired session leaves one person's queued captures, cached screens and pushes for the next person on the phone

`signOut` (`App.tsx:26`) wipes the offline store. The 401 paths do not. In `run` (`App.tsx:28-31`) and in `boot`
(`App.tsx:33-35`), a 401 only calls `saveToken(null)` and `setMe(null)`. Nothing else is cleared:

- The outbox keeps the person's unsent captures, because 401 is retryable (`src/offline/outbox.ts:21`). The next
  person to sign in on the phone triggers `sync()`, which runs `replay()`, and those captures are posted into the
  new person's account with the new person's token.
- Snapshots are stored under fixed names (`'drafts'` and `'feed'` in `src/screens.tsx:42, 141`), not per person.
  While offline, the next person is shown the previous person's private drafts and feed (`loadWithSnapshot`,
  `src/offline/index.ts:40-50`).
- `unregisterPushToken` never runs, so the server keeps sending the previous person's pushes to this phone.
- iOS shares waiting in the App Group (`shares/*.json`) are kept after any sign-out, including the normal one. The
  next person to sign in has them saved straight into their log (`src/shareInbox.ts:25-42`).

A session ends with a 401 when it expires, when it is revoked from another device, or when the account is deleted
from the web. Each of these takes this path. The ADR 0009 and work-log claim "local data wiped on sign-out" holds
only for the Sign out button.

**Reproduce.** Run the store code under Node's SQLite with the script in the appendix. The script uses
`src/offline/db.ts` and
`src/offline/outbox.ts` as they are. Person A's capture is queued while A's token returns 401. Then B's token works
and the replay runs. Output: `server saw: B <- /v1/captures {"title":"A's capture",...}`, and the drafts snapshot
still returns `A private draft`. On a device:
1. Sign in as A in airplane mode.
2. Share a link, so it is queued.
3. Revoke A's session from the web, then reconnect.
4. Sign in as B.
5. B's log now holds A's link.

### 2. High: missing evidence counts as "not measured", so deleting a failing report raises the score back to 100

A metric whose report is missing gets `score: null` (`wave-score.ts:68, 71`). A category is the mean of its
non-null metrics (`:229`). The total only needs each category to have at least one measured metric (`:230-231`).
So a report that shows a failure can be dropped, and the card reads 100 again with `--gate` passing. Results, at
`b75eb85` with the CI reports:

| Experiment | Card | `--gate` |
|---|---|---|
| One hot query at 900 ms in `plans.json` | 99.5, gate failing | exit 1 |
| The same, with `plans.json` deleted | **100 / 100** | **exit 0** |
| `continuity.json` with one table not under RLS | 99.9, failing | exit 1 |
| `continuity.json` deleted (five metrics gone) | **100 / 100** | **exit 0** |
| `native.json` with one problem | 99.8, failing | exit 1 |
| `native.json` deleted | **100 / 100** | **exit 0** |
| One axe violation | 99.9, failing | exit 1 |
| `axe.jsonl` deleted | **100 / 100** | **exit 0** |
| INP 200 ms in `vitals.json` | 98.8, failing | exit 1 |
| `vitals.json` deleted | **100 / 100** | **exit 0** |

The scorecard's only defence is the line "N not measured" and the list of missing files at the end. A report can go
missing without anyone deleting it:
- The plans test writes nothing when no query was measured (`db/test/plans.test.ts:40`).
- `native-check.ts` throws before `writeReport` if prebuild fails (`:20`).
- A crashed e2e run leaves no `playwright.json`.
- A filtered e2e run (`npx playwright test e2e/mobile.spec.ts`) still stamps `playwright-run.json` in global setup,
  then clears `axe.jsonl` and `vitals.json`. The card then counts 11 browser tests as "all pass, 100", and the vitals,
  keyboard and axe metrics drop out (reproduced: 98.1 here, only because of the engine metric).

**Reproduce.**
1. `git worktree add --detach <dir> b75eb85`, then copy the CI `reports/` into it.
2. Run `rm reports/plans.json; node scripts/wave-score.ts --gate; echo $?`. It prints 100 / 100 and exit 0.

### 3. Medium: `--ci <run>` accepts any GitHub Actions run, including one for different code

`wave-score.ts:171-176` reads the run's `conclusion` and `jobs`. It does not compare the run's `headSha` with
`HEAD`. Its metric is also `gate: false`. A card for `b75eb85` built with `--ci 46966458323` reads
"GitHub Actions run 46966458323 | 6 of 6 jobs green | 100". That run is the Wave 2A run on `d5b3f33`, and it has no
native config job. The published card names its run in the header, but nothing ties that run to the commit.

**Reproduce.** In the worktree, run `node scripts/wave-score.ts --ci 46966458323`, then
`grep "GitHub Actions" reports/scorecard.md`.

### 4. Medium: a Vitest file that crashes is invisible to the Correctness metric

`jestLike` counts only `assertionResults` (`wave-score.ts:49-51`). In Vitest's JSON, a file that throws at import is
`status: "failed"` with `assertionResults: []`. A file whose `beforeAll` throws reports its tests as `skipped`.
Checked with the project's Vitest on three scratch files:
- `a.test.ts`: passed.
- `b.test.ts`: `failed`, message `'boom at import'`, `[]`.
- `c.test.ts`: `failed`, message `'db down'`, `[('needs db', 'skipped')]`.

The second file is not counted at all. With such an entry added to the real `vitest.json` (and `check.json`
stopping at `test`, as `check.ts` does), the card still shows "Backend ... | 265 passed, 0 failed | 100", and
Correctness stays at 100. The overall score falls only through the check-steps metric (97.5). Jest, the bundle and
audit then go "not measured" (finding 2) instead of 0.

**Reproduce.** Run the three-file Vitest example above, or append
`{"name":"x.test.ts","status":"failed","assertionResults":[]}` to `reports/vitest.json`.

### 5. Medium: the OpenAPI and matrix results stay "pass" after the files they checked are edited

The fingerprint leaves out `docs/` and every `*.md` file (`report.ts:10`). The check steps `openapi` and `matrix`
validate `docs/openapi.v1.json` and `docs/DOMAIN_MASTERY_MATRIX.md`. I appended a byte to the spec and a fake
`VERIFIED_100` row to the matrix. The fingerprint stayed `c2bf4aa959c9a984`, and `wave-score --gate` exited 0 with
"OpenAPI spec matches the routes | pass" and "Mastery matrix scores match its rows | pass". Meanwhile
`node scripts/matrix-score.ts --check` exited 1.

A related point: the header of `report.ts` says that editing docs does not make a result stale. That holds only
while the edit is uncommitted. `HEAD` is hashed in, so committing the work log (as `18b1115` did) makes every report
stale.

### 6. Medium: mutation shards from different shard counts are combined and reported as complete

`wave-score.ts:87-89` takes `n` from the first shard file. It accepts the set if there are `n` files whose shard
indexes are distinct. It never checks that each file's own `shard[1]` equals `n`, and it never checks that the
totals add up to the `defined` count each report carries. With `mutation-1-of-2.json` (95 mutations) and
`mutation-2-of-4.json` (48 mutations), the card reads "Mutation kill rate | 142 of 142 (100%) | 100". All 189
mutations are defined, so 47 were never run. Mixed files are a normal local state: `mutate.ts` never removes other
shard files, and CI artifacts get downloaded into `reports/`.

**Reproduce.**
1. Keep only `mutation-2-of-4.json`.
2. Copy `mutation-1-of-4.json` to `mutation-1-of-2.json` and set its `shard` to `[1,2]`.
3. Run the score.

### 7. Medium: the TODO scan never reads the app's Swift or Kotlin code

`countIn` skips every directory named `ios` or `android` at any depth (`wave-score.ts:218`). That rule is meant for
the generated native folders. The only Swift and Kotlin sources in the repository are
`apps/mobile/plugins/ios/ShareViewController.swift` and
`apps/mobile/plugins/android/ShareReceiverActivity.kt`, so the `swift|kt` in the file pattern matches nothing. I
added `// TODO` and `// FIXME` to those two files, and the card still read "TODO, FIXME or XXX left in code | 0 | 100".

### 8. Medium: the "exploit tests" count is a word match that counts ordinary tests

The Security metric (`wave-score.ts:119`) counts any test whose name or file matches
`/...|race|lock|...|replay|...|permission|.../i`. `lock` matches "block" and "clock", and `replay` matches a play
counter. Of the 46 tests counted on the published card, these are among them:
- "DatabasePort … sets the database clock to the request time" (twice)
- "plays counts once per play and again on a replay"
- "telemetry is idempotent, clamps clocks"
- "rate limits and flows refuses minors at the database"
- "keyboard only: consent, publish a draft…, block someone"
- "mute is private and only hides"

The score is a pass rate, so this does not raise the number. But the card and the work log present "46 passed" as
coverage of IDOR, forgery, injection, SSRF, replay, races and escalation. Gate 3 asks for those per route and per
table, and nothing here measures that. The Privacy metric (`:137`) has the same weakness: `block` and `export`
match by word.

**Reproduce.** Apply the regex from `wave-score.ts:119` to the test names in `reports/vitest.json` and
`reports/playwright.json` (as `named()` does). It returns the 46 tests, including those listed above.

### 9. Medium: the phone store's `tx()` is not a transaction on a device

`sqlite.native.ts:37` calls `d.withExclusiveTransactionAsync(async () => { out = await fn(); })` and ignores the
`txn` argument. In the installed `expo-sqlite` (`node_modules/expo-sqlite/src/SQLiteDatabase.ts:180-205, 800-806`),
that method opens a new native connection (`useNewConnection: true`) and runs `BEGIN` and `COMMIT` on it. The
library documents that "Any queries inside the transaction must be executed on the `txn` object". Here, `fn` runs
its statements on the original connection `d`, so they are outside the transaction. The new connection also never
receives `PRAGMA key`.

So `wipe()` (`db.ts:44`) is two independent deletes. A crash between them leaves snapshots on the phone. If the
library ever makes the transaction connection take a lock first, the deletes would fail with "database is locked";
`signOut` swallows that error with `.catch(() => undefined)` (`App.tsx:26`). The `LocalDb` contract says "no other
write interleaves". The Node adapter in `test/offline.test.ts` keeps that promise, so the tests cannot catch the
difference. This was verified from the library source only, not on a device.

### 10. Low: the check-steps score divides by a fixed 9

At `wave-score.ts:168`, `pct(ok, 9)` hard-codes today's step count. With a tenth passing step in `check.json`, the
card read "Check steps | 111.1", "Reliability | 105.6" and "Overall 100.6 / 100". This is latent: it appears as soon
as a step is added to `check.ts`.

### 11. Low: any test can be skipped "with a reason" by its name

The allowed-skip list (`wave-score.ts:96-100`) matches the test name only, on any engine and any runner. I renamed a
skipped backend test to "erasure screenshot of export" and the card read "2 skipped, 0 without a reason | 100". The
reasons in the list (for example "CPU throttling exists only in Chromium") are not checked against the runner or the
engine that skipped.

### 12. Low: the native check can stamp the current code on old native folders

`node scripts/native-check.ts --no-prebuild` checks `ios/` and `android/` as they are. Those folders are
git-ignored, so they are outside the fingerprint. The report is still stamped with the current fingerprint
(`:66`), and it does not record that prebuild was skipped. After a change to `app.config.ts` or `plugins/`, a local
`--no-prebuild` run reports "16 of 16" for output generated from older config. CI always runs prebuild, so this
affects local cards only.

### 13. Low: "all nine jobs green" is wrong; there are eight

Runs 47113903676 and 47116991629 each have eight jobs: check, browser, native config, mutation 1 to 4 of 4, and
scorecard (`gh run view <id> --json jobs`). Work-log entry 18 says "all nine jobs" twice, and the matrix evidence
column repeats it for D02-11, D03-02, D03-04, D03-06, D03-07, D03-08, D03-13, D11-07, D11-08, D11-09 and D11-12.
The published scorecard correctly says "7 of 7" (scorecard excluded).

### 14. Low: the continuity gate finds person tables by name, and misses two

`continuity.test.ts:44-50` treats a table as personal only if it is `users`, has a foreign key to `app.users`, or
has a `user_id` or `actor_id` column. `app.rate_windows` stores keys of the form `write:u<user id>`
(`server.ts:66-67`), and `app.auth_flows` stores sign-in ceremony data as `jsonb`. Neither is detected, so neither
is checked for RLS, export or deletion. Both are short-lived and aged out by jobs, so the harm is small. But the
test header ("every table that holds a person's data … read from the live catalog") and the scorecard's "25 of 25"
claim more than the method can show. Likewise, "named by an isolation or deletion test" is satisfied by any mention
of the table name in any test file; today every table happens to appear in `rls.test.ts`.

### 15. Low: the CSP test would also pass on the old policy

`e2e/web.spec.ts:409-420` injects an inline `<script>` without a nonce. The pre-wave policy (`script-src 'self'`)
already blocked inline script, so the test cannot tell the new nonce policy from the old one. Only the header
assertions (`:404-407`) are specific to this wave. The served HTML pages are static files with no user content, so
the "stored XSS" protection described in `server.ts` does not match a real path today. Meanwhile `'strict-dynamic'`
drops the `'self'` allowlist: a script element that our own code creates may now load from any origin. No such code
exists today.

### 16. Low: the offline shell keeps the first `index.html` it ever cached

Navigations are network-first but never write back to the cache (`sw.ts:29-31`). The cache name is a constant
`shell-v1` (`:4`). So the offline `/` stays the `index.html` stored when the worker was first installed, even as
`app.js` and `app.css` are refreshed. Every offline navigation (`/terms`, `/delete-account`) is also answered with
the app shell rather than an offline page.

### 17. Low (plausible): data race in the iOS share extension

`url` and `text` are written from `loadItem` completion handlers (`ShareViewController.swift:22-29`). Those handlers
can run on different background queues at the same time. Not verified at run time: there is no iOS build here.

## What held up

- The scorecard refuses reports stamped with another fingerprint. A run with all reports stale gives "incomplete",
  not a score.
- A failing measured gate does fail `--gate`.
- The mutation runner refuses a failing baseline and counts stale mutations as survivors.
- The published card regenerates exactly from the CI reports at `b75eb85`.
- `vitals.json` is written before its assertions, so a failing run is recorded rather than hidden.
- The `echo://share` confirmation fix and the single-flight drains are in place.

## Appendix: reproduction script for finding 1

Save the script as `xacct.ts` anywhere outside the repository and run it with
`node --experimental-transform-types --no-warnings xacct.ts`:

```ts
import { DatabaseSync } from 'node:sqlite';
const M = '/Users/Chiranjeevi/echo/apps/mobile/src/offline/';
const { SCHEMA, saveSnapshot, readSnapshot } = await import(M + 'db.ts');
const { Outbox } = await import(M + 'outbox.ts');
const d = new DatabaseSync(':memory:'); d.exec(SCHEMA);
const db = { exec: async (s: string) => { d.exec(s); }, run: async (s: string, p: any[] = []) => ({ changes: Number(d.prepare(s).run(...p).changes) }),
  all: async (s: string, p: any[] = []) => d.prepare(s).all(...p), tx: async (fn: any) => fn() };
let t = 1_000_000, n = 0, token = 'A';
const ob = new Outbox(db, () => `k${String(++n).padStart(20, '0')}`, () => t), saved: string[] = [];
const send = async (_m: string, path: string, body: any) => { if (token === 'expired') throw Object.assign(new Error('401'), { status: 401 }); saved.push(`${token} <- ${path} ${JSON.stringify(body)}`); };
await saveSnapshot(db, 'drafts', { drafts: ['A private draft'] });
token = 'expired';                                   // A's session ends: App.tsx clears the token, no wipe
await ob.enqueue('POST', '/v1/captures', { title: "A's capture", url: 'https://example.com/a' });
await ob.replay(send);                               // 401 is retryable: the item stays
token = 'B'; t += 60_000;                            // B signs in on the same phone
await ob.replay(send);
console.log(saved, await readSnapshot(db, 'drafts')); // [ "B <- /v1/captures {...A's capture...}" ], A's drafts
```
