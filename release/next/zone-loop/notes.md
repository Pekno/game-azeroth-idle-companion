## Summary

- Step 1 of the zone loop rework: **places**, a pure data layer with no behaviour change. `src/sim/zone/places.ts` gives, for a quest, where each of its steps (the giver, every goal, the ender) is done, from the content as it is: `questPlaces`, `nextStepPlaces`, `zonesOf`, `mapsOf`, `spotsIn`, `reachOf`, `placeCensus`. A step the dump gives no place for is `unplaced`, one with no place by nature (`bring`, `standing`) is `free`; nothing is guessed.
- `placeSpots` and `remotePlace` (`walk.ts`) and `questTargets` (`mobs.ts`) take an optional zone (the hero's by default): their callers read what they read before. `tests/unit/climb-replay.test.ts` passes with its pinned hash unchanged.
- `node tools/quest-places.ts` and `tests/unit/quest-places.test.ts` count the world's steps by kind and by where they stand against the quest's listed zone (the table is in `docs/sim/outing.md`): about a quarter of the quests have a step outside their listed zone, nearly all of them the giver or the ender; the goals are worked in the listed zone.

Closes #339
Closes #326

## Decisions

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

The 150-200 h target is not reached: the loop is 19 % slower than main, not faster.

## Open
- The late brackets (31-60) run at 1.4-1.9 quests an hour against main's 2.4, with 70-90 zone changes a bracket: the planner still moves him for quests worth little (a grey offer in a low zone scores high because its work is estimated at two minutes). Next: price a hand-in and an offer by the XP the level would pay now (a grey quest's XP is small), cap the zone changes of a bracket, and make the walk between steps (41 % of the time) shorter, which is the loop's biggest sink and not the planner's.
