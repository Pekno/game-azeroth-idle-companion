## Summary

- Step 1 of the zone loop rework: **places**, a pure data layer with no behaviour change. `src/sim/zone/places.ts` gives, for a quest, where each of its steps (the giver, every goal, the ender) is done, from the content as it is: `questPlaces`, `nextStepPlaces`, `zonesOf`, `mapsOf`, `spotsIn`, `reachOf`, `placeCensus`. A step the dump gives no place for is `unplaced`, one with no place by nature (`bring`, `standing`) is `free`; nothing is guessed.
- `placeSpots` and `remotePlace` (`walk.ts`) and `questTargets` (`mobs.ts`) take an optional zone (the hero's by default): their callers read what they read before. `tests/unit/climb-replay.test.ts` passes with its pinned hash unchanged.
- `node tools/quest-places.ts` and `tests/unit/quest-places.test.ts` count the world's steps by kind and by where they stand against the quest's listed zone (the table is in `docs/sim/outing.md`): about a quarter of the quests have a step outside their listed zone, nearly all of them the giver or the ender; the goals are worked in the listed zone.

Closes #339
Closes #326

## Decisions

- Automatic travel is on by default (the owner, 2026-12-13: « Yes land it with auto travel on by default »): without the round-trip errands a hero with it off never reaches the hand-ins that stand in other zones. A save that stored the box keeps it; one with none takes the default.
- The pace is accepted (the same answer, after being shown 275 h against 248 h): the loop climbs in 275 h against main's 247.7 h, 7 of 8 seeds at 60 against 8 of 8; step 5c's walk and offer variants did not close the gap (see Rejected).
- The places are read from `QuestDef.at` and each goal's `at` only; no fallback to the zone's monsters (the importer's goal `at` covers every kill and drop the dump can place).
- `src/sim/zone/route.ts`: `tripTo(g, dest: ZoneDef | PlaceAt): Trip | null` (lead, legs, time, fare), `planZoneRoute`, `routeFrom` (one Dijkstra by time, the lower fare breaking a tie, over the start, the goals, the known masters and each ridable ship's pier). A zone change now plays that route in the `fly` leg (flight, wait at the dock, crossing, walk), saved in `OutingSave.travel.route` (sanitizer `routeV4`); the fare is paid once at take-off (`route.paid`); a hero who cannot pay walks.
- `SaveV4.taxi` (`Player.taxi`, `save/sanitize/taxi.ts`, no bump): the discovered masters; a new hero knows his zone's; landing learns the zone's masters and the ones near a walked leg (`flight.discoverYd`).
- Ported from the flight-trips tree: the network index and `zoneNodes`/`learned` (`src/sim/flights.ts`), the `taxi` field and sanitizer, discovery, the fare at take-off, the docs page and the test ideas. Left: `journey.ts` (`hop`, `roundTrip`, `plan`), `relocate.ts`, the round-trip batching, `workZones`, the removal of `Z.travelMs`, and the mount shortening a flight.
- The ground between zones is a straight line at the run speed over `roadK` (`groundMs`, one function, replaceable): main has no cross-border join of the walk grids. Teldrassil is an island (`CONFIG.zone.flight.islands`): ship only.
- A zone change cannot be redirected once the route has begun; a pair no route serves (a Horde hero to Teldrassil) and a world with no positions fall back to the flat flight.
- Cost of `tripTo`: about 1.5 to 4 ms a call cold, 0.04 to 0.09 ms warm; the 39 zones priced cold in 57 to 166 ms.
- `climb-replay`'s hash is re-recorded (the zone changes are priced by real routes and masters are discovered).
- `e2e` step 12 gives its troll the Horde's masters and the fare so the flight is flown (a hero who knows none walks, and the tracker says so).

## Measured

The climb, 8 seeds x1, `npm run balance -- --blocks climb`, against `main-v0.196.1@6ce9e52a25-climb.json` (same seeds, deterministic):

| | main | step 2 |
|---|---|---|
| hours to 60 (mean, range) | 247.7 (228.4 - 291.3) | 277.8 (261.5 - 300.0) |
| level reached | 60.0 (60.0 - 60.0) | 59.9 (59.0 - 60.0) |
| stuck seeds | 0 | 0 |

Per ten levels, zone changes a seed played as routes (mean of 8 seeds):

| levels | changes | route min | flights | flight min | boats | dock wait min | walk min | fares (copper) | walked broke |
|---|---|---|---|---|---|---|---|---|---|
| 1-10 | 0.6 | 6.0 | 0.0 | 0.0 | 0.4 | 0.5 | 4.8 | 0 | 0.0 |
| 11-20 | 4.8 | 57.9 | 4.4 | 11.2 | 3.4 | 9.5 | 31.2 | 606 | 0.1 |
| 21-30 | 12.1 | 145.0 | 13.8 | 43.6 | 6.5 | 17.0 | 73.3 | 4,920 | 0.4 |
| 31-40 | 23.0 | 290.9 | 23.9 | 103.8 | 13.8 | 33.1 | 129.3 | 15,881 | 0.0 |
| 41-50 | 30.6 | 345.7 | 41.8 | 183.8 | 18.1 | 41.1 | 88.3 | 39,198 | 0.0 |
| 51-60 | 26.5 | 347.4 | 40.1 | 195.6 | 19.4 | 51.0 | 66.6 | 58,310 | 0.0 |

The climb is 12 % slower (+30 h): about 19 h of route time in all by level 60 and fares (the 41-60 hero pays 40-58 silver a bracket), the rest the slower quests per hour (the 31-60 bands read 2.0-2.1 quests an hour against 2.4). Information for step 3: one seed hit the 300 h cap at 59.

### Step 3: the planner (#339)

Decisions:
- One planner, `bestWork(g)`: for each zone he can fight in, the XP of the hand-ins whose ender stands there, of the held quests worked there and of the offers a giver there makes, over the trip (`tripTo`, 0 where he stands) plus a work estimate. He stays while the work here holds, leaves only for a zone that pays 25 % more an hour, and goes to `suggestZone` when there is no work anywhere. The quests' round trips (`errand.ts`, the `trip` leg, `travel-memo.ts`) and the old zone-change rule are gone.
- `fightable` is the level band and not having died out of the zone; the doll is not tested (a hero's gear sits at 0.4-0.65 of a green doll at 20-30 and he plays there at 1-2 deaths an hour; the first version tested it and held a level-22 hero in the Barrens for hours with seven quests he could not deliver).
- Town hand-ins: in a zone he cannot fight in a hand-in counts when the ender stands within `walk.trip.capitalYd` (250 yd) of the flight master he lands at; nothing else of that zone counts.
- A hero who keeps dying does not loop: `death.outingMax` (3 deaths in an outing) sends him home and loses the zone for 2 levels; `outing.dryMax` (3 outings in a row in a zone with no XP) does the same.
- A landing clears the decision (he came for the work there); asked on the quay the planner priced the two zones from different places and traded him back and forth (1,785 zone changes in one seed).
- `skulled` is judged from the quest's own zone, and a delivery whose ender is in another zone is met as it is taken (a trace: 22 hours in Alterac with a delivery for Dun Morogh counted as two minutes of work).
- Estimate: `workK` 1.4 / 2.5 / 2.1 (levels 1-10 / 11-20 / 21+); measured played over estimated is 1.0, 1.0-1.4, 1.2-1.4 per bracket, a seed within about 30 % of its bracket's.

Measured (the climb block, 8 seeds, three runs of step 3 against main v0.196.1 = 247.7 h, level 60 on every seed):
- run 1 (before the dry-outing guard and the quest-zone `skulled`): level 38.6 (27-49) at 181 h, 7 seeds stuck (27 / 30 / 44).
- run 2 (guards in): level 53.6 (46-59) at the 300 h cap, none stuck; traces of the slow seeds show 22-48 h of `stay` with a delivery held for another zone (fixed above).
- run 3 (final): level 58.1 (53-60), 295.8 h mean (285-300 h), 0 stuck. Quests an hour by bracket 6.9 / 4.3 / 3.2 / 1.9 / 1.4 / 1.8 against main's 7.4 / 4.5 / 3.2 / 2.4 / 2.4 / 2.4; deaths an hour 1.6 / 1.5 / 1.2 / 1.4 / 1.1 / 0.5 against 1.6 / 3.4 / 1.2 / 1.8 / 1.5 / 1.1.
- Zone changes a seed per bracket (11-20 ... 51-60): 32 / 51 / 70 / 82 / 91; flights 29 / 58 / 82 / 102 / 116, boats 13 / 18 / 27 / 37 / 43, decisions 168 / 248 / 400 / 482 / 364, idle hours 0.5 / 0.3 / 0.8 / 0.6 / 1.0. Against a guides' yardstick (about 15-18 flights per ten levels, 17-18 boats, 3-4 steps a flight) the loop flies four to six times as often from 21 on.
- Where the hours go (a trace, seed 1, to 200 h): walking between steps 41 %, fights 21 %, flights and boats 17 % (7 % in the early traces), the inn 8 %, rest 4 %, dead 4 %.

The 150-200 h target is not reached: after step 5a the loop is 11 % slower than main (275.3 h against 247.7), not faster.

### Step 5a: the horizon (#339, tuning)

Rule: plans are compared over one horizon `H` = 30 min (about two outings; a far zone's trip is then a real share of it). A zone's gain = nothing during the trip, then the base pace (a kill of the zone's level every 100 s, `mobXp`, all the time he is not travelling, a quest's kills being kills) plus the zone's quest XP at its own pace until its work runs out or `H` does. Staying is the same with no trip and is always a plan. He goes when the best zone beats staying by 10 %. Worth is what the sim pays at his level (`questXp` / `questXpOf`: Classic's decay to 10 %, which the sim does apply). An offer listed in another zone is worth nothing to the zone where its giver stands and is taken only when that zone is the planner's next best. A full log puts off the met quest of least XP whose ender stands elsewhere.

First attempt failed and is kept as a lesson: with the base pace counted only after the work ran out (grind as a fallback) quests paid less than grinding on the estimate (4,400 XP/h of quest against 7,500 of kills at level 33), so he stayed and ground (level 38-46 at 200 h, 0.2 quests/h, inn 26 % of the time). The kills of a quest are kills: the base pace belongs to the whole span.

Base pace: 32-39 kills an hour of outing time on the traces (levels 11-50, 91 to 1,623 outings a bracket), against 36 assumed; at levels 1-10 it is 51-55 (the first levels' fights are shorter), so level 1-10 is under-valued by about a third, which does not change a decision there (the zones are near).

Measured (the climb block, `zone-loop-s5a.json`, 8 seeds, main = 247.7 h and level 60 on every seed; step 3 final = 295.8 h, level 58.1):
- Level 59.8 (58-60) in 275.3 h (259.9-300): seeds 1-8 in hours 259.9 / 283.6 / 296.5 / 300.0 (level 58) / 271.1 / 261.8 / 264.1 / 265.6. **The bar (every seed at 60, hours at or under 247.7) is not met**: 7 of 8 reach 60, the best seed is 12 h over main.
- Minutes a level, ours against main's, by bracket: 32.3 / 113.6 / 205.0 / 344.4 / 480.4 / 543.1 against 30.6 / 122.1 / 206.9 / 329.7 / 396.1 / 445.5. The loss is entirely at levels 41-60 (+21 %, about 14 h in each of the two last brackets); up to 40 the climb is main's pace.
- Zone changes a seed per bracket (11-20 ... 51-60): 11.5 / 22 / 25.5 / 40 / 53.5 (step 3: 32 / 51.5 / 70 / 81.5 / 91); flights 8 / 20 / 28 / 43 / 65; boats 4 / 6 / 8 / 11 / 24; hearthstone uses 15 / 29 / 50 / 70 / 64; quests handed in per zone change 8.5 / 4.2 / 3.5 / 2.8 / 2.6 (step 3: 3.1 / 2.3 / 1.7 / 1.5 / 1.6).
- Quests an hour by bracket 6.8 / 4.8 / 2.7 / 1.5 / 1.4 / 1.7 (main 7.4 / 4.5 / 3.2 / 2.4 / 2.4 / 2.4); deaths an hour 1.9 / 1.7 / 1.2 / 1.6 / 1.4 / 0.7; mean log 3.1 / 8.6 / 9.9 / 12.7 / 15.3 / 16.9; put off 3.9 / 6.1 / 6.1 / 14.9 / 40.9 / 64.9.
- Time shares of a bracket (walking between steps / fighting / travelling / the inn): 50 / 33 / 5 / 6 (1-10), 58 / 22 / 7 / 7, 52 / 26 / 7 / 9, 43 / 32 / 6 / 12, 42 / 34 / 7 / 10, 38 / 37 / 10 / 6 (51-60).
- The guards, a seed's mean firings a bracket (11-20 ... 51-60): outing deaths 2.4 / 2.9 / 2.5 / 4.9 / 0.8 and a zone lost for no XP (`dryMax`) 0 / 0 / 0 / 0 / 0: with the horizon rule `dryMax` fired 0 times on 8 seeds in the climb (kept, as a safety net). The landing's clearing of the decision is counted at every landing (it is the rule of a landing; whether the horizon rule alone would stop the quay's ping-pong was not tested).
- The log, classified on seed 4 at levels 39 to 56 (traces): 10 to 18 of the 17-20 quests held are met quests of zones far below him (Teldrassil, Westfall, Elwynn, Dun Morogh, Hillsbrad: 10 % of their XP now, none worth a flight), plus 2 to 9 carried ones listed in a zone he is not in (Eastern Plaguelands, Stranglethorn Vale); before the log's room rule 15 to 18 of 20. A full log took no offers: that was the cause of the 1.3 quests an hour at levels 31-50. The room rule cured part (seed 4 at 200 h: level 48 against 45); the carried offers still stay for hours when he does not go to their zone.
- The estimate above level 30 was measured (played time less its flights over the quests handed in, against the estimates): 1.0 (1-10), 0.9 (11-20), 1.4 (21-30), 2.6 (31-40), 1.6 (41-50), 1.3 (51-60), seeds spread 1.5 to 4.2 at 31-40. `workK` is left as it is: at 31+ about three quarters of the XP comes from kills, so the time per quest hand-in is mostly grind time and the ratio does not measure the quests' work; the horizon rule needs the work only for the quest XP's pace.

The walking share (42-58 % of the time between steps), as facts, nothing changed: see the report to the coordinator.

### Step 5b: the horizon's length (#339, tested and kept)

The hypothesis: over 30 minutes a far zone's trip (10 to 23 minutes at 41-60) eats the span, so going never wins, the met quests wait for enders he never flies to, and `roomMaker` throws them out. Tested on seed 1 at levels 42-45 (`node tools/zone-trace.ts --seed 1 --from 120 --to 135 --horizons 30,60,120,240`, 117 decisions):

| H (min) | decisions that go | note |
|---|---|---|
| 30 | 13 | |
| 60 | 77 | the destination is Feralas (trip 11-23 min, work 98-157 min, worth 12-20k XP), almost never a met quest's ender: the zones chosen hold 9-14 hand-ins of 3-4k XP in all |
| 120 | 91 | |
| 240 | 94 | the answer no longer moves from 120 up |

Confirmed on the choice, refuted on the play. A longer span does go more often, but it plays worse:

| Rule | levels at 150 h, 8 seeds | note |
|---|---|---|
| H = 15 min | 42.8 | |
| H = 30 min (5a) | 45.4 | kept |
| H = 3 x the trip to the richest other zone, 30 to 120 min | 44.3 | climb 284.6 h (262.9 - 300.0), 6 of 8 at 60; zone changes 31.5 / 47.5 / 61.5 at 31-40 / 41-50 / 51-60 for 25.5 / 40 / 53.5 at 30 min |
| H = 120 min flat | levels 11-30 about a tenth slower on the 100 h traces (trips of 2-8 min, whose work is short) and a level-17 seed that ended in a grey Elwynn Forest with every zone of its band lost | not run as a climb |

So `horizonMs` stays 30 minutes, with its table in `config/zone.ts`. The hypothesis's second half is also small: the met quests a full log put off are 0 / 0 / 0 / 3.6 / 3.8 / 5.9 a seed per bracket (levels 1-10 ... 51-60), worth 0 / 0 / 0 / 794 / 642 / 1,909 XP at the hero's level then (metrics `plan.putoff.met`, `plan.putoff.xp`). A level at 41-50 is worth far more than a bracket's put-off XP: the quests thrown out are grey ones (their enders are in zones of levels 20-30), and a met quest already counts at its present XP (`questXp`) in the plan.

What 5b added: `pardonOldest` (danger.ts), the first zone a hero lost is given back at the decision when none of his level's zones that is not the enemy's is left (the 100 h traces of the 120-minute rule found a level-17 seed with five zones lost, standing 45 hours in a grey Elwynn Forest; it never fires in the 5a climb); the metrics `plan.putoff.met`, `plan.putoff.xp`, `plan.travel.h`; `zone-trace --horizons a,b,c`.

Climb 2 of 2 (`zone-loop-s5b2.json`, the final code) equals 5a seed for seed: 275.3 h (259.9 - 300.0), 59.8 levels. Hours on the zone changes' routes a seed, per bracket (1-10 ... 51-60): 0.26 / 1.29 / 2.52 / 3.18 / 5.22 / 8.22, 20.7 h in all, against a gap to main (247.7 h) of 27.6 h: three quarters of the gap is travel being real (main's change is a flat 6 s flight and its errands price a capital at 250 yd). By bracket the gap is 31-40 +2.4 h with 3.2 h of travel (the rest of the loop is slightly faster), 41-50 +14 h with 5.2 h, 51-60 +16 h with 8.2 h: travel explains about a third of the 41-50 gap and half of 51-60; the other half is quests per hour (1.4-1.7 against 2.4).

### Step 5c: the walk and the offers (#339, tested and kept as 5b2)

Eight-seed climbs against the base 5b2 (275.3 h, 7 of 8 at 60) and main (247.7 h, 8 of 8); the JSONs are local/workflow/zone-loop-walkA1.json, -walkA.json, -walkB.json, -walkC.json, -s5c1.json, -s5c2.json, -s5c3.json.

| Variant | mean hours | at 60 | other |
|---|---|---|---|
| Walk A, the nearest monster types instead of the draw within 150 yd | 293.1 | 2 of 8 | mean yards a fight 120 -> 167 at 41-50 |
| Walk A, stricter variant | 300.0 | 0 of 8 | |
| Walk B, home only for a reason | 269.4 for the 7 that finish, against 277.3 for the same seeds in 5b2 (-3 %) | 7 of 8 | deaths an hour +35 to +50 %, one seed stuck at 29 |
| Walk C, A and B together | 276.7 for the 6 seeds not stuck | 5 of 8 | two seeds stuck |
| 5c1, an offer only if its ender stands where it is worked or where he is | 297.2 | 3 of 8 | quests an hour at 41-50 halve (0.9) |
| 5c2, plans compared over 120 min when nothing is left here | 280.9 | 6 of 8 | more zone changes and travel at 31-40 |
| 5c3, the same over 60 min | 280.8 | 7 of 8 | the same |

What the log holds at 41-60 (15-17 quests): about 9 met quests whose ender stands in a far, grey zone (for example Guardians of the Altar, Winterspring to Teldrassil, 4,800 XP, held 54 h; Seeking Spiritual Aid, Felwood to Durotar), about 4 open ones listed elsewhere and about 1 open here. He never goes: a 10-23 min trip costs 1,600-3,700 XP of grinding at level 45 (a monster is worth 270 XP, about 9.7k XP an hour) and the hand-in pays less; main handed these in through a flat 6 s flight. The log being full does not block offers (the room rule frees a slot). Two decisions in three at 41-60 find nothing to hand in or work here.

Of the 27.6 h gap to main, real travel is 20.7 h; the rest is quests an hour (1.4-1.7 against 2.4), the far hand-ins above.

Also in 5c: a unit test that a level-29 hero with every band zone scarred still gets a zone with a positive pace (zone-plan.test.ts); no behaviour change.
## Rejected

- **Walk A, the nearest monster types instead of the draw within 150 yd** (293.1 h, 2 of 8 at 60; the stricter variant 300 h, 0 of 8): he walks farther (mean yards a fight 120 -> 167 at 41-50).
- **Walk B, home only for a reason** (269.4 h for the 7 finishers against 277.3 h for the same seeds, -3 %): deaths an hour +35 to +50 %, one seed stuck at 29.
- **Walk C, A and B together**: two seeds stuck, the six others 276.7 h.
- **5c1, an offer taken only if its ender stands where it is worked or where he is** (297.2 h, 3 of 8): quests an hour at 41-50 halve (0.9). A quest is worth taking even with a far ender.
- **5c2 / 5c3, plans compared over 120 / 60 min when nothing is left here** (280.9 h, 6 of 8 / 280.8 h, 7 of 8): more zone changes and travel at 31-40, and no better than 5b2 beyond the seeds' noise (about ±10 h).
## Open
- The late brackets (31-60) run at 1.4-1.9 quests an hour against main's 2.4, with 70-90 zone changes a bracket: the planner still moves him for quests worth little (a grey offer in a low zone scores high because its work is estimated at two minutes). Next: price a hand-in and an offer by the XP the level would pay now (a grey quest's XP is small), cap the zone changes of a bracket, and make the walk between steps (41 % of the time) shorter, which is the loop's biggest sink and not the planner's.
