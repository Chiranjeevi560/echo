# Final review: Wave 5A slice 7 (the real-sender rule)

- **Reviewer:** a new Claude session that had not seen this slice before. I built none of it and changed no code. Date: 2026-12-21.
- **Range:** `6ac155f..336da38`, 37 commits, 66 files. Head `336da38`, [PR 15](https://github.com/Chiranjeevi560/echo/pull/15), branch `slice7/real-sender`.
- **Verdict: NO, not merge-ready.** One Medium finding (F1) is new. It breaks the main promise of the slice: Echo only trusts mail that really came from the sender. Gates 3, 4, 5 and 6 are below 95. Everything else holds up well.

## 1. The six gates

| Gate | Score | Evidence |
|---|---|---|
| 1 Continuity | **96** | No new table and no stored user data. Mail is deleted once judged, and nothing calls the reader in production yet (ADR 0034). Migration `0018` adds two `SECURITY DEFINER` functions with `search_path = ''`, takes them away from PUBLIC and gives them to `echo_api` only. `npm run check` passes here. |
| 2 Performance and scale | **95** | Mail work has limits: 1 MB, 200 fields, 20 parts, 10 signatures, 5 s for one mail, 45 s for one run, 4 lanes, and a 5-minute key cache capped at 1,000 names. All of these are tested. The slowest of the 24 mutation shards in run 50737590371 took 35 minutes against a 40-minute budget, which leaves little room. |
| 3 Adversarial security and concurrency | **88** | **F1 (Medium).** The ARC path accepts a mail whose body and subject the forwarder rewrote, and labels it Zomato's. I proved this here with real signatures. The guard has more parse gaps (F2), and R2-L1 and R2-L2 are still open. The DKIM path, the parser, the age limits and the key rules all held against every attack I tried. |
| 4 Mutations and invariants | **93** | CI is green: 1,073 of 1,073 planted bugs caught, each catch confirmed. Of my own 22 planted bugs, 17 are caught and 5 survive (§3). Two of the survivors are rules with no test at all: stripping bidi and format characters, and the d=/i= signer check the right way round (F3). |
| 5 Clean code and architecture | **94** | The ports and adapters are clean. The `{ error }` handling is good, there is no TODO, and errors are logged by kind only. But ADR 0034 decision 1 says an ARC chain proves the *sender*. It proves only what the forwarder says (F1). ADR 0031 still overstates the GraphQL refusal (R2-L1). |
| 6 Hostile self-audit | **90** | Three earlier reviews missed F1. One test even requires a mail with a changed subject to be accepted (`inbound-mail.test.ts`, "accepts a mail whose own signature broke on the way…"). Recheck-2 scored itself while reusing one reviewer session. |

**Gates 3, 4, 5 and 6 are under 95.**

## 2. Findings

### Medium

**F1. An ARC seal lets the forwarder rewrite the receipt, and Echo still calls it the sender's.** `realSender.ts:63-71`, `mailProof.ts`.
The ARC path runs only when the sender's own DKIM signature *fails* at Echo. In other words, it runs only when something changed after the sender signed. It then trusts:
- the forwarder's word that the signature held when the mail arrived, and
- the forwarder's own message signature over the mail as it is now.

So any content the forwarder put in before sealing is accepted as Zomato's. `own.every(covers)` reads only the `h=` and `l=` tags the sender's signature *claims*. It never checks that the signed text is still the same.

Anyone can be that forwarder. Every Google Workspace and Microsoft 365 tenant seals with `d=google.com` or `d=microsoft.com`, and a tenant admin controls mail-flow rules: prepend to the subject, append a disclaimer to the body, add headers. Microsoft documents that it ARC-seals mail its services change. So a person with a cheap tenant can forward a genuine Zomato receipt with "Total paid: Rs 99,000" appended, and Echo accepts it as `ARC` from `zomato.com`.

*Proof, run here.* In a scratch copy (`zz-review.test.ts`, deleted afterwards) I used the suite's own `sign` and `seal` helpers. Steps: a signed receipt, then `Rs 320` changed to `Rs 99,000. Disclaimer added by tenant: pay at evil.example`, then sealed with the Gmail key. The result was `ACCEPTED ARC`. The same happened through the Microsoft key with the subject and amount changed. Without the seal, the same bytes give `UNSIGNED`.

*Bar.* Gmail and Outlook use ARC to rescue delivery when DMARC fails (RFC 8617 section 1: a forwarder's results are "for the receiver to evaluate"). They never treat it as the author's signature over the content. RFC 8617 section 9 warns that the content is the forwarder's.

*Fix.* This needs a product-owner decision in an ADR. Three options:
- (a) Drop the ARC path until a real forwarded receipt shows it is needed. Plain Gmail forwarding keeps the sender's DKIM intact, so the DKIM path already covers it. ADR 0034 already lists this as "to check on a real forwarded mail".
- (b) Accept ARC only when the sender's body hash (`bh=`) still matches and every field Echo reads is unchanged. That limits ARC to key or timing faults.
- (c) Mark ARC-proven drafts as unverified content.

Whichever is chosen, replace the test that accepts a changed subject with one that refuses a changed body.

### Low

**F2. The guard misses more ordinary shell forms.** I ran each line through `refusal()` (`scripts/guards/guards.ts`) with a dirty fake checkout. Every line below was allowed:
- `git $'stash'`, `git $"stash"`, `git add $'-A'`, `git commit $'--no-verify' -m x`, `git push $'--force'`, `git push origin $'+main'`. `$'…'` is a literal (ANSI-C quoting), not a value worked out at run time, so this is a parser bug, not the `git $SUB` limit that ADR 0031 lists.
- `git $(echo stash)`, ``git `echo stash` ``, `git ${S:-stash}`. The guard refuses a substitution in the command's *name*, but not in its subcommand or options.
- `fish -c`, `busybox sh -c`, `script -q /dev/null git stash`, `awk 'BEGIN{system("git stash")}'`, `osascript -e`. These are interpreters or wrappers, close to the listed `python3 -c` limit, but not named in it.

*Fix:* read `$'` and `$"` as quotes. Refuse a git call whose subcommand or options hold `$` or a backquote, as is already done for the name. Add `fish`, `busybox` and `script` to SHELL or PREFIXES, or name them in ADR 0031's limits.

**R2-L1 (still open).** `gh api graphql -f query=" $Q"` is still allowed. Confirmed.

**R2-L2 (still open).** `claudeHook` gives exit 0 for `Write`, `Edit` and `NotebookEdit` with `file_path: scripts/guards/guards.ts`. Confirmed. ADR 0031's list of limits still does not name it.

**R2-L3 (still open, not reproduced).** `reaper.test.ts` makes its databases outside the runner's root. I did not run the mutation runner. `docs/BACKLOG.md` still covers it only for planted bugs in the clean-up code.

**F3. Test gaps found by my planted bugs** (§3):
- `tidy` strips `\p{Cf}` (bidi overrides such as U+202E) from the receipt text. That is a spoofing guard for drafts, and no test holds it.
- `sameSigner` with its arguments swapped survives. A genuine `dkim=pass header.d=zomato.com header.i=@mailer.zomato.com` result would then be refused, and no test notices.
- A `<` inside a quoted display name (legitimate mail) is untested.

### Do these block a merge?

- **F1 blocks.** It is Medium, and gate 6 says to fix every Medium or worse before pushing.
- F2, F3, R2-L1, R2-L2 and R2-L3 are Low and do not block on their own. The GitHub ruleset, with no bypass actors, is the wall behind the guard. They should be fixed in the same fix round, because they are small.

### Nits

1. `git update-ref -d refs/heads/main` and `git branch -D main` are allowed (recheck-2 nit 1, still open).
2. The hook's matcher `mcp__.*_git_.*` does not match GitKraken's `gitlens_start_work`, which can create a branch or worktree, so it is never asked about.
3. 32 `echo-judge-…` folders, dated 09:38 to 09:58 today, are still in `$TMPDIR` (recheck-2 nit 3). They are not mine, so I left them. No Postgres was running.
4. D11-07 is still `PARTIAL`, but two full CI runs (50729255283, 50737590371) now show 1,073 of 1,073 caught and confirmed. The advisor can move it with that proof.
5. A catch is confirmed with one rerun on the planted code and one on the clean code, for up to 3 rounds. A 50%-flaky test would be credited about half the time. That is acceptable only because the baseline must be green first. It is worth one line in ADR 0031.
6. A planted bug that only changes the refusal label (`MANUAL_FORWARD` to `NOT_LISTED`) survives. The mail is refused either way.

## 3. My planted bugs (one at a time, in a scratch copy, restored after each)

The tests run were `apps/api/test/inbound-mail.test.ts`, and `scripts/test/guards.test.ts` for the guard bugs. **17 of 22 caught.**

| # | Planted bug | Result | Test that caught it |
|---|---|---|---|
| B1 | ARC `passed` accepts any signer | caught | refuses a seal that did not see the sender's signature… |
| B2 | hand-forward words cut to `Fwd` | **survived** | label only, nit 6 |
| B3 | `sameSigner` arguments swapped | **survived** | F3 |
| B4 | aligned-but-partial refusal removed | caught | refuses a signature that leaves room… |
| B5 | `Content-Transfer-Encoding` not required to be signed | caught | refuses a signature that leaves room… |
| B6 | age limit 1 hour longer | caught | refuses an old mail and one from the future… (S7-M3) |
| B7 | `Subject` may repeat | caught | refuses what two readers could read two ways |
| B8 | first `<` instead of last in From | **survived** | F3 |
| B9 | bidi and format characters kept | **survived** | F3 |
| B10 | retry floor 30 s | caught | tries a waiting mail again ever later… |
| B11 | key cache case-sensitive | caught | one answer serves every mail for five minutes… (S7-M2) |
| B12 | inbox discards any id | caught | a stored mail is named only by the inbox… |
| B13 | DNS answer cap ×10 | caught | DNS: an answer over 4 KB is no key… |
| B14 | forwarder's test key counts | caught | refuses a mail changed after the seal… |
| B15 | logged error code dropped | caught | a reader that fails: the mail is kept for a day… |
| B16 | mail key ignores sender | caught | accepts a listed sender's mail… |
| B17 | guard lets `git stash push` through | caught | refuses git stash in every form but list and show… |
| B18 | GitKraken `git_worktree` judged read-only | **survived** | the tool list in the test leaves it out |
| B19 | one hour ahead becomes two | caught | refuses an old mail and one from the future… |
| B20 | DKIM path ignores `l=` | caught | refuses a signature that leaves room… |
| B21 | seal time from the first seal | caught | a chain is as old as its last seal… (R-M2) |
| B22 | `UNTRUSTED_SEALER` refusal removed | caught | refuses a chain sealed by anyone else… |

## 4. What I attacked that held

- **DKIM path:** spoofed From, another domain's signature, `l=`, a missing or unsigned field, expired, SHA-1 and 768-bit keys, test keys, more than 10 signatures, mails older than 3 days or more than an hour ahead. Every one was refused, and each is held by a named test (B4 to B6, B19, B20).
- **ARC path, except F1:** an untrusted sealer anywhere in the chain, a seal over a different key, a results line naming two signers, seal time read from the first seal, a chain sealed long ago (B1, B14, B21, B22).
- **Parser:** duplicate fields, a bare CR or LF, unknown charsets, attachments by type, name or place, depth and part limits. The From parser refuses two mailboxes.
- **The 45 s run and 5 s mail windows:** held by "by itself a run takes mail for 45 seconds…" (R-L3), and by real-port DNS tests within 5 s.
- **The judge:** confirmation logic read line by line. Hook adapters: a test failure plus a hook failure still counts (`errors > hooks`). The CI log shows every shard saying "each confirmed".
- **The guard:** 44 command lines and 10 tool names tried. `git stash`, `--no-verify`, `-c core.hooksPath`, `--config-env`, aliases, `/usr/bin/git`, `command -p`, `exec -a`, and writes to its own files by `cat >` or `cp` through `..` were all refused. `git -ccore.hooksPath=…` is allowed, but git itself rejects it ("unknown option"), so it is harmless.

## STANDARDS

- **Read** (at `336da38`): `CLAUDE.md`, `docs/WORKFLOW.md`, ADR 0034, ADR 0031 (amendments and limits), `docs/reviews/wave-5a-slice-7-recheck-2.md`, matrix rows D05-22, D11-07 and D08, the register line E6. Source read in full: `realSender.ts`, `mime.ts`, `inboundMail.ts`, `mailProof.ts`, `dnsKeys.ts`, `sharedKeys.ts`, `storedInbox.ts`, `guards.ts`, `.claude/settings.json`, `judge.ts`, `mutation-verdict.ts`, `mutation-hooks/vitest.ts`, migration `0018`, and the slice's entries in `db/test/mutate.ts`. I skimmed only the headings of `BIGTECH_MASTER_PROMPT.md`, `BIG_THREE_PARITY.md`, `wave-5a-slice-7.md` and `wave-5a-slice-7-recheck.md`.
- **Bar:** RFC 6376, 7489 and 8617 (ARC results are a forwarder's assessment, never authorship). Gmail and Outlook use ARC for delivery only. OWASP ASVS 5.0 fail-closed (S1). Google's mutation-testing practice (catches must be real). CLAUDE.md gates 1 to 6.
- **Proof:**
  - CI run **50737590371** on `336da38` (pull_request): success, **33 of 33 jobs**. The 24 mutation shards add up to 7×44 + 17×45 = **1,073 of 1,073**, "each confirmed". The slowest shard took 35 min. CodeQL 50737590447 and dependency-review 50737590556 are green. PR 15 is open and mergeable at `336da38`.
  - **`npm run check` on `336da38`, here: exit 0.** Vitest 894 passed, 2 skipped (pgvector). Jest 162 of 162. Scorecard 100 in all nine areas.
  - F1 shown by two scratch tests ("M1", "M1b") using the suite's real `mailauth` `sign` and `seal` helpers.
  - 22 planted bugs, results in §3.
  - 44 guard lines and 10 tool names through `refusal()` and `claudeHook()`.
- **Not checked:**
  - F1 against a real Workspace or M365 tenant; that needs outside accounts.
  - The mutation runner itself and R2-L3 (not run, as told).
  - `npm run e2e`, Node 20 with the hook, and real DNS, Gmail and Expo.
  - Every line of `docs/BIGTECH_MASTER_PROMPT.md` and `BIG_THREE_PARITY.md`.
- **Cleanup:** I removed my scratch copy (`$TMPDIR` scratchpad). I started no database. No Postgres is running.

STATUS: DONE
