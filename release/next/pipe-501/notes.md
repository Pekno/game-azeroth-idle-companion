## Summary

- The zone level of the world map zooms from ×1 to ×3: the wheel on the pointer, a drag to pan (clamped to the picture's edges), « − » / « + » in the caption band for a player with no wheel.
- The marks, the hero's arrow and the path keep their size on screen and stay at their real places; the tooltips and clicks follow.
- The strip under the frame says « Molette : zoom · Glisser : déplacer » with the factor at its right.
- The zoom goes back to ×1 on another zone, on the way back to the world, when the window opens and on logout.
- UI only: no save, no sim, no balance.

Closes #501

## Decisions

- « − » / « + » sit in the caption band before « ◂ Monde », not in the title bar (the client's frame art).
- The gesture line is the first line of the caption strip, the factor at its right (a fact is never only in a tooltip).
- ×1.25 per wheel notch (five notches from ×1 to ×3); the buttons step the same, on the frame's centre.
- (Game Designer, autopilot, #501) A wheel or button step hides the tooltip, as a drag does; a drag over a learned flight master never sends a travel (asserted in the e2e).
- `STRIP_H` goes from 84 to 116, not 100 (one line): at 100 the e2e `stripEnd` check fails on The Barrens at 1152 and 1512 (strip 12.6 px past the side column's end; the gesture line plus the wrapped flight-masters line need more than one line). 116 (two lines) keeps `stripEnd` and `rows >= 6` green; the docs say 116 px.
- (Game Designer, autopilot, #501) `STRIP_H` = 116 px (two lines) is accepted: the 100 px run failed `stripEnd` by 12.6 px at 1152 and 1512, 116 passes, and `rows >= 6` holds. No run at 113: a strip that is not a whole number of lines risks a clipped half-line. The gesture line stays apart from the flight masters' line.
