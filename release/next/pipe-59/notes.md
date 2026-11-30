## Summary
- The minimap's party arrow is drawn at the client's proportion (its 32×32 texture on a 140 px minimap, scaled to our 112 px), under half its former width (13.6 px against 32); the hearthstone glow is now derived from the arrow's size.
- Closes #59

## Measured
- Arrow's drawn size: old ≈ 32 screen px wide; new 17 × 0.8 = 13.6 wide, 20 × 0.8 = 16 tall (the 32×32 texture at 25.6 px on the 112 px minimap, the client's 140 px ratio). That is about 12% of the 112 px box wide, against 29% before.
- Looked at `31-minimap-0.png` / `31-minimap-2.png` (bar spec, Elwynn Forest, zone): the arrow sits centred in the ring, reads as a small heading marker, and the blue glow shows as a soft halo.
- Looked at `30-wide-dungeon-fight.png` (wide spec, Ragefire Chasm, 21:9 = 1512 wide): the dungeon minimap shows the arrow small and centred on the floor map, readable, in proportion to the ring.
- The 1152 width has no minimap screenshot in any spec (the bar spec's shots are crops at fixed sizes); the arrow's size is in minimap pixels scaled with `k`, so it scales with the screen. The ghost tint and the hearthstone cast are reached by no spec screenshot of the minimap (wipe-rest does not capture it), so they were not looked at; the code for both is unchanged.
