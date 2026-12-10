## Summary

- The wait at the dock (#307): a hero at a boarding point waits for the transport's next departure, `boardWaitMs(t, end, atMs)` in `src/sim/zone/transport.ts`, a pure function of the game clock, the world's `periodMs` and the dock's `arriveMs` / `departMs` (no stream). Arriving while it stands, he boards and waits out the stop; the ride is the world's `rideMs` from the departure.
- The route choice prices the wait it will really have: `crossing` takes the start time and asks `boardWaitMs` at the time it would reach each dock (O(1), exact, FIFO so Dijkstra stays right); the mean wait would ignore the clock.
- `TripRide` carries `wait`, `dockAt`, `from`; `legLeft().ride` carries `boarding` and `leftMs`; `heroDock(g)` is the scene's read-only view. The outing bar, maps and tracker say « En attente du bateau/zeppelin pour <dock> » with the countdown, then « En bateau/zeppelin vers <dock> » with the time left.
- The road scene: the group at the pier with the sea (ship), the baked transport coming in and stopping, the group on its deck, the scenery sliding by over water (ship) or in the sky (zeppelin). Baked sheets only; the water band is the swim's.
- The climb report counts `walk.trip.boat.wait.min`.
- Closes #307

## Decisions

- The owner, 2026-12-09: « Add a sub issues for boat bake and timer to wait for it ».
- Wait = time to the next departure (not to the next arrival): a hero arriving while the transport stands boards it and the stop is waited aboard, so every ride is exactly the world's `rideMs` and the scene boards the group at the arrival.
- The cycle's origin is tick 0 of the game clock (`Game.time`, which restarts each session), the same for every transport; the real server's phase is unknown.
- Route pricing uses the real wait at the arrival time, not the mean: it is O(1) and exact, and a boat that leaves sooner can beat a shorter one just missed.

## Measured

See the climb table in the landing's report (`local/workflow/dock-wait-climb.json` against the base's run).

## Open

- The Feathermoon ferry is still unused (no pier on the grid).
- The pier itself is not drawn (no baked piece of the client for it): the group stands on the road's ground with the sea in front.
