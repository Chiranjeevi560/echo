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
- ~~CodeQL runs twice for a pull request branch pushed in this repository (push and pull request events), as GitHub's
  own starter workflow does.~~ Superseded by the amendment below.

## Amendment, 2026-12-12: presubmit on the pull request, postsubmit on the default branch

CI run 48975754238 (the branch push of `d9c40a7`, PR 7's head) lost its `codeql-gate` job: the step was still running
when GitHub stopped the job at its 25-minute limit, although both CodeQL analyses of that commit were stored by
12:48, four minutes in. The pull request's own run passed the same gate in 2.5 minutes. Three causes, each fixed:

1. **A request with no deadline.** The gate's 20-minute deadline was checked only between requests, and `fetch` had
   no timeout, so one request that never answered held the step until the job was killed. Every request now carries
   a deadline (30 s, never past the gate's own); while the gate waits, a request that times out or meets a 5xx is one
   more poll, never a pass; a refusal (401, 403, 404) fails at once; alerts that cannot be read fail the gate. This is
   the deadline on every remote call that Google's SRE book asks for. `scripts/test/security-gates.test.ts` runs the
   gate against a stand-in GitHub API on the machine (one that never answers, hangs once, answers 500, refuses with
   403), with five planted bugs.
2. **Two sets of required checks on one commit.** `ci` and CodeQL ran on every push to every branch, so a pull
   request's head carried a push-run `scorecard` beside the pull-request-run one, and a failed or hung push copy
   could block a required check. Both workflows now run on push only for the default branch the ruleset protects (a
   test keeps the two in step); every pull request, Dependabot's included, runs both on its own pull request event.
   That is Google's presubmit (on the change) and postsubmit (on the trunk), and it halves the runner load a pull
   request makes.
3. **Mutation shards near the job limit.** In run 48965879104 the slowest of ten shards took 49.5 of its 50 minutes.
   Mutation testing runs in 14 shards, and a test holds each shard to at most 52 planted bugs.

