## Summary
- A quest trip that changes continent rides Classic's own boat or zeppelin (`world.transports`) instead of #298's flat 60 s crossing: the shortest way each direction over the docks of the transports the hero's side may ride, a chain of two when that is shorter, the real `rideMs` of the direction. Boarding is instant; `boardWaitMs` (`src/sim/zone/transport.ts`) is the one place #307 adds the wait.
- The outing bar and maps say « En bateau vers <dock> » / « En zeppelin vers <dock> » while a ride lasts; the climb reports `walk.trip.boat.n` and `.min`.
- `walk.trip.seaMs` is removed. With no transport serving a pair for the side the trip is not made (as for a destination zone the world lacks); the world serves every pair for both sides, so no real case needs a flat crossing.

Closes #306

## Decisions
- The owner, 2026-12-09: « yes use real boats, and then real wait be added in 307, in the meantime it's instant boarding ».
- Shortest total by Dijkstra over the start, the target and both ends of each ridable transport; the trips' own pricing (walk when in one zone, else the walk to the flight master, the flat flight, the walk from the other zone's master) joins the places on a continent. Out and back are chosen apart (the rides are asymmetric).
- Same-continent trips keep their formula unchanged.
- The Feathermoon to Forgotten Coast ferry (Feralas) is not used: its docks are in the channel (`at` is the ship's stop, not a pier), so a link priced at `rideMs` has no shore point to board from and needs a new route stretch kind and a pier on the grid; the grid (a managed asset another branch rebuilds) is untouched. The hero still swims that channel.

- The owner, 2026-12-09, on #331: « Since the boat can't be accessed through the water you need to stand on a pier to access it ». A ship is boarded from its pier and the trip's walks to and from it are dry (`routeBetween`'s `dry` and `layers`), even where a swim is quicker; every other route keeps the swim. A dock with no dry boarding point is a unit-test error, not a silent swim.

## Open
- The trips' flight is flat between any two zones of a continent, so Teldrassil is not an island: a night elf in Teldrassil flies to Darkshore in 6 s and the Teldrassil-Auberdine ship is never taken, and a chain is built and tested but never chosen on the real world. Classic has no flight leaving Teldrassil; making it so needs the taxi network (not in the world) or a rule for island zones, the owner's call.

## Measured
Climb block, 8 seeds, against `main-v0.196.1@2920ced51c`. A ship is boarded from its pier and the trip's walks to and from it are dry; every dock of the real world has a pier within 15 yd of its stop that the zone's flight master reaches dry (the dry routes are 69 to 587 yd; Booty Bay's is 304 yd where the quicker route swims 98 of 198).

| | base | with boats |
|---|---|---|
| Simulated climb 1-60 | 244.0 h (224.3 - 278.2) | **254.4 h (227.7 - 279.8)**, +10.4 h, +4.3 % |
| Seeds reaching 60 | 8 / 8 | 8 / 8 |
| Quest trips per climb | 172.5 | 171.0 |
| Planned trip minutes per climb | 969 | 1,140 |
| Boat and zeppelin rides per climb | 0 | 91.3 |
| Minutes ridden | 0 | 152.1 |
| Yards swum per climb | 89,447 | 107,816 |

The seeds' standard deviation is 19 h, so the move is within the noise of 8 seeds. `npm test` in full: 403 files; 9 tests of 4 files (loot, offline, sim, walk-grids) timed out under load and passed when rerun alone (167 tests); the pinned hash of `climb-replay.test.ts` did not move.
