## Summary
- The `dungeons` balance block now breaks its level-18 give-ups down by the tank's class, the healer's class and the dungeon (printed, and exported as `dj.18.gaveUpBy.*`), from the seats at each run's end.
- Re-measured the give-ups at 18 as the owner asked on #17 (3-wipe rule and finder band kept, no knob). The sim is untouched: tooling and docs only, no player line.

Closes #17

## Measured
`npm run balance -- --blocks dungeons`, 12 seeds, base `6f4d6fa` and build `381ee90` in the same job: identical.

| Level 18 | base | build |
|---|---|---|
| gaveUp | 26.4 % | 26.4 % |
| wipesPerRun | 1.17 | 1.17 |
| runsH | 0.92 | 0.92 |

The 18 ended runs over the 12 seeds, so no tank class, healer class or dungeon reaches 10 runs and the per-row table is left out. For the record (all under 10 runs): tank Paladin 2/3, Druide 3/9, Guerrier 2/6; healer Prêtre 3/5, Druide 3/7, Paladin 1/6; Shadowfang Keep 7/7, Deadmines 0/5, Ragefire Chasm 0/5, Wailing Caverns 0/1.
The number is present play; the away catch-up's dungeon share is not measured separately.

## Open
- No outlier: nothing reaches ≈ 20 runs. Shadowfang Keep (7 of 7 given up) is the one to watch; a re-measure with more seeds (`--seeds`) would say whether it holds. Follow-up to investigate with Classic in mind, not a change to the 3-wipe rule.
