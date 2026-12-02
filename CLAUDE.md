# Echo

## Always log the work

At the end of every task, add an entry to `docs/WORK_LOG.md`, newest last: what was asked, what was done,
what was checked and how, what went wrong, and what is still open. Keep reports and logs inside this folder.
Update `PROJECT_REPORT.md` when scores or verified results change.

## Ground rules

- The product owner's long-range plan is `docs/ECHO_MASTER_BLUEPRINT.txt`; check it before planning a phase.
- **Mandatory reading before any sprint: `docs/DOMAIN_MASTERY_MATRIX.md`.** It lists every control with its honest
  status. Move a control to `VERIFIED_100` only in the commit that adds its proof, after CI passes on it.
  Never type scores: run `npm run matrix -- --write`. The schedule is `docs/ECHO_18_DOMAIN_ROADMAP.md`.
- To undo a deliberate breakage, restore from a saved copy. Never `git checkout` a file with uncommitted work.

- Decisions live in `docs/adr/`. ADR 0003 holds the telemetry and ads limits; do not remove one without the product owner.
- Postgres 17 is required for tests (`PG_BIN` if not Homebrew). Run `npm run check`, `npm run e2e`, `npm run mutate`.
- Never claim a check passed without running it; record failures in the log too.
