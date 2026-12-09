## Summary

- Booty Bay's town (`bootybay.wmo`: walkways, houses, the tunnel through the hill) is now ground on the walk grid, and so is every other placed WMO a place stands on: the new rule is that **a placement is stamped as a deck when a quest giver or ender, inn, flight master, vendor or graveyard that the grid has on water, on a dry-land pocket or blocked and over 25 yards from the road's land stands on one of its floors at its spawn's height** (the dump's `position_z`, within 3 yards). 20 placements, in `tools/walk-grids/ground-wmos.json` with each one's evidence (made by the new `npm run walk-grids -- towns`).
- Booty Bay: the inn, both flight masters and the vendors are on dry land the Grom'gol flight master reaches on foot; the inn to Grom'gol is 2,138 yards, 129 swum (2,209 and 466 before); to the Rebel Camp 3,389 yards, 25 swum (3,432 and 362).
- The build's report counts dry land without the water as well (`landPockets` per zone, `places.wet`), so a pocket that only water joins to the road shows; the existing island logic is unchanged (6 islands before and after).
- Tools: `towns [--grid] [--fetch] [--write]`, `build --no-ground`, `build --report <file>`; `Terrain.surface`; `deckTris` no longer spreads a 145,000-triangle array into `push`.
- Tests: synthetic ones in `walk-grid-tool.test.ts`, the real grid's pinned facts in `walk-grids.test.ts` (Booty Bay's town joined by a land-only flood fill, the swim from the inn under 150 yards, the 25-yard exceptions 9 to 7).

Closes #318

## Decisions

- The owner's rule (2026-12-09): « don't invent or tweak it, look into how theses quests/zone are realy accessed by a player ». No slope limit was raised and no link was added: a floor is ground because the client's model has it under a place that stands on it.
- **Overlapping floors: the union, no level chosen.** The grid has no height and a cell is passable when any stamped floor is over it (the decks' rule). Measured on Booty Bay: 2,083 cells under the town's floors, 1,641 of them under floors more than 3 yards apart; 328 cells made passable, 203 of them the tunnel (its floor is more than 10 yards under the hill's surface), so a floor nearest the terrain would cut the way in. Limit: a tunnel or an upper floor is joined in the plan to every cell around its outline (the caves' and mines' decks already are).
- **Per placement, not per model**: the first version stamped every copy of a model by file and added 3,700 cells in Tirisfal and in the Western Plaguelands from the Undercity's outline and from barracks copies.
- **Left out, with the reason**: the Undercity (a lower level under Tirisfal) and Orgrimmar (Durotar's city; the Azshara spot on it is another zone's); inns, barracks and houses whose place is 4 to 12 yards from a passable cell (a stub walks the same); a wreck on a lake's bed (a floor more than the wading depth under the water is a diver's).

## Open

- Feathermoon Stronghold (Feralas: the inn, the vendors and the flight master stand on its island, 450 to 570 yards from the road's dry land) and Rut'theran Village's dock (Teldrassil) are on the report's `landPockets` as islands that water alone joins; the ferry and the boat are the fix, not a floor (the ferry is in #312's notes).
- The Undercity's places (Tirisfal: 8, 29 to 93 yards from the road's land) walk a straight stub: a real entry (the Ruins of Lordaeron's stair) would need a hand link with its evidence.
- Booty Bay's north (The Monogrammed Sash, -14236, 737: a 339-cell pocket) has no WMO over it; not checked on the web.

## Measured

- The grid, 39 zones summed over the boxes (before the towns, then now): deck cells 84,816 to 87,177, passable cells 20,492,128 to 20,498,989, places standing on a swum cell 2,123 to 1,996, pockets of dry land holding a place 220 to 209, the 25-yard exceptions 9 to 7; the file 1,109,170 to 1,109,512 bytes. Stranglethorn Vale: places on a swum cell 170 to 82, pockets 22 to 16 (the six of Booty Bay gone). Pictures: `local/walk-grid/screens/towns-*-before-after.png`.
- The climb was not re-run (the owner's next command): the swum yards per zone are the issue's measure 4, to take after `npm run assets:push`.

- Commands left: `npm run assets:push` (the rebuilt `walk-grids.bin.gz`, then the lock, once the import lock is free), then the climb (`npm run balance:main`-style) for the swum yards.
