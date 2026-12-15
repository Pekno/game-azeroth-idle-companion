## Summary
- Minimap: the hero's arrow is no longer rotated on the 168-px canvas (resampled again by the canvas's CSS downscale). It is an `<img id="mma">` over `#mm` showing the client's native twin, turned by a CSS rotation (one resampling, at screen resolution), same size as before (`ARROW_TEXTURE_PX × MINIMAP_RATIO`). Ghost tint is a CSS filter; the hearthstone glow stays on the canvas.
- World map: the marker drawn on the canvas was the low-res bitmap upscaled smoothed; it now uses the native twin (`artTwinCanvas`) at the same size.
- Closes #411

## Open
- Screenshots before/after were not attached (builder has no way to post them); `walk-views-quests-*.png` / `walk-views-map-*.png` from `tests/e2e/walk-views.spec.ts` show the result.
