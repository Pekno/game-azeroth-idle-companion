## Summary

Part of #24.

- Walks inside one zone ride a same-zone ferry of the hero's side when that is quicker than the swim: Feralas' Feathermoon ferry (`transport:177233`), which an Alliance hero used to swim (about 20,000 yards a climb in Feralas). `routeBetween` is now the grid's way (`routeBase`) or the dry walk to a pier, one `ride` stretch of the transport's `rideMs` (`boat` set on the stretch), and the walk from the other pier.
- `boardingPoint` looks for a pier from the zone's flight masters nearest first (the Forgotten Coast's is dry from Camp Mojache's, not from the isle's); the existing docks keep their points.
- The outing bar says « En bateau vers <dock> » for any walk whose route is on the ferry (`legLeft.ride` from the route's stretch). The tally counts the crossing as ridden: `WalkTally.ferry`, the climb block's `walk.ferry.n` and `.min`.
- No grid rebuild, no `world.json` change.

## Decisions

- Boarding is dry, from the pier's boarding point, as the ships (the owner, 2026-12-09, on #331: « Since the boat can't be accessed through the water you need to stand on a pier to access it »); the walk from the landing pier keeps the quicker swim. A hero standing in the water cannot board dry and swims on.
- Alliance only, by the world's side for the ferry (the flight nodes). The isle's quests are all Alliance's (19 givers and 18 enders, one both-side giver, none Horde); a Horde hero's routes in Feralas are unchanged (tested).
- The choice is made at the hero's own pace for the walk (`roadK`, the mount's or the road spell's), the wait priced at the game time he reaches the pier: a mount makes the land quicker and not the swim, so a mounted hero takes the ferry on walks a hero on foot swims (Camp Mojache to the isle's inn). The base routes stay cached by cells; the ferry's pieces are put together each call. Both directions of the one ferry are tried; a straight-line lower bound skips a ferry that cannot win.
- The wait is #307's `boardWaitMs(t, end, atMs)`, the same as the ships': the stretch is the wait then the crossing (`boat.wait`, `boat.dockAt`), the bar says « En attente du bateau pour … » then « En bateau vers … », `heroDock` feeds the dock scene (the ship's sheet) from it, and the map's legend and path note say boat, never lift.
- A trip's far walk in the destination zone counts its swum yards (`TripInfo.far`) in `walk.swum` and by that zone.
- A ghost run and a `dry` route never ride it.

## Measured

Task A, the swum yards of the boat-trips landing (4d34a2c6 against 2920ced5, the same 8 seeds, 1 to 60, traced by a throwaway counter by zone and by what the walk was for, never committed). The run reproduces the report: 89,447 to 107,816 yards swum a climb; Stranglethorn (`zone:33`) 23,978 to 33,459, Feralas (`zone:357`) 23,368 to 31,680, Tanaris 7,180 to 7,636.

- It is not the trips' legs. The swum yards of the `trip` legs are flat or down (Stranglethorn 236 to 220, Feralas 1,752 to 1,245) and the docks' walks are dry; boarding swims 0 yd. It is not a Feralas channel swum on each trip either (the same figures).
- It is time spent in the two zones, from level paths that diverge once a trip takes a real crossing (the trips cost 217 min instead of 195 at 41-50 and 333 instead of 260 at 51-60, so every later pick differs): the hero spends 34.0 h in Stranglethorn instead of 31.0 and 11.3 h in Feralas instead of 9.9 a climb. In Stranglethorn two seeds carry it (seed 3: 24.3 to 35.2 h there, 31.9k to 61.5k yd swum; seed 7: 20.8 to 33.0 h, 28.7k to 68.2k); the six others go from 131.2k to 138.0k yd (+5 %). In Feralas it is the Alliance seeds' time (seed 2: 10.0 to 17.6 h, 34.8k to 66.0k yd; seed 3: 10.5 to 15.6 h, 45.2k to 82.2k) at a constant 3.4 to 5.3k yd swum an hour, the channel's cost, before this change.
- By purpose (per climb, Stranglethorn): walks to the next pull 9,052 to 14,091 yd (520 to 658 walks, +27 %), the ways home 3,227 to 5,468 plus the end of the outing 1,329 to 3,085; quest objectives 5,761 to 6,071 and hand-ins flat. The yards swum per walk of each kind are within the seeds' noise except the walks to the next pull and the ways home, which follow the zone's time. Nothing about a route changed between the two commits except the docks' dry walks.
- No defect found, none fixed: no hero swims where a player would not because of the boats. What the metric does not hold: a trip's far walk (from the landing's flight master to the NPC in the destination zone) is counted in `yd` but not in the yards swum (only `leg.route`, the walk to the flight master, is), so a swim there is not in these numbers.

Task B, the plain climb (8 seeds, 1 to 60), `local/workflow/ferry-climb2.json` against `main-v0.196.1@105a39d55c-climb.json` (main 105a39d5, with the wait at the docks):

| | main 105a39d5 | with the ferry |
|---|---|---|
| hours of game time at x1 | 247.0 | 247.7 |
| seeds at 60 | 8/8 | 8/8 |
| yards swum a climb | 86,586 | 89,538 |
| yards swum in Feralas | 21,710 | 20,943 |
| yards swum in Stranglethorn | 22,509 | 22,818 |
| ferry crossings a climb | 0 | 2.8 |
| minutes ridden / waited at the pier | 0 / 0 | 2.9 / 1.7 |

The climb that queues for dungeons: 195.3 h to 194.6 h, 64,810 to 65,891 yd swum, Feralas 19,244 to 16,976, 2.3 crossings (2.4 min ridden, 1.0 min waited). The quest trips' boats are unchanged (89.5 and 89.8 rides, 145 min waited).

Reading it: with the real wait the ferry is rarely worth taking. Feathermoon's boat is in for 60 s of a 317 s cycle and the way back from the Forgotten Coast takes 137 s, the length of the swim, so only walks from the isle that reach the pier while the boat is in (and the mounted hero's, below) ride. The totals are not comparable one for one: the yards swum now include a trip's far walk (the metering fix), which adds to both sides' difference with main's number; the run before the wait (#307) had 17 crossings.

## Open

- The ferry stretch is priced at the clock's time the route is planned plus the walk to the pier: a route computed for a walk that starts later (the Dijkstra of a crossing's walks inside Feralas, `ordinaryOf`) sees the wait of its planning time, not of its place in the chain.
- The map draws the crossing as the ride's dashed line between the piers.
