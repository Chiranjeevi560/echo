# Review: Wave 5A slices 1 to 3 and the Wave 2C close-out

**Range:** `8f5a0ef..8b02314`: the Wave 2C close-out (`d598f8d`, `ed21819`, `f299824`), Wave 5A slice 1 (`ffe4310`),
slice 2 (`b4a92e7`) and slice 3 (`50e0596`, `f4f5e93`, `8b02314`). The two advisor commits in the range (`861dce4`,
`18094aa`, ADR 0018 and its matrix rows) were read only for continuity. The uncommitted ADR 0019, ADR index, backlog
and work-log changes belong to another session and were not reviewed.
**Reviewer:** fresh chat, read-only except this file. Nothing committed or pushed. Reviewed on 2026-12-05.
**Bar:** Apple, Google and Meta practice and `docs/standards/BIG_THREE_PARITY.md`.

## Summary

The three slices do what they say, and every claimed proof re-ran green. There are **no High findings**. There are
**4 Medium** and **9 Low**. The Mediums are:

- The D03-15 evidence says phone cards are held to 1%. The new screen tests compare every card at 6%.
- The phone collision card scores 5.6% against that 6%.
- The font check named as proof is not tested and can pass when the font is missing.
- A hard kill of the mutation runner leaves a mutated source file in the working tree.

Gate 4 (mutations and invariants) and gate 6 (self-audit) fall below 95 until the first three Mediums are fixed.

## 1. Proofs re-run (real numbers)

