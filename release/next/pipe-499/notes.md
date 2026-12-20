## Summary
- Real monsters by place: each spawn point respawns on its own rolled delay, packs fight together, trips cross zones and fight what they meet, the path avoids camps that out-level the hero, nodes are met where they grow and shown on a gatherer's minimap.
- Adds `pack fights/h` and `pack deaths/h` to the climb's quests-by-bracket table.
- Closes #499

## Decisions
- (Game Designer, autopilot, #499) Any up point within `assistYd` (10) joins a pack: the world has no factions or `creature_linking`; a recorded approximation.
- (Game Designer, autopilot, #499) `route.avoid` is a project lever, tuned only from measured deaths; no XP multiplier.
- (Game Designer, autopilot, #499) Skulls are refused by the planner only; an order of the player's is not.
- (Game Designer, autopilot, #499) The pack counts in the balance block are read off the zone's fight, not a saved stat.

## Open
- Import the creatures' faction and `creature_linking` so packs match Classic's (follow-up issue to be filed by the pipeline).

## Measured
First measure (before the path fix below): a level-1 hero died 14 times per 10 min and gained 1.5 XP/min (base 71). Cause found: the path's smoothing (`smooth` in `src/sim/zone/path.ts`) straightened the route back through the camps the search had gone around, so the danger cost had no effect, and the hero walked into level 5-6 owls at level 1 and died on the same camp again and again. Fixed: a shortcut never crosses a cell the danger cost marks, and the danger radius is the aggro range plus one cell (the smoothed line can graze a cell's edge). A level-1 druid (seeds 1 to 3) now gets through 10 min without meeting them.
A second measure of `zone`, `zone-grouped`, `outing-length` and `climb` was asked after the fix; its numbers are to be written here.
