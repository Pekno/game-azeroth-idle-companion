## Summary

- The walk grids have height now: a ground and up to 7 floors over it (a mesa's top, a rope bridge's span, a lift's platform, a tunnel's floor), a format `WGR2`, a reader and a search that walk the layers, and the dump's lifts are links again (always, the search rides one when it is quicker).
- Closes #321

## Decisions

- Under the owner's rule of 9 Dec 2026 (« don't invent or tweak it, look into how theses quests/zone are realy accessed by a player »): ground is what the client's terrain and models say. A floor joins the ground or another surface only by a step of heights that is walkable at **50 degrees, the client's own walkable slope** (`STEP_GROUND_DEG`, `STEP_DECK_DEG`), measured between the middle heights of the two levels; the grid's 60 degree cell rule is left as it was. A deck level within `WALK_CELL / 2 * tan 50` of its cell's ground is that ground.
- A cell with a ground and a floor is represented by one node each: layer 0 is the ground, a surface of floors (floors joined by steps) is coloured onto the lowest layer no surface sharing a cell or touching it in the plan uses, the biggest first, 8 layers at most (the world needs 4). A place on such a cell stands on the layer of the dump's spawn height (`prefs`).
- A lift is always a link; the old rule that skipped a lift whose two platforms were already joined is gone, because the plane's join was the leak.
- The grid is built again with the cells it kept as the only passable ones, until none changes, so that the corner rule of the graph never squeezes between two cells the file blocks (the sim's search reads the file).

## Rejected

- A raised slope limit or a generic ramp: nothing the game has.
- One extra layer where the highest floor wins: 11,000 leaks, cells dropped.
- Joining floors by the overlap of their height intervals: a cliff face became a ramp (Thunder Bluff's mesas were climbed on foot).

## Open

- Seven pieces that the flat grid joined to the main land only by overlap across a height gap (36 to 88 degrees) are separate now, and each is still joined by the build's automatic link, a 0-yard link between two layers of one cell. All hold places, so the links stay until the real way in is found; they are added to #317:
  - Mulgore: a Copper Vein node (-2229,365), 263,145 cells of ground at 174-195 yd;
  - Thousand Needles: the harpies' mesa around (-5500,-1600), 7 places on 99,191 cells and 6 on the 1,469 cells of its bridges;
  - Stranglethorn: Splinter Fist Warrior, two Enslavers and Zzarc' Vul around (-11200,-150), a cave under the hill at (-11173,-102) whose mouth the build does not find;
  - Eastern Plaguelands: the quest spot of Invader's Scourgestones (2833,-2551);
  - Silithus: Hive'Regal Hive Lord (-8180,748);
  - Wetlands: the giver of MacKreel's Moonshine (-2357,-2423).
  None is near a lift of the dump.
- About 70 deck pieces within 15 yd of the water's surface (boats' and piers' ramps) meet the main piece at 50 to 60 degrees and are cut off; the 50 degree rule was not loosened for them (a looser step reopened Thunder Bluff's cliff).
- Two layer-1 floor nodes of the Barrens are unreachable by steps; the test allows 8 nodes a zone.

## Measured

- The climb, 8 seeds, against main at 4e102544: 248.2 h to 248.6 h, every seed at 60, deaths and give-ups flat. Yards swum per climb 97,900 to 104,200 (+6 %): Stranglethorn +4,289, Feralas +1,772, Western Plaguelands +912, Hinterlands +654, Redridge +449, Arathi -1,823.
- The extra swim is sunken floors no longer counted as land: of the 49,444 deck levels over water (all land on the flat grid), 37,664 are in the main piece and 11,780 are cut off, 8,651 of them more than 15 yd under the surface. In Stranglethorn a route from (-13882,533) to (-12111,504) crossed 58 yd of a floor lying 78 yd under the water and swims there now (629 to 698 yd).
- Desolace loses 87,298 cells east of its box (one piece of 78,479 cells that only 20-yard cliffs joined to the zone); none of the zone's 1,331 places stands there.
- File 1.47 MiB (1.06 before); full build about 100 s (three passes of about 33 s).
- Search, 395 routes over five zones: 1.75 ms mean (1.39 before), worst 84 ms (43).
- Routes: Thunder Bluff, Kauth to Innkeeper Pala, 1,354 yd and one ride of 9.4 s (1,132 yd straight and no ride before); the Great Lift, foot to top, 38 yd and one ride of 18.8 s (1,646 yd on foot before); Freewind Post's lift, foot to the village, 41 yd and one ride.
- Cells needing both levels: Barrens 42,315, Stranglethorn 29,727, Elwynn 21,922, Dun Morogh 17,679, Mulgore 8,846. Passable cells 20,498,989 to 20,297,171.
