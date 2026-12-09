## Summary

- Part of #326 (the data half; the game half is the reader this data waits for).
- The importer writes `world.flights` (61 flight masters with their sides, 266 lines with Classic's fare and a real flight time), from the client's `TaxiNodes`, `TaxiPath` and `TaxiPathNode` and the dump's flight masters. `tools/import-cmangos/flights.ts`, types in `src/content/types/flights.ts`, a strict validator, unit tests on the real world, `docs/content/flights.md`.
- Nothing under `src/sim` reads it: players see nothing (empty changelog). #326's game half is the reader this data source needs.
- `world.json` was rebuilt: only the new `flights` key differs from the previous world (verified key by key).

## Decisions

- The owner, 2026-12-09: « Yes we need real flight paths ». Recorded under `## Decided` of `docs/design/decisions/zones-and-quests.md`.
- A node is real when a side sees it (`Flags & 3`), it has a bit in the player's taxi mask (`CharacterBitNumber > 0`) and it is on a continent, and a flight master of the dump stands within 50 yd; every flight master of the dump on a continent must stand at one. No hand list: the test, transport, quest, battleground and Season of Discovery nodes fall out by their own columns.
- A side's right to fly a line: both ends list it. Node sides come from the client's flags; the dump's flight master faction is the check (all 61 agree, the two neutral masters stand at nodes both sides see).
- Line time: Catmull-Rom length of the path's TaxiPathNode points (the transports' `splineLength`, reused) at 32 yd/s. The speed is the core's `PLAYER_FLIGHT_SPEED`, but the core's movement code is not in the `local/cmangos` checkout, so it is recalled, not read; `FLIGHT_SPEED` is the one place to change it.
- A line is one TaxiPath row (a hop between neighbours), as the client's graph; a trip over several nodes is several lines, summed.

## Measured

- Nodes 61 (Eastern Kingdoms 28, Kalimdor 33; Alliance 32, Horde 31, Ratchet and Marshal's Refuge in both). Lines 266 (usable by the Alliance 130, by the Horde 136). Left out: 18 nodes seen by no side, 8 not in the taxi mask, 28 TaxiPath rows with an end that is not a kept node.
- Components: one for each side on each continent (Alliance and Horde, Eastern Kingdoms and Kalimdor). Rut'theran connects only to Auberdine.
- Lines (direct, time, fare): Stormwind to Ironforge 4:04 (7797 yd) 50 c; Orgrimmar to Thunder Bluff 3:31 (6758 yd) 50 c; Menethil to Ironforge 1:23 (2646 yd) 3 s 30 c; Auberdine to Rut'theran 1:18 (2484 yd) free; Undercity to Tarren Mill 2:10 (4162 yd) 3 s 30 c; Light's Hope to Ironforge 5:48 (11144 yd) 10 s 20 c; Stormwind to Darkshire 1:47, 3 s 30 c; Orgrimmar to Crossroads 1:43, 1 s 10 c; Stormwind to Booty Bay 3:50, 6 s 30 c. Ratchet to Gadgetzan (Horde) has no direct line: 3 lines, 5:19, 12 s 70 c. Orgrimmar to Undercity: no route (the zeppelin).
- Lines: shortest 46 s, longest 638 s, mean 168 s. 116 of the 266 lines have no return line at the same fare (fares are asymmetric).
- Mean best route between two nodes of a side on a continent (by time): Alliance Eastern Kingdoms 317 s, 2.6 lines, 14 s 28 c; Alliance Kalimdor 386 s; Horde Eastern Kingdoms 405 s; Horde Kalimdor 322 s (2.2 to 2.4 lines, about 13 to 14 s of fare). Today's flat flight is about 6 s.
- `world.json` 19,285,415 to 19,314,744 bytes (+29,329, the `flights` key only).
- `npm run check` clean; the whole unit suite run once (see the PR gate).

## Open

For the game half of #326, to ask the owner (a recommendation each):

1. Must a flight master be discovered before it is flown to, as in Classic? The client holds the bit (`CharacterBitNumber`) it would be learned by. Recommend yes, with the zone's own flight master and the capital's learned at once, since the idle hero otherwise flies everywhere from level 1; discovery makes the network a thing to open with the level, as Classic does. The data (the node ids and bits) supports either.
2. Is the fare paid? Fares are Classic's (50 c to 18 s 50 c, a mean of about 14 s per trip over several lines), and the 50s' economy has a thin margin (supplies and repairs 59 to 70 percent of gold), so a trip fee is a gold sink to A/B in the climb. Recommend pay it, undiscounted, as the genre does, but measure the climb first; otherwise no fee as today.
3. How is a trip routed over several lines? Recommend the cheapest-time route over the lines both ends' side may fly (Dijkstra by time, ties by fare), summed with no landing at the junctions (the core trims them, so the sum is slightly long). A real trip is 5 to 7 minutes on average between two nodes of a continent (2.2 to 2.6 lines), against today's flat 6 s: the owner should expect the pace of every quest trip to change, and the idle catch-up with it (the climb and the offline block move).
