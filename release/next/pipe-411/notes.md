## Summary
- Minimap: the hero's arrow is no longer rotated on the 168-px canvas (resampled again by the canvas's CSS downscale). It is an `<img id="mma">` over `#mm` showing the client's native twin, turned by a CSS rotation (one resampling, at screen resolution), same size as before (`ARROW_TEXTURE_PX × MINIMAP_RATIO`). Ghost tint is a CSS filter; the hearthstone glow stays on the canvas.
- World map: the hero's marker was drawn on the `.wnat` canvas (the screen smooths and scales it again). It is now an `<img id="wmpin" class="wmhero">` over the canvas, placed by `heroPin`, and `.screen .wmhero` (the pin and the zoomed map's marker) is `image-rendering:pixelated`.
- Closes #411

## Measured
- Before/after screenshots were taken in this run from `tests/e2e/walk-views.spec.ts` at 1152 and 1512 wide (base `7e09434` vs this branch): the full screen, the world map and the minimap. They show the client's frames and arrow, so they are not committed (`docs/design/data-and-rights.md`); they stay in the run's `test-results/screens/walk-views-*.png`.
- Seen: the whole-world pin and the minimap arrow render at the same size and place as before, with no error, and the ghost tint (now a CSS filter) is present. The arrow is about 14 px on a 1512-wide screen, too small for a screenshot at this scale to settle « sharper » by eye: the owner should look at it live (minimap, whole-world map, zoomed zone map) and report.
