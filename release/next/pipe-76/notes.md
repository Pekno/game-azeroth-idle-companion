## Summary
Closes #76

- Firemaw (`npc:11983`) gets an encounter script (`boss-scripts/firemaw.ts`): three of the raid's tanks take turns, the holder handing him over by taunt at 5 Flame Buffet stacks; the tank that hands over rests and drops its threat.
- `CONFIG.raid.firemaw` holds the two numbers (`swapAt: 5`, `tanks: 3`).
- The offline catch-up is untouched (it never plays a raid).

## Decisions
- Option A, the tank swap (#76, the owner, 2026-12-03: « For 76 do A as recommended »). Line of sight (B, C) is not built.

## Rejected
- Line of sight in a boss room: the sim has no sight.
- A general taunt rotation in the raid's AI: the repo's swap scripts are each written for their boss.

## Measured
`npm run balance -- --blocks bosses` on the pipeline's runners, 5 fights per boss, base `4acc774` (main) against this branch and three variants (cells are wins out of 5 fights; `won` at mastery 50, `skilled` at mastery 80):

| Boss | Base (main) | 5 / 3 (kept) | 3 / 3 | 3 / 4 | 4 / 4 |
|---|---|---|---|---|---|
| Firemaw (BWL) won / skilled | 0 / 1 of 5 | 0 / 1 of 5 | 0 / 0 of 5 | 0 / 1 of 5 | 0 / 1 of 5 |
| Firemaw's fight, mastery 50 / skilled (s) | 100 / 106 | no move / 117 | 110 / 125 | 118 / 127 | 122 / 133 |
| Razorgore, Vaelastrasz, Chromaggus, Broodlord (BWL) | 5/5, skilled 5/5 | same | same | same | same |
| Ragnaros (MC) | 5/5, skilled 5/5 | same | same | same | same |
| Majordomo (MC) | 3/5, skilled 5/5 | same | same | same | same |

- The target (at least 3/5 at mastery 50) is not reached by any setting: the script frees the tanks only, and Flame Buffet is an area from the boss, so the damage dealers and healers keep stacking under it. The likely cause of the rest of the wall is the raid's own stacks (the area reaches the damage dealers and healers), which option A does not answer (line of sight, not built); this is unverified.
- Smaller thresholds only lengthened Firemaw's fight, so `swapAt` 5 / `tanks` 3 is kept. Molten Core's lines did not move.
- I did not read a fight log to see who dies.

## Open
- Whether the other Blackwing Lair bosses the vulnerabilities touch need the same reading (#76, #54). The `bosses` block shows them unchanged.
