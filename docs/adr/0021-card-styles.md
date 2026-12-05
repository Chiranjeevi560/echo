# ADR 0021: Card styles: Filled and Outline, in 28 colours

Status: Accepted, 2026-12-05, product owner decision ("yes both in settings", "All 24 soft colours", "use white black
grey navy blue also"). Recorded at the Wave 5A boundary. The design reference is `docs/design/card-styles.html`
(open it in a browser), which the owner approved from screenshots. ADR 0017 (paid extras) is unchanged.

## Context

The owner wants every Echo card to come in two styles, like a watch face with a bold and an outline version: the
**Filled** card of `prototype/echo.html` and an **Outline** card whose border, rings and big number are drawn as lines in
the card's colour. They chose soft, Apple-like colours rather than saturated ones.

## Decision

1. **Two styles.** Filled is today's card. Outline draws the border, the rings and the big number as lines in the
   card colour on a dark card (`#141A22`). Small text (song, artist, time) stays solid so it reads.
2. **28 colours in five families**, all free:
   - **Warm:** Coral `#FF8474`, Clay `#E0A084`, Peach `#F4B79A`, Apricot `#F0C58C`, Honey `#F5C043`, Butter `#EFE0A0`.
   - **Pink and purple:** Blush `#F2B5C4`, Rose `#E7A3AB`, Orchid `#D6AAD6`, Mauve `#C3A0BC`, Lilac `#C4B3F2`,
     Periwinkle `#95ACFF`.
   - **Blue and green:** Denim `#8FA7CB`, Sky `#8FC8EC`, Glacier `#BCDDEB`, Teal `#7FC3C0`, Seafoam `#B3E2D4`,
     Mint `#9FDCC8`.
   - **Green and earth:** Jade `#62CD9B`, Pistachio `#C3DA9E`, Sage `#A9C49F`, Sand `#E6CDA3`, Cocoa `#C6A58E`,
     Stone `#C8C4BB`.
   - **Classics:** White `#F5F5F2`, Grey `#A7A9AC`, Navy `#2E3F66`, Black `#1C1C1E`.

   The prototype's four colours (Coral, Periwinkle, Honey, Jade) stay the defaults for their kind of moment.
3. **Dark colours.** Black and Navy outlines sit on a light card (`#F5F5F2`), because dark lines vanish on a dark card.
   Filled White has a thin edge, so it shows on white screens.
4. **Where people choose.**
   - The person sets a default style and colour in You → Settings.
   - Either can be switched for one card while posting.
   - Friends see the style and colour the author chose, stored with the card and covered by `export_me` and
     `delete_me`.
5. **Accessibility.** Every colour passes WCAG 2.2 contrast in both styles, in light and dark mode, checked by tests.
   A colour that fails is adjusted slightly, never dropped without telling the owner.
6. **Free.** Both styles and all colours are free. Paid themes, if they come, are separate (ADR 0017).
7. **Craft.** The style switch follows ADR 0020 decision 5: an interruptible cross-fade between styles, a light
   selection haptic on the colour picker (Apple HIG and Android haptics), and no motion with reduced motion on.

## Consequences

- **New matrix control:** D01-33 (card styles). D03-15's fidelity tests gain both styles once the prototype shows
  them. The prototype is updated in the same commit as the screens.
- **Wave:** 5A, after ADR 0020's age-assurance work.
