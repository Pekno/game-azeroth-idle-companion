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
  45 innkeepers, 59 flight masters and 241 food or drink vendors, each in the zone its person is listed in (« The people »: the ground they stand on, #507).
  **An inn is an innkeeper's, not a flag's** (#502): the flag 128 alone also sits on eight mount sellers and the like (Katie Hunter, Veron Amberstill, Milli Featherwhistle, Zachariah Post, Zjolnir, Harb Clawhoof, Lelanai, Bashana Runetotem), which the server lets bind a hearth to no one.
  CMaNGOS binds the hearth through the gossip option 8 (`GOSSIP_OPTION_INNKEEPER`, `HandleBinderActivateOpcode` also asks the flag): an inn is a creature with the flag 128 whose `GossipMenuId` has a `gossip_menu_option` row of `option_id` 8 and `npc_option_npcflag` 128 (45 of the 54 spawned flagged creatures, all titled « Innkeeper »; the other nine only sell, their menu holds the vendor option).
  The `innkeeper` role of the people follows the same rule; the `condition_id` of the option rows is not read.
- **`NodeDef.at`** `Spot[]`: where the resource node grows, every template merged into it (`nodeEntries`: the lowest entry names the node, the others share its points). Derived, never in `world.json`: the clusters of the node's spawn points, see « The spawn grid ».
- **`ZoneDef.spawns`**: the exact spawn point of every monster and node of the zone, with who spawns there, its respawn time and its pool (« The spawn grid »).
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
The people of service and the landmarks are the exception: theirs is the zone of the ground they stand on (« The people », #507).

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

`clusterSpots` (`src/content/camps.ts`, pure, so the importer and the content's build read one rule): the points in order (x, then y) join the nearest cluster whose centre is within `CAMP_RADIUS` yards, else start one; the centre is the mean, `r` the farthest member; the biggest cluster first.
More than `MAX_CAMPS`: the radius grows by half and it starts again.
Both are constants of `camps.ts` (they were `config.json` `positions.clusterRadius` and `maxClusters`, which only the importer could read): **50 yards**, a camp's size (a pack stands within about 40, a quest hub within 60), and **20 clusters**, the most an objective keeps (the sim walks to a place, not to a spawn point; a monster spread over a whole zone is one list of 20 wide spots with their `r`).
115,875 spawn points became 19,214 spots.

**Places nobody can walk to** (#317, 2026-12-13): `positions.noWay` is a list of `{ zone, node, at: [x, y], tolerance?, why }`; the cluster of that node (`node:<entry>@<zone>`) in that zone whose centre is within `tolerance` yards (default 2) of `at` is dropped after the clustering of the node's whole-yard points, and the points of that cluster are not written to the zone's spawn grid, so every other cluster stays as it was (`dropNoWay`, `places.ts`). The `why` is the evidence (the walk grid's gentlest chain of triangles and its steepest angle). An entry that drops nothing makes the import fail (`assertNoWayUsed`). Today: Thousand Needles' Iron Deposit at (-5622, -2317) and Badlands' Purple Lotus at (-6583, -3132). Tests: `import-no-way.test.ts`.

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

## The spawn grid (issue #497, the import of 2026-12-18)

The world holds the **exact spawn point** of every monster and every resource node of a zone, in place of the clusters it held (the owner, 2026-12-18: « Since we won't be using "clusters" anymore replace the import step by the new exact location into grid »). A point is where one creature or one node stands in the dump and is gone for its own respawn time once killed or gathered; the sim that plays real monsters (their respawns, their aggro range) reads these points, and the clusters the sim walks to today are derived from them.
It is `ZoneDef.spawns` (`content/types/spawns.ts`), per zone:

- **`mobs`** and **`nodes`**: rows `[who, pool, chance, respawnMin, respawnMax, x0, y0, x1, y1, ...]`, one row for the points that share all five of who, pool, chance and the respawn time, sorted by those and then by x, y (a rebuild is the same file byte for byte). Positions are whole yards like every position of the world, the respawn is in whole seconds as the dump gives it (`spawntimesecsmin` and `max`, both kept: the importer's own `Spawn.respawn` is only their mean).
  `who` is an index into the zone's `mobs` (or `nodes`); a negative `who` is `-(k + 1)` for `sets[k]`.
  `chance` (2026-12-18, #494): the point's own chance in its pool, in percent as the dump stores it (`pool_creature.chance`, `pool_creature_template.chance`, `pool_gameobject.chance`, `pool_gameobject_template.chance`, a float: 16.6667 for one in six), what makes a rare vein rare in its pool.
  0 is none given, which is the column's default: a pool's members with none share what the explicit ones leave, equally (the importer's `memberShare`; CMaNGOS's `PoolGroup` puts a member of chance 0 in its equal-chanced list and rolls the explicit ones first, in order, each against its own chance; the checkout holds no PoolManager source, so this is read from the importer's rule and the column's default, not from the source).
  A point in no pool, or in a spawn group (a group's `Chance` is not a member chance), has 0. 4,065 node points have a non-zero one (a sixth 1,076, a seventh 1,052, a third 888, a fifth 555, then eighths, twelfths and the like, up to 35), no monster point has one (58 creature points are named by guid in the dump's `pool_creature` with one, none stands in the grid).
- **`sets`**: a point where one of several monsters spawns (the dump's `creature_spawn_entry` and the spawn groups' entries) is written once, with the alternatives of the zone's monsters and their chances `[index into mobs, chance]` as the dump says (1,310 points have several entries in the dump; 102 distinct lists in the zones).
  A point whose alternatives are not monsters of the zone, or which a stray rule left out of the zone, lists only the ones that are.
- **`pools`**: `[limit, parent, chance]`, how many of a pool's members are up at once (the dump's `pool_template.max_limit`; 0 is no limit, as the importer's share computation reads it) and the pool above it (`pool_pool`, an index, or -1); a `spawn_group` is a pool too, with its `MaxCount`, and has none above it. A pool is named by the dump's pool entry or group id; the zone's table holds the pools its points name and their mothers, recursively, sorted, and a pool whose members stand in several zones has an entry in each zone's table (62 of them). A point's `pool` is its own pool by guid, else the pool of its template entry. Three creature points are in both a pool and a spawn group: the pool is kept. `chance` is the pool's own in its mother (`pool_pool.chance`, 0 when it has none, as for every pool of the dump: all 2,986 rows give 0, so no pool has a non-zero one; the field is carried so the sim need not re-import).
  The points are mostly nodes' (16,997 of 17,439 are pooled, a mother pool of one over pools of one to ten) and rarely creatures' (1,481 of 41,224).

Which points are written is what the camps read before: a point belongs to a zone's grid when it stands in that zone's box (the importer's label winning a tie of boxes), is not a stray of `positions.strays`, and, for a node, is not in a cluster `positions.noWay` drops. 41,224 monster points and 17,439 node points.
A point of a monster that is not hostile or has no loot (the importer's `why`) is not a zone monster and is not in the grid; the quests' places and the zones' landmarks are unchanged and still go through `clusterSpots`.

**The camps are derived.** `buildContent` gives every monster and node its `at` from its points (and from the points of the sets it is one of the alternatives of): `clusterSpots(points, CAMP_RADIUS, MAX_CAMPS)` (`withCamps`, `content/camps.ts`), nothing when it has none. `MobDef.at` and `NodeDef.at` stay on the built content, so no reader changed (`sim/zone/walk.ts`, the validator, `tools/walk-grids/places.ts` apart: it reads the exact points, each one a place the grid's builder joins to the land). The importer and the build cluster the **rounded** points, so they agree; before the grid the importer clustered the unrounded points, and rounding moved the order and the borderline members of 1,492 monsters' and 259 nodes' camps (clustering the unrounded points reproduces all of the old camps).
The grid's own validation is `validate/spawns.ts` (whole coordinates, every point in its zone's box with the places' tolerance, `who`, sets and pools that resolve, the sets' chances in (0, 1], a point's or a pool's chance a percent in [0, 100] and non-zero only for a point in a pool and a pool with a mother, the respawn's minimum not above its maximum, no cycle of mother pools); `validate/places.ts` keeps checking the derived `at` (they are the clusters' centres, inside the box within a yard).
Where the points stand on the walk grid (blocked, water, outside) is measured once, not refused (the grid is the pictures' store's, not the world's): 364 monster points and 270 node points fall on a cell nobody can stand on, 2,279 and 573 on water, 2 monster points outside the grid. Tests: `content/spawn-grid.test.ts`.

## The people (issue #502, the import of 2026-12-18)

The Town of a zone offers what Classic has there: a page of it opens only when the dump has such a person standing in that town (the owner, 2026-12-18, issue #494 / #502), and the six capitals become towns. The importer therefore writes **who stands where**, as data nothing in `src/sim` reads yet: `ZoneDef.people` (`content/types/people.ts`), one `Person` per spawn point of a creature the dump flags with a service (`NpcFlags` of CMaNGOS's `Unit.h`: vendor 0x4, flight master 0x8, trainer 0x10, innkeeper 0x80, banker 0x100, guild petitioner 0x200, tabard designer 0x400, battlemaster 0x800, auctioneer 0x1000, stable master 0x2000, repair 0x4000; gossip, quest giver, spirit healer and spirit guide are not services). The event-only points are left out, as for the landmarks.

**The zone a person is listed in is the ground they stand on** (#507, the import of 2026-12-19), and the landmarks of `ZoneDef.places` (inns, flights, vendors) are listed with their person:

- **The ground, not the boxes:** the first area of the client's terrain under the spawn point, up its parents, that is a zone of the world (`areaChainOf`, the reading that tells a capital's people apart). The boxes and labels of « Where a point is » filed a border town's people under the neighbour: Darkshire's gryphon master under Deadwind Pass, Kargath's wind rider master and armorer under Searing Gorge, Nijel's Point's hippogryph master under Stonetalon, Thalanaar's four people under Thousand Needles, a Tarren Mill vendor under Alterac. 28 people who are no capital's are listed by the ground in another zone than the boxes gave them, and 58 of the capitals' are gathered in their capital's zone.
- **A capital's people are all listed in one zone,** the one the capital is entered from (`config.json` `positions.cities.<city>.zone`: Orgrimmar in Durotar, Undercity in Tirisfal Glades, Thunder Bluff in Mulgore, Stormwind in Elwynn Forest, Ironforge in Dun Morogh, Darnassus in Teldrassil; the importer fails when that zone's picture holds no part of the capital's). The boxes had 38 of Orgrimmar's under Azshara and one under the Barrens, 10 of Thunder Bluff's under the Barrens, 8 of Undercity's under Western Plaguelands and one under Silverpine. Orgrimmar's far streets (the Valley of Honor) lie outside Durotar's picture: a person with a `city` is the one the validator lets stand outside the zone's box.
- **Ground the world has no zone for lists nobody:** Moonglade's 13 people (its two flight masters, Sindrayl and Faustron, among them) stood inside Winterspring's box and were listed there, 2,300 yards and more from Everlook. Moonglade is no zone of the world, so they are listed nowhere (`quest-places.txt` names them), and its two flight nodes carry no `zone`. Adding Moonglade as a zone is the owner's call.
- **Where the client has no tile** (or no terrain was exported) the zone of the boxes stands.
- **People alone:** the same rule over every spawn point was measured and rejected for the monsters and nodes (« Copies filed under the wrong zone », #317). The person `positions.strays` names, Ogunaro Wolfrunner, is listed with Orgrimmar's by this rule; his entry still keeps him out of Azshara's quest places.
- **What it changes for a side:** Duskwood and Desolace gain the Alliance's flight master, Badlands the Horde's; Thousand Needles has none of the Alliance's any more (Thalanaar's ground is Feralas, as its node's name says: « Thalanaar, Feralas »), so an Alliance hero's home there was a graveyard until the towns of #502 read the people, and is since the repairer's camp of the Shimmering Flats (`docs/sim/travel-and-town.md`, « The towns »); a flight to Thousand Needles still lands at Thalanaar (`zoneNodes`, `docs/sim/flights.md`).

- **`entry`, `name`, `title`** (`creature_template.SubName`: « Innkeeper », « Journeyman Blacksmith », « Stable Master »; missing when empty), **`at`** (whole yards), **`side`** (as `Landmark.side`: only when exactly one side may use them).
- **`roles`**, in the fixed order of `PERSON_ROLES`: `vendor`, `flight`, `trainer`, `innkeeper`, `banker`, `guild`, `tabard`, `battlemaster`, `auctioneer`, `stable`, `repair`.
- **`trains`** of a trainer: `TrainerType` 0 is a class's trainer (`TrainerClass` through `config.json` `classes` to the game's class id), 1 a riding instructor (`'riding'`), 2 a trade skill's, 3 a hunter's pet trainer (`'pets'`). The checkout of CMaNGOS holds no definition of the `TRAINER_TYPE_` enum (only its uses: `Creature::IsTrainerOf` checks the player's class for 0, the race for 1, `TrainerSpell` for 2, being a hunter for 3), so the values are those of the dump's own trainers (258 type 0 with a class, 8 type 1 who are all « Riding Instructor », 258 type 2 who are professions' and weapon masters, 15 type 3 « Pet Trainer »).
  A type 2 trainer's subject is the skill line most of its `npc_trainer` and `npc_trainer_template` rows ask (`reqskill`; the first rows ask none): the game's profession or craft id when it has that profession (`config.json` `professions` and `crafting`: mining, herbalism, skinning, blacksmithing, leatherworking, tailoring, enchanting, alchemy), else `{ skill: <the client's SkillLine id> }` (First Aid 129, Cooking 185, Fishing 356, Engineering 202). A trainer whose rows ask no skill (the Weapon Masters) or whose class is 0 (a few odd ones: « Hillsbrad Tailor ») has no `trains`; 14 of 480.
- **`city`**: the capital they stand in, `orgrimmar`, `undercity`, `thunderbluff`, `stormwind`, `ironforge` or `darnassus` (`config.json` `positions.cities`: the client's AreaTable id and name of each, which the importer checks). The terrain's area chain (`areaChainOf`) names the capital for Orgrimmar, Stormwind, Thunder Bluff and Darnassus; for Undercity (under Tirisfal's Ruins of Lordaeron) and Ironforge (inside Dun Morogh) the ground is the surface's, so a person also counts when they stand inside the capital's whole-area box of the client's UiMapAssignment (the same row `zoneExtents` reads). The box adds a few people the chain misses in the other four (Stormwind 3, Orgrimmar 4, Thunder Bluff 1) and, for Undercity, those of the Ruins of Lordaeron above it.

1,499 people: vendor 847, repair 280, trainer 478, flight 59, innkeeper 45, stable 44, banker 26, auctioneer 29, battlemaster 18, tabard 13, guild 6; in a capital, Stormwind 129, Ironforge 112, Undercity 101, Thunder Bluff 85, Darnassus 86, Orgrimmar 84. It adds about 200 KB to `world.json`. The validation is `validate/people.ts` (whole numbers, inside the zone's box with the places' tolerance unless the person is a capital's, known roles once each in order, `trains` only on a trainer and naming a class, a profession of the game, a skill, pets or riding, a known `city`). Tests: `content/people.test.ts`.
`ZoneDef.places` (inns, flights, vendors) lists each landmark in its person's zone; the graveyards are the dump's own per zone.

## The monsters and the graveyards (issue #285, the import of 2026-12-07)

The real walks need two more things the quests' own places did not give, both written by the same importer step (`places.ts`):

- **`MobDef.at`**: every monster of a zone's `mobs` list carries the spawn clusters of its creature in that zone, in the same `Spot` shape and by the same clustering (50 yards, at most 20), so an ordinary fight can be drawn among the monsters that stand near the hero and the walk to the pull is the distance to the nearest cluster's edge.
  2,586 of 2,617 monsters have spots (17,811 clusters since the spawn grid, 17,824 before); the 31 others have no spawn point inside their zone's box (an ordinary fight with none is played in place, as before).
  Since issue #497 they are derived when the content is built from the zone's spawn grid, not written to `world.json` (« The spawn grid » below).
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

The sim reads the points since #481 (`src/sim/zone/spawns.ts`, `docs/sim/outing.md`): `zonePoints` decodes them, `meetAlong` returns those within aggro range of a walked path, `questCamps` gives a quest's monsters' camps. The state of a point is saved per zone (`spawnDown`, #499).

**The grid as the sim reads it (#499).** One row is one monster that stands there, there until killed and back after its own respawn, rolled between the row's minimum and maximum (`respawnMax`, index 4) on `game.rng.spawn`. A set's point holds its most likely alternative until killed, then the set rolls which comes back; a pool's limit keeps only that many of its members standing. A point's state is saved per zone (`spawnDown`, `docs/save/fields-progression.md`). Monsters that stand within `assistYd` (10 yards) of a monster met fight together (`packOf`); the world carries no factions and no `creature_linking`, so every up point within the radius joins, a recorded approximation of Classic that makes some packs larger than Classic's (the follow-up import is an open issue).