| Proof | Claimed | Measured by this review |
|---|---|---|
| `npm run check` (local, macOS, Postgres 17) | passes, every scorecard category 100 | **Passed** (exit 0). Vitest 22 files, **560 passed, 1 skipped** (561). Jest 10 suites, **149 of 149**. Scope-check scorecard: every one of 9 categories 100 (22 measured, 6 not measured). The one skip is `db/test/vector.test.ts`: pgvector is not installed on this machine. CI throws if pgvector is missing, and in CI the test runs (561 passed, 0 skipped). |
| `npm run e2e` (local, Chromium via installed Chrome) | 51 of 51 | **51 of 51 passed** (3.4 min), exit 0. |
| `npm run mutate` (local, unsharded) | 432 of 432 | **The owner stopped the local run after about 148 mutations (50 min). The full count comes from CI run 47532496682: 432 of 432.** The runner prints only survivors and a final total, and none were printed before the stop. N is estimated from the position in the mutation list of the mutant that was live at the stop (`db/migrations/0007_platform.sql`, the `app.event_ids` backfill removed). |
| A SIGINT stop leaves the tree clean (a live check of slice 1) | — | **Clean.** It was stopped with SIGINT only (`kill -INT` to the runner's pid), never `kill -9`, and the runner exited within the wait. Afterwards: `git status` shows no source change (the live mutant in `0007_platform.sql` was restored). The only changes are this report and the other session's `docs/adr/0019-cert-in-security-log.md`, `docs/adr/README.md`, `docs/BACKLOG.md` and `docs/WORK_LOG.md`. There are **0** `er-*`, `echopg-*` or `mutate-e2e-*` folders in the system temp folder. **No Echo Postgres server** is running: the only `postgres` left is another project's (Postgres 18, `~/.local/share/graphinity`), which was running before this review started. No vitest, jest or playwright child is left. |
| `npm run matrix` | 38 | **38** (295 controls: 96 verified, 28 partial, 155 not started, 16 external). It matches the matrix file, and `git status` shows the matrix unmodified, so 38 is computed, not typed. |
| CI run **47532496682** (`f4f5e93`, push) | all 13 jobs green | **Success, 13 of 13 jobs.** check: Vitest 561 of 561, Jest 149 of 149. Mutation shards: 8 × **54/54** = **432 of 432**. browser: 66 tests, **65 passed, 1 skipped** (`screenshots`, skipped on CI by design; it is older than this range). quarantine: 20 runs, **20 passed, 0 known crashes**. scorecard: **100 / 100** (33 measured, 6 not measured). |
| CI run **47535185399** (`8b02314`, push) | — | **Success, 13 of 13 jobs.** The same counts: 561 / 149 / 432 of 432 / 65 + 1 skipped / scorecard 100 / 100. quarantine: 20 runs, **14 passed, 6 known crashes** (rate 0.30, under the recorded 0.35, 0 other errors). |
| CI run 47395455814 (cited by D03-16) | 11 of 11 blocking jobs | Success on `d0dce99`, all 13 jobs. |

Fidelity scores from the `reports-8` artifact of run 47535185399, used in M1 and M2:

| Part (phone, `scope: screens`) | Light | Dark | Web light / dark |
|---|---|---|---|
| Tonight: draft deck | 0.0199 | 0.0200 | 0.0356 / 0.0360 |
| Friends: a friend's card | 0.0147 | 0.0149 | 0.0004 / 0.0004 |
| **Friends: collision** | **0.0563** | **0.0537** | 0.0001 / 0.0001 |
| Compose: preview card | 0.0002 | 0.0002 | 0.0004 / 0.0004 |
| Tonight: Delete and Post | 0.0163 | 0.0260 | 0.0299 / **0.0496** |

## 2. Findings

### High

None.

### Medium

**M1. The D03-15 evidence says cards are held to 1%, but the new screen tests compare every card at 6%.**
`e2e/mobile.spec.ts:303,306,337,338` and `:349`; `e2e/fidelity.ts:15-16`; `docs/DOMAIN_MASTERY_MATRIX.md:123`.

- `fidelity.ts` sets `CARD_TOLERANCE = 0.01` because "the phone's cards ... are held closer". The Wave 2C test applies
  it to the phone draft card.
- The new "phone: every screen and sheet matches the prototype" test compares four card surfaces with
  `TOLERANCE` (0.06): the draft deck, the compose preview, the friend's card and the collision.
- The matrix row for D03-15 says "tolerance 6% (cards 1%)", which a reader takes to cover all of these cards.
- Failure scenario: in CI run 47535185399 the phone friend's card scores 1.47% and the draft deck 2.0%. Both would fail
  the 1% card bar the evidence states, but they pass. A card regression up to 6% (for example rings 30 px off, which is
  the size of the slice-3 mutations) passes on these cards.
- No tolerance was widened, so this is not "loosened to pass". It is a new comparison held to a weaker bar than the
  one the evidence claims.
- Big Three practice: Google's Android screenshot tests (Compose `captureToImage` and Roborazzi golden comparisons) and
  Meta's iOS snapshot tests (`FBSnapshotTestCase`, now owned by Uber) compare a component against its golden at
  near-zero per-pixel tolerance. A looser threshold is set per test, with a stated reason.
- Fix: use `CARD_TOLERANCE` for the card comparisons, or correct the matrix text to what the test enforces. Do not
  remove D03-15's `VERIFIED_100`: it is proven at the "fixed tolerance" its definition requires. Only the evidence text
  overstates it.

**M2. The phone collision card passes with almost none of its margin left (5.63% light, 5.37% dark, limit 6%).**
`apps/mobile/src/ui.tsx` (`Rings` with `collision`, `COLLIDE_AT`) and the collision card in `apps/mobile/src/screens.tsx`.

- The web collision card scores 0.01% against the same prototype part. The phone build is visibly different: about
  90× the web's difference.
- Failure scenario: any later change of under 1 percentage point fails CI on an unrelated commit. Meanwhile the owner
  sees a collision card on the phone that does not match the prototype, which is the outcome D03-15 exists to prevent.
- Big Three practice: Apple's HIG and Material treat a shared component as identical across surfaces. A golden diff of
  5% on a hero card would not be accepted as passing at Google or Meta.
- Fix: find the difference (stroke width or opacity of `Rings` with `collision`, the card's height, or the foot's
  background; the web dropped its `.foot` background in this range and the phone may not have). Bring the score under
  `CARD_TOLERANCE`, as M1 asks.

**M3. The proof "hideText() fails if the font did not load" has no test or mutation, and the check passes when the font
rule is missing.** `e2e/fidelity.ts:18-22`; the D03-15 evidence cites this check.

- `hideText` ends with `document.fonts.check('16px EchoFidelity')`. I tested this in Chrome (scratch probe, not
  committed):
  - with no `@font-face` for `EchoFidelity`, `check()` returns **true**;
  - with broken font data or an unreachable URL, `document.fonts.load()` rejects before `check()` runs.
- So the `if (!ok) throw` branch never fires in the case it exists for. If `NO_TEXT` loses its `@font-face` rule (an
  edit, a CSP that blocks the inline style, or a rename of the family), the pages fall back to system fonts. The
  macOS-versus-Linux drift of run 47475638368 then returns without the clear error the slice promises.
- `db/test/mutate.ts` has no mutation of `hideText`, and no test shows it throwing. Gate 4 needs a mutation with a 100%
  kill rate for every new critical check.
- Failure scenario: remove the `@font-face{...}` part of `NO_TEXT`. Every fidelity test still starts, nothing throws,
  and the fonts differ by machine again.
- Big Three practice: Chromium's web tests fail a run when the bundled test fonts are missing (the content shell
  checks them at start-up) and do not trust a font API that answers true for an unknown family.
