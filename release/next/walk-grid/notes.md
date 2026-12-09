## Summary

Closes #286

- A walkable grid per zone, cut out of the client's terrain at 4.17 yards a cell by the new local tool `npm run walk-grids` (`export`, `build`): land, water or blocked, the dump's lifts and hand links joining land, islands joined by an automatic link. One gzipped file (≈ 1 MiB, 39 zones), a new managed path of the pictures' store (`src/assets/walk-grids.bin.gz`).
- Loaded at boot beside the world and handed to the sim in the content (`buildContent(BASE, world, walkGrids)`, validated); a content with none walks the straight line.
- The sim finds paths on it (`sim/zone/path.ts`: integer A*, Bresenham smoothing, a per-game cache), and a `WalkLeg` carries its `route`; the leg's time is land yards at the run speed (mount factor) plus water yards at the swim speed plus the lifts' rides; the hero's place follows the polyline. The way home, the vendor trip, the ghost run and every leg use it.
- Read-only for the map drawing: `legRoute(g)`, `ghostRoute(g)`, `routeAt`, `heroNow`, `legProgress`.

## Decisions

- Slope limit 60° on a cell's average gradient (the client's 50° is per triangle); verified on Coldridge Valley, not on Revantusk Village (see Open).
- Swim at 4.72 yd/s, a mounted hero dismounts; the ghost swims too (same rules for everyone).
- Lift ride time is the straight distance between the platforms at the run speed: the dump has none.
- Interiors are not modelled: a stub of the real distance from the nearest passable cell; bridges are not modelled.
- Choosing (the pull radius, the nearest vendor and graveyard) stays on the straight line; only the walk is the path.
- The grids are generated on disk and never committed here; `assets:push` is the session's step.
- The views (the UI half): the minimap's and the world map's dotted line is the path ahead (`heroPlace(g).ahead`: from the hero's place to the walk's end along the route's points), the arrow turns along the stretch under way (the whole stretch's direction, eased a third of the gap a frame so a corner turns it rather than snaps it), the way home on foot and the ghost's run use their routes too.
- The walked stretch is **not drawn** (on the map and the minimap): the arrow marks where the hero is, a trail behind would double it and cross the marks the hero passed; what the player reads on a map is where the hero is going.
- Water and lifts are told by the stroke, with no new picture: gold dots on land, thicker pale-blue dots in the water, thicker long gold dashes up a lift (on the map a stroke of its own each; on the minimap the dash of the canvas line), and by words: the bar and the tracker end the walk line with « · à la nage » or « · dans l’ascenseur » while the hero is on such a stretch (`LegLeft.seg`), and the map's legend gets a line of what the path is made of (« À la nage · dont 219 m à la nage · un ascenseur »), which may wrap to two lines, so no fact is cut at the panel's edge (the walk's first line no longer carries the stretch under way).
- On the minimap a destination beyond the round map holds its icon where the path leaves the map (the rim), so the line and its icon meet; a destination inside shows the whole path.
- The road scene while swimming: the hero sheets have no `swim` row (the bake's `walk` row is Run, Walk), so the hero keeps running, **on foot**: the mount and the cheetah form are off for everyone while `heroSeg` is `water` (the sim dismounts them). No picture was invented.

Mocks, before (#285) and after, of the world map's legend and the minimap (the map's layer is the picture with the line, the arrow and the icons):

```
BEFORE  legend                                          AFTER  legend (path with a swim and a lift)
 En route vers l'objectif · 495 m · 1 min 21 s           En route vers l'objectif · 495 m · 1 min 21 s
 ! 12 à prendre                                          À la nage · dont 219 m à la nage · un ascenseur
 Auberge 293 m   Maître de vol 411 m                     ! 12 à prendre
 Marchand 293 m  Cimetière 281 m                         Auberge 293 m   Maître de vol 411 m
                                                         Marchand 293 m  Cimetière 281 m

BEFORE  map and minimap                     AFTER  map and minimap
 arrow ->  . . . . . . . . [?]               arrow ->  . . . .  ~ ~ ~ ~ ~  = = = =  . . . [?]
 (one straight dotted line to the            (the route's points: land dots, then blue dots in the
  destination, the arrow turned along it)     water, long dashes up the lift; the walked part is not
                                              drawn; the arrow turned along the stretch it is on)

BEFORE  outing bar                                  AFTER  outing bar (in the water / in the lift)
 0/10 étapes · En route vers l'objectif · 495 m · 1 min 21 s        ... · 495 m · 1 min 21 s · à la nage
                                                                    ... · 160 m · 9 s · dans l'ascenseur
BEFORE/AFTER  tracker: the gold line « En route vers l'objectif · 495 m » takes the same « · à la nage ».
```

## Measured

Climb, 8 seeds, against main's `8668388` run (`main-v0.196.1@8668388a57-climb.json`), no stuck seed in either:

- Hours to 60 (`climb.simH`): 235.2 (206.0 to 261.8) to 241.7 (220.1 to 273.3), +2.8 %, within the seeds' noise (sd 17 to 21). Zone hours (`climb.zonesH`): 256.6 to 277.0, +8.0 % (the spike's +8 %).
- Share of the zone's time walking, by bracket 1-10 to 51-60: 48.9, 58.9, 55.4, 47.0, 49.0, 39.7 % to 53.4, 61.1, 59.4, 51.1, 53.3, 42.0 %.
- Hours by walk kind (summed over the brackets): giver 17.5 to 20.6, objective 33.9 to 37.4, handin 9.5 to 11.1, fight 20.9 to 23.3, home 17.7 to 19.1, ghost 12.5 to 12.4.
- Path over straight line by bracket: 1.38, 1.21, 1.34, 1.35, 1.35, 1.31. Yards swum a climb: ≈ 1,100, 9,100, 10,100, 74,300, 68,400, 8,100 (171,000 in all, ≈ 10 h of swimming at 4.72 yd/s).
- Minutes a level (bracket `sim`): 27.9 to 30.0, 105.5 to 107.7, 178.0 to 187.3, 331.4 to 351.4, 394.7 to 401.1, 415.5 to 414.3.
- 8 h absence CPU on the real world, grids against none: −9 % to +2 % (noise).
- Unit tests, check, and the e2e specs of the road and outing pass.

## Open

The owner's questions are #302 (the swimming, the island links, the ghost on water); the swim animation, the buff row and the scroll speed in water are #301.

- Revantusk Village is not cut off at 45° or 50° on the flight master's neighbourhood: the spike's claim for it did not reproduce; Coldridge's did.
- The ghost swims (Classic's Ghost aura may walk on water: to check against the client).
- The island links the build made, read them in `local/import/walk-grids.json`; the longest (Winterspring 651 and 312 yd, Azshara 165 and 147, Teldrassil's sea 112) want an owner's look and a better one in `tools/walk-grids/links.json`.
- Swimming takes about 4 h of a climb's brackets 31-40 and 41-50 each (68,000 to 74,000 yards), across coves and coasts where the swim is quicker than the way round: is it what the owner expects?
- The hero sheets have no swim animation: the hero runs on the water (a bake of the client's Swim clip is out of scope here; the missing picture is a `swim` row of `HERO_ROWS`).
- The buff row (`riding(g)` in `sim/zone/trip.ts`) still shows the mount while the hero swims; the road scene already draws it on foot.
- The road's scroll speed does not change in the water (`targetSpeed`: the mount's factor), so a mounted hero's scene runs faster than its swim; the time and the distance are the path's.
