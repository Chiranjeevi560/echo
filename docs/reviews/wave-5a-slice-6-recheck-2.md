# Recheck 2: Wave 5A slice 6, the round 2 fixes (`d577aea..f2f7a30`, PR 10)

Reviewer: a new, independent reviewer session with no memory of earlier reviews. I changed only this file. Date:
2026-12-13 (IST).

Range: `d577aea..f2f7a30`. It holds two commits and one merge:
- `5d9fbd3`: the recheck, committed unchanged;
- `1f77a9f`: the fixes;
- `f2f7a30`: the merge of PR 10.

In all, 20 files changed (+751 / −54), 359 lines of them the recheck itself. The full list is in §8.

Bar: Apple, Google and Meta practice, and `docs/standards/BIG_THREE_PARITY.md`.

## Summary

**New findings: 0 High, 0 Medium, 3 Low, 4 nits.**

- **S6R-M1 is closed for the threat it named: someone who can read the logs.**
  - The /48 line now carries a 16-hex `tag`, an HMAC under a per-day KMS key, and no bucket. Rate keys are HMACs
    under a fixed KMS-derived key. No plain `sha256` of an address remains in a log line or a rate key; the test
    recomputes it for five addresses and finds it nowhere.
  - The planted bugs that put the unkeyed hash back (both rate keys) and the bucket back in the line are caught
    (§1, §3).
  - **I tried to reverse a tag myself.** With only the log line there is nothing to try: the key is 32 random bytes.
    With the KMS, I reversed a tag back to `2405:201:abcd::/48` in **216 ms** — and that stays true forever, because
    the "day key" is re-derived from the master key, never destroyed (S6R2-L1).
- **S6R-L1 is fixed.** The loss counters are read once a minute, every loss type is in the summary and the page, and a
  failing database logs one line per type and minute. But the page repeats every minute of an outage, on every server,
  and a loss at shutdown is never paged (S6R2-L3).
- **S6R-L2 is only partly fixed.** `.yaml` files and `${{ … }}` names are now refused, but six ordinary YAML forms
  still let a second job named `scorecard` through with no error (S6R2-L2).
- **All six nits are addressed**; nit 1 left two `env` forms open and nit 6's extra shard did not buy headroom (nits
  1, 2 below).
- **CI is green on `f2f7a30`.**
  - ci run 49074914355: **25 of 25 jobs**, **776 of 776** planted bugs across 16 shards.
  - CodeQL run 49074914384: success, with 0 open alerts.
- **Every gate is at 95 or above (§6). Slice 7 may start**, with the three Lows put in its first prompt.

## 1. Proofs re-run (real numbers)

| Proof | Result |
|---|---|
| CI run **49074914355** (push, `f2f7a30`) | **success, 25 of 25 jobs:** <ul><li>`check`: Vitest **719 passed** (717 plus the 2 pgvector tests CI can run); Jest **149 of 149**.</li><li>`database in IST`: **404 passed** (15 files).</li><li>`browser`: **68 passed**.</li><li>`quarantine`: 20 passed.</li><li>mutation 1 to 16 of 16: 49 × 8 + 48 × 8 = **776 of 776 caught**. Slowest shard (12 of 16) **36.2 min** wall, against a budget of 40.</li><li>`secret-scan`: "no leaks found".</li><li>`codeql-gate`, `zap`, `native config`: green.</li><li>`scorecard`: **100 / 100 (34 measured, 6 not measured)**.</li></ul> |
| CodeQL run **49074914384** (push, `f2f7a30`) | **success**: `Analyze (actions)` and `Analyze (javascript-typescript)`. Open code-scanning alerts: **0**. |
| `npm run check`, machine zone (IST, `TZ` unset) | **Exit 0.** Vitest **717 passed, 2 skipped** (34 files); Jest **149 of 149**. "migration lock: 19 migrations match"; "supply chain: 1299 packages … 3 workflow files pinned and never auto-merging, 4 required checks each posted by one job". |
| `TZ=Asia/Kolkata npm run check` | **Exit 0** in 60 s, the same counts (717 + 2, 149). |
| `npm run e2e` | **Exit 0.** Chromium, **54 of 54 passed** (3.6 min). |
| `MUTATE_DRY=1 npm run mutate` | "776 mutations defined; 0 stale". 758 + 18 new = 776. |
| Filtered `npm run mutate` | **20 of 20 caught (filtered), exit 0**, 9 min 50 s. The filter matches exactly the 20 entries that are new or changed in `d577aea..f2f7a30` (§3). |
| `node scripts/matrix-score.ts` | 338 controls: 101 verified, 34 partial, 188 not started, 15 external. Overall **36**; D11 **67** (14 / 5 / 4 / 1). Unchanged, and it matches the committed table. |
| Clean-up | `git status` afterwards shows only the owner's `?? echo_card_templates/`; `git diff --stat` is empty, so the runner restored every mutated file. No Postgres or mutation runner left running (`pgrep` finds 0). My probes live in the session scratchpad, outside the repo. |

