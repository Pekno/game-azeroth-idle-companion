## Summary
- Real monsters by place: each spawn point respawns on its own rolled delay, packs fight together, trips cross zones and fight what they meet, the path avoids camps that out-level the hero, nodes are met where they grow and shown on a gatherer's minimap.
- Adds `pack fights/h` and `pack deaths/h` to the climb's quests-by-bracket table.
- Closes #499

## Decisions
- (Game Designer, autopilot, #499) Any up point within `assistYd` (10) joins a pack: the world has no factions or `creature_linking`; a recorded approximation.
- (Game Designer, autopilot, #499) `route.avoid` is a project lever, tuned only from measured deaths; no XP multiplier.
- (Game Designer, autopilot, #499) Skulls are refused by the planner only; an order of the player's is not.
- Planner consequence of step 11: a level-20 hero in the Barrens with no quest left no longer sets off for another zone at once, because the trip's fights are priced; he sets off once the zone is grey. `quests-list.test.ts` therefore runs that case at level 30. This is the planner's price at work, not a loosening.
- Path consequence of step 6: a level-1 or level-5 hero's Durotar → Barrens trip now meets nothing (the path goes round every camp); level 10 and up meet packs. `trip-fights.test.ts` uses a level-10 hero for the « low hero » cases. The gray-monster path test sits in `walk-grids.test.ts` (where the grid helpers are), not `route-steps.test.ts`.
- (Game Designer, autopilot, #499) The pack counts in the balance block are read off the zone's fight, not a saved stat.

## Open
- The offline summary (`docs/sim/offline.md`) does not yet count a trip's fights, deaths or a trip given up (autopilot answer 5): not built in this branch, to be filed as a follow-up issue by the pipeline.
- The minimap's node marks have no hover (the canvas has no hit areas), so a node's name is not shown (autopilot answer 6): needs a decision on how a minimap mark gets a tooltip, follow-up issue to be filed by the pipeline.
- The climb's table has no trip-deaths-apart-from-outing-deaths line (autopilot answer 7): the pack deaths/h are there, a trip's deaths are counted among them when they are in a pack; a separate line is to be added.
- The climb stalls from level 21 (3 seeds in 4 stuck, bracket 21-30 at 5378 min/level, see `## Measured`): a real stall, not a pace to accept. To decide: the packs without a faction check, the zone lost after 3 deaths, the `avoid` cost. A follow-up issue to be filed by the pipeline.
- `zone-plan.test.ts` « always names a zone… »: a cold `planWork` at level 60 now takes about 3 s (the planner prices every candidate trip's fights, and the paths' danger overlay is built per level); the test's timeout is raised to 90 s (16 plans, 24 s in all). A 3 s first plan at level 60 is worth a look.
- Import the creatures' faction and `creature_linking` so packs match Classic's (follow-up issue to be filed by the pipeline).

## Measured
First measure (before the path fix below): a level-1 hero died 14 times per 10 min and gained 1.5 XP/min (base 71). Cause found: the path's smoothing (`smooth` in `src/sim/zone/path.ts`) straightened the route back through the camps the search had gone around, so the danger cost had no effect, and the hero walked into level 5-6 owls at level 1 and died on the same camp again and again. Fixed: a shortcut never crosses a cell the danger cost marks, and the danger radius is the aggro range plus one cell (the smoothed line can graze a cell's edge). A level-1 druid (seeds 1 to 3) now gets through 10 min without meeting them.
Second measure (after the fix), `zone`, `zone-grouped`, `outing-length`, `climb`, against base `696fd93`, noise = beyond the seeds' spread:

| Metric | Base | Branch |
|---|---|---|
| zone.solo.out10 (deaths/10 min, level 1) | 1.25 | 1.08 (-13 %) |
| zone.solo.sinks / grouped.sinks (share) | 0.14 / 0.20 | 0.16 / 0.22 |
| zone.grouped.levelPerMin | 0.11 | 0.12 |
| outing-length sinks (invite 15/20 min, default 20) | 0.18 / 0.19 / 0.13 | 0.28 / 0.29 / 0.21 |
| climb.stuck (share of seeds) | 0.00 | 0.75 |
| climb.simReached (level reached in the sim's hours) | 52.8 | 39.1 |
| climb.halfwayLevel.sim | 39.7 | 28.1 |
| climb.zonesH (h) | 364 | 1342 |
| climb bracket 21-30 / 31-40 / 41-50 / 51-60 zones (min/level) | 426 / 666 / 485 / 487 | 5378 / 941 / 872 / 755 |

Reading: the first levels no longer die on the same camp (level-1 deaths down 13 %), but from level 21 on the climb stalls: 3 seeds in 4 get stuck, the 21-30 bracket takes 12x longer, and the sim's seeds reach about level 39 instead of 53 in the hours given. Likely cause: packs (every up point within 10 yd joins, with no faction check, so packs are larger than Classic's), skulls no longer skipped on the route, and the death caps (1 an objective, 3 an outing, the zone lost for 2 levels) binding far more often. Nothing was softened (the owner's word) and no lever was retuned in this run; the pack fights/h and pack deaths/h lines of the climb's bracket table are in place to tell the packs' share. The climb's own rows give hours to 60 (`simReached`, `halfwayLevel`) and seeds at 60 (`stuck`). The pack fights/h count is a floor: the block samples once per simulated second. Not measured: `zones`, the `offline` block (heavy, at the cut).

Third measure (the climb, this branch `14c2cca` against base `696fd93`, 8 seeds, mean (sd), n = seeds that reached the bracket): the hero's deaths an hour in every fight, and the fights and deaths against a pack of 2 or more (the base has no pack lines: its fights are single).

| Bracket | deaths/h base | deaths/h branch | pack fights/h | pack deaths/h |
|---|---|---|---|---|
| 1-10 | 0.88 (0.70) | 4.28 (2.93) | 5.79 (3.64) | 1.46 (0.66) |
| 11-20 | 2.41 (0.70) | 5.59 (3.17) | 3.86 (2.41) | 1.38 (0.59) |
| 21-30 | 1.67 (0.30) | 6.93 (3.42) | 5.10 (2.25) | 4.36 (2.55) |
| 31-40 | 1.86 (0.43) | 5.59 (3.78), n 7 | 4.18 (2.58) | 2.74 (2.78) |
| 41-50 | 1.48 (0.39) | 3.33 (0.98), n 3 | 3.10 (1.88) | 0.72 (0.50) |
| 51-60 | 1.07 (0.69), n 6 | 3.47, n 1 | 1.61, n 1 | 0.77, n 1 |

Reading: deaths an hour rise 2 to 4 times in every bracket, beyond 2×SE except 51-60 (one seed). Pack fights are 3 to 6 an hour, and packs account for most deaths in 21-30 (4.4 of 6.9 an hour), where the climb stalls; in 1-10 they are a third. Hours to 60 and seeds at 60 are the climb rows above (`simReached` 39.1, `stuck` 0.75): no seed in the sim's hours reaches 60 as a rule. Nothing was softened; the stall is listed under `## Open`. The trip's deaths are not split from the outing's (open).
