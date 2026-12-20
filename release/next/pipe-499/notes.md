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
Pending: the comparison with `balance:main` of the merge-base (`zone`, `zone-grouped`, `outing-length`, `zones`, `climb`) is requested in `.pipeline/measure.json`.
