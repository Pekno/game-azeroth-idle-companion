## Summary
- The minimap's clock and day/night (and the Aventure log's times) run on game time 1:1: one clock minute is 60 s of ticks, as the hearthstone's cooldown and the spells.
- Closes #56

## Decisions
- Real minutes, digits kept, no fast day/night cycle: the sun and moon seldom swap in a session, as in Classic. The owner, 2026-11-29: « all should use real "ticks" from the simulation ».
- The clock starts at 09:00 at every session start (`game.time` 0), keeping the sim pure and `?seed=` replays identical. (Game Designer, autopilot, #56)
- `Game.clock` (the wall-clock stamp for dates) is untouched.
