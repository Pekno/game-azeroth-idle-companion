# Where things are: the quests' and the zones' positions

Part of the world and the client's pictures docs (docs/content.md).

Issue #284, the second sub-issue of #24 (the quest log, the real walk): the importer writes, into `world.json`, where each quest happens and where a zone's service NPCs and nodes stand.
**Nothing in `src/sim` reads any of it yet**: the walk is the next sub-issue (#285); this step only puts validated positions in the world.
Code: `tools/import-cmangos/places.ts` (pure; `build.ts` calls it once the zones, their quests and the spawn points are final), types in `src/content/types/places.ts`, validation in `src/content/validate/places.ts`, tests in `tests/unit/content/quest-places.test.ts`.

## The shape

Every position is the dump's own `position_x`, `position_y` rounded to a yard, **x then y** (x runs north, y runs west; never `[y, x]`).
The continent is the zone's, in `ZoneDef.extent.map`.

- **`Spot`** `[x, y, r, n]`: a cluster of spawn points, its centre, its radius (how far its farthest point lies from the centre; 0 for a lone point) and its number of points.
- **`Place`** `{ zone?, map?, at: Spot[] }`: the spots of one thing in one zone.
  `zone` missing: the quest's own zone (the zone whose list holds the quest; for a landmark, its zone).
  `zone: 'zone:<AreaTable id>'`: another zone of the world.
  `map: 0 | 1`: a continent, when the spawn points stand in none of the 39 zones' boxes (a capital's streets: Orgrimmar, Undercity, Thunder Bluff are outside every zone's box; the coordinates are still real).
  Never both.
- **`ZoneDef.extent`** `{ map, box: [minX, minY, maxX, maxY] }`: where the zone's picture lies in the world, the client's UiMapAssignment row of its area (`Region`, one whole-area row per zone, an error otherwise).
  A point `[x, y]` is at `u = (maxY - y) / (maxY - minY)` from the picture's left edge and `v = (maxX - x) / (maxX - minX)` from its top, both 0 to 1 (north is up and west is on the left, because y runs west).
- **`ZoneDef.places`** `{ inns, flights, vendors }`, each a list of `Landmark` `{ entry, name, at: [x, y], side? }`, one per spawn point: the creatures with the innkeeper flag (128), the flight master flag (8), and the vendors (flag 4) that sell food or drink (an item of the innkeepers' supply categories, `SUPPLY_CATEGORY`).
  `side` when only one side's heroes may use it (the creature's FactionTemplate, `FactionGroup | FriendGroup`, bit 2 Alliance, 4 Horde: friendly to one side only); neutral NPCs (Booty Bay's) carry none.
  53 innkeepers, 61 flight masters and 244 food or drink vendors.
- **`NodeDef.at`** `Spot[]`: where the resource node grows, every template merged into it (`nodeEntries`: the lowest entry names the node, the others share its spots).
- **`QuestDef.at`** `{ giver?: Place[], from?, ender?: Place[] }` and **`goal.at`** `Place[]` on the kill, loot, gather, use, escort and explore goals.

Example (Westfall, « The People's Militia »):

```json
{ "id": "quest:12", "name": "The People's Militia", "giver": "Gryan Stoutmantle",
  "at": { "giver": [{ "at": [[-10509, 1045, 0, 1]] }], "ender": [{ "at": [[-10509, 1045, 0, 1]] }] },
  "goals": [{ "kind": "kill", "target": "npc:504@40", "count": 15,
              "at": [{ "at": [[-10188, 1910, 34, 10], [-10481, 1335, 37, 5], [-10284, 1398, 28, 4]] }] }] }
```

The ender is written whenever it has a spot, even when it is the giver's (a missing list means no spot, never « the same as the giver's »).

## Where a point is: its zone

A spawn point is in the zone **whose box holds it** (the 39 boxes, on its continent); when several boxes hold it (Stormwind lies inside Elwynn's box) the build's own zone label wins if it is one of them, else the zone of the nearest labelled spawn among them; in no box: no zone (`map`).
The build's label (`Spawn.zone`, from the anchors) and the box agree for 50,239 of the 51,099 creature spawn points; 714 lie in another zone's box than their label and 146 in none.
The box is what the validator checks, so an objective's own-zone spots are the points the box agrees with.

## What an objective gets

- **kill**: the target's and the credit creatures' spawn points; **loot**: the spawn points of the droppers the goal lists (`from[].mob`); **use** (a creature): the creature's; **escort**: the escortee's.
- **gather**, **use** (an object): the object's spawn points.
- **explore**: the quest's area trigger (`areatrigger_involvedrelation`) at the position the client's `AreaTrigger.csv` gives, with its radius, one spot of one point (the dump has no trigger positions).
- **bring** and **standing** have no place; a **use** of a spell with no target either.

The spots are the points **inside the quest's own zone** only (the quest belongs to the zone where it is done); a monster that has points in other zones keeps its own zone's.
An objective with no point in the zone has no `at` and is listed in `quest-places-missing.txt` with the reason:

- *summoned*: the creature has no spawn point because a quest, item, object or monster summons it (`goal.summon`), or every dropper of the loot goal is summoned: **no spot, listed** (the sim has the summoner's place from its own goal when it needs it);
- *none inside the zone's extent*: it has points elsewhere (the escortees of « The Escape » and « Hints of a New Plague? », three Hillsbrad kill targets that stand in Alterac or the Arathi Highlands boxes);
- *no spawn point on the continents*: an instance's, a scripted or an event-only creature.

## The giver and the ender

- **A creature** (`creature_questrelation`, `creature_involvedrelation`), else **a game object** (`gameobject_*relation`: a wanted poster, a body, a book; `from: 'object'`).
  When a quest has several giver creatures, those friendly to the quest's side are kept when any is (the dump lists the quest at each race's city).
- **In the quest's own zone** when it has a point there (and only those); otherwise **every zone it stands in**, each place with its own zone id (`zone`), or the continent (`map`) when in no box.
  A giver or ender in a neighbouring zone therefore keeps its real spot: 168 quests are taken in another zone (Dun Morogh's « Stout to Kadrell » is given in Loch Modan), 6 in no zone (« The New Horde »'s Eitrigg stands in Orgrimmar).
- **A quest an item starts** (`item_template.startquest`; the giver is the item's name, `from: 'drop'`) is taken **where the item drops**: the spawn points of the creatures whose loot (references and groups resolved by `LootChances`, seasonal and never-met rows left out) can give it, and of the chests that can, in the quest's zone first, else in every zone they stand in. 52 quests.
- **An escort quest** with no giver spot starts at its escortee's spawn (`from: 'escort'`); none in this dump needs it (the escortee is the giver).
- **No spot at all** (the quest stays in the world and plays as today; `quest-places-missing.txt` says why): the giver is a creature or object with no spawn point on the continents (an instance's, scripted, event-only: 11), an item no creature or chest with a spawn point drops (22, the Silithus hive quests among them), or no relation row names one (a script or an area trigger takes the quest: 4); the ender likewise (4 with no spawn, 5 with no row).

## Pools, groups and events

A spawn point counts once whatever its pool or group: every point of a pool is a place the creature can stand, so all are clustered (`n` counts points, not the expected number up at once).
Points that exist only during a game event (`game_event_creature`, `game_event_gameobject`) are left out, as in the zones' monsters (`readSpawns`): a quest given only during a holiday has no spot.
A spawn point with several possible entries (`creature_spawn_entry`, spawn groups) belongs to each of them.

## The clusters

`clusterSpots` (`places.ts`): the points in order (x, then y) join the nearest cluster whose centre is within `clusterRadius` yards, else start one; the centre is the mean, `r` the farthest member; the biggest cluster first.
More than `maxClusters`: the radius grows by half and it starts again.
Both are `config.json` `positions` (reasons there and in `config.ts`): **50 yards**, a camp's size (a pack stands within about 40, a quest hub within 60), and **20 clusters**, the most an objective keeps (the sim walks to a place, not to a spawn point; a monster spread over a whole zone is one list of 20 wide spots with their `r`).
115,875 spawn points became 19,214 spots.

**Places nobody can walk to** (#317, 2026-12-13): `positions.noWay` is a list of `{ zone, node, at: [x, y], tolerance?, why }`; the cluster of that node (`node:<entry>@<zone>`) in that zone whose centre is within `tolerance` yards (default 2) of `at` is dropped from the node's places after the clustering, so every other cluster stays as it was (`dropNoWay`, `places.ts`). The `why` is the evidence (the walk grid's gentlest chain of triangles and its steepest angle). An entry that drops nothing makes the import fail (`assertNoWayUsed`). Today: Thousand Needles' Iron Deposit at (-5622, -2317) and Badlands' Purple Lotus at (-6583, -3132). Tests: `import-no-way.test.ts`.

**Copies filed under the wrong zone** (#317, the owner, 2026-12-14, option A): where two zones' picture boxes overlap, `labelByNeighbours` can file a monster, a node or an innkeeper under the neighbour. A general rule (« a place whose terrain area is another world zone's that holds the same creature is dropped ») was measured and rejected: it dropped 279 monster and 169 node clusters, left 87 monsters and 9 nodes with no place and broke quest 676 « The Hammer May Fall ». `positions.strays` applies it only where the list names it: `{ zone, of, monsters?, npcs?, nodes?, why }` (`planStrays`, `planNodeStrays`, `places.ts`). The places of those creatures filed under `zone` are left out of it (the monsters' and nodes' clusters, the innkeepers' landmarks, the quests' goals). The importer checks the claim and fails when it is untrue: each spawn point's terrain area (the MCNK AreaTable id of its chunk, `tools/walk-grids/areas.ts`, then its ParentAreaID parents) must reach `of` and never `zone`; for a monster or a node `of` is a world zone whose own list already holds it with places; a node loses only its points the terrain puts in `of` (one in neither area stops the import); an entry, a creature or a node that matches nothing fails. It needs the client's terrain tiles in `local/client/terrain/` (`npm run walk-grids -- export`). Today: the Hederine Initiate, Manastalker and Slayer (7461-7463, 11 clusters) and the Rich Thorium Vein's two points (4312,-4113) and (4448,-4533), which stand in Winterspring's Frostwhisper and Darkwhisper Gorges (`of` 618), and Ogunaro Wolfrunner (3362), the innkeeper of Orgrimmar's Valley of Strength (`of` 1637, an area of the terrain, not a zone of the world). The three Hederines stay in Azshara's monster list with no place, like any monster with no spawn point inside the zone's box; Azshara has no inn left. Tests: `import-strays.test.ts`.

## Validation

`validate/places.ts` (after `hunterPets`, before `pvp`): optional until the import has run (a bare test dump has no extent, and then no quest, goal or node may carry a position); with extents, every zone has a box on continent 0 or 1 (min under max), each spot is `[x, y, r, n]` of whole numbers with `r ≥ 0` and `n ≥ 1`, and **its centre lies inside its zone's extent** (the place's own zone, or the `zone` it names; a `map` place only needs a continent), a landmark's `at` too, `zone` names a zone of the world and is never the quest's own, a place never names both `zone` and `map`, an objective other than explore names neither, `from` is `object`, `drop` or `escort` and only with a giver, and `at` is on no bring or standing goal.
**Tolerance: 1 yard** (`PLACE_TOLERANCE`): the importer gives a point a zone only when that zone's box holds it, and a centre is the mean of its points, so it is inside; the yard is the rounding.

## The counts (the import of 2026-12-16)

1,678 quests. Per side (a quest for both sides counts in both): Alliance 1,129 quests, 1,077 with every position (giver, ender, each objective that asks a place), 49 with some, 3 with none; Horde 996, 940, 54, 2.
Givers by where they stand: the zone 1,271, another zone 168, a continent only 6, a dropped item 52, a game object 144, none 37.
Objectives with no spot: 16 loot (every dropper summoned), 7 kill (4 summoned, 3 standing outside the zone's box), 3 escort (outside the box).
Nodes: 340 of 344 have spots (the 4 others, three of Alterac Mountains and one of Felwood, have no spawn point inside their zone's box).
The importer prints the counts (`quest-places.txt`) and lists every quest or objective with no spot and its reason (`quest-places-missing.txt`), both in `local/import/`.

## The monsters and the graveyards (issue #285, the import of 2026-12-07)

The real walks need two more things the quests' own places did not give, both written by the same importer step (`places.ts`):

- **`MobDef.at`**: every monster of a zone's `mobs` list carries the spawn clusters of its creature in that zone, in the same `Spot` shape and by the same clustering (50 yards, at most 20), so an ordinary fight can be drawn among the monsters that stand near the hero and the walk to the pull is the distance to the nearest cluster's edge.
  2,586 of 2,617 monsters have spots (17,824 clusters); the 31 others have no spawn point inside their zone's box (an ordinary fight with none is played in place, as before).
- **`ZoneDef.places.graveyards`**: the zone's graveyards, from `game_graveyard_zone` (`ghost_loc` is the zone's area id, `faction` 469 Alliance or 67 Horde, 0 both) and the spawn point of the safe location in `world_safe_locs`; the test graveyard is left out.
  87 graveyards in the 39 zones, each with the `side` its faction names. A graveyard may stand outside the zone's own box (the box is the picture's, a graveyard serves the area), so the validation holds it to the continent only.

The world changed by additions alone: a comparison of the old and the new `world.json` (every key walked) finds only the new `at` of monsters and the new `graveyards` of places.

## Where a new hero starts (issue #285, the import of 2026-12-08)

A new hero stands where Classic puts it, not at the zone's inn: the dump's `playercreateinfo` (race, class, map, zone, `position_x`, `position_y`) is written by `starts.ts` into `hero.startAt` (race id → `[x, y]`, x then y, rounded to a yard) and, only where the classes of a race differ in the dump, `hero.startAtClass` (race id → class id → `[x, y]`; empty in Classic: every class of a race starts together).
The config's `raceIds` maps the base's races to the dump's numbers (1 human to 8 troll); `raceStart` still names the zone.
The importer fails when a start lies outside its zone's picture (the map and the box); the validation holds the same (`startSpots` in `validate/races.ts`), and `tests/unit/start-spots.test.ts` reads the real world: a dwarf and a gnome start in Coldridge Valley, a human in Northshire, an orc and a troll in the Valley of Trials, a night elf in Shadowglen, an undead in Deathknell, a tauren in Camp Narache, each near its first giver.
A world with no positions has none (`startAtFor` is null).
The sim reads them in `docs/sim/outing.md`, « Where a new hero starts ».

## What the sim reads (issue #285)

The walks between the spots are straight lines (`docs/sim/outing.md`, « The real walks »): the dump gives no path, and the roads and the terrain are issue #286.
A place in another zone (`Place.zone`) or in a capital outside every zone (`Place.map`) is not walked to in a straight line (a 6,000-yard line through other zones is no road): the sim prices it as a trip (flight master, flight, walk to the NPC and back; `docs/sim/outing.md`, issue #298). The capitals have no grid: their walk is a flat distance. A quest the dump gives no spot (37 quests, 26 objectives) is still played where the hero stands.