- Fix: assert on the face itself, for example
  `[...document.fonts].some((f) => f.family === 'EchoFidelity' && f.status === 'loaded')`, and also check that a
  measured text width differs from the fallback. Add a test that calls `hideText` on a page where the face cannot
  load, and a mutation of the check.

**M4. A hard kill of the mutation runner leaves a mutated source file in the working tree, and nothing repairs it on the
next start.** `db/test/mutate.ts` (`current = { f, src }; writeFileSync(f, src.replace(...))`) and
`db/test/reaper.ts:97-110`.

- The runner mutates the real files in the checkout. `guardRoot` restores the file on exit, an uncaught throw, SIGINT,
  SIGTERM and SIGHUP, and `reaper.test.ts` proves those five paths. That part of the slice-1 item is met.
- SIGKILL, the OOM killer, a kernel panic or a power cut runs no handler. In those cases:
  - the mutated file stays in the working tree;
  - the private root and its Postgres servers stay;
  - children started with `detached: true` keep running in their own process groups.
- Nothing at the next start sweeps stale `er-*` roots or detects a leftover mutant. The slice-3 work log already
  records the owner seeing `database.ts`, `devAuth.ts`, `safeFetch.ts` and `score-rules.ts` as modified during a run.
  After a hard kill those diffs would be real, and a later "commit by name" could ship a mutant.
- The backlog item reads "on every exit path, with a test"; "crash" in the review brief includes this case.
- Big Three practice: Google's mutation testing (Petrović and Ivanković, ICSE 2018) runs mutants in its build
  system's isolated workspaces, never in the developer's checkout. Stryker and PIT do the same with a sandbox folder.
  Bazel sandboxes are swept by the next build.
- Fix: before writing a mutant, write a journal (`<root>/current.json` with the path and the original bytes). At
  start-up, restore any journal whose runner pid is dead and reap any `er-*` root whose owner is gone. Prove it with a
  SIGKILL case in `reaper.test.ts` (the fixture already supports `wait`) and a mutation of the sweep. Alternatively,
  mutate a copy of the tree in the root.

### Low

**L1. PROJECT_REPORT.md contradicts itself on the matrix score.** `PROJECT_REPORT.md:4`.

- The same paragraph says "Matrix score 37 of 295 controls" and later "the matrix reads 38". `npm run matrix` says 38.
- Fix: replace 37 with 38.
- Big Three practice: published status numbers come from one computed source.

**L2. The crosswalk refresh note on the Wave 2C card gives the wrong date.** `docs/scorecards/wave-2c.md`.

- It says "Recomputed from the matrix at commit `d598f8d` on 2026-12-04". `d598f8d` is dated 2026-12-05, and the
  script writes today's date.
- The note was typed or edited rather than produced by `--refresh-crosswalk`, so it cannot be relied on as computed.
- Fix: re-run `node scripts/wave-score.ts --refresh-crosswalk wave-2c`.

**L3. The "runner is wired to the reaper" test checks the source text, not the behaviour.**
`db/test/reaper.test.ts:108-115`.

- It matches exact strings in `mutate.ts`, including a newline and indentation. A harmless reformat fails it. A real
  regression that keeps the strings but moves them (for example `current` set after the mutant is written) passes.
