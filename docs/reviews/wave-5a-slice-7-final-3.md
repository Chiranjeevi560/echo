# Final review 3: Wave 5A slice 7 (the real-sender rule)

- **Reviewer:** a new Claude session. I did not build this and had not reviewed it before. I changed no existing file. Date: 2026-12-25.
- **Range:** `862a675..b2a4e1c`, 4 commits, 12 files. Head `b2a4e1c`, [PR 15](https://github.com/Chiranjeevi560/echo/pull/15), branch `slice7/real-sender`.
- **May PR 15 merge? NO.** It is close. N1 to N4 are fixed as asked, the product code is right, and there is no High or Medium finding. But gate 4 is 94. No test checks which brand an accepted mail is credited to, except for plain `zomato.com` mail (R3-1). With one small bug, every Swiggy receipt is filed as Zomato's; with another, one receipt can be counted twice. The whole mail test file stays green with either. The fix is one assertion and a few planted bugs, no product code. I tried it, and it works.

## 1. The six gates

| Gate | Score | Reason |
|---|---|---|
| 1 Continuity | **96** | No new table, route or stored user data, and nothing calls the mail reader in production yet. The range changes no product code. `npm run check` passes here on this head. |
| 2 Performance and scale | **95** | Met as measured: the slowest shard took 37.9 of its 40 minutes. The margin is thin, and the main cause is out-of-date timing data (R3-3). No product code changed, so no query or algorithm did either. |
| 3 Adversarial security and concurrency | **96** | One brand cannot sign for another: every variant I planted that let the wrong domain sign was caught. The earlier attacks still have their tests. GitHub's ruleset is active, with no bypass actors. |
| 4 Mutations and invariants | **94** | CI caught 1,087 of 1,087, and all 12 new planted bugs fail for the right reason. Of 28 bugs of my own, 18 were caught and 10 survived. Two survivors break the slice's main answer or the S7-M3 invariant (R3-1). Five are smaller gaps in the guard's tests (R3-2). |
| 5 Clean code and architecture | **96** | No current document, and not the PR text, states the removed ARC rule as live. ADRs 0022 and 0026 keep their original text, marked as amended. The backlog is accurate. |
| 6 Hostile self-audit | **95** | CI is green on the exact head and the diff is clean. The audit missed R3-1, which is Low. The builder expected the slowest shard "near 35" minutes; it took 37.9. |

**Why 94 and not 95 for gate 4:** the gate asks for a planted bug, always caught, for every new critical rule and invariant. This slice answers one question: which company sent this? The tests now hold "is it accepted?" well, but not "whose is it?". The guard gaps alone would not have taken the gate below 95.

## 2. Status of the last review's findings

| Finding | Status | How I know |
|---|---|---|
| **N1** one brand may sign for another | **Fixed** | The bug that review named, planted by me, fails two tests: the new real-signature test and the property test. So do both one-way versions. The new test first proves each key and signature is good, so it fails for the right reason. |
| **N2** eight untested rules | **Fixed** | All 11 plantings (G9 is four) fail the test written for them, each on its own example. |
| **N3** documents state the old ARC rule | **Fixed** | I searched `docs/`, the source, the project report and the PR text. What is left is marked as amended, or is old research, log entries and reviews. |
| **N4** guard bypasses | **In the backlog, accurate** | All six kinds are listed, line continuation first, and ADR 0031 names them as limits. |
| Nit 2 `git $SUB` listed as a limit | **Fixed** | Gone from ADR 0031. |
| Nit 3 broken and missing signatures share a name | **In the backlog, accurate** | It sits with the check on real forwarded receipts. |
| Nits 1 and 4 | Unchanged | Neither blocks. |

**The range is what it claims.** It holds tests, the planted-bug list and documents only. Nothing changed under `apps/api/src`, `scripts/guards`, `scripts/hooks`, `.claude` or `.github`, or in `package.json` or the lockfile. The last review's report has one commit and no later edit.

## 3. New findings

### High and Medium

None.

### Low

**R3-1. No test holds which brand an accepted mail is credited to.** `apps/api/src/domain/realSender.ts:51`. This makes gate 4 fail.
- *Now:* the code is right. `sender` is the listed domain. It is also the first half of the key that stops one mail counting twice (S7-M3).
- *Reproduction:* change what `return { ok: true, sender, by: 'DKIM' }` gives as `sender`. All 51 tests of `inbound-mail.test.ts` pass each time.

| Planted | What happens to a real, signed mail |
|---|---|
| `sender: SENDERS[0]` | A Swiggy receipt is accepted as **Zomato's**. |
| `sender: aligned.find(covers)!.domain` | A mail signed by both `zomato.com` and `mailer.zomato.com` gets a **second key** when someone swaps or removes a signature. The same receipt then counts twice. |
| `sender: mail.from.domain` | The answer can be a name that is not on the list. |

- *Why the suite misses it:* the new N1 test and the property test check only whether a mail is accepted. Every test that reads `sender` uses plain `zomato.com`.
- *Fix:* in the property test, also require `v.sender` to be the listed domain of the From address. Add the first two as planted bugs. I made this change to the test in my copy: all three bugs are caught, and the clean code passes.

**R3-2. Five more guard rules that no test holds.** `scripts/guards/guards.ts`. The same kind of gap as N2. The clean guard refuses every example; the planted one allows it.

| Bug | Place | What then passes |
|---|---|---|
| `config` leaves `JUDGED` | line 205 | `git config "$K" /tmp/x`, which moves the hooks when K is `core.hooksPath` |
| `restore` leaves `JUDGED` | line 205 | `git restore "$F"` over uncommitted work |
| A literal backquote is not read again | `literal`, line 56 | ``eval 'git `echo stash`'`` |
| `\U` escapes are not read | `ansiEscape`, line 58 | `git $'\U00000073tash'` |
| The "does this path exist" check uses the stand-in | line 248 | `git checkout 'a$b.ts'` over uncommitted work |

*Fix:* add these lines to the N2 guard test, each with its planted bug. The last needs a real file with a `$` in its name. I tried the first four: all are caught. I did not try the fifth. These are missing tests, not new bypasses.

**R3-3. The shards are dealt from old timings, so one runs close to its limit.** `db/test/mutation-costs.json`, last updated 2026-12-20.
- 182 of the 1,087 planted bugs have no measured time, 61 of them the guard's. The other 905 took about 1.5 times what the file says.
- So shard 7 had 31.0 minutes of planted bugs and shard 16 had 18.2, against a mean of 24.3.
- This is within budget, but the same work also varies between runners (ADR 0031 records 24.6 and 34.9 minutes for one shard). A later full run could pass 40 and fail the scorecard, the run after the merge included.
- *Fix:* rebuild the file from this run, with no new shard and no change to the budget: `gh run download 51438480228`, then `node scripts/mutation-shards.ts <folder>`. By this run's timings, every shard then has about 24.3 minutes of planted bugs, so about 30 minutes in all before runner differences. Do it again at each wave end, when the full set runs.

**R3-4. Encoded subjects are not decoded: a display gap, not a safety gap.** `apps/api/src/domain/mime.ts`, `readMail`. The backlog is the right place.
- The sender rule never uses the subject to accept a mail. The subject must be signed, so nobody can swap it.
- `looksForwarded` cannot see an encoded `Fwd:`. That changes only the name of the refusal (`NOT_LISTED`, not `MANUAL_FORWARD`), because that sender is already not listed.
- A draft would show harmless code such as `=?UTF-8?Q?Your_order?=`. Encoded control or direction characters stay as visible text.
- The risk comes when decoding is built. The backlog already says to clean after decoding. Add three things: refuse an unknown charset or a broken encoding, as the body does; never let a decoded line break make a new line or field; and keep signature checks on the raw bytes.
- It is not newly found: ADR 0034's Consequences already listed "decoding of encoded subjects".

### Nits

1. The control-character test covers `00`, `1B`, `08` and `7F`, but nothing from U+0080 to U+009F. The code strips those too; a bug that keeps them survives.
2. The log says the slowest shard "should stay near 35 of its 40". That came from the out-of-date timings.

## 4. My planted bugs

One at a time, on disk, in a scratch copy. Each planted file wrote its own name to a marker when it loaded, and all 40 did. The three controls with no bug passed (51 of 51 twice, 32 of 32). The first error of every failure was a failed assertion or property, never a timeout.

- **The builder's 12:** N1, G2, G4, G5, G6, G8, G9 for `merge`, `rebase`, `switch` and `clean`, G13, M4. **12 of 12 caught**, each by the test written for it.
- **Mine, caught (18 of 28):** Swiggy signs for all; Zomato signs for all; any brand's subdomain signs; alignment reversed; `endsWith` without the dot; a wrong refusal name for another brand's signature; only the first signature read; only some control characters stripped; a control character removed instead of spaced; the subject not cleaned; the key without the sender; `reset`, `stash`, `add`, `commit`, `push` and `checkout` each out of `JUDGED`; `eval` reading one word.
- **Mine, survived and matter (7):** the first two of R3-1 and the five of R3-2.
- **Mine, survived and minor (3):** the From host as `sender` (R3-1); U+0080 to U+009F kept (nit 1); the commit-message exemption opened to other git commands, where I found no harmful command.

## STANDARDS

- **Read** (at `b2a4e1c`): `CLAUDE.md`, `docs/WORKFLOW.md`, `docs/reviews/wave-5a-slice-7-final-2.md`, ADR 0034, the newest entry of `docs/WORK_LOG.md`, and the diff. In full: `realSender.ts`, `mime.ts`, `mailProof.ts`, `inboundMail.ts`, `mutation-shards.ts`. In part: `guards.ts`, both test files, `mutate.ts`, ADR 0031 (the slice 7 amendments), ADR 0026 (decision 7), ADR 0022, `docs/BACKLOG.md`. I did not read `BIG_THREE_PARITY.md` or `BIGTECH_MASTER_PROMPT.md`.
- **Bar:** RFC 6376, RFC 7489 alignment, RFC 2047; Google's mutation-testing practice and test-size time budgets; the six gates in `CLAUDE.md`.
- **Proof:**
  - CI on `b2a4e1c`, checked by me: ci run **51438480228**, 33 of 33 jobs; CodeQL **51438480248**, 2 of 2; dependency-review **51438480225**. All first attempts, all green. I added up the 24 shard logs: **1,087 of 1,087**, "each confirmed", no survivors. Shards took 22.9 to 37.9 minutes, 30.0 on average.
  - Tests: "refuses one listed sender's mail signed by another listed sender, both ways", "no mail is ever accepted but on a whole signature of its own listed sender", "strips control characters from the subject and the words", "reads a literal $ again where a shell will".
  - `npm run check` here, in a clean clone of this head: **exit 0**. Vitest 898 passed, 2 skipped (900); Jest 162 of 162; the audit step passed. That covers the earlier fixes of this slice and the tests behind controls already `VERIFIED_100`; I did not recheck each control by hand.
- **Not met:** R3-1 (gate 4). R3-2, R3-3 and R3-4 are Low and would not block alone.
- **Not checked:** a compiled iOS build; real mail, DNS, or a real Google or Microsoft tenant; `npm run e2e` here (CI's browser job is green); the project's own mutation runner here (CI's result is used); the guard on Linux; the slice's code before `862a675`, except the files named above.
- **Cleanup:** my copies were in my scratchpad only, and I removed them. The only file I added to the checkout is this report.

STATUS: DONE
