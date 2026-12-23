## Summary

- Every timed pause out of combat now regenerates life and mana tick by tick (`standsStill`, `sim/zone/step.ts`); the loot window's lump at closing is gone.

Closes #571

## Decisions

- The owner (#571): « the regeneration / Healing shouldn't be stopped as a real action in Wow Classic, the game doesn't realy stop, it's mainly for the user to read, act… ».

## Measured

The `climb` block (8 seeds), this branch (`f8ce25a`) against its base `03b72c0`, on GitHub's runners. Of 1153 metrics compared, one moved beyond the seeds' noise; the 1→60 pace did not.

| | before | after |
|---|---|---|
| **Mount's gain on the climb** (beyond the noise) | -10.8 % (265.9 h with, 298.1 h without) | -4.5 % (278.5 h with, 291.6 h without) |
| Zones' rates, 1→60 | 419.4 h | 418.0 h |
| Solo climb, level reached within the 300 h cap | 58.3 (54-60), 298.1 h | 56.0 (47-60), 291.6 h |
| Climb with random dungeons | level 59.1, 254.7 h | level 60.0, 256.7 h |
| Halfway level, solo | 42.2 | 41.5 |

- The solo hours are not comparable as they stand: each side stops at a different level.
- Seed 7 stops as stuck (no level in 48 h): solo, at level 47 after 259.6 h on this branch; with dungeons, at level 53 after 241.1 h on the base. Neither run was traced.
