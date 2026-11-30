## Summary
- Out of combat on the road, a walk regenerates the game seconds walked at Classic's per-second rate (≈ 5.7 s on foot, 3.6 s and 2.9 s mounted); `combat.regen.walkS` (15 s a walk) is removed.
- The time stood at a loot window regenerates once, and the walk skips that much of itself, so no millisecond counts twice.

Closes #31

## Decisions
- Real seconds, not 15 s a walk: the cardinal rule, no multiplier Classic lacks (the owner, 2026-11-30, accepting the planner's recommendations).
- The loot window's stood time counts once, at the walk's rate, before the rest decision.
- The dungeons' rest (`dungeon.restTo`, `run.ts`) is unchanged; the stale comment and docs are corrected.

## Measured
Measured by the pipeline on its runners, this branch against its base (same seeds), beyond the seeds' noise. Only the metrics that moved are listed; the pipeline's comparison did not give the per-class climb, so no per-class reading is made here.
- **climb** (244 metrics, 5 moved): `climb.zonesH` 194 → 203 h (+5.1 %); levels 1-10 29.7 → 26.5 min/level (-10.9 %); 41-50 342 → 363 (+6.1 %); 51-60 348 → 384 (+10.3 %); `climb.mount.gain` -0.04 → -0.03 share. No stall seen in the moved metrics.
- **zone** (11 metrics, 5 moved): `zone.solo.xpMin` 108 → 116 XP/min (+7.5 %); `zone.shop.xpMin` 108 → 116 (+7.9 %); `zone.solo.sinks` 0.41 → 0.33 share (-20 %).
- **combat** (378 metrics): none moved. **dungeons** (85) and **routes** (445): none moved, so the change did not leak into `run.ts`.
- Meals, drinks and gold on food were not read separately: no such metric moved beyond the noise in the pipeline's list.

## Open
- The per-class climb, the meals and drinks and the gold on food were not read: the pipeline's measure compares only the report's metrics, and a per-class reading needs the climb's own JSON on both sides, which a build run cannot produce (the climb is heavy and never run by the builder). No issue could be filed from the build (no `gh`); the reviewer or QA should read them from `local/workflow/main-vX.Y.Z-climb.json` against the branch's climb and file the follow-up if a class stalls.
