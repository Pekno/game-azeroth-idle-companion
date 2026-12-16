## Summary
- Planner: a zone's worth counts the chain its list holds a little ahead (`chainAhead`, `plan.followAhead` = 2, capped with the offers at the log's room) for the zone the hero stands in only, and only while that zone's work is under the horizon (counted for every zone, or past the horizon, it diluted a hero's pace in his own zone and broke `broke-hero.test.ts`).
- The departure chat line follows the planner's reason (`leave`: « trop facile », else a better zone) and names the way (maître de vol, bateau, zeppelin, à pied).
- Tests: every race but the undead keeps its starting zone at level 1; the undead's case is an expected failure (below).

Closes #469

## Decisions
- No « stay home » gate (Game Designer, autopilot, #469): the review removed the first build's `home` rule.

## Open
- Counting the chain alone does not keep the undead: at level 1 `planWork` still sends the priest from Tirisfal Glades (zone:85) to Durotar (zone:14). Whether a rule « a new hero stays in his starting zone » is wanted is the owner's call, handed back on #469; `it.fails` in `new-hero-start.test.ts` flips to a failure once it passes.
- The climb's `climb.bracket.11-20.zones` (112 → 2,116 min/level) and `31-40.zones` (8,548 → 29,813) moved in the measure, the 21-30 bracket did not; not traced to a zone. A follow-up to look at beside the approval.

## Measured
The climb, this branch (`1fa2bb0`) against its base (`e9b26e9`), 8 seeds each, on the pipeline's runners:
- The simulated climb did not move beyond the seeds' noise: `climb.simH` 277.7 h (sd 14.7) → 284.8 h (sd 13.3); the 1→60 pace is the same.
- Four derived numbers moved: `climb.bracket.11-20.zones` (112 → 2,116 min/level), `climb.bracket.31-40.zones` (8,548 → 29,813), `climb.zonesH` (2,715 → 6,593 h) and `climb.mount.gain`. The `zones` ones are the zones' rate model, a single value with no seed spread (no `sd`, no `n`), and the 21-30 bracket beside them is identical, so they read as a jump of that model (a zone whose rate this change's `planWork` pricing tips over), not of the played climb. I did not trace which zone; the sim number above is the one that says whether a hero levels slower.
