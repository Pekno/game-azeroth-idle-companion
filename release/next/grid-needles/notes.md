## Summary

- Part of #317. Thousand Needles' harpies (Screeching Roguefeather, Harpy and Windcaller, the Iron Deposit at (-5500,-1663)) were reached by two stand-in links (a 99,191-cell piece and a 1,469-cell piece); they are reached on foot now, up the cave's ramp from the Screeching Canyon's floor.
- The cause was not missing ground: the Roguefeather Den (`md_warmcave_medium.wmo`, one placement) stands in the canyon wall, its floors and a 62-yard ramp of terrain (z 28 to 0) are one piece, and the last step down to the canyon floor is one cell whose average slope (75 degrees) the 60-degree rule blocks while the client's own triangles there hold a chain of 4 at most 43.7 degrees. The ramp rule (`ramps.ts`) was written for that and missed it twice: it started from the island's first place, which is a cluster centre on the plateau above the cave (another piece), and read the plan with the decks (where the cave's floors, the plateau and a hive's decks join what no height joins) and pieces of 200 cells (the ramp's ground is 56).
- `buildZone` now tries, when the first reading finds no chain within 50 degrees, the island's own nearest cell on the ground alone with pieces of 20 cells (`RAMP_CELLS`; `crossing` takes `decks` and `minCells`). Same triangles, same 50 degrees; no link, no loosened slope.
- The unit test pins the automatic links at 5 (7 before) and walks both flight masters to three harpy spawns.

## Decisions

- The owner's rule (« don't invent or tweak it, look into how theses quests/zone are realy accessed by a player ») applied: a quest guide says « head to the southern wall of Thousand Needles and head west. You will eventually come to an area called Screeching Canyon with a ramp leading up to the harpy cave », the ramp at (27, 49) and the cave mouth at (27.6, 51.3) on the zone's map, which the box turns into about (-5404,-1621) and (-5473,-1648): the ramp found in the terrain starts 4 yards from the second.
- The 99,191-cell plateau (z 2 to 219) the report listed as an island held no place of its own (the 7 clusters' centres fall on the hill above their spawns); with the cave joined it is a piece the main land does not reach and is blocked like any other (-98,145 passable cells in Thousand Needles). It was joined before only by a 0-yard link between its ground at z 86 and a hive's floor at z -108.

## Rejected

- A hand link in `links.json` or a looser slope limit for the canyon wall: the way is in the terrain's triangles.
- Loosening the ramp rule for every island (a bigger distance or a steeper triangle): the rule keeps the client's 50 degrees; only where it looks from changed.

## Open

- Still waiting for the owner, untouched: Thousand Needles' iron butte at (-5622,-2317) (a cliff, 81 degrees), Badlands' Purple Lotus (81.9), Wetlands' Foggy MacKreel (a mounted jump from the Arathi side), and Azshara's two wrongly filed places (Winterspring's Hederine, Orgrimmar's Ogunaro Wolfrunner). This finding explains none of them.

## Measured

- Full build, 39 zones, before and after: only zone 400 moves. Thousand Needles: islands 3 to 1, passable cells 473,518 to 375,373, places on the main land 904 to 901 (3 harpy clusters' centres, on the plateau above the cave, are within 25 yards of the cave's floor), places farther than 25 yards 1 to 1; automatic links 7 to 5 in the world.
- Routes (the grid's own search): Nyse (Freewind Post) to the harpies 1,106 to 1,234 yards on foot with 1 ride (the Great Lift), 3,949 with 2 rides before; Thyssiana 1,449 to 1,577 yards with no ride.
