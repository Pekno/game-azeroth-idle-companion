## Summary

- `positions.strays` in the importer's config: an authored list of creatures and nodes filed under the wrong zone, dropped from it; the importer checks each claim against the client's terrain areas (`tools/walk-grids/areas.ts`, up the ParentAreaID parents) and fails when it is untrue or matches nothing.
- Azshara loses the 11 Hederine clusters (Initiate, Manastalker, Slayer: they stay listed in its monsters with no place), the Rich Thorium Vein's two points that stand in Winterspring, and its only inn (Ogunaro Wolfrunner, an Orgrimmar innkeeper).
- The walk grid has no automatic link left (2 before); `walk-grids.test.ts` pins 0.
- Closes #317

## Decisions

- The owner, 2026-12-14: option A, an authored list the importer checks, not a general rule.
- Orgrimmar (area 1637, no parent) is not a zone of the world, so an npc entry is checked against the terrain area alone; a monster's or node's `of` must also be a world zone that already holds it with places.
- A node loses only the points the terrain puts in `of` (the vein keeps 25 of 27 points in Azshara); a point in neither area stops the import.
- The Rich Thorium Vein was added by the building session to reach the approved outcome (no stand-in link left): the two vein points were the rest of the same island. A departure from the owner's wording (three monsters and one inn), to be reported to him.
- Re-clustering side effect: with two points less the vein's 20-cluster cap no longer widens the radius, so its other Azshara clusters are cut differently (19 places before and after, 27 then 25 points).
- The three Hederines keep their entries in Azshara's monster list with no place, like any monster with no spawn point inside the zone's box.

## Rejected

- A general rule dropping every place whose terrain area is another world zone's that holds the same creature: it dropped 279 monster and 169 node clusters, left 87 monsters and 9 nodes with no place and broke quest 676 « The Hammer May Fall ».
- A stand-in inn for Azshara (nothing is invented).

## Measured

- World diff: Azshara's three Hederine mobs lose `at` (2 + 5 + 4 = 11 clusters); `node:175404@16` 19 places before, 19 after (27 points, 25 after); `places.inns` loses Ogunaro; nothing else changes.
- Walk grids: Azshara 1 then 0 islands after the Hederines and Ogunaro alone left the vein's island; 0 in the whole world with the vein.