**The builder's claims match my runs and CI:** Vitest 717 + 2 locally; 776 defined, 0 stale; matrix unchanged at 36
and 101 verified; 16 shards. The builder's "119 of 119" filtered run was a wider filter than mine; I re-ran exactly the
20 entries that are new or changed in the range.

## 2. The recheck findings, one by one

| Finding | Fixed at its cause? | Test that fails without the fix | Verdict |
|---|---|---|---|
| **S6R-M1** unkeyed SHA-256 of the /48 in a log line | **Yes, against log readers.** <ul><li>`server.ts:91-96`: `bucket()` is HMAC-SHA-256 under `kms.mac('rate-bucket','v1')`, cached once; `logTag()` is `kms.mac('rate-log.<UTC day>', w)`, 16 hex.</li><li>`server.ts:122`, `:128`: both rate keys (`i…`, `w…`) use `bucket()`.</li><li>`server.ts:138`: the line logs `{ tag, limit, secs }`, no bucket.</li></ul> | `apps/api/test/security-log.test.ts:364`: computes `sha256` of the /48, three /64s and an IPv4 and finds none (nor the address) in any log line or `app.rate_windows` key; the tag is the same within a day and differs the next day. Planted bugs: both unkeyed hashes put back, `{ bucket: w }` put back, the day dropped from the key purpose, `Date.now()` put back — all caught (§3). | **Closed for its threat.** The `app.rate_hit` decision (fixed key, so limits do not reset at midnight; rows live two windows) is sound. Residual: the "day key" is derived, not destroyable (S6R2-L1). |
| **S6R-L1** counters with no reader; one error per refused write | **Yes.** <ul><li>`securityLog.ts:201-214` `report()`: once a minute that is over, one line with `lost` by type, `shed` and `failed` since the last report; with losses, `onLoss`.</li><li>`main.ts:61`: `onLoss` → `pager.page(lossPage(...))`, rule `SECURITY_LOG_LOSS`.</li><li>`securityLog.ts:143-146`: a refused write logs once per type and minute.</li><li>`server.ts:74-83` `reportRate()`: /48 refusals once a minute.</li></ul> | `security-log.test.ts:660`: 50 refused writes → 1 error line, not 50; one summary `[error, 50, {SERVER_ERROR:50}, 50]`; one page per loss minute; a throwing pager is logged, not thrown. `lossPage` lists every type, sorted (`SERVER_ERROR, SIGN_IN_FAILED`). Seven planted bugs on `report`, `failLogged`, the page and `lossPage`, all caught. | **Closed.** Every loss type reaches the summary and the page, not just the first (`by` is built over all of `lostBy`). The `lose()` first-per-type line is kept as an extra, which is fine. New Low on how often it pages (S6R2-L3). |
| **S6R-L2** `.yaml` and expression job names | **Partly.** `supply-chain.ts:103-106` reads `*.yml` and `*.yaml`; `:71` `unread()` returns `null` for any name holding `${{`, also after a matrix value is expanded (`:82`). | `scripts/test/supply-chain.test.ts:75-…`: a `.yaml` twin and a `format(...)` name are refused. Two planted bugs, caught. | **The two forms named are closed; six others are not** (S6R2-L2). |
| Nit 1 `env -S` | Yes for `env -S x`, `-S'x'`, `--split-string[=]x`, `env -u X -S x`, `sudo env -S x`. | `guards.test.ts`; one planted bug, caught. | Two forms still pass (nit 1 below). |
| Nit 2 `shed` counted twice | Yes. `released: true` on count rows made by `release()`; displacing one folds it back instead of counting it again (`securityLog.ts:164-165`). | "a released count row shed again is not counted as shed twice"; two planted bugs (`false`/`true`), both caught. | Closed. |
| Nit 3 comment | Yes (`securityLog.ts:226-229`). | — | Closed. The edited comment line is now ~190 characters, past the file's usual width. |
| Nit 4 punctuation | Yes: D11-07 has its full stop; the ADR index reads "Accepted. Amended by …". | — | Closed. |
| Nit 5 `Date.now()` in the /48 window | Yes: `clock()` from `opts.now` (`server.ts:71`, `:134`). | The S6R-M1 test moves the clock an hour and a day; a planted bug putting `Date.now()` back is caught. | Closed. |
| Nit 6 shard headroom | **Changed, not improved.** 16 shards; 48–49 bugs each. | — | Slowest shard 36.2 of 40 min in 49074914355, up from 35.5 with 15 shards (nit 2 below). |

