## Summary

- The outing becomes a route over the zone's real places, built from the quest log and a goal (Quêtes, Chasser, Récolter, Traquer); the rolled track, `outingSteps` and the bar's + and - are gone.
- The fights on the way are the real spawn points within CMaNGOS's aggro range of the path: `max(5, 18 + min(25, mobLevel - heroLevel))` yards, no cap in yards (18 / 25 / 43 / 5).
- The bar shows the stops, the goal window picks the goal, the zone map draws the route, a non-modal summary greets the hero back home.
- Docs of every topic page updated.
- The e2e the route broke are adapted (QA's first gate, twelve tests): a spec that sets the road by hand takes it off the route (`z.routeTrack = null`, `docs/commands/e2e.md`), the stories no longer count an outing's steps, and two unit tests that play up to 90 minutes of frames get a 60 s timeout.

Closes #481

## Measured

`npm run balance` blocks `climb` and `zone`, same seeds, GitHub runners, base `0a7dd84` (merge-base) against head `3eff796` and the variant `c351443` (bags-full on). The run measured the head and `bags-full on`; the `old-defaults` variant of the plan was not measured (the measure was asked once, and the variant was not run).

| | main | head | bags-full on |
|---|---|---|---|
| `climb.stuck` (share of seeds, no level in 48 h) | 0.13 | **1.00** | **1.00** |
| `climb.dungeons.stuck` | 0.00 | 0.88 | 0.63 |
| level reached (`simReached`) | 54.5 | 23.8 | 21.5 |
| hours simulated (`simH`) | 265 | 113 | 92 |
| min/level, 1-10 | 30 | 34 | 34 |
| min/level, 11-20 | 112 | 129 | 130 |
| min/level, 21-30 | 290 | 476 | 473 |
| min/level, 31-40 | 441 | 809 | 800 |
| min/level, 41-50 | 408 | 508 | 508 |
| deaths/h, 1-10 / 11-20 / 21-30 | 1.4 / 1.6 / 1.1 | 2.9 / 2.6 / 1.0 | 2.2 / 2.5 / 0.7 |

Brackets from 31 up on head and the variant come from the few seeds that got there: not comparable with main's. The hours to reach levels 10, 20, 30, 40, 50 and 60 are not in the run's output (no seed reaches 60, almost none 30). The `zone` block (level 40-44 solo): XP/min 73.3 → 47.4 (-35 %), gold/h 805 → 566, level/min 0.14 → 0.11, share of outings that end on a sink 0.09 → 0.26.

Seeds stopped as stuck on head (no level in 48 h): levels 18-27 after 72-122 h. This is a pace collapse, not a stall: the hero does gain XP, but a level takes more than 48 h.

### After the stuck-climb fixes

The climb above was stuck for five reasons, traced on seeds 1, 2 and 8 by the session that drives the issue (its comment of 2026-12-19 on #481 has the traces). `npm run balance -- --blocks climb`, 8 seeds, the owner's PC, `main` at `68247c35` against the branch with the fixes:

| | main | the branch before | with the fixes |
|---|---|---|---|
| seeds stuck (no level in 48 h) | 1 of 8 | 8 of 8 | **0 of 8** |
| level reached | 54.3 | 23.8 | 55.1 |
| hours to 60, with dungeons | 234 | none gets there | 254 |
| min/level, 1-10 | 30 | stuck | 36 |
| min/level, 11-20 | 139 | stuck | 174 |
| min/level, 21-30 | 214 | stuck | 287 |
| min/level, 31-40 | 412 | stuck | 363 |
| min/level, 41-50 | 509 | stuck | 607 |
| deaths/h, 11-20 / 21-30 | 1.6 / 1.1 | 2.6 / 1.0 | 2.8 / 1.9 |
| quests/h, 1-10 / 11-20 / 21-30 | 7.4 / 3.0 / 2.5 | | 3.1 / 1.9 / 1.4 |

The same fixes with the death cap left on the whole outing: 1 seed of 8 stuck, level 52.8 reached, 258 hours to 60 with dungeons.

With « Sacs pleins » on by default (plan choice 2, applied after step 9), same block and seeds on the branch's head: 0 seed of 8 stuck, level 54.8 reached (55.1 with it off), 259.5 hours to 60 with dungeons (253.7 with it off); min/level 34 / 155 / 295 / 372 / 652 for the five brackets (36 / 174 / 287 / 363 / 607 with it off), deaths/h at 1-10 and 11-20 0.9 and 2.3 (1.6 and 2.8).

### Caught up with the towns of #502

The same block and seeds on this work caught up with `main`'s towns (#502: the night's town, the trips to a class trainer and to a home town in another zone): 0 seed of 8 stuck, level 52.9 reached solo (54.8 before the towns), 276.9 hours to 60 with dungeons and level 59.5 reached (259.5 hours and 60 before); min/level 34 / 177 / 336 / 404 / 679 for the five brackets (34 / 155 / 295 / 372 / 652 before). The towns' trips cost more on a route than on the rolled track they were measured on (+14 % at levels 11 to 30, against +4.5 % and +9.7 % in #502's own measure): an outing ends more often (bags full) and each end with a rank to learn is a trip. Reported, not tuned (#494); the pace is #514's question.

`tests/unit/climb-replay.test.ts` plays a hero three levels over Durotar's band since this catch-up: at the band's top he still has kills that pay there and stays to level 13 (5 to 6 hours for an orc or a troll, more than 9 for the test's night elf, whose every trip out of Durotar is long), and over the band he leaves within five hours.

## Decisions

- `setOutingGoal` (journaled) validates the kind and keeps a `target`, a `count` (gather) and an `at` (a hunt's camp, optional, added to `OutingGoal` and its sanitizer); `setWornBelow` snaps to `route.wornOptions`. A goal changed under way calls `refreshRoute`: only what follows the node under way changes.
- « Récolter » counts the items the goal's node gives at the gathering (`ZoneState.gathered`, runtime), not the bag and not the uses (a departure from plan step 7, which counts the bag: a count from the gathering is not thrown off by items already in the bags). With a target, only that node counts; with none, only the nodes the route walked to for the goal.
- `OutingGoal.at` (a hunt's camp picked on the map) is a plan addition, not in step 1's shape list.
- A goal changed while a stuck route's grind is pending takes effect once those grind fights (at most `route.grindPulls`) are played, not at the next stop.
- With no camp, a stuck route ends the outing through the track's end (`z.stuck` gives the reason), not through `goHome(g, 'stuck')` as the plan words it.
- « Traquer » waits at the rare's spot in short walks until `trackWaitMs`, then the stop is passed and the goal ends; a rare killed passes it too. With no rare of the goal's target in the zone, the route is the log's.
- `repair.homeBelow` is gone: `Player.wornBelow` (25 % by default) is the one threshold, `homeWorn` reads it for the hero (the partners share the hero's gear check; none has their own).
- The offline catch-up plays « Quêtes » and puts the player's goal back (`CatchUpRun.goal`).
- **The stuck climb's bugs** (no question): the walk to an extra draws no extras (they drew more, each with its walk: a track of 5,395 nodes); an objective stop works its own quest, and a stop no path leads to gives its quest up and is not routed again; an extra or a failed stop is no « stop reached » for the stuck clock; the planner's pardon looks at the zones that hold a quest for the hero, and `suggestZone` no longer hands back a zone he lost (the last two are on `main` too: one seed of eight stuck there).
- **No distance damage on a route** (`farSteps`, `sim/zone/trip.ts`), chosen by the session in the owner's place, asked back in #514: `far.damage` read the node's index, which on a route counts the fights met and the extras (50 to 130 an outing for 10 to 15 rolled steps), so monsters hit up to three times as hard. The plan removes the length and does not say what the rule becomes. A track set by hand keeps it; the rest's floor and the bar's « Éloignement » line follow.
- **On a route the death cap counts the deaths of the last 15 minutes** (`death.outingWindowMs`), chosen by the session in the owner's place, asked back in #514: three deaths in one outing closed the zone, sized on outings of 10 to 20 minutes; a route's lasts an hour or more, the zones closed one after the other and the hero ended in a gray one.
- The Aventure window's worn-gear rule is one line, « Rentrer si l’équipement < [25 %] » (the plan's mock; the goal window says « équipement < » too): on two lines, with « Rentrer quand l’équipement est sous », the left column no longer held without scrolling, and beside that label the threshold showed « 2 ».
- « Sacs pleins » (`hearthWhenFull`) is on by default, the plan's choice 2: step 1 had left it off « until the route », and it is flipped once the route and the removal of the length are in. `tests/unit/climb-replay.test.ts` plays 6 hours (5 before): its hero has no quest in Durotar, grinds there and leaves in his fifth hour on the route.

## Open

- **The stand-ins #499 takes over:** one monster per spawn point (a set's most likely alternative), the monster's mid level, `detect` 18 for every creature.
- **What #499 also takes over:** saving the points' state, the rolled respawn, pools and sets, monsters standing together pulled as one group, the path around camps, the same rule on the other walks, nodes and rares met as points.
- **The planner prices a zone change with the road walked** (#520, a bug filed, not fixed here): on a route the road walked passes the planner's horizon while the stone is on its cooldown; the fix did not move the climb (276.9 h without it, 278.7 h with it).
- **The route's pace** (#514): with the fixes no seed is stuck, and the route is a quarter to a third slower than `main` at levels 11 to 30, with half the quests an hour and more deaths, because the hero fights every monster in aggro range of his path. The plan measures the pace and does not gate it; whether it is the pace wanted, and the two rule choices above, are the owner's to confirm there.
- **Measure gap** (#514): the `old-defaults` variant (`hearthWhenFull` off, `wornBelow` 0.4) was not run, and the hours to reach levels 10 to 60 are not in the climb block's output (it prints the minutes a level by bracket only). The gate measures the climb; the variant is for #514 to ask for.
