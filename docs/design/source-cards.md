# Source cards: the prototype card in each app's colours

Owner decision, 2026-12-11: replace the prototype's ring card with his 15 designs (a scan of 15 square cards, one per
source app: Netflix, Prime Video, JioHotstar, YouTube, Zomato, Swiggy, Reddit, Instagram, District, Amazon, Spotify,
Apple Music, YouTube Music, Flipkart, BookMyShow). Each shows Verified and the time range at the top, the count and
its label, rings centred on the app's mark at the right, the app's mark and name, then the title and the subtitle.
When told that logos, contrast and wording conflict with Echo's rules, the owner said: "Its just for prototype so
build it no problem." So the prototype follows the designs; the caveats are recorded here, not designed away.

## What changed in `prototype/echo.html`

- `APPS` holds each app's card background (a colour or a gradient), text colour, ring colour and mark colours. A card
  whose data names an `app` takes that style in the Rings theme; Stub and Type, unknown sources and hand-logged items
  keep the soft card of ADR 0021.
- The rings stay data-driven (one per repeat, the same sizes and centre as before) and now centre on a disc that holds
  the app's mark.
- The foot shows the app's mark and name above the title and subtitle, as in the designs.
- Drafts: "Husn" is a Spotify card and "Kota Factory, season 3" a Netflix card; "Project Hail Mary" (logged by hand)
  keeps the soft card.
- "A card for each app": a sheet (from You → Sources, or the guide on a wide screen) shows the "Husn" moment as all
  15 apps' cards.

## What matches the designs and what does not

| Part | Status |
|---|---|
| Layout: Verified and time, count and label, app row, title, subtitle | Matches |
| Background colours and gradients (Instagram, JioHotstar, District as gradients) | Matched by eye from the scan; not brand-exact values |
| Rings around the app's mark | Matches the layout; the count of rings is the data (7 for 7 plays), as the old card |
| Logos | Not used. Each mark is a neutral placeholder: the app's initial on a coloured disc and square. See "Logos" |
| Amazon text | The scan's text is pale on white and unreadable; dark text is used, as on the Spotify card |
| Flipkart text | Blue, as in the scan |
| Metric label | "plays in a row" stays for every app, as drawn |

## Logos (brand rules read on 2026-12-11)

No logo file was copied in. The brands' published rules, where they exist:

- **Spotify** (developer.spotify.com/documentation/design): Spotify content must carry the full Spotify logo, never
  modified or smaller than 70 px; the green logo only on black or white; Spotify Green is reserved for Spotify's own
  voice; the brand must not be used together with another brand. A green Echo card with the logo inside Echo's rings
  conflicts with these.
- **YouTube** (developers.google.com/youtube/branding): logos must link to YouTube content, cannot be altered or
  recoloured, and designs or colour combinations confusingly similar to YouTube's are not allowed; uses that imply
  endorsement need written permission.
- **Instagram** (Meta brand resources): only logos from the Brand Resource Center; the brand must not be the most
  prominent feature; no implied partnership.
- **Netflix** (Media Center terms): assets are licensed for professional media use, unmodified; other uses need
  written permission.
- **Apple Music** (Apple identity guidelines): do not use icons or graphics from Apple apps; only Apple's badges, unaltered.
- **Amazon and Prime Video** (Associates trademark guidelines): marks only for programme members, unaltered, no
  implied endorsement.
- **JioHotstar, Zomato, Swiggy, District, Flipkart, BookMyShow, Reddit:** no published third-party logo licence was
  found; using their logos needs their permission.

App Store guideline 5.2.1 and Google Play's intellectual-property policy reject apps that show other companies' marks
without permission. Before any of this reaches the shipped apps, each logo needs that brand's permission or the
placeholder stays.

## Contrast (WCAG 2.2, small text needs 4.5:1)

Worst stop of each background against its text colour, as drawn:

| App | Ratio | Small text |
|---|---|---|
| Netflix | 21.0 | Passes |
| Amazon (dark text) | 15.3 | Passes |
| Spotify | 9.4 | Passes |
| District | 6.1 | Passes |
| Flipkart | 5.4 | Passes |
| BookMyShow | 4.6 | Passes |
| YouTube | 4.4 | Large text only |
| YouTube Music | 4.4 | Large text only |
| Zomato | 4.3 | Large text only |
| JioHotstar | 4.0 | Large text only |
| Apple Music | 3.5 | Large text only |
| Reddit | 3.3 | Large text only |
| Prime Video | 2.9 | Fails |
| Swiggy | 2.3 | Fails |
| Instagram (yellow corner) | 1.6 | Fails |

ADR 0021 decision 5 requires every card colour to pass in the shipped apps. These values are for the prototype only.

## Other caveats for the shipped apps

- "plays in a row" fits music and video; Zomato, Swiggy, Amazon, Flipkart, District and BookMyShow would need their
  own labels (orders, bookings).
- "Verified" should appear only where Echo really confirmed the data (ADR 0022 sources); India's dark-pattern
  guidelines treat a false claim as misleading.
- Drafts and cards now carry the source app (`source`), worked out on the server from the item's link
  (`sourceOf` in `packages/shared/src/design/tokens.ts`); the link itself is not sent. The time range and the
  subtitle (artist) still need new fields, so the apps leave the subtitle's line empty and show no time.

## The web and phone apps (2026-12-11, "Finish the cards")

The colours live once, in `SOURCES` in `packages/shared/src/design/tokens.ts`; `packages/shared/test/shared.test.ts`
fails if the prototype's `APPS` table draws anything else. Both apps draw a ring card whose `source` is known as the
prototype does: the app's background (a gradient where the platform draws one, its first colour otherwise), text and
ring colours, the mark disc at the centre of the rings, and the app's mark and name above the title. The empty line
under the title keeps the mark where the prototype's subtitle puts it. Stub and Type, unknown sources (Goodreads,
Steam and the rest) and collisions keep the old cards. The fidelity comparison (ADR 0013) now hides SVG text too, so
the initial at the centre of the rings is compared as text is everywhere else: not at all.
