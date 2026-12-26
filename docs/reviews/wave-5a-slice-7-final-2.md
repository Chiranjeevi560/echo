# Final review 2: Wave 5A slice 7 (the real-sender rule)

- **Reviewer:** a new Claude session. I did not build this and had not reviewed it before. I changed no existing file. Date: 2026-12-24.
- **Range:** `336da38..862a675`, 13 commits, 16 files, and what they touch. Head `862a675`, [PR 15](https://github.com/Chiranjeevi560/echo/pull/15), branch `slice7/real-sender`.
- **May PR 15 merge? NO.** The code is right: F1 is fixed, and I could not get a changed receipt accepted. There is no open High or Medium finding. But gates 4 and 5 are below 95. Safety rules have no test that holds them (N1, N2), and five project documents, plus the PR description, still describe the ARC rule that was removed (N3). The fixes are small: tests and documents, no product code.

## 1. The six gates

| Gate | Score | Reason |
|---|---|---|
| 1 Continuity | **96** | No new table, route or stored user data. Nothing calls the mail reader in production yet. `npm run check` passes on this head, with every earlier slice 7 test still green. |
| 2 Performance and scale | **95** | The mail limits are unchanged, and one key source fewer is asked. My worst-case HTML, quoted-printable and header inputs (9 mails, several near 1 MB) took 1.2 s in all. Slowest mutation shard: 34.9 min of a 40 min budget. That fits, with little room. |
| 3 Adversarial security and concurrency | **96** | F1 is closed. Every attack in section 4 was refused, or was accepted with the signed words unchanged. F2, R2-L1 and R2-L2 hold as claimed. The new guard bypasses (N4) also exist in the old guard, and GitHub's ruleset still stands behind it. |
| 4 Mutations and invariants | **92** | CI caught 1,075 of 1,075. Of my own 29 planted bugs, 14 were caught and 15 survived. Nine survivors break a real rule. One is the core rule of the slice: whose signature may vouch for whom (N1). Seven are in this round's guard code (N2). |
| 5 Clean code and architecture | **93** | The code is clean, and no ARC code is left in the source. But the gate asks for updated ADRs. The ADR index, ADR 0026, ADR 0022, the backlog and the matrix still state the removed rule (N3). |
| 6 Hostile self-audit | **95** | No Medium or worse was left open, and CI is green on the exact head. The self-audit found and fixed a hole of its own (`-m $C`). It missed N1 to N3, which are all Low. |

**Gates 4 and 5 are under 95.**

## 2. Status of the earlier findings

| Finding | Status | How I know |
|---|---|---|
| **F1** ARC seal accepted as proof (Medium) | **Fixed** | Ten kinds of change, each tried bare, under a Google seal, under a Microsoft seal and under two seals: 40 of 40 refused. No Google or Microsoft key is asked for. `SEALERS`, `sameSigner`, `arc` and `sealedBy` are gone from the source. |
| **F2** guard misses ordinary shell forms | **Fixed as claimed** | 38 lines that should be refused are refused; the old guard let 25 of them pass. 40 ordinary commands are still allowed. The other interpreters are named in ADR 0031 and the backlog. |
| **F3** test gaps (bidi, `<` in a name, `sameSigner`) | **Fixed** | The new tests caught my bugs M3 and M5. `sameSigner` went with ARC. One neighbour is untested: control characters (N2, M4). |
| **R2-L1** GraphQL query with a variable | **Fixed** | `query=" $Q"`, `"mut$Q"`, `"$(cat q)"` and a backquote are refused. A GraphQL variable in single quotes passes. |
| **R2-L2** edit tools on the guard's files | **Written, not active** | The judge refuses all four tools, through links, `..` and letter case. It is not asked until the owner approves the matcher line. ADR 0031 says so. I did not touch `.claude/settings.json`. |
| **R2-L3** test databases left behind | **Deferred, named** | In ADR 0031's limits and `docs/BACKLOG.md`. Not reproduced. |
| Nit 4 (D11-07 still `PARTIAL`) | Open | Run 50992624289 is one more full proof. For the advisor. |
| Nits 1, 2, 3, 5, 6 | Open or unchanged | None blocks. |

**Signatures counted, not parsed (`c37bdcb`): no safety rule is lost.** The removed parser fed only the ARC path. The `l=` rule for the real path comes from the library's own result (`canonBodyLengthLimited`) and keeps its planted bug. I checked `l=10`, `l=0` and an `l=` longer than the body: all `PARTLY_SIGNED`. The cap still counts every field, whatever its letter case.

**The 16 removed planted bugs were all about ARC only:** 12 in `realSender.ts` (11 rules and the sealer list) and 4 in `mailProof.ts`. The count adds up: 1,073 − 16 + 19 − 1 = 1,075.

## 3. New findings

### High and Medium

None.

### Low

**N1. No test notices if one listed brand may sign for another.** `apps/api/src/domain/realSender.ts:50`. This one makes gate 4 fail.
- *Now:* the code is right. A mail from `a@swiggy.in` signed by `zomato.com` gives `UNALIGNED`.
- *Reproduction:* change `under(s.domain, sender)` to `listedSender(s.domain) !== null`. All 49 tests of `inbound-mail.test.ts` still pass, and that mail is then **accepted** as Swiggy's.
- *Why the suite misses it:* the tests never use a second listed sender. The existing planted bug lets *any* domain count, which is easier to catch.
- *Fix:* one test, both ways between two listed senders, with a real signature. Add a second listed domain to the property test, and add this planted bug.

**N2. New rules that no test holds.** Each bug below was planted alone, and the whole test file stayed green. Each example is refused by the clean code and allowed by the planted code, except the last.

| Bug | Place | What then passes |
|---|---|---|
| G5 `eval` text read with stand-ins | `guards.ts:133` | `eval 'git $S'` |
| G4 `<<<` text, same | `guards.ts:88` | `bash <<< 'git $S'` |
| G6 `env -S` text, same | `guards.ts:150` | `env -S 'git $S' x` |
| G8 path with a literal `$` | `guards.ts:248` | `git checkout -- 'a$b.ts'` over uncommitted work |
| G9 `merge`, `rebase`, `switch`, `clean` leave `JUDGED` | `guards.ts:205` | `git merge "$X"`, `git clean "$X"` |
| G13 any option may come before a worked-out word | `guards.ts:223` | `git commit --amend "$X"` |
| G2 `\u` escapes not read | `guards.ts:62` | `git $'\u0073tash'` |
| M4 control characters kept | `mime.ts:167` | a NUL reaches the draft's text (`a=00b`) |

*Fix:* add these lines to the existing guard test and one control character to the F3 test, each with its planted bug. No product code changes.

**N3. Documents still say an ARC seal from Google or Microsoft counts.** This makes gate 5 fail.
- `docs/adr/README.md:38`: "aligned DKIM, **or ARC sealed only by Google or Microsoft**". This is the index people read first, and it states the opposite of the rule.
- `docs/DOMAIN_MASTERY_MATRIX.md:187` (D05-22): the requirement was updated, but the status still tells the owner to review "the trusted forwarders (`SEALERS`)" every quarter and to check Gmail's ARC signature. `SEALERS` no longer exists.
- `docs/adr/0026-host-budget-and-pre-launch-hardening.md:47`: the owner's accepted decision still allows ARC from a trusted sealer, with no note that ADR 0034 replaced it. `docs/adr/0022-capture-sources-for-young-adults.md:87` repeats it.
- `docs/BACKLOG.md:135`: "ARC only from an allowlisted sealer".
- `docs/adr/0034-real-sender-rule.md:66`: "owns the **two** lists". One is left.
- The description of PR 15 still offers ARC as a way to pass. The owner would read it when saying yes.

*Fix:* correct these lines, and mark ADR 0026 decision 7 and ADR 0022 as amended by ADR 0034.

**N4. More guard bypasses, for the pre-launch backlog.** All of them pass in the old guard too, so none is a regression. None gets past GitHub's ruleset, which I read live: active, no bypass actors.
- A line continuation: `git \` then `stash` on the next line. This is an ordinary way to write a command, so I would do it first.
- A substitution in double quotes: `echo "$(git stash)"`, `git commit -m "$(git stash)"`.
- `git commit -mm "$X"` and `git commit -m -m "$X"`: git takes `$X` as an option, but the guard takes it as a message.
- `git s{t,}ash` and `git {stash,push}` (brace expansion).
- `gh pr merge 15 $F`, `gh $X merge --admin`, `gh api $ARGS …/rulesets/1`.
- `git log --output=scripts/guards/guards.ts`, `git read-tree --reset -u HEAD`.

### Nits

1. The guard now refuses some harmless reads: `git -C "$D" status`, `git log --since="$D"`, `git config --get "$K"`. ADR 0031 says so in general terms. It is a cost, not a fault.
2. `docs/adr/0031-industrial-guards.md:154` still lists `git $SUB` as a limit that remains. It is refused now.
3. A receipt whose own signature broke is refused as `UNSIGNED`, the same word as for no signature at all. To count broken receipts before launch, as ADR 0034 asks, the two must be told apart.
4. The `plist` and `parse5` overrides force majors that `simple-plist` (`^3.0.5`) and `jsdom` (`^7.2.1`) do not ask for. `plist` 5 also returns binary data as a `Uint8Array`, not a `Buffer`. The checks pass; the compiled iOS build stays the real proof.

## 4. What I attacked that held

Real signatures, made with the suite's own keys, through `judgeMail`:
- **Changed after signing, under seals:** body, added text, subject, From address, From name, date, Message-ID, content type, added encoding, removed MIME-Version. All refused.
- **Several signatures:** a partial one plus another domain's whole one, two partial ones, ten missing plus a good one. All refused. A good one beside a stranger's is accepted, with the right words.
- **Duplicate or disguised fields:** a second From, Subject, Date or Content-Type, other letter case, a space or tab before the colon, odd folds, a blank first line. All `MALFORMED`.
- **Unsigned additions Echo does not read** (Sender, Reply-To, Resent-From): accepted, and the words are exactly the signed ones.
- **Misaligned domains:** six pairs refused; a deeper real subdomain accepted.
- **Whitespace that relaxed signing forgives:** 96 accepted variants, and none changed the words beyond spacing.
- **MIME tricks:** 25 cases, no crash. Text before and after the parts is dropped. Split boundaries, repeated types, unknown charsets, broken base64 and named parts are refused.

## 5. My planted bugs: 14 of 29 caught

One at a time, applied in memory in a scratch copy. Each planting was logged, and no failure was a timeout. The clean baseline was 80 of 80.

- **Caught (14):** R1 a partial signature plus a stranger's whole one; R2 the `PARTLY_SIGNED` reason lost; R4 Google's key asked for again; P1 claimed domains lost; P2 a missing key treated as passing; P3 a neutral result counts; M1 the cap is nine; M2 repeated signatures counted once; M3 the subject not cleaned; M5 format characters join words; M6 HTML words not cleaned; G1 the split mark lost; G7 git's own options not judged; G14 a backquote in a query.
- **Survived and matter (9):** R5 (N1); M4, G2, G4, G5, G6, G8, G9, G13 (N2).
- **Survived and harmless (6):** R3 changes only the refusal's name. G3 and G15 only refuse more. G10 and G11 gave the same answers on my probes. G12 is still refused by the error path.

My first run of these bugs was invalid: Vitest's module cache served the clean code. I noticed because no planting was logged, turned the cache off and ran all 29 again. Only the second run is reported.

## STANDARDS

- **Read** (at `862a675`): `CLAUDE.md`, `docs/WORKFLOW.md`, `docs/reviews/wave-5a-slice-7-final.md`, ADR 0034, ADR 0031 from the slice 6 amendments on, ADR 0026 decision 7, the last slice 7 entry of `docs/WORK_LOG.md`, and the full diff. In full: `realSender.ts`, `mime.ts`, `mailProof.ts`, `inboundMail.ts`, `guards.ts`. In part: both test files, and `mailauth` 8.2.1's verifier and message parser. `docs/BIGTECH_MASTER_PROMPT.md` and `BIG_THREE_PARITY.md`: searched for the parts that apply, not read line by line.
- **Bar:** RFC 6376, RFC 7489 alignment, RFC 8617 (a seal is the forwarder's word), RFC 8301; Google's mutation-testing practice; the six gates in `CLAUDE.md`.
- **Proof:**
  - CI on `862a675`, checked by me: ci run **50992624289**, 33 of 33 jobs; CodeQL **50992623798**; dependency-review **50992624030**. All first attempts, all green. The 24 shards read 5×44 + 19×45 = **1,075 of 1,075**, "each confirmed", from 22.9 to 34.9 min. CI's check job: Vitest 897 of 897, Jest 162 of 162.
  - The run before, 50982875929 on `20bc696`, failed shards 10 and 21, and the scorecard with them, as reported.
  - `npm run check` here, in a clean copy: **exit 0**. Vitest 895 passed, 2 skipped (they pass in CI); Jest 162 of 162; audit gate passed.
  - `node scripts/native-check.ts` here: exit 0.
  - Lockfile: only `plist` 3.1.1 → 5.2.2, `parse5` 7.3.0 → 8.1.1 and `entities` 6.0.1 → 9.0.0 moved. Their hashes match the npm registry. `npm audit --audit-level=moderate` finds 0. The audit step, `scripts/check*.ts` and `.github/` are unchanged in the range.
- **Not met:** N1, N2 and N3.
- **Not checked:** a compiled iOS build; real mail, DNS, or a real Google or Microsoft tenant; `npm run e2e` here (CI's browser job is green); the mutation runner here (CI's result is used); R2-L3; the guard on Linux.
- **Cleanup:** I removed my scratch copy. The only file I added to the checkout is this report.

STATUS: DONE
