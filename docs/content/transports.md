# The boats and zeppelins

Part of the world and the client's pictures docs (docs/content.md).

Issue #306 (the owner, 2026-12-09: « yes use real boats, and then real wait be added in 307, in the meantime it's instant boarding »): the crossing between continents is Classic's own boat or zeppelin.
The importer writes them into `world.json` as `transports`; the quest trips between continents read them (`src/sim/zone/transport.ts`, `docs/sim/outing.md`: the dock of a transport the hero's side may ride, its `rideMs`, a chain of two when shorter, boarding instant); the real wait is #307 (`boardWaitMs`). The trips walk to a dock's boarding point, a pier or deck within 30 yd of the stop that a dry route from the zone's flight master reaches (`boardingPoint`, `docs/sim/outing.md`: the owner's rule, a ship is boarded from its pier). The Feathermoon ferry, whose two docks are in Feralas, is ridden by the walks inside that zone (`routeBetween`, `docs/sim/outing.md`, « The ferry inside a zone », issue #24), for the Alliance only.
Code: `tools/import-cmangos/transports.ts` (pure; `build.ts` calls it once the zones have their extents), types in `src/content/types/transports.ts`, validation in `src/content/validate/transports.ts`, tests in `tests/unit/content/transports.test.ts`, diagnostics in `local/import/transports.txt`.

## What the dump and the client hold

- The dump's `transports` (entry, name, `period` in ms: **the whole cycle**, both stops and both crossings) and `gameobject_template` rows of type 15 (MO_TRANSPORT): `data0` the TaxiPath id, `data1` the speed (30 yd/s), `data2` the acceleration (1 yd/s²), `displayId` 3015 a boat, 3031 a zeppelin.
  The dump holds no path of its own.
- The client's `TaxiPathNode.csv` (`PathID`, `NodeIndex`, `Loc` x,y,z, `ContinentID`, `Flags`: 1 teleport, 2 stop, `Delay` the stop's seconds) holds the nodes of each path, and `TaxiNodes.csv` the flight nodes with the sides that see them (`Flags` 1 Alliance, 2 Horde).
  `TransportAnimation.csv` holds the elevators and the subway only, no boat.
- Nine rows are in `transports`; eight are crossings. Naxxramas' (a path with one stop, over the Plaguelands) docks nowhere and is left out, listed in `transports.txt`.

## The shape

`World.transports: TransportDef[]`, ordered by entry:

