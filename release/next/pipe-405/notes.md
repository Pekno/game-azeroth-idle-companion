## Summary

- In Feralas, an Alliance hero always takes the Feathermoon ferry between the mainland and the isle, and never swims the channel, whatever the swim would cost. A Horde hero, a ghost and the `dry` routes are unchanged.
- « Either side » is read from the walk grid's dry pockets (`dryPocketAt`, `src/sim/zone/path.ts`): the boat is forced only between the pockets of the two piers.
- A hero already in the water swims to the nearest dry cell first; the walk from the landing pier is dry unless the target stands in water; with no pier or no way to it, the old quicker-of-two rule applies.

Closes #405

## Decisions

- The owner, on the issue: « Alliance: ferry only ».
- A hero already in the water swims to the nearest dry cell, whatever the side, and takes the ferry from there if his target is across (Game Designer, autopilot, #405).
- The ferry is forced only when one end is in one pier's dry pocket and the other end in the other's: stricter than « the dry route is null but the wet one exists », so no grid artefact becomes a gate, and it costs no failed search (Game Designer, autopilot, #405).
- Feralas gets slower for the Alliance and nothing is retuned: the balance references measure, they don't gate (Game Designer, autopilot, #405).
- The walk from the landing pier does not try a dry search first when the target stands in water, where the plan's wording was « dry first, wet when the dry one is null »: the result is the same, and a failed dry search walks the whole grid.

## Measured

The `climb` block, this branch (`4ba82fa`) against its base `d820b2e`, same seeds (8), on the pipeline's runners: 1165 metrics compared, 3 moved beyond the noise (the two hour and pace lines below, and `climb.mount.gain`, -0.02 share on both sides at the report's rounding).

| Measure | Before | After | Beyond the noise |
|---|---|---|---|
| Climb 1→60 at the zones' rates (`climb.zonesH`) | 420 h | 459 h (+9.1 %) | yes |
| Levels 41-50 at the zones' rates (min/level) | 577 | 807 (+39.8 %) | yes |
| Time gained by the mount (`climb.mount.gain`, share) | -0.02 | -0.02 | yes, though the same at the report's rounding |
| Simulated climb, mounted (`climb.mount.hours`) | 285.6 h | 286.1 h | no |
| Ferry crossings, 41-50 (`walk.ferry.n`) | 32.5 | 111 | no: the spread between seeds is larger than the mean |
| Waiting at the pier, 41-50, minutes (`walk.ferry.wait.min`) | 17 | 293 | no: the spread between seeds is larger than the mean |
| Yards swum in zone:357, 41-50 | 117,600 | 11,500 | no: the spread between seeds is larger than the mean |
| Yards swum in zone:357, 31-40 | 11,200 | 450 | no: the spread between seeds is larger than the mean |

The `walk.*` lines are means per seed of the climbs without dungeons, and their spread between seeds is larger than the mean (only some seeds level in Feralas), so none of them counts as a move on its own. The wait comes to about 2.6 minutes a crossing (0.5 before). Nothing is retuned (Game Designer, autopilot, #405). The move of the 1→60 time at the zones' rates is large and is reported to the owner before landing, as the issue asks.
