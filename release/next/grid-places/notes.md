## Summary

- Part of #317. The grid's 13 places joined only by an automatic link were each looked at in the client's terrain, models and the dump, as the owner asked (« don't invent or tweak it, look into how theses quests/zone are realy accessed by a player »): **one is fixed** (Durotar's shrine, a path narrower than a cell), **five are cliffs or another zone's places** (evidence and a proposal below), **seven are floors the models do not join** (cause narrowed, left open).
- The builder reads the terrain's own triangles for an island across a plane gap (`tools/walk-grids/ramps.ts`): when the gentlest chain of triangles is within the client's 50 degrees, its cells are passable. 12 islands left (13), 12 automatic links (13).
- Tooling: `readTriSlopes` (terrain.ts), the route `/wmo-dropped` of the bake's wow.export and its `wmoDropped` wrapper (the floor-like triangles `/wmo-walkable` leaves out, with their MOPY flags).

## Decisions

- A cell the corners' average cuts is a ramp only on the evidence of a chain of walkable triangles that joins an island holding a place to the main land (steepest triangle within 50 degrees). No raised slope limit, no rule for every cell.
- The world is not touched: Azshara's two wrong-zone places are reported, not moved.

## Rejected

- A rule for every cell (two adjacent walkable triangles between two open edges): 397,000 cells opened (2 %; Feralas 219,000, Thousand Needles 37,000, Silithus 37,000, Barrens 25,000), the cliff sides the levels' branch closed among them, and a new island in Desolace.

## Measured

| Place | What it is | Cause found | Fix | Route from the flight master, before (automatic link) | after |
|---|---|---|---|---|---|
| Durotar, Minor Manifestation of Fire (-246,-4010), Shrine of the Dormant Flame | 224 cells, 12 yd away | a path spiralling up the mountain: a chain of 47 triangles, the steepest 48.8 degrees, about 98 yd; the cells' average cut it | ramp rule: 6 cells opened | Doras: 2,129 yd, 1 ride (12 yd link) | 2,288 yd, no ride |
| Thousand Needles, Iron Deposit (-4761,-1702) | butte of 387 cells at z 92, 108 yd over the canyon | cliff all round: gentlest chain 78 degrees; no higher ground within 30 yd; no dump spawn near | none | Thyssiana: 1,041 yd, 1 ride | same |
| Thousand Needles, Iron Deposit (-5622,-2317) | butte of 209 cells at z 93, Freewind side | cliff: 81 degrees, 82 yd over the neighbour | none | Nyse: 517 yd, 2 rides | same |
| Badlands, Purple Lotus (-6583,-3132), Angor Fortress | plateau of 241 cells, z 345 (dump) | cliff: 81.9 degrees, no model near (bushes only) | none | no flight master in the zone | same |
| Azshara, Hederine places (4270..4411,-4036..-4524) | 48,799 cells, 13 places | **Winterspring's places** (AreaTable: Frostwhisper and Darkwhisper Gorge), 76 degrees to Azshara | none | Jarrodenus: 4,040 yd, 1 ride (21 s) | same |
| Azshara, Ogunaro Wolfrunner (2159,-4654) | 4,765 cells | **Orgrimmar's** (AreaTable: Orgrimmar; the city's WMO is `NOT_GROUND`) | none | 1,019 yd, 1 ride | same |
| Mulgore, Copper Vein (-2229,365) | a 34-cell knoll ringed by cells over 60 degrees at z 153, between Mulgore's land (C, 631,516 cells) and a 263,145-cell piece to the west (B); its vein votes for B, which touches C only by the 0-yd link at the cave `md_mushroomcave06` (z 39..103 under ground at 195) | not settled: no dump spawn within 35 yd, the vote lands on the nearer piece (B); how a player reaches the knoll is not in the data read | none | Tal: 1,508 yd, 2 rides | same |
| Wetlands, Foggy MacKreel (-2357,-2423), z 74.9 | 487 floor nodes (z 39..102) of `thandolspan.wmo` | the bridge's middle: its floors are 17 to 30 yd from the rest at the same height. The model's own faces have **no floor there**: the floor-like faces `/wmo-walkable` drops (flags 0x24 and 0x64, render and detail, 35 near the gap) do not fill it (`/wmo-dropped`, uid 172370); the debris of M2s lies at z -11..-20 under it | none | Shellei: 2,452 yd (623 swum), 1 ride (0 ms) | same |
| Thousand Needles, harpies' mesa (-5514,-1607) and its bridges (-5598,-1617) | 99,191 cells (piece E, z 2..219) and 1,469 (piece B, z -2..50) | the bridges' floors (1,412) are 5 to 12 yd over the ground at 19 to 29 degrees and the plan gap is 9 to 22 yd: no model joins them | none | Nyse: 3,949 / 3,927 yd, 2 rides | same |
| Stranglethorn, cave at (-11173,-102) | 651 floor nodes (z 1..24), the dump's Splinter Fist at z 7.5, the vein at z 8.1 and 80.5 | `md_ogremound.wmo` floors stop 56 yd under the hill's ground (z 77): no floor of the model reaches the surface; the mouth is a hole or a model the builder does not stamp | none | Thysta: 1,317 yd (27 swum), 1 ride | same |
| Eastern Plaguelands, Invader's Scourgestones (2833,-2551) | 27,418 ground cells (z 106..305) | the spot has no spawn height; the dump's Crypt Fiends 18 to 36 yd away stand at z 79 to 88, 80 to 90 yd under that ground, in the Plaguewood tunnel; the vote lands on the surface cell above | none | Georgia: 4,020 yd, 1 ride | same |
| Silithus, Hive'Regal Hive Lord (-8180,748) | 413 ground cells at z 28..161 | the dump's Hive'Regal Slavemakers 40 yd away stand at z -85 and -58: the hive is underground (`mini-hive_c.wmo`, z -86..-5) and the vote lands on a surface cell | none | Cloud Skydancer: 1,540 yd, 1 ride | same |

