# ADR 0032: CodeQL on every pull request, and dependency review (amends ADR 0016)

Status: Accepted, 2026-12-08. Records the product owner's decision of 2026-12-07 (Option A, "the tougher one",
`docs/BACKLOG.md`, "Next slice, first step"). Amends ADR 0016: the fail-closed rule of that ADR, no skip, retry or
exception that hides a failure, applies to the static-analysis gate as it does to browser tests, for every author.

## Context

GitHub's CodeQL default setup analysed pushes but not Dependabot's pull requests. `codeql-gate` (ci.yml) waits for
both CodeQL categories on the exact commit, so on every Dependabot pull request it waited 20 minutes and failed (CI run
47637680269 on pull request 1, the red run on record). Exempting Dependabot from the gate would let an update land
unanalysed; that is the kind of exception ADR 0016 forbids.

## Decision

1. **Advanced setup.** `.github/workflows/codeql.yml` analyses every push, every pull request (Dependabot's included)
   and a weekly schedule, for `actions` and `javascript-typescript`, with categories `/language:<language>`. The
   analysis job asks for `security-events: write` explicitly, which a Dependabot-triggered run needs. The actions are
   pinned by commit (`github/codeql-action` v4.39.5). Default setup is turned off, since GitHub refuses advanced
   uploads while it is on.
2. **`codeql-gate` unchanged.** Same script, same categories, same fail-closed rules: no `if:`, no actor exception,
   no `continue-on-error` (`scripts/test/supply-chain.test.ts` fails on any of them).
3. **Dependency review.** `.github/workflows/dependency-review.yml` fails a pull request that adds a dependency with a
   known vulnerability of any severity or a licence outside `docs/supply-chain/policy.json` (the test compares the two
   lists). It is a required check of the ruleset of ADR 0031.
4. **Proof on one Dependabot pull request.** Its red `codeql-gate` run before this change and its green run after a
   rebase onto it are recorded in `docs/WORK_LOG.md` and against D11-21. Dependabot pull requests 1 to 5 are rebased
   and their runs recorded.

## Consequences

- Dependabot updates are analysed like everyone's. A Dependabot pull request still fails for any other reason it
  fails today (a failing check, a planted bug that survives); a person reads it and merges or closes it (D11-21).
- CodeQL runs twice for a pull request branch pushed in this repository (push and pull request events), as GitHub's
  own starter workflow does.
