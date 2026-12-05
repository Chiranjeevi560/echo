# Echo

## Always log the work

At the end of every task, add an entry to `docs/WORK_LOG.md`, newest last: what was asked, what was done,
what was checked and how, what went wrong, and what is still open. Keep reports and logs inside this folder.
Update `PROJECT_REPORT.md` when scores or verified results change.

## Ground rules

- **The Big Three bar (product owner, 2026-12-05).** Echo's default bar is Apple, Google and Meta practice: every line of code, animation, haptic, algorithm, query and test is judged against what those three publish and against `docs/standards/BIG_THREE_PARITY.md`; anything below it is a finding to fix, never an accepted trade-off.
- The product owner's long-range plan is `docs/ECHO_MASTER_BLUEPRINT.txt`; check it before planning a phase.
- **Mandatory reading before any sprint: `docs/BIGTECH_MASTER_PROMPT.md` (the whole product life, idea to user),
  then `docs/DOMAIN_MASTERY_MATRIX.md`, and `docs/WORKFLOW.md` (who does what, one frozen prompt per wave, STATUS
  lines, new ideas to `docs/BACKLOG.md`).** It lists every control with its honest
  status. Move a control to `VERIFIED_100` only in the commit that adds its proof, after CI passes on it.
  Never type scores: run `npm run matrix -- --write`. The schedule is `docs/ECHO_18_DOMAIN_ROADMAP.md`.
- To undo a deliberate breakage, restore from a saved copy. Never `git checkout` a file with uncommitted work.

- Decisions live in `docs/adr/`. ADR 0003 holds the telemetry and ads limits; do not remove one without the product owner.
- Postgres 17 is required for tests (`PG_BIN` if not Homebrew). Run `npm run check`, `npm run e2e`, `npm run mutate`.
- Never claim a check passed without running it; record failures in the log too.

## Autonomy rule (product owner, 2026-12-02)

Do not pause for domains, payment, store accounts, live OAuth keys, a security contact or other external services.
Build behind ports and adapters with typed environment variables documented in `.env.example`, local fakes that
pass the same contract tests, and full automated tests, so real values drop in later with no code change. Stop and
ask only for a genuine product or irreversible architectural decision not already answered in the blueprint, the
matrix or `docs/adr/`. Pushes to `Chiranjeevi560/echo` after each wave's gates pass are authorized.

## 95+ Phase Exit Gate (every wave and sprint)

Do not start wave N+1 until wave N passes all six gates at 95/100 or better.

1. **Continuity, zero broken wiring.** Every new table or user-owned record is wired into and tested against:
   `FORCE ROW LEVEL SECURITY` with `NOBYPASSRLS` roles, `app.export_me()`, `app.delete_me()`, retention cleanup,
   `app.clock()` request time, Ghost Mode, `Sec-GPC: 1`, blocks and mutes, rate limiting, and PII-redacted logs.
   No regression in any control already `VERIFIED_100`.
2. **Performance and scale, no toy data.** Benchmark each new hot query or algorithm at realistic scale (10,000+
   rows, or 100,000 graph nodes where it applies). `EXPLAIN (ANALYZE, BUFFERS)` shows no unexpected sequential scan
   and no N+1 queries. Latency, memory and bundle budgets are enforced.
3. **Adversarial security and concurrency.** Negative exploit tests for every new route and table: cross-user IDOR,
   privilege escalation, forced deterministic races (each seen to fail 5 of 5 times without its lock), replay,
   boundary inputs, SSRF, XSS and SQL injection.
4. **Fail-closed mutations and invariants.** Every new critical rule, lock, boundary check and math invariant has
   deliberate mutations in `db/test/mutate.ts` with a 100% kill rate on a passing baseline, plus `fast-check`
   properties where they apply.
5. **Clean code and architecture.** No `TODO`, `FIXME` or mocked production logic; no inward-dependency or firewall
   lint violations; `{ error, message }` envelopes; idempotency keys on mutations; OpenAPI spec and ADRs updated.
6. **Hostile self-audit and clean diff.** Before pushing, review the full `git diff` from four angles (security,
   concurrency and database, performance, cross-phase continuity) and fix every Medium or worse finding. Push,
   confirm GitHub Actions is fully green, and end the wave with a summary listing the exact changed files for an
   independent second-model audit.
