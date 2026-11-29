## Summary
- The minimap's party arrow is drawn at the client's proportion (its 32×32 texture on a 140 px minimap, scaled to our 112 px), about half its former size; the hearthstone glow is now derived from the arrow's size.
- Closes #59

## Measured
- Arrow's drawn size: old ≈ 32 screen px wide; new 17 × 0.8 = 13.6 wide, 20 × 0.8 = 16 tall (the 32×32 texture at 25.6 px on the 112 px minimap, the client's 140 px ratio). That is about 12% of the 112 px box wide, against 29% before.
- Looked at `test-results/screens/31-minimap-0.png` (bar spec, Elwynn Forest, zone): the arrow sits centred in the ring, reads as a small heading marker, and the blue glow shows as a soft halo. The ghost tint, the hearthstone cast and a dungeon minimap are not in the specs' screenshots, and I did not check the 1152 / 1512 widths separately (the screenshot is a crop of the minimap); QA reads them at its stage.
