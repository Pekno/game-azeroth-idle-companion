## Summary
- The `dungeons` balance block now breaks its level-18 give-ups down by the tank's class, the healer's class and the dungeon (printed, and exported as `dj.18.gaveUpBy.*`), from the seats at each run's end.
- Re-measured the give-ups at 18 as the owner asked on #17 (3-wipe rule and finder band kept, no knob). The sim is untouched: tooling and docs only, no player line.

Closes #17

## Measured
`npm run balance -- --blocks dungeons`, 12 seeds, base `6f4d6fa` and build `381ee90` in the same job: identical.

| Level 18 | base | build |
|---|---|---|
| gaveUp (mean of the per-seed shares) | 26.4 % | 26.4 % |
| wipesPerRun | 1.17 | 1.17 |
| runsH | 0.92 | 0.92 |

The 26.4 % is the mean of each seed's share (`gaveUp / ended`) over the 12 seeds; pooled, 7 of the 18 ended runs were given up (≈ 39 %), which is what the per-row counts sum to. No tank class, healer class or dungeon reaches 10 runs, so the per-row table is left out.
The number is present play; the away catch-up's dungeon share is not measured separately.

## Open
- No outlier: nothing reaches ≈ 20 runs. Shadowfang Keep (7 of 7 given up) is the one to watch; a re-measure with more seeds (`--seeds`) would say whether it holds. Follow-up to investigate with Classic in mind, not a change to the 3-wipe rule.
