# ADR 0014: A speed budget, not a size budget, for the web app

Status: Accepted, 2026-12-04, product owner decision. Supersedes decision 4 ("Web budget") of ADR 0006, the 15 KB lines
of `docs/BIGTECH_MASTER_PROMPT.md`, and the "15 KB" wording of crosswalk row P3.1. Recorded during Wave 2C.

## Decision

The web app's JavaScript has no fixed gzip size limit. The hard limit is speed, measured the way a person on a cheap
phone feels it: the Core Web Vitals test in `e2e/web.spec.ts` loads the app and moves through its tabs on a throttled
profile (Fast 3G, CPU 4x slower, Chromium in CI) and fails unless

- LCP is under 1.8 s,
- INP is under 100 ms,
- CLS is under 0.05.

The build still measures the gzip size of `app.js` and `guard.js` and writes it to `reports/bundle.json`; the wave
scorecard shows it as information only. Effort is not spent shrinking code to fit a number.

## What stays

- The stylesheet keeps its 8 KB budget and the browser extension's content script its 5 KB budget: neither is the web
  app's JavaScript, and the extension runs inside other people's pages.
- The privacy guard stays a separate file loaded with the Log tab (ADR 0013 §8): that is about loading only what the
  first screen needs, which the speed gates reward, not about a size limit.

## Consequences

Matrix control D03-01 is renamed "Speed budget" and is proven by the throttled Core Web Vitals gates. A slower first
load is caught by LCP whatever its cause (code size, blocking work, network), which a size limit alone could not do.
