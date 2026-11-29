## Measured

`npm run balance -- --blocks dungeons,dungeons-high,bosses` on the step-1 parent (f7e9a34, "before") and on this branch ("after"), 12 seeds, 5 boss seeds, same runner.

| Measure | Before | After |
|---|---|---|
| Dungeons, usual (50): wipes / deaths per run | 1.04 / 6.43 | 1.04 / 6.36 |
| Dungeons, skilled (75): wipes / deaths | 1.00 / 8.29 | 1.07 / 9.39 |
| Dungeons-high, full blues: wipes per run | 1.50 | 1.61 |
| Bosses: every dungeon boss and every raid boss but one | won 5/5 | won 5/5 (casts, lengths within noise) |
| **Firemaw (BWL)**: won (skilled 80: won) | **5/5** (5/5) | **0/5** (1/5) |

- Firemaw flips from a kill to a wipe: Flame Buffet (his cast, 23341) now stacks its flat fire vulnerability on the group. Ebonroc and Flamegor still win 5/5. Left as is for the owner, not tuned here (the plan's risk).
- The dungeons' moves are within the seeds' noise (one run, 1 to 4 seeds a row).
- **`raid` block not run:** it crashes before and after this change (`raid:all:raid:469` seed 11: `patrolKind` in `sim/run.ts` reads `pack.mobs[0].id` of a Blackwing Lair pack with `mobs: []`, "Blackwing Guardsman" / "Blackwing Taskmaster" `whole` packs). A patrol joining a boss fight there throws. To be filed as a bug; the bosses block is the raid signal here.
