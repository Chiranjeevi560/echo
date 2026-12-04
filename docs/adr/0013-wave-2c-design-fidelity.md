# ADR 0013: Wave 2C, design fidelity

Status: Accepted, 2026-12-04. Owner brief for Wave 2C; crosswalk rows S3.1 to S3.4, P2.3b, P2.3c, P2.4 and P2.6b.

## 1. The prototype is the reference, and a test says how close each app is

`prototype/echo.html` is the visual foundation (owner decision). A Playwright test renders the prototype and the web
app at the prototype's phone size (390 by 820), in light and dark, with web fonts blocked and all text made invisible,
and compares the draft card, the tab bar and the header pixel by pixel in a blank page on a canvas. A pixel counts as
different when any channel differs by more than 40; at most 6% may differ (1% for the phone's draft card, which uses the prototype's own colors), and a size difference over 2 px fails
outright. The measure is checked against a negative control in the same test: the tab bar against the prototype in
the other scheme must differ by more than 30% (it differs by about 99.7%). Measured on the first run: card 3.9%, tab
bar 0.1%, header 0% in both schemes. The card's remaining difference is color: the app keeps the shared OKLCH tokens
(D03-05) rather than the prototype's hex values.

Two things are removed from the prototype before comparing, and only these: its Google Fonts request (the apps never
call Google; system fonts stand in, and the font stacks name the prototype's faces first in case they are installed)
and the browser's 8 px body margin, which contradicts the prototype's own "full-bleed on mobile".

To match, the web app gained the prototype's tab icons, its 400 px deck and 360 px card, its 16 px header inset, and
its sheet and feed card heights.

The phone app is compared the same way through its web build: the draft card and the floating tab bar, in light and
dark. The first run failed on size (the deck was 350 high, not 400, and the tab bar lacked the prototype's bottom
padding), then on the rings: the prototype draws SVG strokes centred on the radius, while a border is drawn inside its
box, so every phone ring sat half a stroke inward. The ring box now grows by half the stroke, and the centre is the
prototype's: its art is a 350 by 380 box, right-aligned and centred vertically, which puts the centre at (300, 148) on
the draft card. Measured after the fix: card 0.02%, tab bar 3.9% in both schemes. The first mutation run showed the 6% and 4 px
allowances too loose (the old ring centre scored 5.5%; a header 4 px short passed), so the size allowance is now 2 px
and the phone card is held to 1%.

## 2. Only real data; Taste Twin stays hidden

The apps show only what the API returns. A test scans the built web app and the phone sources for the prototype's
made-up people, titles and numbers, and for Taste Twin, which is not built. One code comment that quoted a sample
title was reworded.

## 3. Light, dark and System

Both apps offer System, Light and Dark under You, Appearance. The choice is kept on the device only (web
localStorage, phone keychain store), is never sent, and survives sign-out, so it is not personal data and needs no
export, erasure or retention entry. The web stylesheet keeps one dark token block, applied by the system setting
unless Light is chosen, or by the Dark choice. The phone also sets the native appearance, so system alerts and the
keyboard follow.

## 4. Motion

- Sheets rise on a spring: period 0.36 s and damping 0.78, the deck's own spring. On the web it is sampled into a
  CSS `linear()` curve (2% overshoot, settled in 0.5 s); on the phone it is `Animated.spring` with the same constants.
- The ring pulse. The prototype has none; the blueprint asks for "a soft success notification pulse on 1-tap
  publish or Collision Stack join". The rings of the card a person just posted, or of the collision it joined,
  breathe out once on the next Friends page.
- With Reduce Motion on, sheets fade and nothing pulses. On the phone the setting is read once at start and kept
  current by the system event, so a view that appears later never animates before it knows.
- A platform may lack one of these readers: react-native-web has no Reduce Transparency, and the phone's web build
  crashed on load until a missing or throwing reader was counted as off. A Jest test removes the readers and checks
  the app still starts.

## 5. Glass only on the floating controls

The tab bar now floats over the page and the Ghost Mode button sits in the header; these two, and nothing else, use
glass. The web uses `backdrop-filter`, solid with `prefers-reduced-transparency` or `prefers-contrast: more`, or when
the browser cannot blur. The phone uses `expo-glass-effect` (iOS 26 Liquid Glass), solid with Reduce Transparency or
Increase Contrast, before iOS 26, and on Android and the web. A browser test checks that no other element blurs.

## 6. No dead ends

- Every sheet has a Close at the top right (last in focus order, so focus starts on the content). Close, Escape, the
  system back gesture and, where safe, a tap on the dimmed area do the same thing.
- Sheets that must be answered say what closing means: consent is Essential only (the sheet says so); updated terms
  sign the person out, with a message; recovery codes are done. A tap on the dimmed area does nothing for these.
- Android Predictive Back is on; the native check fails if the manifest loses it.
- Every screen has a designed first-load state, an offline page and an error page with Try again, instead of a toast
  over an empty or endless "Loading…" screen.

## 7. Handles are never rewritten

People typing a capital no longer see it lowered behind their back. The hint reads "3 to 20 characters: lowercase
letters, numbers and underscores", and a capital shows "Use lowercase letters: chiru_18", with the handle to use.
The rule is shared by both apps and the recovery sheet, and is property-tested against the database pattern.

## 8. The privacy guard loads with the Log tab

The privacy guard (3.7 KB gzip) is now its own file, `/guard.js`, fetched when the Log tab opens and cached by the
service worker with the shell, so it works offline. The first screen loads only what it needs. This was first done
to stay under the 15 KB cap; the owner then replaced the cap with a speed budget (ADR 0014), and the split stays
because the speed gates reward it. Both files' gzip sizes are reported, not capped.

## 9. Mutations that only a browser can catch

The mutation runner gained a fourth, optional item per mutation: the Playwright tests that must catch it. Those
mutations rebuild the web app (or, with a `phone:` prefix, the phone app's web build) and run the named tests in
Chromium, writing reports to a scratch folder so nothing measured on mutated code reaches `reports/`. The browser
tests must pass on the unmodified code first, and the builds are restored at the end. The CI mutation jobs install
Chromium for this.

## Not proven here (stays PARTIAL)

Glass, Predictive Back, haptics, 120 Hz, text scaling and screen readers need a native build on a device (D02-04,
D02-05, D02-06, D02-17, D02-18, D02-21). The phone's screens are compared with the prototype only through its web
build, so native rendering differences (fonts, the system glass) are not measured.
