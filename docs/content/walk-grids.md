# The walk grids (issue #286, 2026-12-09)

The hero's walks follow real paths over the zone: around the water and the cliffs, swum where that is quicker, up a lift where the zone has one. The paths are found on **a walkable grid per zone**, cut out of the client's own terrain by a local tool and kept in the pictures' store. The sim's side (the search, the legs) is `docs/sim/outing.md`, « The paths »; this page is the grid, its tool and its rules.

## What a grid is

- **One file for all 39 zones**, `src/assets/walk-grids.bin.gz` (a managed path of the pictures' store, `docs/commands/assets.md`: never committed here), ≈ 1 MiB gzipped (25 million passable cells). Layout in `src/content/walk-grids.ts` (`encodeWalkGrids`, `parseWalkGrids`, pure bytes): per zone its size, the world yards of its north-west corner, two bit planes and the links.
- **A cell** is 4.1667 yards (`WALK_CELL`, the terrain's own vertex spacing: a map tile is 533.33 yards of 128 cells), cut to the zone's `extent.box` (the cells whose centre is inside). It is **land**, **water** or **blocked**, in two planes: `pass` (can be stood on: land or water) and `water` (swum; always passable).
- **Blocked:** a terrain hole (a building's footprint, a cave's mouth), magma or slime, or a land cell whose slope is over the limit, and everything the zone's main land does not reach (below).
- **Water:** liquid more than 1.5 yards over the ground; a map tile the client does not have (the open sea, 96 tiles of the 1,392 the zones cover) and a cell with no height are water too.
- **The slope limit is 60°** (`SLOPE_LIMIT` in `tools/walk-grids/build.ts`), read on a cell's own gradient (its four corners). The client's own limit is 50° *per triangle*; on a cell's average a 50° limit cuts real ground. Measured on Coldridge Valley (Dun Morogh, 87 places within 250 yards of its middle): at 45° and 50° none of them is on the zone's main land, at 55° 81 are, at 60° 83 and 4 more within 25 yards (65°: the same). 60 is kept (the spike's value, 2026-12-06). **Revantusk Village was not reproduced**: its flight master's neighbourhood is on the main land at every limit from 45° (the spike's claim for it did not hold with the flight master as its centre).
- **Pockets** under 200 cells (≈ 3,500 square yards) are dropped. The land is **one component**: the zone's places (quest spots, services, monsters, nodes) vote for the component of the nearest passable cell within 25 yards; the one with most votes, with what the links join to it, is the main land, and every other cell is blocked (a path never needs to ask).

## The links

A link joins two passable cells and is walked both ways with a ride time in ms (a lift's, or the straight distance at the walk's speed); the search treats it as a step of that cost (`path.ts`).

- **Lifts, from the dump:** the gameobjects of type 11 (TRANSPORT) spawned in pairs, the same place seen from above (within 60 yards) and more than 40 yards apart in height (`tools/walk-grids/lifts.ts`; the dump has no lift speed, so **the ride is the straight distance between the platforms at the run speed**: Thousand Needles' mesa elevator ≈ 18.8 s for 130 yards). Each end is the nearest cell, within 150 yards, whose height is within 15 of the platform's; a lift of another zone's land (the Undercity's, which stands under Tirisfal) finds no cell and is dropped. Four lifts link: Thunder Bluff's two (Mulgore) and Thousand Needles' two (Freewind Post's mesa); the zones whose boxes overlap them (the Barrens, Dustwallow Marsh) carry the same links.
- **Hand links:** `tools/walk-grids/links.json`, committed, `{ "<zone id>": [ { "from": [x, y], "to": [x, y], "ms": 12000, "note": "…" } ] }`, each end the nearest passable cell within 50 yards (a miss stops the build). Empty so far: the owner corrects an automatic link below by putting a better one here.
- **Island links, made by the tool:** every component of 200 cells or more that holds a place the main land does not reach gets one link to the nearest main cell (a multi-source sweep from the main land), its ride the distance at the run speed. 56 islands in the 39 zones (the build prints them and writes them to `local/import/walk-grids.json`: cells, places, both ends, yards), most 6 to 30 yards from the main land (a ridge a cell too steep, a river bank). The long ones to read first (`local/import/walk-grids.json`, `islands[].yards`): Azshara's and Winterspring's Hederine Manastalker camps (147 to 651 yards: cliffs and sea, one point of entry is a guess), Teldrassil's detached sea (112 yards), Mulgore's Sharing the Land camp (78 yards).
- **Bridges** (a WMO's footprint over a gorge, a pier) are out of scope: the spike's 0.6 % effect on path lengths. A river a bridge crosses is waded where shallow, swum where deep, or reached by an island link.

## What the grid does not hold

**Interiors are not modelled**: the height map is the surface only. A place that is not on a passable cell of the main land (a cave, a mine, an upper floor, a room whose floor is a terrain hole) is reached by the path to the nearest passable cell and a straight stub of the real distance from it (`routeBetween`: the nearest cell by squared distance, then row, then column; the search goes as wide as it must). Counted on the world: of the 13,958 quest spots, 13,458 are on a passable cell, 473 within 25 yards of one (a stub of at most 25 yards) and 27 farther (the farthest 118 yards); of the 36,907 places the build reads (quests, monsters, nodes, services), 35,573, 1,251 and 83. Of the quest spots, inns, flight masters and vendors, 50 are farther than 25 yards (27 quest spots and 23 services, Brill's indoors); `tests/unit/walk-grids.test.ts` pins the number.

## The tool

`npm run walk-grids` (local only, like `dungeon-maps`, `docs/commands/import-and-pixelize.md`): `export` puts the client's terrain tiles in `local/client/terrain/<map>/`; `build` writes the grids. The CMaNGOS dump (`local/cmangos/`) is read for the lifts only.

## Where it is read

- Boot: `main.ts` and the workshop fetch the file's URL beside `world.json` and `client.json` (`assets/walk-grids.ts`, gunzipped with the browser's `DecompressionStream`), and `buildContent(BASE, world, walkGrids)` puts it in the content (`Content.walkGrids`, validated by `content/validate/walk.ts`: every zone with a picture has a grid, its planes the right size, covering the zone's box, its links on passable cells). Node reads it from disk (`tools/lib/content.ts` `loadWalkGrids`, `loadContent`; the tests' `CONTENT` has it).
- **A world with no grids** (the synthetic test dump, the tests' no-positions world) has no `walkGrids`: the walks are straight lines, as in #285. One rule, decided by the content; there is no switch. A world that has grids and lacks a zone's is invalid.
- Only `main.ts` and the workshop import the file's URL (the rule of `world.json`).

## Memory and time

The Barrens' grid is 3.9 million cells; the search's arrays (16 bytes a cell, shared by every grid and grown to the largest one used) take 63 MB there, the planes 1 bit a cell. A path costs a fraction of a millisecond to a few milliseconds (0.1 ms Goldshire to a camp, 3 ms Goldshire to the Eastvale Logging Camp, 19 ms across Thousand Needles with its lift, measured cold, 2026-12-09); the paths between two cells are cached for the game (4,096, emptied when full). An 8 h absence on the real world costs the same CPU with the grids as without within the measure's noise (2.4 to 3.4 s a run, the difference −9 % to +2 % over 8 runs of four zones, 2026-12-09; the spike predicted +6 to +10 %).
