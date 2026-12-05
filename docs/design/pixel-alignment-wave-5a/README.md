# Prototype pixel alignment, Wave 5A slice 1

Every change made to `prototype/echo.html` in Wave 5A slice 1 (review of slices 1 to 3, findings M1 and M2). Each one
only puts an edge or a line of text on a whole pixel (Apple HIG: draw on the pixel grid). No colour, font, spacing,
size or layout of the design changed. Each line of text grows by under half a pixel, and the calendar gets up to 2.2 px
shorter, so what sits below it moves up by up to 2 px.

| # | Where | Before | After | Why |
|---|---|---|---|---|
| 1 | Page titles and body text (`.main h2`, `.main p`) | line height 1.1 (30.8 px) and 1.5 (22.5 px) | 31 px and 23 px | A fractional line put everything below it on a fraction of a pixel. |
| 2 | Panel titles (`.main h3`, 17 px) | line height 1.1 (18.7 px) | 19 px | Same, on the You page. |
| 3 | Calendar rows (`.cal`) | each row as tall as a cell is wide (37.44 px at a 390 px screen) | the row height rounded down to a whole pixel (37 px); columns, 6 px gaps and fluid width unchanged | The calendar's 211.17 px height put the switches below it on a fraction. Cells keep their width, so they are at most 0.44 px from square. |
| 4 | Ring art on cards with more than 8 rings | radius `i × 21` with a 7 px stroke | radius `i × 21 + 0.5` | An odd stroke on a whole radius has both edges on half pixels, so they blur; half a pixel more puts both on whole pixels. Cards with 8 rings or fewer (10 px stroke) are unchanged. |
| 5 | Collision art | radius `i × 22` with a 5 px stroke | radius `i × 22 + 0.5` | Same reason (odd stroke). |

An earlier draft of change 3 fixed the calendar cells at 40 px with 5 px gaps. That changed the design (cells 7% larger,
and no longer scaling with the screen), so it was replaced by the row rounding above before anything was committed.

## Before and after, light and dark

Full-page screenshots of each tab at 390 × 844 points (2× pixels), before on the left and after on the right. The
share is the part of the page whose colour differs by more than 40 in any channel, the fidelity tests' own measure;
it is almost all text edges and ring edges moved by under a pixel. Page height is the same before and after.

| Tab | Mode | Pixels that differ | Page height | Picture |
|---|---|---|---|---|
| Tonight | light | 2.79% | 852 → 852 px | [tonight-light.png](tonight-light.png) |
| Friends | light | 2.60% | 852 → 852 px | [friends-light.png](friends-light.png) |
| Log | light | 2.71% | 852 → 852 px | [log-light.png](log-light.png) |
| You | light | 2.35% | 852 → 852 px | [you-light.png](you-light.png) |
| Tonight | dark | 2.80% | 852 → 852 px | [tonight-dark.png](tonight-dark.png) |
| Friends | dark | 2.59% | 852 → 852 px | [friends-dark.png](friends-dark.png) |
| Log | dark | 1.90% | 852 → 852 px | [log-dark.png](log-dark.png) |
| You | dark | 1.74% | 852 → 852 px | [you-dark.png](you-dark.png) |

Calendar size at three screen widths (measured in Chrome):

| Screen width | Cell before | Cell after | Calendar height before | after |
|---|---|---|---|---|
| 375 px | 35.30 × 35.30 | 35.28 × 35 | 200.47 px | 199 px |
| 390 px | 37.44 × 37.44 | 37.42 × 37 | 211.17 px | 209 px |
| 430 px | 43.14 × 43.14 | 43.14 × 43 | 239.70 px | 239 px |
