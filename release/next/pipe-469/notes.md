## Summary
- Planner: a zone's worth counts the chain its list holds a little ahead (`chainAhead`, `plan.followAhead` = 2, capped with the offers at the log's room) for the zone the hero stands in only, and only while that zone's work is under the horizon (counted for every zone, or past the horizon, it diluted a hero's pace in his own zone and broke `broke-hero.test.ts`); a follow-up is counted only if it fits whole within the horizon.
- The departure chat line follows the planner's reason (`leave`: « trop facile », else a better zone) and names the way (maître de vol, bateau, zeppelin, à pied).
- Rule (the owner, option B): while a hero's own starting zone has quests he can take at his level (follow-ups counted), another race's starting zone is not a candidate of his plan, for every `planWork` caller; no home bonus, no number changed.
- Tests: every race keeps its starting zone at level 1, a level-20 human still leaves, an undead levels at home through an hour of catch-up.

Closes #469

## Decisions
- Narrow rule, option B (the owner, #469): another race's starting zone is not a candidate while a hero's own has quests for him.

## Measured
After fix round 1 (`6f63273`), zones and climb, on the pipeline's runners, against the branch before the fix:
- The zones block is back to main's numbers: the Barrens (`zone:17`) 0 → 225 XP/min, 94.5 min/level; Alterac (`zone:36`) 0 → 23.3 XP/min, 18,859 min/level.
- `climb.bracket.11-20.zones` 2,116 → 112 min/level, `climb.bracket.31-40.zones` 29,813 → 8,548, `climb.zonesH` 6,593 → 2,715 h: the values of main. `climb.mount.hours` 270 → 243 h.
- `climb.halfwayLevel.sim` no longer moves beyond the noise; the simulated climb did not move.
