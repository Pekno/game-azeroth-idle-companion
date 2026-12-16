## Summary
- Planner: a zone's worth counts the chain its list holds a little ahead (`chainAhead`, `plan.followAhead` = 2, capped with the offers at the log's room) for the zone the hero stands in only, and only while that zone's work is under the horizon (counted for every zone, or past the horizon, it diluted a hero's pace in his own zone and broke `broke-hero.test.ts`); a follow-up is counted only if it fits whole within the horizon.
- The departure chat line follows the planner's reason (`leave`: « trop facile », else a better zone) and names the way (maître de vol, bateau, zeppelin, à pied).
- Rule (the owner, option B): while a hero's own starting zone has quests he can take at his level (follow-ups counted), another race's starting zone is not a candidate of his plan, for every `planWork` caller; no home bonus, no number changed.
- Tests: every race keeps its starting zone at level 1, a level-20 human still leaves, an undead levels at home through an hour of catch-up.

Closes #469

## Decisions
- Narrow rule, option B (the owner, #469): another race's starting zone is not a candidate while a hero's own has quests for him.

## Open
- Fix round 1 (QA): the zones block's jump (the Barrens at 18, Alterac at 35 read 0 XP) was the chain's last follow-up crossing the horizon and diluting the hero's own zone, so he left; traced with a probe and fixed (a follow-up counts only while it fits within the horizon), with a test. The climb must be measured again.

## Measured
The climb, this branch with the rule (`806634f`) against its base (`e9b26e9`), on the pipeline's runners, 5 metrics moved beyond the noise:
- The simulated climb: `climb.halfwayLevel.sim` 43.9 → 42.6 (-2.9 %); `climb.simH` did not move beyond the noise, so the 1→60 pace is the same.
- The zones' rate model (a single value, no seed spread) moved as in the earlier measure: `climb.bracket.11-20.zones` 112 → 2,116 min/level, `climb.bracket.31-40.zones` 8,548 → 29,813, `climb.zonesH` 2,715 → 6,593 h, `climb.mount.gain` -0.07 → -0.05. I did not trace which zone tips; they read as a jump of that model, not of the played climb.