## 3. Planted bugs: what changed, and what I ran

- **The counts reconcile.** The diff of `db/test/mutate.ts` changes 2 entries and adds 18: 758 + 18 = 776, and the dry
  run reports 0 stale.
  - Changed: `hash(clientKey(req.ip))` → `await bucket(clientKey(req.ip))` (its "`bucket(req.ip)`" form); the
    `refusals.newest()` displacement line, now with the `released` branch.
  - New (18): 5 for S6R-M1 and nit 5, 6 for S6R-L1 in the writer and the server, 2 on `lossPage`, 2 for nit 2, 2 for
    S6R-L2, 1 for nit 1.
- **My filtered run** used one regular expression that matches exactly those 20 entries (file and text), and nothing
  older. **20 of 20 caught**, 0 survived, 0 stale; the baselines (Vitest, Jest) passed first.
- **Rules with no planted bug** (nit 3 below): `failed += j.repeats` (the `failed` figure in the summary); the
  `/48` report's own minute guard (`server.ts:76`, `if (minute === wideLast.minute) return;`); `bucketKey = null` on a
  KMS failure; `unread()` on the matrix-expanded branch (`supply-chain.ts:82`); `failLogged.set`.

## 4. New findings

### Low

**S6R2-L1. The /48 log tag's "day key" is never destroyed, so anyone holding the KMS can reverse any old tag, for
ever, in milliseconds.**

- **Where:** `apps/api/src/infrastructure/http/server.ts:96`: `logTag = kms.mac(\`rate-log.${utcDay(…)}\`, w)`. In
  `localKms.ts:25-28`, `mac(purpose, …)` derives its key as `HKDF(master, "echo.kms.mac." + purpose)`, so the key of
  2026-12-13 can be derived again on any later day from the same master (`ECHO_KMS_LOCAL_KEY` in production, per
  `kmsDecision`).
- **Failure:**
  - My probe (`scratchpad/probe/rev2.ts`, outside the repo) built the server's tag for `2405:201:abcd:12::1` on
    2026-12-13 with the real `localKms`, `wideKey` and the server's two HMAC steps. Trying all 65,536 /48s of the /32
    found `2405:201:abcd::/48` in **216 ms**. Re-deriving the 2026-12-13 key later gives the same tag.
  - Host logs have no retention control yet (D13-10). So a server compromise or an insider with the service's KMS
    access in 2028 turns every 2026 tag back into a household's /48.
  - The security log makes the opposite promise for the same data: addresses are sealed under day *data* keys that the
    database destroys at 180 days (ADR 0019), after which even the KMS holder cannot read them. The tag goes round that.
  - Smaller, same lines: `logTag` is a KMS call on the request path. A KMS error there throws in the rate hook, so the
    client gets a 500, not the 429, and `wideSeen` has already marked the window, so the line is lost too.