- The behaviour is covered by the fixture cases, so this test adds little.
- Fix: replace it with one run of the real runner on a single mutation, killed with SIGTERM, then check the file and
  the root.
- Test-quality item: it asserts code shape.

**L4. The demo's "only main.ts loads the sample world" guard also checks the exact source line.**
`apps/api/test/demo.test.ts:30-39`.

- The guard against other importers is useful. The exact-regex match on the `main.ts` line is brittle in the same way
  as L3, and the spawn tests at lines 23-29 already prove the refusal.
- Fix: keep the importer scan and drop the exact-line match.

**L5. Demo sign-up runs the whole seed inside `POST /v1/dev/session`, and a failure breaks the demo until restart.**
`db/demo.ts:31,53`; `apps/api/src/modules/identity/auth.ts:160`; `apps/api/src/modules/demo/http.ts:49`.

- `world ??= build(w)` memoises the promise. If it rejects once, every later sign-up fails until the server restarts.
- The user row is created before `welcome` runs, so the failed sign-up also leaves its handle taken.
- Failure scenario: the owner's first sign-up uses the handle `meera`. `build` then fails on `signUp('meera')`
  (handle taken), the owner gets a 500, and the demo is dead for every handle until restart.
- Local only. Big Three practice: Apple's and Google's sample-data and debug modes fail soft and tell the developer
  what happened.
- Fix: reserve the sample handles, clear `world` on rejection, and return the seed error in the `{ error, message }`
  envelope.

**L6. The demo clock is shared by the whole server, and `during()` moves time for every concurrent request.**
`apps/api/src/domain/demo.ts:38-41`; `apps/api/src/main.ts:31` (`now: demo.clock.now`).

- While a seed holds the clock at "yesterday 12:00", any other request is stamped yesterday. That includes the owner's
  web tab, a second phone, or anyone on the LAN that `dev:demo` exposes. It affects sessions, idempotency records and
  captures.
- Local only, and the per-account queue serialises seeds but not other traffic.
- Fix: pass the held time only to the seed's own `inject` calls (per request), not through the global `now`.

**L7. On the phone, "Demo data" is checked on the four tabs but not on sheets.**
`apps/mobile/test/app.test.tsx` ("shows on every tab"); `apps/mobile/src/ui.tsx:78` (`Modal`).

- Compose and thread are full `Modal` sheets with a scrim. They show sample data, and the label is under the scrim.
  The web test checks the bar on the Tonight, Friends, Log and You tabs, not inside a `<dialog>`.
- The owner's rule is "every screen it fills shows a visible Demo data label".
- Fix: render the label in the sheet header when `me.demo` is set, and assert it in both apps.

**L8. Migration 0010 checks the audit chain with an unindexed JSON key, and it was edited after it was written.**
`db/migrations/0010_flags_default_on.sql:12`.

- The `NOT EXISTS` subquery filters `payload->>'flag'` on `app.audit_chain` for each flag. It runs once and there are
  few flags, so the cost is small. But the audit chain is the largest append-only table, and without an expression
  index this is a scan per flag on a populated database. Gate 2 asks for `EXPLAIN` evidence on new queries against
  realistic data.
- Editing an existing migration is justified in the file (no database outside tests) and covered by
  `db/test/upgrade.test.ts`.
- Big Three practice: Google's and Meta's schema-change processes treat a migration as immutable once merged. The
  justification should be recorded in an ADR, not only in a SQL comment.

**L9. Process: the builder used `git stash` on uncommitted work.** `docs/WORK_LOG.md`, slice 3 entry ("Went wrong").

- `CLAUDE.md` and the owner's standing rule forbid this. It was logged honestly and restored cleanly, and the builder
  committed to not repeating it.
- Recorded so the next builder prompt repeats the rule.

### Checked and found sound (no finding)

- **Slice 1, normal exit paths.**
  - `guardRoot` stops the children and restores the file, then reaps and removes the root, on exit, an uncaught throw,
    SIGINT (130), SIGTERM (143) and SIGHUP (129).
  - `reaper.test.ts` proves each path against a real Postgres server and a real child, and the nested-runner reap too.
  - `reap` runs after every child, so a crashed test process cannot leak a server.
  - `stopServer` signals only a pid whose command line names the data folder, and a test proves it.
  - Every mutation of the reaper and of `pg.ts` is killed.
  - Before the local mutation run this machine had 0 `er-*`, `echopg-*` and `mutate-e2e-*` folders. After the owner's
    SIGINT stop it still had 0, with the live mutant restored and no Echo server left (§1). That is a live check of the
    SIGINT path.
