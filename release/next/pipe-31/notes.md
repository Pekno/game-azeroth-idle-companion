## Summary
- Out of combat on the road, a walk regenerates the game seconds walked at Classic's per-second rate (≈ 5.7 s on foot, 3.6 s and 2.9 s mounted); `combat.regen.walkS` (15 s a walk) is removed.
- The time stood at a loot window regenerates once, and the walk skips that much of itself, so no millisecond counts twice.

Closes #31

## Decisions
- Real seconds, not 15 s a walk: the cardinal rule, no multiplier Classic lacks (the owner, 2026-11-30, accepting the planner's recommendations).
- The loot window's stood time counts once, at the walk's rate, before the rest decision.
- The dungeons' rest (`dungeon.restTo`, `run.ts`) is unchanged; the stale comment and docs are corrected.

## Measured
Not measured in this run: the climb and the `zone`, `combat` blocks are compared with main's run by the pipeline's gates (`integrate`). `dungeons` and `routes` should not move.