- **Why only Low:** someone who can read only the logs, the threat in S6R-M1, can no longer reverse anything. The ADR
  0030 amendment's wording ("no line can be matched to an address without the KMS") is literally true; what it does
  not say is "and with it, for ever".
- **Big Three practice:** keyed identifiers in logs whose keys are rotated *and destroyed* on a schedule, so the
  identifier becomes unlinkable to the person after the retention period (Google's published retention practice of
  anonymizing IP addresses in logs after a set time; Meta's and Apple's privacy-by-design reviews treat a recoverable
  pseudonym as personal data).
- **Fix:**
  - Key the tag with the security log's own day key: `createHmac('sha256', (await app.securityLog.dayKey()).key)
    .update('rate-log|' + w)`. That key is cached per day (one database read a day, no KMS call per line) and is
    destroyed with the day's addresses at 180 days.
  - Catch a failure there: log the line with `tag: null` and keep the 429.
  - **Test:** the logged tag equals the HMAC under `dayKey().key` and differs from `kms.mac('rate-log.<day>', w)`;
    after the day's key row is shredded (`app.security_shred` or the retention job at a clock 181 days on), the tag
    cannot be recomputed from anything left. A KMS or day-key failure still answers 429.
  - **Planted bugs:** put `kms.mac(\`rate-log.…\`)` back; drop the `.catch`.

**S6R2-L2. The one-job-per-required-check tripwire (S6R-L2) still misses six ordinary YAML forms.**

- **Where:** `scripts/supply-chain.ts:57-87` (`jobNames`). It finds jobs only as `^  id:` exactly two spaces in, under
  a line that is exactly `jobs:`, and reads `name:` only as a plain scalar four spaces in.
- **Failure:** my probe (`scratchpad/probe/req.ts`) added a second workflow beside a real `scorecard` job and asked
  `requiredCheckErrors(['scorecard'], …)`. Each of these returned **`[]`** (no error), and GitHub would run each one
  and post a check named `scorecard`:

  | Form | `jobNames` returned |
  |---|---|
  | jobs indented 4 spaces (`    evil:` / `        name: scorecard`) | `[]` |
  | an alias: `env: { N: &sc scorecard }` … `name: *sc` | `["*sc"]` |
  | a folded scalar: `name: >-` / `  scorecard` | `[">-"]` |
  | a quoted job id: `"scorecard":` with no name | `[]` |
  | flow style: `jobs: {evil: {name: scorecard, …}}` | `[]` |
  | a comment on the key line: `jobs: # c` | `[]` |

  - The docstring at `:89-90` still promises "A job whose name this cannot read is refused, never assumed harmless".
  - GitHub Actions accepts all of these. (Anchors and aliases are accepted since GitHub's changelog of 2025-09-18, "Actions: YAML anchors …"; the other
    five are plain YAML 1.2.)
- **Why only Low:** the same as the recheck said for S6R-L2: a tripwire inside the same pull request, and the advisor
  reads every `.github/` diff (ADR 0031 amendment).
- **Fix:**
  - Parse workflows with a real YAML parser. `js-yaml` is already in the tree as a transitive dependency; add `yaml`
    or `js-yaml` as a direct dev dependency through the supply-chain policy. Read `jobs` as a map; a job's check name
    is `name` if it is a string, else its id.
  - Refuse, fail closed, any workflow that does not parse, whose `jobs` is not a map, or whose name is not a plain
    string after parsing (aliases are resolved by the parser).
  - Keep the `${{` refusal and the matrix expansion.
  - **Tests:** each of the six forms above gives an error. **Planted bugs:** the parse-failure refusal; the non-string
    name refusal.

**S6R2-L3. A loss pages every minute of an outage on every server, and a loss at shutdown is never paged.**

- **Where:** `securityLog.ts:201-214` (`report`), `main.ts:61`; and `securityLog.ts:216`
  (`onClose: clearInterval(timer); flush(true); await close();`, with no `report()` after `close()`).
- **Failure:**
  - The database is down for an hour behind three API servers. Each server pages `SECURITY_LOG_LOSS` once a minute:
    **180 pages for one outage.** The test at `security-log.test.ts:698` asserts exactly this (two loss minutes, two
    pages).
  - Echo already has the rule for this: DETECTION_LAG pages "at most once every 15 minutes while it stays behind
    (re-review of slice 5, N-L4: one outage, one page)" (`worker.ts:108-111`). This page breaks it.
  - A deploy whose shutdown passes its deadline counts its losses in `close()` and logs them, but the timer is already
    cleared and `report()` never runs, so that loss never pages — and a deploy is exactly when it happens.
  - Google's SRE book ("Monitoring Distributed Systems"; "Being On-Call") treats repeated pages for one cause as the
    alert-fatigue failure to design out: group, and page on the first.
- **Fix:**
  - In `report`, page on the first loss minute, then at most once every 15 minutes while losses continue, with the
    count since the last page. The throttle must be in-process: during the outage the database cannot hold a claim.
  - Send a stable dedup key with the page (`SECURITY_LOG_LOSS:<host>`) so PagerDuty or Opsgenie groups servers.
  - In `onClose`, after `close()`, call a final `report(true)` that pages any loss not yet sent, and await it within
    the deadline.
  - **Tests:** 20 loss minutes in a row → 2 pages whose counts add up to all losses; a shutdown past its deadline →
    one page. **Planted bugs:** drop the 15-minute throttle; drop the final report.

### Nits

1. **Two `env` forms still pass the guard** (`scripts/guards/guards.ts:73-75`, `:81-85`):
   - `/usr/bin/env git stash` and `/usr/bin/env -S 'git stash'` — a prefix written as a path is not recognised (git
     itself by path, `/usr/bin/git stash`, is refused). This is pre-existing: `d577aea`'s guard allows it too.
   - `env -vS 'git stash'` and `env -iS 'git stash'` — `-S` inside a cluster of short flags. New, in the nit 1 fix.
   - Fix: compare prefixes by basename, and treat any `-…S…` cluster as `-S`; add both to `guards.test.ts` with a
     planted bug.
2. **Shard headroom fell, not rose.** With 16 shards the slowest took **36.2** of its 40-minute budget
   (mutation 12 of 16, 06:07:21 → 06:43:31 in 49074914355), against 35.5 with 15. Shards 4 and 2 took 35.1 and
   34.9. The ADR 0031 amendment gives headroom as the reason for the 16th shard. Deal planted bugs to shards by their
   measured cost (the runner can record each one's seconds), not round-robin, before slice 7 adds its own.
3. **Five rules have no planted bug** (§3): `failed += j.repeats`; the `/48` report's minute guard; the
   `bucketKey = null` reset after a KMS failure; `unread()` on the matrix branch; `failLogged.set`. Each needs one
   line in `db/test/mutate.ts`, and a test where one is missing (the `bucketKey` reset has none: a KMS that fails once
   then works).
4. **Wording:** the ADR 0030 amendment calls the tag's key "that UTC day's KMS key … keyed and rotating". It rotates
   but is never destroyed; say so, or fix S6R2-L1 and keep the wording.

## 5. Four-angle review of the full diff

- **Security:**
  - S6R-M1 closed against log readers; both rate keys keyed; no plain hash of an address in `apps/api/src` (I checked
    every `hash(` call: all hash tokens, flows, recovery codes and the PKCE verifier, none an address).
  - New: S6R2-L1 (the tag is reversible by the KMS holder for ever), S6R2-L2 (six tripwire gaps), nit 1.
  - No new route, so no IDOR, SSRF, XSS or SQL surface. The new SQL is none; `rate_hit` gets a different key text.
- **Concurrency and database:**
  - `bucketKey ??= …catch(() => { bucketKey = null; throw })`: concurrent first requests share one promise; a failure
    rejects all waiters and the next request retries. Correct, but untested (nit 3).
  - `report()` is synchronous apart from the page, which is deferred and caught; it cannot throw into the timer or the
    writer (tested).
  - `released` rows: a displaced released row is folded back into `shed` (not counted again) and re-released on the next
    drain, so `idle()` still cannot resolve with unwritten counts.
  - Multi-server: every server derives the same bucket key from the shared master, so a client's limit is one bucket
    across servers, as before.
- **Performance:**
  - `bucket()` is one cached key and one HMAC per signed-out request: microseconds; no new round trip.
  - `logTag()` is one KMS call per logged /48 window. Free with the local KMS; with a cloud KMS it is a network call on
    the request path (S6R2-L1's fix removes it).
  - `failLogged` and `last.lostBy` are bounded by the number of event types.
  - Shard time: nit 2.
- **Cross-phase continuity:**
  - No new table and no user-owned record, so RLS, `export_me`, `delete_me`, retention, `app.clock()`, Ghost Mode,
    `Sec-GPC` and blocks and mutes are untouched; `database in IST` 404 and Vitest 719 are green in CI.
  - Rate limits: unchanged limits, keyed names; the old unkeyed rows age out in two windows.
  - PII-redacted logs: restored against log readers; S6R2-L1 for the key holder.
  - ADR 0025 respected (no migration in the range). ADR 0016 respected: one test expectation changed on purpose
    (`db/test/security-log.test.ts`, one error line instead of one per event), recorded in the work log, and its count
    assertion (`lost` 3 by type) unchanged. ADR 0020 does not apply. No paid AI API is called.

## 6. The six gates

| Gate | Score | Why |
|---|---|---|
| 1 Continuity, zero broken wiring | **95** | S6R-M1 is closed for log readers and proven by a test that recomputes the plain hash; no new table; IST 404 and Vitest 719 green in CI; the loss counters are now read and paged. Held at 95: the tag key is not destroyed with the day's addresses (S6R2-L1), and a shutdown loss is not paged (S6R2-L3). |
| 2 Performance and scale | **95** | Keyed buckets add microseconds and no round trip; summaries are bounded by event types. Held at 95: a KMS call per tag on the request path (S6R2-L1) and the slowest shard at 36.2 of 40 minutes, worse than before (nit 2). |
| 3 Adversarial security and concurrency | **95** | No log reader can reverse a tag (I tried); `.yaml` and `${{` twins refused; CodeQL green with 0 open alerts. Held at 95: six YAML forms still pass the tripwire (S6R2-L2) and two `env` forms pass the guard (nit 1). |
| 4 Mutations and invariants | **96** | 776 of 776 in CI across 16 shards; 20 of 20 of the 20 new or changed locally; 0 stale; every recheck fix has a planted bug that is caught. Missing: five small rules with no planted bug (nit 3). |
| 5 Clean code and architecture | **96** | Pure `lossPage` in the domain; the page through the existing pager port; ADR 0030 and 0031 amendments match the code; no TODO; no route change, so OpenAPI unchanged. Nits 3 and 4; one overlong comment line. |
| 6 Hostile self-audit and clean diff | **95** | Honest log, including the db test expectation changed on purpose and the untested `main.ts` wiring line. Held at 95: the self-audit missed the never-destroyed key, the per-minute page and the six YAML forms — all Low. |

**Every gate is 95 or above, so the 95+ exit gate is met and slice 7 may start.** Put S6R2-L1 to L3 and the four nits
in slice 7's first prompt, before its own work adds planted bugs (nit 2).

## 7. Considered and not raised

- **"A fixed rate-bucket key is as reversible as the old hash."** No. Without the key there is nothing to try; with it,
  only `app.rate_windows` rows, which live two windows (`PURGE_RATE`). A daily key would reset every limit at midnight
  UTC. The decision is sound.
- **"`lose()` still logs only the first loss of each type."** It does, but every loss of every type is now in the
  minute's summary and the page, which is what S6R-L1 asked.
- **"Changing the db test's expected error lines is loosening a test (ADR 0016)."** No: the behaviour changed on
  purpose (S6R-L1), the count assertion did not move, and a planted bug that logs every failure again is caught.
- **"The summary's `to` is the start of the current minute but counts up to 15 s past it."** True, and harmless: the
  next summary starts from there, so nothing is counted twice or missed.

## 8. Files changed in the range (for the independent audit)

- **Configuration:** `.github/workflows/ci.yml` (16 shards).
- **API source:** `apps/api/src/domain/detection.ts`, `apps/api/src/infrastructure/http/{context,securityLog,server}.ts`,
  `apps/api/src/main.ts`.
- **API tests:** `apps/api/test/security-log.test.ts`.
- **Database tests:** `db/test/mutate.ts`, `db/test/security-log.test.ts`.
- **Docs:** `docs/DOMAIN_MASTERY_MATRIX.md`, `docs/WORK_LOG.md`, `docs/adr/{0030-…,0031-industrial-guards,README}.md`,
  `docs/reviews/wave-5a-slice-6-recheck.md` (the recheck, committed unchanged).
- **Scripts:** `scripts/guards/guards.ts`, `scripts/supply-chain.ts`.
- **Script tests:** `scripts/test/{guards,score-rules,supply-chain}.test.ts`.

## STANDARDS

- **Read:**
  - `CLAUDE.md`; `docs/WORKFLOW.md`; `docs/BIGTECH_MASTER_PROMPT.md` Part 0;
  - `docs/DOMAIN_MASTERY_MATRIX.md` rows D11-07, D11-19, D13-12; `docs/standards/BIG_THREE_PARITY.md`;
  - ADRs 0016, 0025, 0027, 0030 (with the new amendment), 0031 (with the new amendment), 0032;
  - `docs/reviews/wave-5a-slice-6.md`, `docs/reviews/wave-5a-slice-6-recheck.md`, the 2026-12-13 round 2 work log
    entry; the full diff `d577aea..f2f7a30`.
- **Bar:**
  - Google SRE book, "Monitoring Distributed Systems" and "Being On-Call": one cause, one page; counters exported and
    read.
  - Google's published log retention practice (IP addresses in logs anonymized after a set period); Meta's and Apple's
    privacy reviews treating a pseudonym that can be reversed as personal data; GDPR Recital 26 and the DPDP Act.
  - Meta's Scribe: drop only with accounting.
  - GitHub's documentation for workflow syntax and YAML.
  - `docs/standards/BIG_THREE_PARITY.md`.
- **Proof:**
  - CI 49074914355 on `f2f7a30`: 25 of 25 jobs; 776 of 776 planted bugs (16 shards, slowest 36.2 min); Vitest 719;
    Jest 149; IST 404; browser 68; quarantine 20; scorecard 100 / 100 (34 measured); secret scan clean.
  - CodeQL 49074914384 on `f2f7a30`: success; 0 open alerts.
  - `npm run check`, exit 0 twice (machine zone and `TZ=Asia/Kolkata`): Vitest 717 + 2 skipped, Jest 149.
  - `npm run e2e`: 54 of 54 (Chromium).
  - `MUTATE_DRY=1 npm run mutate`: 776 defined, 0 stale. Filtered `npm run mutate`: 20 of 20 (the 20 new or changed).
  - `node scripts/matrix-score.ts`: 36 overall, D11 67, 101 verified.
  - Probes (in the session scratchpad, outside the repo): a tag reversed in 216 ms with the KMS, and not at all
    without it; six YAML forms past `requiredCheckErrors`; 15 guard forms, of which four pass.
- **Not met:**
  - S6R2-L1, S6R2-L2 and S6R2-L3 are open.
  - I ran e2e on Chromium only (CI ran three engines, 68).
  - I did not run pgvector, ZAP or gitleaks locally; I read their CI results.
  - I ran nothing on a real phone, and I did not check that GitHub actually posts a `scorecard` check from each of the
    six YAML forms (I relied on its documented YAML support).

STATUS: REVIEW DONE — docs/reviews/wave-5a-slice-6-recheck-2.md
