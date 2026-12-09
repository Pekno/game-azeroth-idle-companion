## Summary

- The walk search charges a step between a floor and a swum cell the swim's price, so a route along a pier walks the deck instead of zigzagging between the deck and the water under it; the swum yards from a flight master to a ship's stop fall from 120 to 29 (Rut'theran), 66 to 12 (Theramore), 49 to 15 (Menethil), 148 to 99 (Auberdine's first pier).
- Ratchet's dock is filed in the Barrens (`zone:17`), not Durotar: a stop that several boxes hold goes to the zone whose own town stands nearest (`dockZone`). `world.json` differs in `transports` only, one field (`docks[0].zone` of the Ratchet and Booty Bay ship).
- The walk grid file is unchanged; the piers were not cut off by it (see Decisions). Auberdine's pier is, by the client's model (see Open).
- Closes #329

## Decisions

- The owner's rule (« don't invent or tweak it, look into how theses quests/zone are realy accessed by a player »): no raised slope limit, no generic shortcut. The cause was looked for in the data on two piers before any rule was written.
- **Rut'theran (Menethil, Theramore)**: the pier is one floor surface joined to the shore by steps, and the dry flood of the file reaches the stop's pier (10 to 14 yards). The routes swam because `prepare` priced a step between a floor and a swum cell like a land step: floor, water, floor, water along the pier cost the same as the deck, the search took either, and the route counted the water cells as swum. Fixed in the search (a swum step costs the swim's price).
- **Auberdine**: the grid's reading is right. `auberdinedock.wmo`'s landward end is a flat deck at 11.5 to 13.6 yards over a beach at 0.1 to 1 yard, closed by a vertical wall (72 to 74 degrees, 2 yards high); the plateau (8 yards) is 17 yards inland. No walkable triangle of the model reaches the ground; the best step is 62 degrees between the middle heights of two cells. Nothing was invented for it.
- **A rule from the model's triangles** (join two cells by one deck triangle of real slope within 50 degrees spanning both) was built and measured over the 39 zones: 3 of the 97 deck pieces near the surface closed and 1 cell of the world changed. Dropped: no rule for no effect. The "about 70 pieces" of the issue are 64 pieces 7 to 14 yards under the water (the piers' and boats' underwater parts: not walked) and 33 above it.
- **Dock zone**: the importer's spawn labels were no guide (six creatures round Ratchet's dock carry Durotar's label, one 17 yards from the stop); the zone's own town (its nearest inn, flight master, vendor or graveyard) is: Kilxx at 109 yards for the Barrens, none of Durotar's within 300.
- The steps' price is a sim change (`src/sim/zone/path.ts`), in its own commit so it can be dropped; it moves every route that uses a pier or a floor over water (the climb's yards swum change a little). No balance block was run.

## Open

- Auberdine's pier is cut off from the beach (221 yards swum from Caylais Moonfeather to the second pier, 99 to the first): the model's other faces (the extraction keeps the collision faces and the render faces that are not details) or another placement may hold the stair or ramp; the raw WMO group would say. A hand link needs a `why` from the client.
- Ratchet's own pier (`ratchet_dock.wmo`, uid 451823, 54 yards from the stop) is not ground: no place stands on it, so the towns' proof does not stamp it (the Barrens' route swims 94 yards to the ship). Docks as places for that proof need the floor's height under the stop.
- Booty Bay: 110 yards swum (a bay crossing the search prefers to a 270-yard walk round the walkways); a boarding rule that must be dry would need its own search.

## Measured

Yards swum on the sim's route from the zone's flight master to the ship's stop (`routeBetween`), the grid file unchanged (1,544,119 bytes, the pushed one), before / after the step price:

| dock | from | before | after |
|---|---|---|---|
| Ratchet (Durotar's grid before: 169, 137 yd from land) | Bragok | 169 | 94 |
| Booty Bay | Gringer | 167 | 110 |
| Menethil (Theramore boat) | Shellei Brondir | 49 | 15 |
| Theramore | Baldruc | 66 | 12 |
| Rut'theran | Vesprystus | 120 | 29 |
| Auberdine (Rut'theran boat) | Caylais Moonfeather | 148 | 99 |
| Menethil (Auberdine boat) | Shellei Brondir | 38 | 14 |
| Auberdine (Menethil boat) | Caylais Moonfeather | 221 | 221 |
| Feathermoon | Fyldren Moonfeather | 14 | 14 |
| Forgotten Coast | Shyn | 62 | 13 |

The dry flood of the file (no water cell crossed, floors counted) from the flight master reaches within 10 to 14 yards of every stop but Auberdine's (214 and 221), before and after (the file did not change).
Deck pieces outside the main piece within 15 yards of the surface, 39 zones: 97 (64 under the water, 33 above), 94 with the triangle rule tried; islands 13 and 13; passable cells 20,297,171 and 20,297,172. Grid build 127 s, file 1.47 MiB. The world: 27 s.
