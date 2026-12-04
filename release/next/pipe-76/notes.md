## Measured
`npm run balance -- --blocks bosses` on the pipeline's runners, 5 fights per boss, base `4acc774` (main) against this branch and three variants (wins out of 1 = 5/5; `won` at mastery 50, `skilled` at mastery 80):

| Boss | Base (main) | 5 / 3 (kept) | 3 / 3 | 3 / 4 | 4 / 4 |
|---|---|---|---|---|---|
| Firemaw (BWL) won / skilled | 0 / 1 of 5 | 0 / 1 of 5 | 0 / 0 of 5 | 0 / 1 of 5 | 0 / 1 of 5 |
| Firemaw's fight, mastery 50 / skilled (s) | 100 / 106 | no move / 117 | 110 / 125 | 118 / 127 | 122 / 133 |
| Razorgore, Vaelastrasz, Chromaggus, Broodlord (BWL) | 5/5, skilled 5/5 | same | same | same | same |
| Ragnaros (MC) | 5/5, skilled 5/5 | same | same | same | same |
| Majordomo (MC) | 3/5, skilled 5/5 | same | same | same | same |

- The target (at least 3/5 at mastery 50) is not reached by any setting: the script frees the tanks only, and Flame Buffet is an area from the boss, so the damage dealers and healers keep stacking under it. The rest of the wall is the raid's own stacks, which option A does not answer (line of sight, not built).
- Smaller thresholds only lengthened Firemaw's fight, so `swapAt` 5 / `tanks` 3 is kept. Molten Core's lines did not move.
- I did not read a fight log to see who dies.
