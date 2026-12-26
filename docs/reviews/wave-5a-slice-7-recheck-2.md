# Second recheck: the fixes of the slice 7 recheck

- **Reviewer:** the Claude session that wrote `wave-5a-slice-7-recheck.md`. I built none of these fixes. Date: 2026-12-21.
- **Range:** `3068c75..31c4c01`, 15 commits, 26 files, 981 lines added and 183 removed. `31c4c01` (the guard's hook) is
  committed on this Mac but **not pushed**. The pushed head of [PR 15](https://github.com/Chiranjeevi560/echo/pull/15) is `607cd96`.
- **Verdict:** **YES, once `31c4c01` is pushed and its CI run is green.** Every finding of the recheck is fixed, and no new finding is Medium or worse. CI run 50729255283 on `607cd96` is green, with 1,073 of 1,073 planted bugs caught, each catch confirmed. `31c4c01` changes only the guard, its test and its ADR; `npm run check` passes on it here, but CI has not run it.

## 1. The six gates (bar: 95 on every gate)

| Gate | Score | Reason |
|---|---|---|
| 1 Continuity | **96** | No new table or route. D08-07 is verified on the right run, and D11-07 rightly waits. |
| 2 Performance and scale | **95** | Confirming each catch costs time: the slowest of 24 shards took 35 minutes, against 10.8 of 20 shards before. It is inside the budget, but the headroom is small. |
| 3 Adversarial security and concurrency | **95** | Every attack of my last report now fails. Two narrow guard gaps remain (R2-L1, R2-L2). GitHub's rules, with no bypass, are the wall behind it. |
| 4 Mutations and invariants | **96** | 1,073 of 1,073, each confirmed, in CI. My unlucky test no longer scores. Nine bugs of mine in the mail and paging code are all caught. Two of eight in the judge survive, and both change nothing. |
| 5 Clean code and architecture | **95** | Clear new modules (`judge.ts`, the three hook adapters), no TODO, and an honest ADR. ADR 0031 overstates one GraphQL refusal (R2-L1). |
| 6 Hostile self-audit | **95** | The builder found three faults of its own and logged a failed run honestly. It missed R2-L1 to R2-L3, all Low. |

**Every gate is at 95 or better.**

## 2. Each finding of the recheck

| Finding | Status | How I know |
|---|---|---|
| R-M1 a chance failure counted as a catch | **Fixed** | My attack again, on the real runner at `31c4c01`: an unrelated test that fails from its fourth run on, and a comment-only edit. Before: "1/1 caught". Now: "not confirmed: zz-unlucky.test.ts > an unlucky test failed, then failed on the planted code and failed on the clean code", "0/1 mutations caught". |
| R-M2 age limit and seal time unguarded | **Fixed** | Planted one by one: age 3 days to 365, and seal time read from the first seal. Both now fail `inbound-mail.test.ts`. So do two new bugs of mine: age 3 to 4 days, and one hour ahead to 90 minutes. Tests now write limits as plain numbers, and a chain with two seals is tested. |
| R-L1 shell forms past the guard | **Fixed, with two gaps left** | All 20 forms of my last report are refused but one. So are 22 new forms of mine (`nice`, `time`, `command`, `exec`, `case`, a function, `sudo -E`, `git -c alias.s=stash s`, `cp`/`mv`/`sed -i`/`tee`/`ln` onto its own files). Left: R2-L1 and R2-N1. |
| R-L2 guard fails open, sees only Bash | **Fixed** | Through the real hook command: guard file with a syntax error gives exit 2; guard file missing gives exit 2; sound guard and `git status` give exit 0. GitKraken `git_stash`, `git_push` and `git_compose_apply` give exit 2, `git_status` 0. The terminal tool and `Monitor` are judged. Not proven: Node 20 (not installed here). |
| R-L3 five values no test held | **Fixed** | Each of the five, planted alone, fails a named test (table above). |
| R-L4 a failed set-up counted as a catch | **Fixed** | `judge.test.ts` runs the real Vitest, Jest and Playwright on a small project with a broken `beforeAll` and `beforeEach`: "no test failed, though the run did". I did not re-run my own probes of last time. |
| R-L5 helper outlives a parent that died first | **Fixed** | My probe again: parent gone before the helper loads, helper gone within 5 s (was: still running). |
| Nit 1 matrix lines | **Fixed** | D08-07 cites run 50607318042 on `3068c75` and this recheck. D01-10 cites the same run. D11-07 stays PARTIAL, which is right until a confirmed full run passes. |
| Nit 2 `guards.test.ts` deletes a parent folder | **Fixed** | It now deletes only the folder it made, and only if it made one (`guards.test.ts:228`). |
| Nit 3 test that matches source text | **Fixed** | The test no longer reads `guards.ts` as text. |
| Nit 4 two sweepers at once | **Fixed** | Claims are numbered and made with `wx`, and a root is renamed before it is deleted. Code read; tests pass. Not attacked. |

## 3. New findings

### Low

**R2-L1. The guard still lets through one GraphQL write it cannot read.** `gh api graphql -f query=" $Q"` (a space before the variable) is allowed;
`query="$Q"` is refused. ADR 0031 line 134 says a GraphQL call "whose query it cannot read" is refused. *Fix:* refuse any query value that holds
`$` or a backquote anywhere, not only at its start. Source: as R-L1.

**R2-L2. The Write and Edit tools can rewrite the guard and its settings.** `claudeHook` lets every tool but the command tools and git tools
through (`guards.ts`, `RUNS_COMMANDS`), so an Edit of `scripts/guards/guards.ts` or `.claude/settings.json` is never asked about. The shell
forms of the same write (`cp`, `sed -i`, `tee`, `ln`) are refused. ADR 0031's list of limits does not name this. *Fix:* match `Write|Edit|NotebookEdit`
too and refuse a `file_path` that is one of the guard's own files, or list it as a limit. Source: fail closed, OWASP ASVS 5.0 (S1).

**R2-L3. A run stopped early can leave a test database running, even with no planted bug in the clean-up code.** My runner attack (a comment-only edit)
left a Postgres under `/tmp/ert-…`, started 14 seconds before the runner ended. `reaper.test.ts` makes its databases in `/tmp` (`privateTemp`),
outside the runner's own root, so a `--bail` stop during that file leaves one behind. `docs/BACKLOG.md` lists the folder issue, but only "when a
planted bug breaks the clean-up code". On CI the machine is thrown away; on the Mac each one stays. I stopped mine by its process id. *Fix:* as the
backlog says, put those folders under the runner's root. Source: *Software Engineering at Google*, hermetic tests (G3).

### Nits

1. `git update-ref -d refs/heads/main` is allowed. It deletes a local branch without a trace in `git branch`. The guard refuses `git/refs` writes
   through the GitHub API, but not the local command.
2. `sweepStale` renames a root to `gone-…` before deleting it. If that delete stops half way, `gone-…` is never swept again, because the sweep
   looks only at `er-…`.
3. 32 `echo-judge-…` folders sit in the temp folder, made between 09:38 and 09:42 today, before this review began. They are not mine, so I left them.
   Each holds a judge-test project. Something killed `judge.test.ts` before its `finally` ran.
4. Of eight bugs I planted in the judge, two survived: the run-alone pattern losing its `$`, and the answer matched by name without the file. Both
   change nothing a person would see, because the answer is still matched by file and full name. No fix needed.

## 4. The planted-bug runner

**It can be trusted now.** CI run 50729255283 on `607cd96`: 24 shards add up to **1,073 of 1,073 caught, each confirmed** (7 shards of 44, 17 of 45). There were 0 survivors, and 91 harmless edits survived, as they must. Each catch was run again: it failed with the bug and passed without it.

- **932 to 1,009 to 1,073.** 64 entries were added: the limits of R-M2 and R-L3, the confirmation rules, the hook adapters, the guard's new forms, the parent check and the sweep claims. One older entry was moved to the new line of the same rule (`RECORDS.has(e) ||`). The guard's `timeout: CALL_TIMEOUT_MS` became `timeout: limitMs` because the code was renamed. I found none weakened or removed.
- **The false credit of last time** (the `security-gates.ts` bug given to `reaper.test.ts`) cannot pass now: the clean-code run of the named test would pass, and the planted-code run would not fail.

## 5. What I ran

- Fresh clone of `31c4c01`, `npm ci`: **`npm run check` exit 0** (the first time I ran it whole). Vitest 894 passed, 2 skipped (pgvector, CI runs them).
  Jest 162 of 162. Scorecard of the check: 100 in all nine areas, 22 measured, 6 not.
- `MUTATE_DRY=1 npm run mutate`: 1,073 defined, 0 stale (1,009 + 64).
- The real runner with my unlucky test (R-M1), my orphan probe (R-L5), 48 guard commands plus 10 tool names, the real hook command three ways (R-L2), nine
  bugs of mine in the mail and paging code, eight in the judge.
- CI run 50729255283 on `607cd96` (pull request): **success, 33 of 33 jobs**. Phone tests 162; browser tests 68 passed (4.1 min); Firefox quarantine 19 passed; CodeQL and dependency review green (50729255272, 50729255277). CI has **not** run `31c4c01`.

**Unproven:** the browser tests as a whole (`npm run e2e`); Node 20 with the hook; real Google, Apple, Gmail and Expo; whether the 24 shards stay
inside their time budget with confirmation on every catch, except as CI shows.

**My own leftovers.** My runner attack left one Postgres server and its folder; I stopped it by id and removed the folder. My scratch copies are deleted.
