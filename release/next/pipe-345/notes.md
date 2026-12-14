## Summary

- `heroSeated` (`src/sim/bg/honor.ts`) now requires the hero's unit to be alive in that fight. A fight he fell in keeps him in its seats; once the graveyard wave raised him and he was seated in another fight, the old fight still counted as his (`state` is `fight` again), so `bgHero` returned it with a null scene for several ticks.
- The scene tests of `tests/unit/bg/fights.test.ts` are back on seed 21; the Arathi pin of seed 1 at level 60 is re-recorded (the old fight is no longer stepped every tick).

Closes #345
