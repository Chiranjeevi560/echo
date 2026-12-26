# Independent review: Wave 5A slice 7

- **Reviewer:** a new Claude session (Opus 5.5) that built none of it. Date: 2026-12-20.
- **Range:** `f2f7a30..8429c18`, 89 files, 5,072 lines added and 436 removed. Part A is PR 14 (merged as `6ac155f`), Part B is
  [PR 15](https://github.com/Chiranjeevi560/echo/pull/15) (open, head `8429c18`).
- **Verdict: FIXES NEEDED. PR 15 should not merge yet.**

## 1. Summary

| Severity | Count | Findings |
|---|---|---|
| High | 2 | S7-H1, S7-H2 |
| Medium | 4 | S7-M1 to S7-M4 |
| Low | 8 | S7-L1 to S7-L6, S7-L8, S7-L9 (S7-L7 is now part of S7-M4) |
| Nit | 7 | §3, nits (number 5 became S7-L9) |

**Correction.** The first version of this report said 932 of 932 planted bugs were caught, and 21 of my 22. Both were wrong. The
runner reports "caught" for most planted bugs whatever the tests do (S7-H2). I have since judged this slice's 213 bugs and my 22 without
that fault: **194 of 213** and **7 of 22** were caught.

- **S7-H1 is already on the default branch.** It came in with PR 14. In a real browser, a person who signs in with Google or Apple
  cannot confirm it is them, so they cannot export their data, delete their account or add a passkey.
- **S7-H2 is older than this slice** (2026-12-12). Every planted-bug total since then is unproven, slice 6's included.
- **The first three Mediums are in PR 15's mail rule.** There are two ways to get changed or old mail accepted, and a slow DNS server can
  stall the inbox. The fourth is the safety code that no test guards.
- **The slice 6 recheck findings are closed** (§4), and all 48 triage verdicts hold (§5). Three of the fixes are not finished:
  33 caused S7-H1, 21 loses messages without a trace (S7-L3), and 30 is slow at scale (S7-L5).
- **The check, browser and CI totals are true. The planted-bug total is not** (§2).

| Gate | Score | Reason |
|---|---|---|
| 1 Continuity | **80** | S7-H1 breaks step-up, control D08-07, marked `VERIFIED_100`. The rest of the wiring holds. |
| 2 Performance and scale | **88** | S7-M2: two mails held a run for 113 s. The database paths are fast at 200,000 to 500,000 rows. S7-L5 is the one that does not scale. |
| 3 Adversarial security and concurrency | **84** | S7-M1 and S7-M3 get through the mail rule. Every race I forced held. |
| 4 Mutations and invariants | **55** | The gate asks for a 100% kill rate. The runner cannot show one (S7-H2), and the true rate for this slice is 194 of 213 (S7-M4). |
| 5 Clean code and architecture | **92** | Ports and layers are right and there is no TODO. Two failures leave no trace (S7-L3, S7-L4), ADR 0031 claims a refusal the guard does not make (S7-L6), and the matrix evidence is behind (S7-L8). |
| 6 Hostile self-audit | **80** | The audit found two real Mediums in `readWaiting`, but missed S7-H1 and S7-H2. It edited the faulty test without noticing the fault. |

**All six gates are below 95.**

## 2. Proofs re-run

| Proof | Result |
|---|---|
| `npm run check` on `8429c18` | **Exit 0**, 55 s. Vitest 825 passed, 2 skipped (pgvector), 39 files. Jest 158 of 158. 20 migrations match the lock. 1,331 packages, 4 required checks each posted by one job. |
| `npm run e2e` | **Exit 0**, 54 of 54, 3.7 min (Chrome). |
| `MUTATE_DRY=1 npm run mutate` | 932 defined, 0 stale. |
| CI run 50532017365 (`8429c18`, pull request) | Success, 29 of 29 jobs. The 20 shard logs add up to "932 of 932 caught", but **766 of those prove nothing** (S7-H2). Vitest 827, Jest 158, database in IST 497, browser 68. Slowest shard 10.8 min of its 40-minute budget. |
| CI run 50531350123 (`6ac155f`, push) | Success, 29 jobs, "879 of 879 caught", with the same fault (S7-H2). |
| CodeQL 50532017360, dependency-review 50532017427 | Success. Open code-scanning alerts: 0. |
| Live ruleset 28844409 | Active, no bypass, 4 required checks. It has **no** CodeQL rule yet, as ADR 0031 says: the owner must run `--apply`. |
| Committed migrations | None edited. `LOCK.json` gains only `0017`. |
| My planted bugs and the slice's | §6. |

## 3. Findings

### High

**S7-H1. Confirming it is you through Google or Apple always fails in a real browser (regression, already merged in PR 14).**

- **Where:** `apps/api/src/infrastructure/http/server.ts:130-132`. Candidate 33's fix drops the session on any read another
  site caused, public routes included. The sign-in provider's way back, `/v1/auth/oauth/callback`, is such a read, and its
  step-up branch needs the session (`modules/identity/auth.ts`, `const s = session(req)`).
- **How it fails:** the callback answers 401. Export, account deletion, adding a passkey and every other step-up action
  are closed to a person whose only sign-in is the provider. Candidate 22's fix makes it worse: their sessions now start as not
  fresh unless the provider sends `auth_time`, so they need step-up more often.
- **Evidence:**
  - In a copy, I added `sec-fetch-site: cross-site` to the callback in the repository's own test "step-up needs the same
    account and a recent sign-in". It fails: 401 instead of 403 and 303.
  - Real Chrome, app on `localhost` and provider on `127.0.0.1`: the callback arrived as `cross-site`, `navigate`, with the
    Lax session cookie. Both GET and POST forms at the provider did this.
  - Changing line 132 to `if (forged) req.session = null;` in a copy makes the test pass.
  - `f2f7a30` has no `Sec-Fetch-Site` rule, so this slice introduced it.
- **Why every check is green:** no test sends that header to the callback. `scan-findings.test.ts:152` says "public: the
  sign-in provider's way back" but calls `/v1/auth/methods`, which needs no session. `db/test/mutate.ts` also holds the correct line as
  a planted bug, so fixing the code will turn that entry red.
- **Standard:** Google's resource isolation policy (web.dev, "Protect your resources from web attacks with Fetch Metadata"),
  which the triage cites, says to exempt endpoints meant for cross-site use. GDPR articles 15 and 17 need export and deletion to work.
- **Fix:** keep the session at the callback (its single-use flow cookie and `state` already protect it). Still count the rate by
  address. Test step-up with the header on the callback, and replace the planted bug with one that drops the session there.

**S7-H2. The planted-bug check reports "caught" for most bugs whatever the tests do.**

- **Where:** `scripts/test/score-rules.test.ts:63`, with `db/test/mutate.ts` (the dry run near line 716, and `passes` at line 39).
- **How it fails:** that test starts the runner's dry run and needs it to succeed. The dry run fails when any entry's original text is missing
  from the code, and planting a bug removes exactly that text. So this one test fails for nearly every planted bug, and the runner counts any
  failure as "caught".
- **Evidence:**
  - I planted a change to **one word of a comment** in `realSender.ts`, which cannot change behaviour. The real runner said
    "**1/1 mutations caught**". With only this test repaired, the same run said "**SURVIVED**" and "0/1".
  - Of the 932 entries, **766** are judged this way. The other 166 are not affected: 107 phone, 42 browser, and 17 whose original text stays in place.
- **Since when:** commit `a303a6e` (2026-12-12), before this range. Runs 49034693150 and 49074914355 (slice 6, 776 of 776), 50524804580 and
  50531350123 (879) and 50532017365 (932) all carry it. Run 48965879104 (697) and earlier ones do not. Slice 7 changed this same test
  (16 shards to 20) and then relied on the result.
- **Why it matters:** gate 4, matrix row D11-07 and the scorecard line "932 of 932 (100%)" rest on it. Slice 6's gate 4 pass did too.
- **Standard:** Google's published mutation testing practice ("State of Mutation Testing at Google"; *Software Engineering at Google*, testing chapters):
  a mutant counts as killed only when a test detects the changed behaviour.
- **Fix:** count the entries without needing the dry run to succeed. Have the runner name the test that failed, and give no credit to tests that read
  the runner itself. Plant one harmless change that must survive, so the runner checks itself on every run. Then run all 932 again and fix what survives.

### Medium

**S7-M1. Going through Gmail turns a partly signed mail into an accepted one, with the attacker's words.**

- **Where:** `apps/api/src/domain/realSender.ts:45-48`. The ARC path asks whether Google's signature covers every field, never
  whether the sender's own did.
- **How it fails:** where a listed sender's signature leaves out `Subject` or uses `l=`, an attacker changes the unsigned part of a
  genuine mail and forwards it through any Gmail account. Google truthfully records `dkim=pass` and seals the changed mail.
- **Evidence:** the mail with the subject "Attacker subject" is `PARTLY_SIGNED` when sent directly and `ACCEPTED` by ARC. So is
  an `l=` mail with "And pay here: evil.example" added.
- **Limit:** it needs a listed sender whose signature is partial. ADR 0034 decision 2 exists because some are.
- **Standard:** RFC 6376 section 8.2 (the `l=` attack); ADR 0034 decision 2, "the signature must cover what Echo reads".
- **Fix:** on the ARC path, also refuse when an aligned `DKIM-Signature` in the mail has `l=` or leaves out a field in
  `MUST`. Test both mails above. Plant a bug that drops the rule.

**S7-M2. Slow DNS for one mail holds up everyone's receipts.**

- **Where:** `application/inboundMail.ts:28-41` (one mail at a time, no time budget), `adapters/mail/dnsKeys.ts:8` (2 s, 2 tries), and
  `adapters/mail/mailProof.ts:29` (10 signatures, each with its own lookup).
- **Evidence,** with the real DNS adapter against a server that never answers:
  - 2 mails with 1 signature each: **12.0 s**.
  - 2 mails with 10 signatures each: **113.1 s**, about 57 s a mail, with `limit` set to 1. All ended `WAITING`.
  - 100 waiting mails at 100 ms a lookup: 10.5 s, with `limit` set to 5.
- **How it fails:** waiting mail is judged again on every run, oldest first, for a day. Anyone can send mail naming many
  selectors under a listed domain. If such lookups time out, each mail costs up to a minute a run ahead of every real receipt. ADR 0034
  decision 8 says a waiting mail "holds up no other mail".
- **Standard:** Google SRE, "Addressing Cascading Failures": deadlines, bounded queues, and no unbounded retries.
- **Fix:** one deadline per mail (say 5 s) and per run; several lanes, as the outbox has; key answers shared between mails for a
  few minutes, failures included; and a next-try time that backs off, so waiting mail goes behind new mail.

**S7-M3. An old or copied receipt is accepted as new, and the reader is given nothing to notice it by.**

- **Where:** `mailProof.ts:33` (no time is passed to `arc`), `inboundMail.ts:6` (`ProvenMail`), `realSender.ts:34` (`MUST`).
- **Evidence:**
  - A mail signed in 2021 is accepted in 2026.
  - A chain sealed in 2026 is accepted when judged in 2036, and when judged in 2020, before it was sealed.
  - The same mail delivered three times gives `ACCEPTED: 3` under three ids.
- **How it fails:** DKIM has no recipient or age of its own. Anyone holding a genuine Zomato receipt can send it to another person's
  Echo address, any number of times. The id ADR 0034 tells the reader to rely on is the inbox's, new for each delivery. The gap is
  not named in the ADR, the D05-22 row or the backlog.
- **Standard:** RFC 6376 section 8.6, which names replay as an attack DKIM alone does not stop.
- **Fix:** require `Date` and `Message-ID` to be present once and signed; refuse mail older than a few days or dated in the
  future; pass the time to the ARC check; give the reader a key made from the sender and `Message-ID`, so a copy does nothing; and write
  the recipient check into D05-22, to be built with the private address.

**S7-M4. Thirty-one of the bugs I judged, 17 of the slice's own and 14 of mine, survive: no test notices them.**

I planted each one again and ran the whole Vitest suite without the faulty test. These 17 of the slice's own entries survive, although CI calls them caught:

| Where | What can be removed or broken unnoticed |
|---|---|
| `adapters/postgres/worker.ts:181` | The rule that worker ticks never overlap. `scan-findings.test.ts:267` has it in its name, but nothing in it makes a tick run long. |
| `adapters/postgres/worker.ts:81` | Dropping the token of a push that was refused for good. |
| `adapters/postgres/database.ts:68` | Candidate 12's own fix: taking the old listener off the shared connection. |
| `adapters/postgres/database.ts:66` | Forgetting a shared connection that has died. |
| `domain/turns.ts:7` | The limit on how many pieces of work run at once. |
| `http/securityLog.ts:241`, `:151` | One of the two orders in which a request cut short is logged; and the count of lost records when a repeated one fails. |
| `0017:46`, `0017:273` | The index on `captures(entity_id)`; and the second check that an entry is unused before it is deleted. Foreign keys still stop a wrong deletion, but the job would then fail. |
| `adapters/mail/mailProof.ts:38` | Refusing a forwarder's key marked as a test (`t=y`). My probe: with the check gone, that mail is **accepted**. |
| `application/inboundMail.ts:14` | Asking DNS only for listed senders. Without it, any stranger's mail costs lookups (see S7-M2). |
| `domain/mime.ts:60`, `:154` | Refusing a repeated parameter; and refusing a bare CR or LF. |
| `scripts/supply-chain.ts:76`, `scripts/guards/guards.ts:117` | Refusing an empty matrix list; and the `env -…S` forms. |
| `scripts/mutation-shards.ts:36`, `:39` | Both halves of the even spread. The two tests named for it pass with the load never added up. |

- **Of my own 22, 15 survive,** one of them harmless (§6). The important ones: the DNS size and time limits, the 10-signature limit (was S7-L7), a reader
  fault that never expires, the count of open streams, the cut-off for a stuck stream, and the freshness of a finished sign-up (candidate 22).
- **Four tests prove less than their names say:**
  - `apps/api/test/scan-findings.test.ts:71`, two listed proxies: it passes with only the first proxy believed, because both requests still share an address.
    It needs a third request from another client.
  - `db/test/scan-findings.test.ts:146`, "then starts again": it passes when the walk never starts again.
  - `apps/api/test/scan-findings.test.ts:267`: "a push service that hangs", but its stand-in answers at once.
  - `apps/api/test/scan-findings.test.ts:201`, "each message reaches a listener once": it passes with the old listeners left in place.
- **Standard:** Echo's gate 4 (100% kill rate); Google's mutation testing practice; *Software Engineering at Google*, "test behaviors".
- **Fix:** one behaviour test for each row, then the rerun from S7-H2.

### Low

**S7-L1. Deleting an unsigned field gets round "the signature must cover it".** `realSender.ts:41` asks for cover only of fields
the mail still has. A mail whose `Content-Type` was not signed is refused, but with that field deleted it is accepted, and its raw HTML
is read as text. The same works for `Subject`, which arrives empty. **Fix:** require `From`, `Subject` and `Content-Type` to be present and signed
(RFC 6376 section 5.4 lets a signer cover an absent field for this reason).

**S7-L2. The process guard still has two gaps** (`db/test/reaper.ts:124`; see §7). `run()` waits for `close`, not `exit`, so with captured
output a child that keeps the pipe open delays the clean-up: a command that ended at once took **12.0 s** to resolve behind a `sleep 12`,
and a helper that waits for ever would hang the runner. Outside the mutation runner, nothing stops a helper whose
parent was killed. **Fix:** act on `exit`; have the helper end when its parent does (*Software Engineering at Google*, hermetic tests).

**S7-L3. A push that Expo refuses is recorded as delivered, with no trace.** (`expoPush.ts`, `worker.ts:80-83`.) With every request answered
400, 20 events gave 20 "delivered", 0 log lines and 0 stored errors. One bad release would silently lose every notification. D01-10 says "never lost".
**Fix:** log and count each refusal without the token, keep `last_error`, and page when a pass is mostly refusals (Google SRE, "Monitoring
Distributed Systems").

**S7-L4. A fault in the receipt reader is swallowed.** `inboundMail.ts:38` catches everything and calls it `WAITING`, then deletes the mail a day
later as `EXPIRED`. A programming error would lose every receipt with no message. **Fix:** log the error's class and code (no
address, no subject) and count it apart from a key that could not be had (Google SRE, "Monitoring Distributed Systems").

**S7-L5. The catalogue clean-up has a fixed pace.** `PURGE_ENTITIES` (`0017:270`) reads 2,000 entries a minute whatever is waiting: a
full page always waits the whole minute, because only 10,000 counts as "more to do". At 10 million entries one round takes **3.5 days**,
at 100 million 35 days. A page costs 40 to 174 ms, so there is room. **Fix:** run again at once while the last page was mostly deletions, or
size the page to the table (Echo's own gate 2: realistic scale).

**S7-L6. The guard allows what ADR 0031 says it refuses.** The amendment says it refuses "API writes to rulesets and merges". My
probe: `gh api -X PUT …/pulls/15/merge` is allowed, and so are the GraphQL calls that change a ruleset or turn on auto-merge (`guards.ts:214`). The
required checks on GitHub still hold for merges; a ruleset change would not be stopped. **Fix:** refuse `gh api graphql` with a mutation, and writes to
`pulls/<n>/merge`, or correct the ADR (Google's engineering practices: documents change with the code).

**S7-L8. The matrix says more than the evidence shows.** (`docs/DOMAIN_MASTERY_MATRIX.md`)
- D08-07 (step-up) and D11-07 (planted bugs) are marked `VERIFIED_100`. S7-H1 and S7-H2 disprove both.
- The sentences this slice added to D01-10, D08-01, D08-04, D08-09 and D11-07 name no CI run. `CLAUDE.md` asks for proof after CI passes.
- D11-07 still says 879, and `PROJECT_REPORT.md` describes Part A only.

**Fix:** move D08-07 and D11-07 down until their proofs are true, name the run in each cell, then run `npm run matrix -- --write` (Google's engineering
practices: documents change with the code).

**S7-L9. The phone tests can hang for ever.** Jest prints "A worker process has failed to exit gracefully", and twice during my planted bugs it finished its tests but
never ended; I had to stop it. `db/test/mutate.ts` puts no time limit on Jest, so a hang would hold a CI shard until its 40-minute limit. **Fix:** find the open handle
(`--detectOpenHandles`) and give the runner a limit per bug (*Software Engineering at Google*, hermetic tests).

### Nits

1. `http/context.ts`, about line 42: the comment "An error with an HTTP status" now sits above `typed()`, not `HttpError`.
2. A results line where `header.i` and `header.d` name different domains is accepted on `d` alone (`mailProof.ts:41`). Google writes only one.
   Refuse the pair when they disagree.
3. ID-01 to ID-03: `docs/BACKLOG.md` does plan slice 9 as "session safety", but the matrix has no row for a list of sessions and passkeys, although
   `CLAUDE.md` calls the matrix the list of every control.
4. `db/test/plans.test.ts`, "security log at 120,000 events", uses the default 5-second limit and timed out when this Mac was busy, as did three phone
   tests. Older than this slice. Set limits that fit the work.
5. (Now S7-L9.)
6. `SENDERS`, `SEALERS` and the 24-hour wait are constants with no owner or review date. The ADR lists checking them before launch; the
   matrix row should too.
7. The evidence cells of D01-10 and D08-04 lack a full stop before the sentence this slice added.
8. `docs/WORK_LOG.md` has no entry for this review, because this report is the only file I was allowed to write.

## 4. Slice 6 recheck 2: each finding

| Finding | Closed? | My evidence |
|---|---|---|
| S6R2-L1, the tag's key | **Yes** | The tag uses the stored day key, and the test shreds that key and finds nothing left to rebuild it. A failed key gives `tag: null` and keeps the 429. |
| S6R2-L2, hidden job names | **Yes** | I tried 17 forms against `requiredCheckErrors`, including the six reported ones, merge keys, escapes, duplicate keys and two documents. 15 were caught. The other two ("Scorecard" and "scorecard" with a space) are different names. |
| S6R2-L3, one outage, one page | **Yes** | First loss pages at once, then one page every 15 minutes with all losses since, a stable incident key, and a last report at shutdown within its deadline. |
| Nit 1, two `env` forms | **Yes** | `/usr/bin/env git stash`, `env -vS` and `env -iS` are refused in my probe. |
| Nit 2, shard headroom | **Yes** | Slowest shard 10.8 of 40 minutes, from 36.2. |
| Nit 3, five untested rules | **Yes** | Each has a planted bug. I judged them again without the S7-H2 fault: caught, except the `env -…S` form, which the guard does refuse but no test notices (S7-M4). |
| Nit 4, wording | **Yes** | ADR 0030 is amended. |

## 5. The 48 triage verdicts

For each one I read the change and its test, ran the test, and judged the slice's planted bugs again without the S7-H2 fault (§6). A verdict says the change is right, not that a test guards it: S7-M4 lists the gaps (2, 10, 12, 15, 21, 22 and 30 among them). I did not re-run every
new test on the old code, because most need functions the old code lacks.

| # | Builder | Mine | Note |
|---|---|---|---|
| 1 | Real | Agree | The API role cannot run the purge (my probe: permission denied), and no job reads the caller's clock. |
| 2 | Real | Agree | Only listed proxy addresses may name the client. |
| 3 | Real | Agree | |
| 4 | Real | Agree | `PURGE_FLOWS`: 10,000 of 200,000 rows in 21 ms. |
| 5 | Real | Agree | |
| 6 | Real | Agree | Ending a session is postponed with 14. |
| 7 | Real | Agree | |
| 8 | Duplicate of 1 | Agree | Permission denied, as 1. |
| 9 | Real | Agree | |
| 10 | Real | Agree | |
| 11 | Real | Agree | |
| 12 | Real | Agree | |
| 13 | Real | Agree | `rate_hit` p95 0.11 ms with 500,000 rows. |
| 14 | Slice 9 | Agree | ID-03. See nit 3. |
| 15 | Real | Agree | |
| 16 | Real | Agree | |
| 17 | Real | Agree | |
| 18 | Real | Agree | |
| 19 | Slice 9 | Agree | ID-01 to ID-03. See nit 3. |
| 20 | Real | Agree | |
| 21 | Real | Agree, **fix incomplete** | S7-L3: refused messages vanish. |
| 22 | Real | Agree | Makes S7-H1 hurt more. |
| 23 | Real | Agree | The remainder is stated, and matches Instagram's answer. |
| 24 | Real | Agree | The remainder is stated, and no client can prove a play. |
| 25 | Real | Agree | |
| 26 | Real | Agree | |
| 27 | Real | Agree | The remainder is ID-01, slice 9. |
| 28 | Real | Agree | |
| 29 | Real | Agree | |
| 30 | Real | Agree, **fix slow at scale** | S7-L5. All six tables that point to an entry are checked. |
| 31 | Real | Agree | |
| 32 | Real | Agree | |
| 33 | Real | Agree, **fix causes S7-H1** | The rule must not reach the sign-in callback. |
| 34 | Real | Agree | |
| 35 | Slice 9 | Agree | ID-01, ID-02. See nit 3. |
| 36 | False alarm | **Agree** | See below. |
| 37 | Real | Agree | |
| 38 | Duplicate of 37 | Agree | |
| 39 | Real | Agree | |
| 40 | Real | Agree | |
| 41 | Real | Agree | |
| 42 | Real | Agree | The owner still has to apply the ruleset; tracked in D11-19. |
| 43 | Duplicate of 42 | Agree | |
| 44 | Duplicate of 17 | Agree | |
| 45 | Real | Agree | 40 requests at once with 10 left: exactly 10 granted. |
| 46 | Duplicate of 21 | Agree | S7-L3 applies here too. |
| 47 | Real | Agree | |
| 48 | Real | Agree | S7-L6 is a neighbour of it. |

**Number 36.** `block_user` first inserts the block, which takes a share of both people's rows. `add_to_circle` holds its own row `FOR UPDATE` before it
looks for a block, and it is the only code that adds to a circle. If the add goes first, the block waits, then deletes the new row in a later
statement that can see it. If the block goes first, the add waits and then finds it. The repository's test forces both orders with a real lock wait, and
removing the lock makes it fail. The verdict is right, and the lock must stay.

## 6. Planted bugs

The runner's own answer cannot be used (S7-H2). I judged each bug in two steps: first the tests of its area, or Jest for the phone; then, for any that nothing there
caught, the whole Vitest suite without the faulty test. The unchanged code passed first (824 tests). I ran four doubtful ones again.

- **The slice's own:** 213 entries are new or changed since `f2f7a30`. **194 caught, 19 survived.** Of the 19, 17 are real gaps (S7-M4). One changes nothing
  (`http/proxies.ts:18`: Node's own address list already treats `::ffff:` addresses alike). One I cannot judge on a Mac (`db/test/reaper.ts:69`,
  a Linux process state).
- **Mine:** 22 bugs, **7 caught, 15 survived**.
- **Not judged:** the other 719 entries, from before this slice. Those judged by Vitest since 2026-12-12 are unproven until the rerun.

| My planted bug | Result |
|---|---|
| Check up to 1,000 signatures, not 10 | **Survived** |
| Accept an ARC chain whose status is not "pass" | Survived, harmless: the library gives no result for a broken chain (probed four ways) |
| Accept an ARC message signature that is not valid | **Survived**: a test-mode key is then accepted |
| No size limit on a DNS answer | **Survived** |
| One DNS try of 8 s, not two of 2 s | **Survived** |
| Wrong server name for Microsoft | **Survived**: no test forwards through Microsoft |
| A mail whose reader always fails never expires | **Survived** |
| Decode broken text instead of refusing it | Caught |
| The last loss report has no deadline | **Survived** |
| A failed tag key breaks the request | Caught |
| The count of open streams never goes down | **Survived** |
| A stream that will not close is not cut off | **Survived** |
| A stream's write error is not handled | **Survived** |
| A push that is too big is retried, not refused | **Survived** |
| A finished sign-up always counts as fresh | **Survived** |
| A failed push lane is ignored | Caught |
| Read tickets are never purged | Caught |
| The catalogue purge does not lock its rows | Caught (its race test times out) |
| The purge ignores thread messages | **Survived** (a foreign key still stops the deletion) |
| The purge ignores drafts | **Survived** (the same) |
| Row security not forced on `security_reads` | Caught |
| A read ticket works inside its own transaction | Caught |

## 7. The leftover process

- **Answer: an older run left it, not the final code.** 38903 started at 22:36 on 2026-12-19. The fix (`8b9af0e`) was committed at 23:55.
- **There are many more.** I counted **153** such helpers, idle and about 480 MB together: 37 from this repository (22:36 to 22:42) and 116 from the
  builder's scratch copy (23:10 to 23:50), which still had the old clean-up code. Three test Postgres servers are also still running: 35509,
  35699 and 36403 (22:45 to 22:50).
- **How it happened:** a mutation run ended its child test run early, and the helper that run had started kept waiting for a signal.
- **Proof about the final code:** with `0363f5a`'s `reaper.ts` my copy leaves the helper running, and with the final one it leaves none. During my
  own mutation run I saw an orphaned helper appear and be gone 25 seconds later.
- **I stopped none of them.** When I looked again later on 2026-12-20 the Mac had been restarted and none was left.
- The two gaps that remain are S7-L2.

## 8. Four-angle review

- **Security.** S7-H1, S7-M1, S7-M3, S7-L1. These held: spoofed and look-alike domains; a second, lower-case, spaced or tabbed `From`; duplicate
  fields; forged results lines; untrusted or broken chains; short and test keys; and 15,298 altered signature headers (no crash, no changed mail
  accepted). No mail address, subject or body reaches a log, because the mail code logs nothing at all (S7-L4 is the other side of that).
- **Concurrency and database.** The daily allowance, the circle race and the read tickets hold. `app.security_reads` has forced row security and the API
  role cannot read it or open a ticket. Migration 0017 is new, and no committed one changed.
- **Performance.** `rate_hit_wide` p95 0.12 ms with 500,000 rows; `PURGE_RATE` 10,000 rows in 8 ms; `push_targets` with 600 phones p95
  6.5 ms; a 1 MB mail with 10 signatures 79 ms. The exceptions are S7-M2 and S7-L5.
- **Continuity.** The one new table is wired into row security and retention, and is in both gates' tests. Export, deletion, Ghost Mode, GPC and
  blocks have nothing new to cover: no mail is stored for a person yet. The break is S7-H1.

## 9. Matrix, scorecard and crosswalk against CI

| Document | Result |
|---|---|
| `docs/DOMAIN_MASTERY_MATRIX.md` | The scores recompute exactly: 338 controls, 101 verified, 35 partial, 187 not started, 15 external, 36 overall. One status changed, D05-22 to `PARTIAL`, and it is right. Every CI run it cites exists. What is wrong is in S7-L8. |
| Scorecard of run 50532017365 | Its test totals match the CI logs, and it was made from the same files as `8429c18`. Its 100 of 100 is **not true**, because the planted-bug line is void (S7-H2). It also says six things are not measured. Its "hot query plans 14 of 14" leaves out this slice's `rate_hit_wide`, `push_targets`, `PURGE_ENTITIES`, `entity_used` and `security_events_read`; I timed the first three and they are fast. |
| Committed scorecards | `docs/scorecards/` has Waves 2B and 2C only, so nothing is committed for Wave 5A yet. |
| `docs/BRIEF_CROSSWALK.md` | Unchanged in this range, and its check passes. Each control this slice touched maps to the right line of the brief. But P7.2b (D08-07), S6 and P10.3 (D11-07) count as proven and are not, until S7-H1 and S7-H2 are fixed. |

## 10. The "for the reviewer" list of `docs/BACKLOG.md`

1. **Test quality: not met** (S7-H2, S7-M4).
   - I compared the 145 new or changed tests with the planted bugs. 102 were turned red by at least one in their area.
   - For 31 of the other 43, I broke the behaviour behind each on purpose and ran only that test. 27 failed as they should. The two tests for the even shards and the
     two-proxy test did not notice. The tampered-seal test did not either, because the library refuses such mail first, so the refusal itself is proven.
   - Three more were judged by the whole-suite run. Two do their job. The third, `apps/api/test/scan-findings.test.ts:201` ("each message reaches a listener once"),
     passes with candidate 12's fix removed.
   - I judged the last 9 by reading only.
   - The range adds no snapshots, skips or retries, and no test mocks the thing it tests. I read the changed old assertions and found none loosened to pass.
   - One assertion, "the unaudited form is gone", was removed because the function it named was replaced.
2. **The Big Three bar: not met.** Each finding names its source.
3. **ADR 0020's lines: kept.** The range adds no tab, badge, reward, streak or public rank.
4. **Per-source data use: nothing breaks it, but the check does not exist.** No model training or ad targeting code exists yet, and events from the extension,
   Spotify included, can never be used for ads (the database refuses it). The purpose check the item asks for is D09-26, still `NOT_STARTED`. An event the
   *app* sends about a Spotify item has no such block. That is older than this slice, and must be closed before ads or training.
5. **M1 to M4 and L1 to L9 of `wave-5a-slices-1-3.md`: fixed.** `docs/reviews/wave-5a-slice-2.md` §3 proved them with run 47585058203, before the S7-H2 fault, and this range does not
   undo them. **But gates 4 and 6 are not at 95** (55 and 80).

## 11. Considered and not raised

- **`add_to_circle` still tells a careful person they are blocked** when there is room. It is the same answer Instagram gives, and the triage says so.
- **The guard misses `find -exec`, `xargs` and `npx`.** ADR 0031 states this limit, and the ruleset stands behind it.
- **`PURGE_RATE` used a sequential scan in my test.** A third of the table was due, so the planner was right: 10,000 rows in 6 ms.
- **`Sender`, `Resent-From` and `Content-Disposition: inline` can be added to a mail.** Echo reads none of them.
- **PDF receipts are refused whole.** ADR 0026 decided it and ADR 0034 flags it for the owner.

## 12. What I could not verify

- **Whether Gmail's own forwarding signature covers `Content-Type`.** If it does not, every receipt forwarded by Gmail would be refused as
  `UNSIGNED`, as my test with such a list was. The tests use the library's default list, not Google's. Check one real forwarded mail before
  building on this.
- **Which domains Zomato, Swiggy, Blinkit and BookMyShow really sign with,** and whether their signatures are partial.
- **Expo's real answers.** I used a stand-in that answers 400.
- **iPhone, Android, Firefox and WebKit behaviour on this Mac.** I rely on CI's `browser` job for the last two.
- **The two pgvector tests locally.** CI ran them.
- **The 719 older planted bugs,** and 9 of the new tests beyond reading them (§6, §10).

## 13. Order of fixes

1. S7-H2 first, because it decides whether any later proof counts. Run all 932 again, and expect older survivors too.
2. S7-H1, with its own test. It is already on the default branch, so it should not wait for the rest of PR 15.
3. S7-M1 to S7-M4, in PR 15.
4. The Lows, in PR 15 or the next slice with a named home.
5. Say in the slice 6 record that its gate 4 rested on the faulty runner.
6. A fresh recheck of this list.

## 14. Changed files in the range

```
.env.example
.github/rulesets/default-branch.json
.github/workflows/ci.yml
PROJECT_REPORT.md
apps/api/package.json
apps/api/src/application/inboundMail.ts
apps/api/src/application/ports.ts
apps/api/src/domain/demo.ts
apps/api/src/domain/detection.ts
apps/api/src/domain/mime.ts
apps/api/src/domain/realSender.ts
apps/api/src/domain/securityEvents.ts
apps/api/src/domain/turns.ts
apps/api/src/infrastructure/adapters/kms/localKms.ts
apps/api/src/infrastructure/adapters/mail/dnsKeys.ts
apps/api/src/infrastructure/adapters/mail/mailProof.ts
apps/api/src/infrastructure/adapters/mail/storedInbox.ts
apps/api/src/infrastructure/adapters/memory/index.ts
apps/api/src/infrastructure/adapters/postgres/database.ts
apps/api/src/infrastructure/adapters/postgres/worker.ts
apps/api/src/infrastructure/adapters/push/expoPush.ts
apps/api/src/infrastructure/http/context.ts
apps/api/src/infrastructure/http/idempotency.ts
apps/api/src/infrastructure/http/proxies.ts
apps/api/src/infrastructure/http/securityLog.ts
apps/api/src/infrastructure/http/server.ts
apps/api/src/main.ts
apps/api/src/modules/feed/http.ts
apps/api/src/modules/identity/auth.ts
apps/api/src/modules/ingestion/http.ts
apps/api/src/modules/safety/http.ts
apps/api/test/api.test.ts
apps/api/test/demo.test.ts
apps/api/test/inbound-mail.test.ts
apps/api/test/scan-findings.test.ts
apps/api/test/security-log.test.ts
apps/extension/origin.ts
apps/extension/src/worker.ts
apps/extension/test/origin.test.ts
apps/mobile/App.tsx
apps/mobile/src/api.ts
apps/mobile/src/session.ts
apps/mobile/test/app.test.tsx
apps/mobile/test/session.test.ts
apps/mobile/test/telemetry.test.ts
apps/web/build.ts
db/dev.ts
db/migrations/0017_scan_findings.sql
db/migrations/LOCK.json
db/test/continuity.test.ts
db/test/mutate.ts
db/test/mutation-costs.json
db/test/reaper.test.ts
db/test/reaper.ts
db/test/rls.test.ts
db/test/scan-findings.test.ts
db/test/security-log.test.ts
docs/BACKLOG.md
docs/BIGTECH_MASTER_PROMPT.md
docs/DOMAIN_MASTERY_MATRIX.md
docs/WORKFLOW.md
docs/WORK_LOG.md
docs/adr/0019-cert-in-security-log.md
docs/adr/0030-security-log-fixes-from-the-review-of-slice-2.md
docs/adr/0031-industrial-guards.md
docs/adr/0033-scan-findings.md
docs/adr/0034-real-sender-rule.md
docs/adr/README.md
docs/reviews/claude-security-scan-candidates-2026-12-13.md
docs/reviews/claude-security-triage.md
docs/reviews/wave-5a-slice-6-recheck-2.md
docs/runbooks/cert-in-incident.md
eslint.config.js
package-lock.json
package.json
packages/shared/src/contracts/api.ts
scripts/guards/guards.ts
scripts/guards/ruleset.ts
scripts/hooks/pre-commit
scripts/hooks/pre-push
scripts/incident-drill.ts
scripts/js-yaml.d.ts
scripts/mutation-shards.ts
scripts/supply-chain.ts
scripts/test/guards.test.ts
scripts/test/mutation-shards.test.ts
scripts/test/mutation-targets.test.ts
scripts/test/score-rules.test.ts
scripts/test/supply-chain.test.ts
```
