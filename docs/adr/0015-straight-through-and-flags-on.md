# ADR 0015: All waves straight through; feature flags default on, consent unchanged

Status: Accepted, 2026-12-04, product owner decisions (recorded 2026-12-05, after Wave 2C's CI run 47395455814 was
green, as the owner asked). Supersedes the "launch-first" order in the brief's Part 1.2 and Part 10, and "flags
default off" in ADR 0008, `apps/api/src/domain/flags.ts`, migration 0007 and matrix control D01-11. ADR 0003's
purposes, consent defaults and limits are unchanged.

## 1. Build order

Every wave is built straight through: 2C, 5A, 6, 3, 4, 5B. Launch is not a gate between waves. It happens when the
owner's accounts, domain, counsel and beta testers are ready, whichever wave is being built then. *(Amended by ADR
0026 decision 8, 2026-12-06: launch comes after every wave, 5B included, and every gap is closed first.)* The crosswalk's
Wave column is unchanged (it names waves, not their order); the brief's Part 1.2, Part 10 and Part 13 say the new
order.

## 2. Feature flags default to on

Every flag in `FLAGS` (the `FF_ADS_*` flags, `FF_TASTE_TWIN`, `FF_CULTURE_RADAR`) and every flag added later is on
unless a moderator turns it off. A flag is a kill switch: turning it off is audited in the `FLAGS` audit stream as
before, and an off row in `app.feature_flags` wins. A flag with no row reads as on.

A flag never stands in for consent. A feature behind an on flag still runs only for people who chose its purpose:

- Personalization, Ads and Partner start off for every person, and refusing is as easy as accepting (ADR 0003).
- `Sec-GPC: 1` keeps Partner off. iOS cross-app tracking still needs the App Tracking Transparency prompt.
- Extension, sensitive and health data never reach ads.
- A feature that is not built (Taste Twin, Culture Radar, ads serving) stays hidden in the apps whatever its flag
  says; the flag only allows a built feature to run.

Built in migration 0010 (the column defaults to on; flags no moderator has set are turned on, a moderator's off stays
off) and `flagState` (a flag with no row reads as on).

The test "flags on never bypass consent" (`apps/api/test/api.test.ts`) traces what people who have not agreed to a
purpose can do, once with every flag off and once with every flag on, and requires the two traces to be identical and
consent to hold in both: no capture or event before a choice, none in Ghost Mode, nothing sensitive without its own
consent, no ads eligibility without ads consent or from the extension, no partner sharing under `Sec-GPC: 1`.
Mutations in `db/test/mutate.ts` make each of six consent checks (Ghost Mode, taste consent, sensitive consent on
capture and on events, ads eligibility, GPC) give way when any flag is on; the test catches every one.

## 3. Budgets that stay

The stylesheet keeps its 8 KB gzip budget and the browser extension's content script its 5 KB budget (ADR 0014 left
them in place; the owner confirmed both on 2026-12-04). Only the web app's JavaScript has no size cap.
