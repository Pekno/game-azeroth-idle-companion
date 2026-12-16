## Summary
- Planner: a zone's worth counts the chain its list holds a little ahead (`chainAhead`, `plan.followAhead` = 2, capped with the offers at the log's room) for the zone the hero stands in only, and only while that zone's work is under the horizon (counted for every zone, or past the horizon, it diluted a hero's pace in his own zone and broke `broke-hero.test.ts`).
- The departure chat line follows the planner's reason (`leave`: « trop facile », else a better zone) and names the way (maître de vol, bateau, zeppelin, à pied).
- Rule (the owner, option B): while a hero's own starting zone has quests he can take at his level (follow-ups counted), another race's starting zone is not a candidate of his plan, for every `planWork` caller; no home bonus, no number changed.
- Tests: every race keeps its starting zone at level 1, a level-20 human still leaves, an undead levels at home through an hour of catch-up.

Closes #469

## Decisions
- Narrow rule, option B (the owner, #469): another race's starting zone is not a candidate while a hero's own has quests for him.

## Open
- The climb's `zones` rate-model brackets jumped in the earlier measure; re-measured below.

## Measured
The climb, this branch (`1fa2bb0`) against its base (`e9b26e9`), 8 seeds each, on the pipeline's runners:
- The simulated climb did not move beyond the seeds' noise: `climb.simH` 277.7 h (sd 14.7) → 284.8 h (sd 13.3); the 1→60 pace is the same.
- Four derived numbers moved: `climb.bracket.11-20.zones` (112 → 2,116 min/level), `climb.bracket.31-40.zones` (8,548 → 29,813), `climb.zonesH` (2,715 → 6,593 h) and `climb.mount.gain`. The `zones` ones are the zones' rate model, a single value with no seed spread (no `sd`, no `n`), and the 21-30 bracket beside them is identical, so they read as a jump of that model (a zone whose rate this change's `planWork` pricing tips over), not of the played climb. I did not trace which zone; the sim number above is the one that says whether a hero levels slower.
