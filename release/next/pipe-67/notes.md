## Summary
- Every spell's and category's cooldown now carries from one fight to the next, by unit id on the game's clock (`sim/battle-rez.ts` ledger, written back when the next fight is built); the global cooldown does not. The break utilities (Evocation, Life Tap, the conjurings) read the ledger; only a spell with a cooldown writes it (Life Tap and the conjurings have none in Classic). A pet's cooldowns are kept under its owner.

## Measured
Climb, raid and bosses, this branch against its base (a86044e), same seeds, on the pipeline's runners:
- climb: 3 of 242 moved beyond the noise: `mount.gain` -0.05 → -0.02, `bracket.51-60.zones` 324 → 345 min/level (+6.6 %), `simH` 213 → 199 h (-6.5 %). The 1-60 pace is essentially unchanged.
- raid: 12 of 108 moved. `half.epicsWeek` 16.1 → 11.4 (-29.4 %), `half.bossesWeek` 5.01 → 3.79 (-24.4 %), `all.raid:533.bossesWeek` 2.06 → 1.53 (-25.7 %), `half.wipesWeek` 2.42 → 2.96 (+22.4 %), rez per week +12 to +25 % on every tier, minutes per raid +8 %.
- bosses: 1078 metrics, none moved.
The raids get harder, as expected once cooldowns are no longer free at each pull. Whether that wall is acceptable or the raids need retuning is the owner's call.

## Open
- The raid's weekly bosses and epics fall by about a quarter for the half-skilled tier: retune the raids, or accept? (to file as a `decision` issue)
- `combat/estimate.ts` still prices a fight with cooldowns up; the bosses block did not move, so nothing was changed.
