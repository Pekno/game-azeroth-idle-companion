## Summary
- Planner: a zone's worth counts the chain its list holds a little ahead (`chainAhead`, `plan.followAhead` = 2, capped with the offers at the log's room) for the zone the hero stands in only, and only while that zone's work is under the horizon (counted for every zone, or past the horizon, it diluted a hero's pace in his own zone and broke `broke-hero.test.ts`).
- The departure chat line follows the planner's reason (`leave`: « trop facile », else a better zone) and names the way (maître de vol, bateau, zeppelin, à pied).
- Tests: every race but the undead keeps its starting zone at level 1; the undead's case is an expected failure (below).

Closes #469

## Decisions
- No « stay home » gate (Game Designer, autopilot, #469): the review removed the first build's `home` rule.

## Open
- Counting the chain alone does not keep the undead: at level 1 `planWork` still sends the priest from Tirisfal Glades (zone:85) to Durotar (zone:14). Whether a rule « a new hero stays in his starting zone » is wanted is the owner's call, handed back on #469; `it.fails` in `new-hero-start.test.ts` flips to a failure once it passes.

## Measured
The climb (before on the base, after on this branch) is asked of the pipeline (`.pipeline/measure.json`); its comparison goes here once it comes back.
