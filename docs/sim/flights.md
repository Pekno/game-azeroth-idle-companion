# The flight paths and the routes of a zone change

Part of the simulation's docs (docs/sim.md). Issue #326 (flight paths, the owner, 2026-12-09) and #339, step 2 (the zone change as a route played for real, one way). The data is `world.flights` (`docs/content/flights.md`: 61 masters, 266 lines, 32 yd/s) and `world.transports` (boats and zeppelins); the rules below are what the sim does with them. Code: `src/sim/flights.ts` (the network, Game-free), `src/sim/zone/route.ts` (the price and the plan), `src/sim/zone/discover.ts` (discovery and fare), `src/sim/zone/travel.ts` and `trip.ts` (the leg played), tests in `tests/unit/flight-routes.test.ts`.

## The rules, each with its reason

- **A flight master is discovered before it is flown to** (`Player.taxi`, node ids, saved as `SaveV4.taxi`). A new hero knows his zone's masters of his side (`knownMasters` in `player.ts`); **a zone's masters are learned together on landing there** (`learnHere`: « Nouveau trajet aérien découvert ! (Orgrimmar, Durotar) »), and a master near a ground leg (`flight.discoverYd`, 120 yd of the path) is learned on landing too (`RouteLeg.learn`). The other side's nodes are never learned. A zone whose master stands in a neighbour's box takes the side's nearest node on the continent (`zoneNodes`).
- **A flight goes only between known masters of the hero's side**, flown through without landing at the junctions: the time and the fare are the lines' sums. One Dijkstra by time (the lower fare breaking a tie) over: the start and the goals, the known masters, a board and an alight node for each ridable transport, with edges for the lines (fare added), the ride (the wait for the next departure at the arrival's own hour, `boardWaitMs`, then `rideMs`) and the ground between any two places of one continent.
- **The fare is the real one**, paid once at take-off (`payFare`, `route.paid`, « Le maître de vol est payé : … »), by the hero for the group. CMaNGOS's standing discount is not kept (the sim has no standing with the capitals' factions). A hero who cannot pay walks (`walkedFor: 'money'`: the route is planned again with no flights).
- **A trip to a zone never visited is one route (#417).** No master known near it means no flight leg into it: the route flies to the nearest *discovered* master toward it when that is nearer than the start, and walks the rest (Desolace → a Mulgore never visited: the walk from Shadowprey Village to Thunder Bluff, no flight back into Desolace). The scene follows the route's first and last leg: a route with a `fly` leg lifts off and glides in (`flies(g)`, `sim/zone/trip.ts`), a route without one walks the Town's two legs, and the minimap follows each `walk` leg (`RouteLeg.fromAt`/`toAt`).
- **A ship is boarded dry from its pier** (the owner, #326): the boarding point is the dock; no swim.
- **The ground between zones is the straight line** at the run speed over the mount/road factor (`roadK`), through a zone's own walk grid only when one end is the start, a goal or a dock inside one zone (`routeBetween`). Main has no joint grid across borders (the grids are cut at each zone's box); `groundMs` in `route.ts` is the one function that prices it, so a continent grid can replace it. It is a lower bound (a straight line crosses mountains), which only makes walked trips cheaper. **An island** (`CONFIG.zone.flight.islands`, Teldrassil) has no ground to the mainland: it is reached by ship (Menethil to Auberdine, then Rut'theran's ship), or by the flight of Darkshore.
- **A hero who knows no master at the destination** walks from the nearest known master (or the start), and learns the destination's masters on landing.
- **A taxi's speed is its own**: the mount does not shorten a flight; it shortens the ground legs.
- A world with no positions (the synthetic test dump) has no distances: `tripTo` is null and a zone change is the old flat flight (`zone.travelMs`, ÷ `mountK`). A pair no route serves (a Horde hero to Teldrassil) falls back to the flat flight too.

## The price: `tripTo(g, dest)`

`tripTo(g, dest: ZoneDef | PlaceAt): Trip | null` (`route.ts`) is the time and the fare of being at a zone's Town or at a place, from where the hero stands now: `lead` (the Hearthstone's cast when ready, else the walk home along the road walked, plus the Town's street, `flight.townMs`), then the `legs` (`RouteLeg`: `walk`, `fly`, `wait` at a dock, `ride`), `ms` the whole, `fare` in copper, `walkedFor`. A place of the hero's own zone is the grid walk; a `PlaceAt` goal tries its three biggest spots. It is pure and reads nothing it does not key: the network tables are built once per content (a WeakMap), the rest on what the hero knows. A destination in the hero's zone costs nothing; the zone change `planZoneRoute(g, from, to, startMs)` plays exactly what `tripTo` prices for a Town.

## The leg played

`setOff` keeps the old five legs (`hearth` or `walk`, `town`, `fly`, `land`, `back`); the `fly` leg's length is the route's time (`flyMsOf`), planned once at the moment the trip is due and **saved with the trip** (`z.travel.route`, `OutingSave.travel.route`): a reload in the air goes on from the same leg and does not pay the fare again. `routeNow(g)` says which stretch of the route the group is on (a flight, a wait at a dock, a crossing, a walk). The scenes are main's: the flyer over the map for a flight, the dock and the ship for a wait and a crossing (`heroDock`), the road for a walk. The trip cannot be redirected once the route has begun (« Tu es déjà en route pour X : attends d’arriver. »); before take-off it is planned again for the new zone.

## The report

`travel.n`, `.min`, `.flights`, `.flight.min`, `.boats`, `.wait.min`, `.walk.min`, `.fare` (copper) and `.broke` by bracket (`WalkTally.travel`, `docs/dashboard/report-blocks.md`).

## The planner reads it (step 3)

`tripTo` is the cost the planner (`docs/sim/plan.md`) puts on every zone but the one the hero stands in; the errands' round trips (`errand.ts`, `startTrip`, the `trip` leg) are gone: a zone change is the one-way route above, taken when the planner (or the player, « Voyager ici ») sends him, and the hero does what stands where he lands.