- `id` `transport:<entry>`, `name` (the dump's, « Menethil Harbor and Theramore Isle »; its spelling kept: « Forgotton Coast »), `kind` `ship | zeppelin`, `side?` (missing: both sides may ride), `periodMs`, `speed`, `accel`.
- `docks: [TransportDock, TransportDock]`, in the order of the path: `name`, `zone?` (the world zone that holds the stop: Orgrimmar is in Durotar's box, Undercity in Tirisfal's; missing when none does. **The boxes overlap, so when several hold it, the zone whose own town stands nearest wins** (`dockZone`: the nearest of its inns, flight masters, vendors and graveyards; #329): Ratchet's stop at (-1006, -3842) is in Durotar's box and 109 yards from the Barrens' vendor Kilxx, the nearest Durotar town being Razor Hill's; the importer's spawn labels were no guide, six creatures round the dock carry Durotar's label), `map` (0 Eastern Kingdoms, 1 Kalimdor), `at` `[x, y]` (where the transport stands at the stop: where a hero boards and lands; x then y, in yards), `arriveMs` and `departMs`.
- `rideMs: [there, back]`: the crossing from `docks[0]` to `docks[1]` (`arrive1 - depart0`) and back (`periodMs - depart1`).

**The cycle's origin is the transport's arrival at `docks[0]`** (`arriveMs` is 0 there), so within one cycle `0 = arrive0 < depart0 < arrive1 < depart1 <= periodMs`, and the crossings and the two stops fill the period exactly.
The real server's origin is its own start, unknown to the game: the sim picks its epoch (a game clock of tick 0) and the cycle repeats every `periodMs` from it.
A hero at the dock `i` at game time `t` (`Game.time`; its tick 0 is the cycle's origin) is aboard when the transport stands (`arriveMs` to `departMs` of the cycle) and rides `rideMs[i]` from its next departure: the wait (#307, `boardWaitMs`) is the time to `departMs + k * periodMs`, in `[0, periodMs)`. Every transport is at its dock 0 at tick 0, and a session starts at tick 0, so the phases are fixed; the real server's is not known.
`seaMs`, #298's flat 60 s crossing, is gone: a trip rides `rideMs` of the transport it takes.

## How the times are computed

The core's own algorithm (`TransportMgr::GenerateWaypoints`, in `local/cmangos/src/mangos-classic`) is ported: key frames are nodes 1 to n-2 of the path (a node with the teleport flag, or the last of its continent, and the next one, are dropped and a jump joins the frames around them), the distance between frames is the length of a Catmull-Rom spline through them (3-D), and a stop-to-stop run of `D` yards at speed `v`, acceleration `a` takes `2 sqrt(D / a)` s when `D < v² / a`, else `D / v + v / a` (`runSeconds`); the first stop's arrival is the core's `TimeTo` of the first key frame (`remainingSeconds`).
Two stops with no run between them are one (the Feathermoon ferry stops 30 s at the end of its path and 30 s at the start of the next: 60 s at the Feathermoon dock; the cycle's origin is that merged stop's arrival).

**Check, the dump's own number:** the sum of the runs and the stops comes within 0.1 s of `transports.period` for every one of the eight (Menethil to Theramore 329.3 s for 329.313; Ratchet and Booty Bay 350.8 for 350.818; the importer fails past 5 s).
Nothing is scaled to fit: the period is the dump's and the docks' times are the path's.

## Which side may ride

The side of a dock is the sides of the flight nodes (`TaxiNodes.Flags`) within `DOCK_NODE_RANGE` (600 yd) of its stop; a crossing's side is the sides every dock **that has a node** shares (the Forgotten Coast has none within range and gives no vote; no node at either dock is an error).
Booty Bay's two nodes (Horde and Alliance) and Ratchet's (both) make the ship neutral; Menethil, Auberdine, Theramore, Rut'theran and Feathermoon are Alliance nodes; Orgrimmar, Undercity and Grom'gol are Horde.
The game object's own `faction` is 0 for all of them: the dump gives the transport no side.

## The crossings (the dump's, 2026-12-09)

| id | name | kind | side | docks (zone, x y) | ride there / back | stops | period |
|---|---|---|---|---|---|---|---|
| 20808 | Ratchet and Booty Bay | ship | both | Ratchet (Barrens, -1006 -3842), Booty Bay (Stranglethorn, -14278 583) | 106.9 s / 124.0 s | 60 s each | 350.8 s |
| 164871 | Orgrimmar and Undercity | zeppelin | Horde | Orgrimmar (Durotar, 1318 -4658), Undercity (Tirisfal, 2062 293) | 130.9 / 105.4 | 60 | 356.3 |
| 175080 | Grom'Gol Base Camp and Orgrimmar | zeppelin | Horde | Grom'gol (-12464 232), Orgrimmar (1361 -4631) | 105.0 / 78.4 | 60 | 303.5 |
| 176231 | Menethil Harbor and Theramore Isle | ship | Alliance | Menethil (Wetlands, -3905 -586), Theramore (Dustwallow, -4016 -4741) | 103.7 / 105.6 | 60 | 329.3 |
| 176244 | Teldrassil and Auberdine | ship | Alliance | Teldrassil (8534 1025), Auberdine (Darkshore, 6594 760) | 104.6 / 91.7 | 60 | 316.3 |
| 176310 | Menethil Harbor and Auberdine | ship | Alliance | Menethil (-3709 -575), Auberdine (6406 823) | 96.1 / 79.5 | 60 | 295.6 |
| 176495 | Grom'Gol Base Camp and Undercity | zeppelin | Horde | Grom'gol (-12407 212), Undercity (2063 235) | 117.0 / 96.0 | 60 | 333.0 |
| 177233 | Forgotton Coast and Feathermoon Stronghold | ship | Alliance | Feathermoon (Feralas, -4197 3287), Forgotten Coast (Feralas, -4348 2444) | 60.1 / 136.9 | 60 | 317.0 |

The two Grom'gol zeppelins' paths include a jump (the long flight over the sea and the continent is a teleport in the core, and takes no time here: the crossing is the time flown on either side of it).
Menethil's two boats stop at different spots of the harbor (-3905 and -3709), as the paths say.
The dock names are the parts of the dump's name, each given to the dock whose nearest flight node shares a word with it (the other part to the other dock).

## The pictures (#307)

The boat (display 3015) and the zeppelin (3031) are baked as side-on sheets, `sheets/transports/<displayId>.png`, with their sizes, `deck` and `waterline` marks in `sheets/transports.json` (`docs/content/baked-sheets.md`); the importer does not write the display into `world.json`, `transportDisplay(kind)` in `src/assets/sheets.ts` maps a transport's kind to it. A zeppelin's dock wears its client tower (`tower:<dock>` in the same `kinds`: the orc tower at Orgrimmar and Grom'Gol, the stone one at Undercity), which the group climbs to wait on, and comes down from at the far end (`docs/ui/scene-people.md`). A ship's dock is a pier (`kinds.pier`, the client's Darkshore dock section) the group walks out along, and the ship comes in from the horizon, turning about through its views `ship:<yaw>` (#489).

## The world map (#416)

The zoomed zone map's dock marks read `transports` (the UI, `zoneDocks` in `src/ui/map-marks.ts`, not the sim): the docks' names, places, `side` and `rideMs`. Their icons are the transports' own sheets cut to 16 px (`src/ui/dock-icon.ts`, issue #460).

## Not determined

- The real server's phase: the game's own epoch is tick 0 of the game clock, the same for every transport (#307).
- The spline length is numeric (64 steps a segment, the ends mirrored), not the core's, so a crossing may differ from the core's by a fraction of a second; the check against the period bounds the sum.
- Heroes' real positions on the ship and on the dock: `at` is the transport's stop, not a pier.
