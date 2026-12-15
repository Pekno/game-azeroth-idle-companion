## Summary
- Minimap: the hero's arrow is no longer rotated on the 168-px canvas (resampled again by the canvas's CSS downscale). It is an `<img id="mma">` over `#mm` showing the client's native twin, turned by a CSS rotation (one resampling, at screen resolution), same size as before (`ARROW_TEXTURE_PX × MINIMAP_RATIO`). Ghost tint is a CSS filter; the hearthstone glow stays on the canvas.
- World map: the hero's marker was drawn on the `.wnat` canvas (the screen smooths and scales it again). It is now an `<img id="wmpin" class="wmhero">` over the canvas, placed by `heroPin`, and `.screen .wmhero` (the pin and the zoomed map's marker) is `image-rendering:pixelated`.
- Closes #411

## Open
- Not verified by eye: this run rendered nothing, so no before/after screenshots are attached and « sharp » is unconfirmed. `walk-views-quests-*.png` / `walk-views-map-*.png` (`tests/e2e/walk-views.spec.ts`, 1152 and 1512) are what to look at, including the ghost tint (now a CSS filter) and whether a pixelated, rotated arrow reads better than a smoothed one.
