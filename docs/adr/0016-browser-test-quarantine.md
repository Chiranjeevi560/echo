# ADR 0016: Quarantining a browser test that fails for a reason outside the codebase

Status: Accepted, 2026-12-04, product owner decision. Recorded during Wave 2C, after CI run 47236835213.

## Context

Firefox 159's page process crashes (signal 11) at random while axe-core inspects the You page. The crash needs axe:
the same page read in full through `getComputedStyle` never crashes. It is not one axe rule, not one new style, not the
saved theme and not memory; Chromium and WebKit never crash (docs/WORK_LOG.md#firefox-axe-crash has every table and
the smallest reproduction). There is no newer Playwright Firefox to move to. A red test that no change of ours can turn
green blocks every wave, and the shortcuts that would turn it green (skipping it, retrying it until it passes, or
weakening what it asserts) hide real failures. The large browser projects solve this with quarantine: Chromium's
TestExpectations marks a test as expected to fail in one configuration, and Google's flaky-test practice moves such a
test out of the blocking path while it keeps running and keeps an owner and a bug.

## Decision

1. **What may be quarantined:** only the part of a test that fails for a cause outside this codebase, in the engines
   where it fails, with a bug entry that proves it. Everything else in that test stays blocking. For the Firefox axe
   crash: the appearance test keeps every theme assertion and stays blocking in Firefox, Chromium and WebKit; the You
   page's axe scans move to their own test, tagged `@all @quarantine-firefox-axe`, which stays blocking in Chromium and
   WebKit, in light and dark.
2. **How:** a tag `@quarantine-<engine>-<name>` takes the test out of that engine's blocking Playwright project only
   (`playwright.config.ts`). Never `test.skip`, `test.fixme`, `test.fail`, retries or a loosened assertion.
3. **Registry:** each tag has an entry in `e2e/quarantine.json` naming the engine, spec, test, bug link
   (`docs/<file>.md#<anchor>`, which must resolve), the known error text, the browser version it was seen on, a start
   date and an expiry date at most 90 days later. `npm run check` (`scripts/quarantine.ts --check`) fails on an
   invalid entry, on a tag used without an entry, and from the expiry day on. Renewing a quarantine takes a new owner
   decision recorded in an ADR.
4. **Still runs:** CI's `quarantine` job (`continue-on-error: true`) runs every quarantined test 20 times on every
   push. `scripts/quarantine.ts --ci` records the runs, passes and known crashes in the job summary and
   `reports/quarantine.json`, fails the job loudly on any other error (an axe violation, a timeout, a skip) or when the
   test did not run, and prints "remove quarantine" when a newer browser than the recorded one passes 20 of 20.
5. **Scorecard:** the wave scorecard's CI metric leaves out the `quarantine` job, and only while it is marked
   `continue-on-error: true` (`scripts/score-rules.ts`, `ciJobs`). Every other job must still be green, even one
   someone marks `continue-on-error`. The quarantine job's reports never reach
   the scorecard (its artifact is not `reports-*`).

## Consequences

- Firefox loses its axe scan of the You page until the cause is fixed; Chromium and WebKit still scan it on every push,
  and Firefox still checks the page's theme behaviour.
- A quarantine cannot be forgotten: it expires within 90 days, and a fixed browser announces itself.
- Mutations in `db/test/mutate.ts` break the expiry rule, the 90-day limit, the bug link, the unregistered-tag check,
  the crash count, the "remove quarantine" rule, the project wiring and the scorecard exclusion; each is caught.
- Current entry: `@quarantine-firefox-axe`, Firefox 159.0, 2026-12-04 to 2027-03-04.
