# The flight network

Part of the world and the client's pictures docs (docs/content.md).

Issue #326 (the owner, 2026-12-09: « Yes we need real flight paths »): the lines between Classic's flight masters, their fares and their real flight times.
The importer writes them into `world.json` as `flights`; **nothing in `src/sim` reads them yet** (the game half of #326 routes the trips and the travel between zones over them; the sim still flies a flat few seconds between any two zones of a continent).
Code: `tools/import-cmangos/flights.ts` (pure; `build.ts` calls it once the zones have their extents), types in `src/content/types/flights.ts`, validation in `src/content/validate/flights.ts`, tests in `tests/unit/content/flights.test.ts`, diagnostics in `local/import/flights.txt`.

## What the client and the dump hold

- `TaxiNodes.csv`: one row a flight node (`ID`, `Name_lang`, `Pos` x,y,z, `ContinentID`, `Flags` 1 Alliance and 2 Horde, `CharacterBitNumber` the node's bit in the player's taxi mask, `MountCreatureID` the flyers).
- `TaxiPath.csv`: one row a line (`FromTaxiNode`, `ToTaxiNode`, `Cost` in copper). A row is **one hop between two neighbouring nodes**, never a trip over several; a longer trip is several rows (the client's own graph).
- `TaxiPathNode.csv`: the points of each path (`PathID`, `NodeIndex`, `Loc`, `ContinentID`, `Flags`); the same table the boats' paths come from.
- The dump's flight masters: `creature_template` rows with `NpcFlags` 8, their `creature` spawns (and `creature_spawn_entry`), their `Faction`, read through `FactionTemplate.csv`.

## The shape

`World.flights: FlightNetwork` = `{ speed, nodes, lines }`:

- `nodes` (ordered by TaxiNodes id): `id` `taxi:<TaxiNodes id>`, `name` (the client's English name, « Stormwind, Elwynn »), `map` (0 Eastern Kingdoms, 1 Kalimdor), `at` `[x, y]` in yards, `zone?` (the world zone its flight master is listed in: the ground he stands on, `docs/content/quest-places.md`, « The people », #507; a capital's in the zone it is entered from, Stormwind's in Elwynn, Orgrimmar's in Durotar; none for Moonglade's two, whose ground is no zone of the world), `sides` (never empty), `master` `{ entry, name }` (the dump's flight master standing there).
- `lines` (ordered by TaxiPath id): `from`, `to`, `fare` (copper, TaxiPath `Cost`), `timeMs`, `yards`. A line can be flown by a side when **both** its nodes list that side. Fares are not symmetric (Thalanaar to Theramore costs more than the way back), so a line and its return are two rows.
- `speed`: yards a second, 32.

## Which nodes are real, and how each exclusion is recognised

No hand list: three tests on the client's own columns, in this order, and a dump check.

1. `Flags & 3 = 0`: seen by no side. This is every transport's stop (« Transport, Menethil Ships »), the world-target and test nodes (« Generic, World target », Programmer Isle), Northshire Abbey, Naxxramas, the second Booty Bay and Eastern Plaguelands rows nobody sees, Southshore Ferry, Teldrassil's Fishing Village and the three Season of Discovery quest nodes (« Quest Path … »): 18 nodes.
2. `CharacterBitNumber = 0`: not part of the player's taxi mask, so it cannot be learned: the Alterac Valley nodes, Nighthaven in Moonglade and the four Eastern Plaguelands towers of the Scourge event: 8 nodes.
3. A map other than 0 and 1 (battlegrounds, instances): none is left after the two above, the test is a guard.
4. **The dump agrees**: each of the 61 nodes kept has a flight master of the dump within 50 yd (the farthest is 7), and every flight master of the dump standing on a continent stands at one of them (none is left over, none lacks a node); the build fails otherwise.

A **line** is a `TaxiPath` row whose two ends are kept nodes: that drops the 28 rows whose end is a transport's stop (the boats' own paths, which the transports already use), a quest path, Alterac Valley or a test node. A kept line's path may not be a transport's (`gameobject_template` type 15, `data0`): the build fails if one is. A path must stay on one map with no teleport.

## Which side may fly

The client's node flags decide, and the dump's flight master is the check: a master of one faction (read through `FactionTemplate`) stands at a node of that side alone, and a neutral master (Ratchet's Bragok, Marshal's Refuge's Gryfe) at a node both sides see (flags 3). All 61 agree; the build fails on a disagreement. Booty Bay, Gadgetzan, Everlook, Moonglade, Cenarion Hold, Thorium Point and Light's Hope each hold two nodes, one a side, a few yards apart.

## How the time is computed

`yards / speed`, with the spline's length as the transports compute it: the Catmull-Rom curve through the path's points `TaxiPathNode` (`splineLength` of `transports.ts`, reused: 64 steps a segment, the path's own ends mirrored), taken from the second point to the next-to-last (the first and last are the curve's control points, as the key frames of a boat's path).
**The speed is 32 yd/s**, the core's `TAXI_FLIGHT_SPEED` (`#define TAXI_FLIGHT_SPEED 32.0f`), the speed `TaxiMovementGenerator::Move` gives the taxi's spline (`init.SetFly()`, `init.SetVelocity(TAXI_FLIGHT_SPEED)`). The core's movement generators are not in the trimmed checkout under `local/cmangos` (the entities, the spells and the AI only: `Taxi.cpp` builds the routes and the fares but sets no speed), so it was first recalled; it was read on 14 Dec 2026 in CMaNGOS's public source (`cmangos/mangos-classic`, `src/game/MotionGenerators/PathMovementGenerator.cpp`, commit `e3e1c6872e2e`), on the owner's word, and it is 32. Changing `FLIGHT_SPEED` rescales every time.
A trip over several lines is the sum of the lines here; the core trims the junctions (it does not land at an intermediate node), so a real trip is a little shorter than the sum.
The fare in the core is `Cost` times the reputation discount of the flight master's faction (`GetRepairPriceMultiplier`, `Taxi.cpp`), 1 at neutral; `fare` is the undiscounted one.

## What it holds (the dump and client, 2026-12-09)

61 nodes (Eastern Kingdoms 28, Kalimdor 33; Alliance 32, Horde 31, the two neutral nodes in both), 266 lines (130 usable by the Alliance, 136 by the Horde). Each side's network on each continent is **one component**: no isolated island and no node on no line. Teldrassil's Rut'theran connects only to Auberdine (the ship is the way out of Teldrassil by sea; no line crosses the sea). The shortest line flies 46 s, the longest 638 s; the mean is 168 s.
Lines of well-known trips (direct line, time, fare): Stormwind to Ironforge 4:04, 50 c; Menethil to Ironforge 1:23, 3 s 30 c; Orgrimmar to Thunder Bluff 3:31, 50 c; Undercity to Tarren Mill 2:10, 3 s 30 c; Auberdine to Rut'theran 1:18, free; Light's Hope to Ironforge 5:48, 10 s 20 c. The full list is in `local/import/flights.txt` (nodes and components) and the world.

## Not determined

- Whether a flight master must be discovered before it is flown to (the client's `CharacterBitNumber` is the bit it would be learned by), whether the fare is paid, and how a trip is routed over several lines: the game half's questions (issue #326).
- The core's junction trimming and the take-off and landing, which shave the sum of a multi-line trip by a few seconds.
