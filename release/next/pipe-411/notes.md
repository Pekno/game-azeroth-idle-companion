## Summary
- Minimap: the hero's arrow is no longer rotated on the 168-px canvas (resampled again by the canvas's CSS downscale). It is an `<img id="mma">` over `#mm` showing the client's native twin, turned by a CSS rotation (one resampling, at screen resolution), same size as before (`ARROW_TEXTURE_PX × MINIMAP_RATIO`). Ghost tint is a CSS filter; the hearthstone glow stays on the canvas.
- World map: the marker drawn on the canvas was the low-res bitmap upscaled smoothed; it now uses the native twin (`artTwinCanvas`) at the same size.
- Closes #411

## Open
- Not verified by eye: this run rendered nothing, so no before/after screenshots are attached and « sharp » is unconfirmed. `walk-views-quests-*.png` / `walk-views-map-*.png` (`tests/e2e/walk-views.spec.ts`, 1152 and 1512) are what to look at, including the ghost tint (now a CSS filter) and whether a pixelated, rotated arrow reads better than a smoothed one.
- World map: the pin is the native twin drawn with smoothing off at (bitmap size × cell) on the `.wnat` canvas, which the screen then scales; a missing twin throws. Its final scale is the canvas's own fit, unchanged by this work.
