## Summary
- The dwarf glue scene (also the gnome's) was off-centre after #20 moved its hero point to x 280. The hero point is back at 252 and the camera target is panned (-250,25,-85 to -253,25,-63) so the Ironforge gate sits at x 252 behind the hero. Only ui_dwarf was re-baked; the lock names the new sheet and glues.json.

## Decisions
- Hero centred on the screen with the gate behind him, rather than beside him: every other scene keeps its hero in the middle, and the owner reported the beside-the-gate layout as not centred.

## Measured
- Looked at on the creation screen with a dwarf and a gnome at 1152 and 1512 wide: both centred. At 1512 the right edge shows a flat pale area past the model.

Refs #20
