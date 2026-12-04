## Summary

Refs #239

## Measured

The climb (measure 2, base `8ec8ea5`, head `89e175d`): 248 metrics compared, 0 moved beyond the seeds' noise. Only `CONFIG.honor` differs. Honor pays no XP, gold or loot, so it should not move.

The new light block `honor` (a level 60 in the green doll, 5 game hours, 6 seeds each; the base has no such block, so these are absolute numbers):

| Metric | Highest contested zone | Highest enemy-territory zone |
|---|---|---|
| Honor an hour | 63.6 | 225.5 |
| Honorable kills an hour | 0.37 | 1.33 |
| Kills in a 2 h week | 0.67 | 2.33 |
| Kills in a 10 h week | 3.67 | 13.3 |
| Bracket of a 10 h week (0: under 15 kills) | 0 | 0.67 (max 2) |
| Rank after 4 / 8 / 12 weeks of 10 h | 0 / 0 / 0 | 0.67 / 1 / 1 (max 3) |
| Rank after 4 / 8 / 12 weeks of 2 h | 0 / 0 / 0 | 0 / 0 / 0 |

`honor.kill60` (a level 60 kills an unranked level 60, alone) is 160 honor.

## Open

- A road-only level 60 does not reach the 15 kills a week in the contested zone, even at 10 h a week, and holds no rank. In enemy territory it reaches 15 kills in part of the 10 h weeks and rank 1 at best (3 at the highest seed). The spec's starting floors ship unscaled, as the plan says; the owner may rescale them knowing that nearly all honor is meant to come from #240's battlegrounds.
