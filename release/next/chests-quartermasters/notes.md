## Summary

- Importer lane, data only: the zones' treasure chests (#545), the faction quartermasters (#516) and the towns' place names (#515) are in `world.json`; nothing in the sim reads the first two yet.
- Chests: `ZoneDef.chests` (the kinds: name, model, loot table, lock) and `ZoneSpawns.chests` (the points, in the rows of the nodes', with the dump's respawn min and max and its pools; a point with several possible chests is a `chestSets` entry). 131 kinds in 35 zones, 1,553 points, 17 names (`tools/import-cmangos/chests.ts`, `places.ts`, `spawn-grid.ts`).
- Quartermasters: a new role `quartermaster`, with `Person.sells` / `Person.takes` (the reputation keys): 42 people in the zones, 5 entries inside instances in the new `DungeonDef.people` / `RaidDef.people` (`tools/import-cmangos/quartermasters.ts`).
- Town names: `Person.place` (the terrain's subzone under an innkeeper, a flight master or a repairer outside a capital); `nameFor` in `src/sim/towns.ts` reads it first, then the flight node's place, then the person. The one sim edit of the branch.
- The world grows by 276,709 bytes (20,065,179 to 20,341,888, +1.4 %); the diff is additions only (see Measured). New validators `validate/chests.ts`, and checks in `validate/spawns.ts` and `validate/people.ts`. The pictures' store gains the 11 new items' icons.
- Closes #515
- Refs #516
- Refs #545

## Decisions

- **A chest is a treasure-locked, quest-free, trap-free, script-free `type 3` object whose loot is no quest's.** The Lock table's Treasure type (6) is the signature, not a name list; quest containers (`data8`), trapped (`data7`), scripted (`data6`), event-only and negative-respawn points (CMaNGOS spawns those from scripts; 5 points), and every object of an instance's map are left out.
- **Locks are imported, not decided:** `lock: { pick?, key? }`. The footlockers carry a Pick Lock skill (70 to 250) **and** the Open slot at skill 0, so the data alone does not say a hero without lockpicking is stopped; no chest has a key. What a locked chest does in the game is the owner's call (#545).
- **Quartermaster means a person who sells the faction's goods or ends its turn-ins** (the issue's two words), kept apart in `sells` and `takes` so the Town can pick. A person standing only inside an instance is listed on the instance (`people`), at the dump's position on its map.
- **Town names come from the client's terrain, not `AreaPOI.csv`:** 92 of the 93 inn and flight-master persons get a subzone from the terrain, against 65 within 100 yards, 87 within 250 and 88 within 400 for the nearest POI, which also names the wrong place at a distance (Rut'theran Village's flight master is 1,152 yards from Dolanaar's POI). The terrain is the rule that lists a person in his zone already.
- Chests' pools come after the monsters' and nodes' in a zone's `pools`, so no existing pool index moved.

## Measured

- `world.json`: 20,065,179 to 20,341,888 bytes; the key-path comparison with the file before shows no removed or changed value: 35 `chests`, 35 `spawns.chests` and 4 `chestSets`, 393 pool entries (chests'), 264 `place`, 29 new people and 13 new `quartermaster` roles on existing people (9 `sells`, 4 `takes`), the chests' `gobject:` loot tables and 11 items, 5 `people` of dungeons and raids.
- Chests: 1,553 points; locked (pick) 328 of them (Battered Footlocker 169, Waterlogged 84, Mossy 33, Dented 29, Scarlet 10, Large Mithril Bound Chest 3).
- Quartermasters: the four factions with goods are served by Argent Dawn 3 (Tirisfal, Western and Eastern Plaguelands), Cenarion Circle 4 (Silithus), Timbermaw Hold 2 (Felwood) and Lokhtos Darkbargainer inside Blackrock Depths (Thorium Brotherhood); the twelve others have turn-ins only. Inside an instance: Lokhtos, Knot Thimblejack (the three wings of Dire Maul) and Kandrostrasz (Temple of Ahn'Qiraj).
- Town names: 264 of the 272 anchors named; the 8 left fall back to the flight node or the person (listed in `quest-places.txt`).