- **Slice 2, production refusal.**
  - `demoDecision` throws unless `ECHO_DEMO=1` comes with development sign-in. Development sign-in itself needs
    `NODE_ENV=development` and a localhost origin.
  - `demo.test.ts` spawns the real `main.ts` with production, empty and development `NODE_ENV` (without dev sign-in)
    and sees it refuse every time.
  - Without demo mode there is no `/v1/demo/clock` (404), no `demo` in `/v1/me` and no sample data. The switch needs a
    session (401) and validates its body (400).
  - The sample world is loaded only by a dynamic import after the decision, and the importer scan proves no other
    shipped file loads it.
  - The existing "only real data" bundle test still guards the web and phone bundles against the prototype's sample
    names.
  - Mutations cover the decision, the route guard, the `/v1/me` mark and both labels.
  - Note: there is no API deployment artifact yet, so "db/ is not shipped" cannot be checked against a real build. When
    the API is bundled, add the bundle to the "only real data" scan, because a bundler would inline that dynamic
    import.
- **Slice 3, the font fix.**
  - `f4f5e93` changes only `fidelity.ts`, the two specs (`NO_TEXT` replaced by `hideText`), the font, its licence and
    the log.
  - `TOLERANCE` (0.06), `CARD_TOLERANCE` (0.01) and `pixelDiff` are unchanged.
  - `prototype/echo.html` is unchanged anywhere in the range.
  - A font that fails to load does fail the test, because `load()` rejects. Only the missing-rule case is open (M3).
