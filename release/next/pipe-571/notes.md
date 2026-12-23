## Summary

- Every out-of-combat tick in a zone now regenerates life and mana (`standsStill`, `sim/zone/step.ts`): the timed pauses, and trips to another zone on top of their own rest, though not a fight met on the way. The loot window's lump at closing is gone.

Closes #571

## Decisions

- The owner (#571): « the regeneration / Healing shouldn't be stopped as a real action in Wow Classic, the game doesn't realy stop, it's mainly for the user to read, act… ».

- Trips regenerate too, on top of the flight's `rest.perSecond`; a fight met on the way regenerates nothing (Game Designer, autopilot, #571).
- Dungeons and raids keep their rest to `dungeon.restTo` between pulls, on purpose: the two rules differ by choice, not by oversight (Game Designer, autopilot, #571).

## Measured

The `climb` and `meals` blocks on this branch with trips regenerating (`0fe0586`) against its base `03b72c0`, same seeds, on GitHub's runners. Of 1153 `climb` metrics compared, one moved beyond the seeds' noise (the mount's gain); none of the 36 `meals` metrics did. The 1→60 pace did not move.

The `climb` block (8 seeds):

| | before | after |
|---|---|---|
| **Mount's gain on the climb** (beyond the noise) | -10.8 % (265.9 h with, 298.1 h without) | -4.5 % (278.5 h with, 291.6 h without) |
| Zones' rates, 1→60 | 419.4 h | 418.0 h |
| Solo climb, level reached within the 300 h cap | 58.3 (54-60), 298.1 h | 56.0 (47-60), 291.6 h |
| Climb with random dungeons | level 59.1, 254.7 h | level 60.0, 256.7 h |
| Halfway level, solo | 42.2 | 41.5 |
| Minutes per level, simulated, 1-10 / 11-20 | 33.5 / 185.4 | 33.5 / 181.7 |
| Food and drink, share of the gold earned, 1-10 | 37.6 % | 36.8 % |
| Food and drink, share of the gold earned, 11-20 | 43.6 % | 42.5 % |

- The solo hours are not comparable as they stand: each side stops at a different level.
- Seed 7 stops as stuck (no level in 48 h): solo, at level 47 after 259.6 h on this branch; with dungeons, at level 53 after 241.1 h on the base. Neither run was traced.
- Food purchases at 1-20 stay far from zero (about one point less of the gold earned), so no follow-up is opened for them.

The `meals` block at level 15 (Druid, solo, 12 seeds; the only level it plays in 1-20), before and after are the same:

| Food carried | meals per 10 min | copper on supplies an hour |
|---|---|---|
| Tough Hunk of Bread | 6.9 | 378 |
| Freshly Baked Bread | 5.8 | 1178 |
| Moist Cornbread | 5.5 | 3220 |
