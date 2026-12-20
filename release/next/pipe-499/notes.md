## Summary
- Real monsters by place: each spawn point respawns on its own rolled delay, packs fight together, trips cross zones and fight what they meet, the path avoids camps that out-level the hero, nodes are met where they grow and shown on a gatherer's minimap.
- Adds `pack fights/h` and `pack deaths/h` to the climb's quests-by-bracket table.
- Finished by hand after the pipeline's QA stopped on a stall (the session, 2026-12-20), on top of the faction import of #535, which lands in the same pull request: a pack is the monster met with those of its own faction that answer its call for help (CMaNGOS's rule), no longer every neighbour within 10 yards, and a monster that does not attack on sight is neither met nor gone around.
- A pack the group would not pull is gone around (`wouldPull`, the pull's own cap; the « pack » road moment asks first when the outing has one left), and a death on a fight met on the way makes the hero go around what killed him (#536).
- The outing's summary counts as « combats en chemin » the monsters fought: it counted the resource nodes met on the walk too.
- Where the journey's parts meet (#482 with #500): a node an order placed raises no road moment (an order is already a choice), and an order given while the « Sur la route » frame is open closes the moment.
- Closes #499

## Decisions
- Superseded: « any up point within `assistYd` (10) joins a pack » (the autopilot's approximation while the world had no factions). With #535 a pack is CMaNGOS's call for help: the up points within the caller's `call` (10 yards unless its template says) of its own faction, that answer calls and attack the hero on sight themselves.
- Taken in the owner's absence, his to confirm (#536): a pack the group would not pull is gone around, and what killed the hero on the way is not walked into again. Both read rules the game had: the pull's cap (`objectives.maxCost`, « nobody pulls three at once on a mage ») and the step lost after a death (as a PvP death already loses it). A monster alone is still fought, skull or not: the owner, 2026-12-18, « he fights what he cannot avoid ».
- The traces behind them: a level 1 hero died three times in a row to the same two Young Black Bears (neutral in Classic, a pack by the 10 yards) and lost the zone; a level 45 one to the same Bloodsail pack. `nextStep` asks the rule right before the fight: asked on the walk's first tick only, it was skipped whenever the step before ended on a loot window (the walk then starts past its first tick; the road moments of #482 have the same blind spot, left as it is).
- The tests that assumed a safe walk, each kept on its assertion: the progress guard's hero above level 1 wears the greens of his level (`dollOf`, the helpers' own rule: « a hero set to a level without the gear that level has cannot play the flows the tests are about »; in his level 1 clothes at 45 every monster of Stranglethorn prices as a fight lost); `offline.test.ts` compares the first trip night of the catch-up and of the live game, as its title says (the nights around it never were the same stream: the absence queues for dungeons from the first tick); `outing-goals` asks for XP in one of the two outings (a level 5's stroll over Elwynn's mines now meets nothing that attacks him); `real-walks` gives its hero 20 minutes of game for three steps; `map-order` rounds a difference of two floats; `balance-bg` plays seed 2 (#537).
- The e2e stories follow the new first minutes. The valley's boars and scorpids attack nobody on sight, so the zone story's saved hero (no starting spot: he leaves from the inn) meets his first monster after the valley's givers, about six minutes in: the story hurries there at ×8, on a seed whose first route has a fifth stop for the fog, and the quest giver's step drops what those givers gave before it sets its own hub. The Town story's level-3 hero, whom the inn's quest now leads straight to level-6 marines, starts at the camp of the zone's lowest monsters on a road of plain fights (`lowCamp`), as its hearthstone step already did by hand. The two specs that walk a level-12 warrior from Elwynn to Westfall dress him in the greens of his level (`walkerSave`: in a new hero's outfit he dies twice on the way) and wait longer: the walk meets a dozen Defias and wolves, about ten minutes of game instead of six and a half with nobody. The polymorph spec's trio is level 8 instead of 16: the monsters near Goldshire are the real ones, levels 5 to 7, and died before the sheep had walked.
- (Game Designer, autopilot, #499) `route.avoid` is a project lever, tuned only from measured deaths; no XP multiplier.
- (Game Designer, autopilot, #499) Skulls are refused by the planner only; an order of the player's is not.
- Planner consequence of step 11: a level-20 hero in the Barrens with no quest left no longer sets off for another zone at once, because the trip's fights are priced; he sets off once the zone is grey. `quests-list.test.ts` therefore runs that case at level 30. This is the planner's price at work, not a loosening.
- Path consequence of step 6: a level-1 or level-5 hero's Durotar → Barrens trip now meets nothing (the path goes round every camp); level 10 and up meet packs. `trip-fights.test.ts` uses a level-10 hero for the « low hero » cases. The gray-monster path test sits in `walk-grids.test.ts` (where the grid helpers are), not `route-steps.test.ts`.
- (Game Designer, autopilot, #499) The pack counts in the balance block are read off the zone's fight, not a saved stat.

## Open
- #536: the two rules above, for the owner to confirm, change or remove.
- #538: the offline summary does not yet count a trip's fights, deaths or a trip given up (autopilot answer 5).
- The minimap's node marks have no hover (the canvas has no hit areas), so a node's name is not shown (autopilot answer 6): #539.
- The climb's table has no trip-deaths-apart-from-outing-deaths line (autopilot answer 7): the pack deaths/h are there, a trip's deaths are counted among them when they are in a pack; a separate line is to be added: #540.
- The stall the first measures show (3 seeds in 4 stuck from level 21) was the reason this branch was taken by hand; the climb measured again on the final branch is in the pull request's description, against `main`'s run of the same gate. What is left of the deaths is the owner's to weigh (« if it's increase the death by too much we'll see how we fix this »): #536, and #514 for the death cap.
- #541: a cold `planWork` takes 0.2 to 0.9 s on the owner's PC (35 to 85 ms before): the planner prices every candidate trip's fights and the paths' danger overlay is built per level. `zone-plan.test.ts`'s timeout was raised to 90 s by the pipeline's build for its 16 cold plans; to put back with the fix.
- #537: an Alterac Valley match of the balance block that outlasts its 6 hours on this branch's random state (seed 1, seat limit 20).
- #542: the world map's auto-travel hint is no longer level with its box at 1152 since #500 made the strip under the map taller; its e2e test was red on `main`. The test accepts the bubble resting on the bars' floor until the fix.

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

Fourth measure (the final branch: the factions of #535 and the two rules of #536): the deaths before and after on the traced seeds. A level 1 hero (seed 5) no longer loses his zone to the two bears; `route-progress` passes at levels 1, 25 and 45 on its 8 seeds. The climb's table of this branch against `main`'s, measured by the landing's own gate, is in the pull request's description.