- **The not-built list.** The D03-15 evidence names the prototype parts that are not built (share-card sheet,
  calendar, Taste Twin, sources, the web capture sheet, the phone's switch by design), and both specs assert that each
  stays absent.
- **D06-04** stays `VERIFIED_100` with its evidence intact, plus a pointer to ADR 0018 and D01-18. It is kept as it was.
- **OpenSSF-style scorecard job.**
  - `scorecard` needs `[check, slow]` and runs `wave-score.ts --gate --ci`.
  - `ciJobs` leaves out only the job named `quarantine`, and only while it is `continue-on-error: true`. Marking any
    other job continue-on-error does not remove it.
  - `ciMetric` requires every other job, by name, to be present and successful on the same commit.
  - Both runs list all 13 jobs green.
- **Envelopes, idempotency, OpenAPI.**
  - Errors in the new code use `HttpError`, which produces `{ error, message }`.
  - `PUT /v1/demo/clock` is idempotent by its method.
  - `docs/openapi.v1.json` is generated from a production-shaped server, without development sign-in or demo, and
    `npm run check` confirms it is current. Development routes are left out consistently, so there is no drift.
- **Markers.** No `TODO`, `FIXME`, `eslint-disable`, `@ts-ignore`, `.only` or new `.skip` in the added code.
- **Gate 1 (continuity).** The range adds no table and no user-owned record. Demo data goes through the real API under
  RLS, consent, Ghost Mode and the circle. `/v1/me`'s `demo` field appears only on a demo server.

## 3. "For the reviewer" items in `docs/BACKLOG.md`

1. **`db/test/vector.test.ts` skip.**
   - The skip happens only when pgvector is missing. Under `CI` a missing pgvector throws instead.
   - Both CI runs report 561 passed and 0 skipped. Locally it skips because this machine lacks pgvector.
   - It hides no failure, and its reason is written. **OK.**
2. **The scorecard leaves out only `quarantine`.** It does so by name and only while that job is non-blocking. Every
   other job is required (see §2). **OK.**
3. **D03-15 and D03-16 citing run 47395455814.**
   - D03-16: the run is green on `d0dce99`, 13 of 13 jobs. **OK.**
   - D03-15: it now cites 47532496682, which is green. The evidence overstates the card tolerance (M1).
4. **Migration 0010 and the flags.**
   - `db/test/upgrade.test.ts` proves that every flag no moderator set is turned on and audited, and that a moderator's
     off stays off after erasure.
   - `FF_PAID_EXTRAS` does not exist yet. Its exception is for Wave 5B, as ADR 0017 says. **OK for now.** Recheck in 5B.

## 4. Test quality (new owner item)

| New test | Would it fail if the behaviour broke? | Note |
|---|---|---|
| `db/test/reaper.test.ts`, reap and five exit-path cases, nested reap | Yes. Real processes and real Postgres, and every reaper mutation is killed | Good |
| `reaper.test.ts`, "wired to the reaper" | Only on a text change | L3: asserts code shape |
| `apps/api/test/demo.test.ts`, decision table and refusal of the real `main.ts` | Yes | Good |
| `demo.test.ts`, importer scan and exact `main.ts` line | Partly | L4 |
| `demo.test.ts`, demo server against a real database | Yes: friends, collision and thread, Ghost Mode, drafts, switch, 401 and 400, a second account | Good |
| `apps/mobile/test/app.test.tsx`, demo label | Yes for the tabs. It mocks `api`, which is the transport and not what is under test | Sheets not covered (L7) |
| `e2e/web.spec.ts`, local demo mode (label, switch, axe) | Yes | Overrides the rate limits; the default limits are covered by `demo.test.ts` |
| `e2e/*.spec.ts`, every screen and sheet (light and dark) | Yes within 6% | Cards at 6% (M1); the font check is not proven (M3) |
| `scripts/test/quarantine.test.ts`, `score-rules.test.ts`, `shared.test.ts` additions | Yes, and mutations are paired | Good |
| d598f8d WebKit consent test | Yes. It waits for the animations to finish instead of widening a bound | Not a loosening |

- No snapshot-only test.
- No test mocks the thing it tests.
- No new skip or retry. The only CI skip, `screenshots`, is older than this range.
- The quarantine gained stricter matching (`knownStack`, `knownCrashRate`), not looser.
- No test was loosened to pass.

## 5. Gate scores

| Gate | Score | Why |
|---|---|---|
| 1. Continuity, zero broken wiring | **96** | No new tables. Demo data obeys RLS, consent and Ghost Mode through the real API. Nothing that was `VERIFIED_100` regressed. L6 and L7 are local-only gaps. |
| 2. Performance and scale | **95** | No new hot query in the product. The reaper and seed are dev-time code. L8 is a one-time unindexed check. Bundle budgets held (app.js 12.2 KB gzip). |
| 3. Adversarial security and concurrency | **95** | Production refusal is proven by spawning the real server. The switch is authenticated and validated. The reaper refuses to signal unrelated pids. L5 and L6 are local-only robustness gaps. |
| 4. Fail-closed mutations and invariants | **91** (below 95) | 432 of 432 caught in CI. But the new font-load check has no mutation and no test, and it is vacuous in its own case (M3). The runner's hard-kill path is not handled (M4). |
| 5. Clean code and architecture | **95** | No markers, envelopes in place, OpenAPI current. Brittle source-text tests (L3, L4). Stale report numbers (L1, L2). |
| 6. Hostile self-audit and clean diff | **92** (below 95) | CI is green on every job and the counts match the log. But the D03-15 evidence overstates the card tolerance (M1), and the phone collision passing at 94% of its budget (M2) should have been caught by the self-audit before `VERIFIED_100`. |

**Below 95: gate 4 and gate 6.** Fixing M1 to M3 (and M4 for gate 4) brings both to 95 or above.

## 6. Rejected or limited findings

- I do **not** recommend demoting D03-15 or D06-04. D03-15 meets its definition ("a fixed tolerance") on two green CI
  runs. D06-04 must stay until D01-18 replaces it in the same commit (ADR 0018).
- I do **not** recommend removing the `quarantine` job's exclusion from the scorecard (ADR 0016), or local demo mode
  itself (owner decision recorded in the backlog and ADR 0018).

## 7. Files changed by this review

- `docs/reviews/wave-5a-slices-1-3.md` (this report). No other file was edited. Scratch probes stayed in the session's
  scratch folder.

STATUS: REVIEW DONE — docs/reviews/wave-5a-slices-1-3.md