- Totals (islands = automatic links): 13 to 12. Passable cells 20,297,171 to 20,297,189 (+18: the 6 ramp cells and what they join). The file 1,545,838 to 1,545,821 bytes (1.47 MiB). Full build about 120 s (100 before; the triangles are read for the islands of the 5 zones only). Pictures: `local/walk-grid/screens/gp-<place>-before.png` and `gp-14-grid-places-v1.png`; the grid before and after: `local/walk-grid/gp-before.bin.gz`, `grid-places-v1.bin.gz`.
- Tests: a unit test for the ramp rule on a synthetic wall (opened by a chain within 50 degrees, kept by a cliff), one for Durotar's shrine on the real grid (no automatic link, no ride, 2,288 yd), one pinning the 12 links left.

## Open

- **Cliff butte nodes** (Thousand Needles' two Iron Deposits, Badlands' Purple Lotus): no way on foot exists in the client's data; a player gets there only by flying or a drop from higher ground (none beside them). Proposal: take a node out of the checked places when the gentlest triangle chain to the main land is over 70 degrees (a rule from data), and let the automatic link go with it.
- **Azshara's two wrong-zone places** (Winterspring's Hederine, Orgrimmar's Ogunaro Wolfrunner): the importer files places in a zone by its box, and Azshara's overlaps the others. Proposal: file a place by the zone its chunk's AreaTable area belongs to (an importer change, not made here: it changes `world.json`).
- **Seven pieces of floors** (Mulgore's vein, Wetlands' bridge, the harpies' mesa and its bridges, Stranglethorn's cave, Eastern Plaguelands' spot, Silithus' hive): the causes above. For the Plaguewood tunnel, the hive and the cave the place's own height decides the piece (the dump's creatures stand 55 to 90 yd under the surface cell the vote lands on); a hand entry or a link needs the mouth, which the model data read so far does not show. The Wetlands bridge's gaps are in the model itself. Needs a decision or a look at the models' entrances in the workshop.
