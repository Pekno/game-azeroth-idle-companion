## Summary

Refs #239

- A won road PvP kill pays Classic's honor (`CONFIG.honor`, `src/sim/honor.ts`, transcribed from CMaNGOS's `Formulas.h`); a `week` command settles the week on the raid lockout's week id: standing in a simulated realm of 1,000 a side, rank points, 20 % decay, the 14 ranks, which can be lost.
- The rank's title shows before the name (plates, character window, Inspect, the hero's name tooltip); the character window gains the tabs « Personnage » / « Honneur ». The absence settles the week before the catch-up and reports its honor.
- New light balance block `honor` and honor an hour in the `pvp` climb. `Refs`, not `Closes`: the 14 rank badges are the last `(local)` step.

## Decisions

Differs from the spec (the source winning, from `config/honor.ts`'s header):

- The kill's honor has no cap of 2 on the level ratio and no gray-level term (a gray victim pays nothing in `honorable()`); the cap is 400 before the group split.
- The diminishing return on a same-day victim is 10 % a kill in Classic, not a quarter, and is left to #240 (the sim has no day, a track never repeats a name).
- The brackets' shares are the source's, the rank points at each are the spec's.
- A kill pays at least 1.
- One weekly reset on the raid's week (Monday), not Classic's Tuesday; no « Aujourd'hui » / « Hier ».

Invented here (no Classic source): `diffHonor` (1, an equal footing), `realm` (1,000 a side, the 14 floors, the weekly jitter 0.85 to 1.15), `people` and its level cap, `minKills` used as the gate on the week, the live estimate of the week in the window.

Choices of the plan: (1) the spec's starting floors ship unscaled and the road's landing is measured, not tuned; (2) the live estimate « Classement estimé » / « Points de grade estimés » is kept, as a departure from Classic; (3) the formula is transcribed from the source; (4) the badges are text-only until the `(local)` step (`hasArt`, no stand-in).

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

- A road-only level 60 does not reach the 15 kills a week in the contested zone, even at 10 h a week, and holds no rank. In enemy territory it reaches 15 kills in part of the 10 h weeks and rank 1 on most seeds (3 at the highest seed). The spec's starting floors ship unscaled, as the plan says; the owner may rescale them knowing that nearly all honor is meant to come from #240's battlegrounds.
