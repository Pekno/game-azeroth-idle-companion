## Summary

- Refs #236. The importer reads Alterac Valley (`bg:1`) into `world.json`: `BattlegroundDef.av` (8 towers, 7 graveyards with their holders, 2 captains, 2 generals), `PvpFactionDef.sellers`, the factions 729 and 730 with their goods, the Mark item:20560 and 4 of its turn-in quests, and 14 creatures with their casts. The game does not play it yet: `bg:1` has no `RULES`, so the finder shows nothing new.
- The numbers Classic's core uses (capture times, honor, reputation, Marks, the reinforcements score, what happens to a tower's guards and marshal) are written with their source lines in `docs/content/content-zones-quests.md`, « Alterac Valley: the numbers read from the core ».
- What the world now holds for the later steps (all from the dump's `creature_template`):
  - Tower guards: 4 bowmen per tower, 8 towers. `npc:13358` Stormpike Bowman (Alliance towers) and `npc:13359` Frostwolf Bowman (Horde towers): level 59-60, normal, life 4442-4578, one cast (Shoot, ranged).
  - Marshals and warmasters (one per tower, 8): level 60, elite, life 61040, 5 casts (Charge, Cleave, Demoralizing Shout, Whirlwind, Enrage at 30 %). Alliance: 14763 Dun Baldar South, 14762 Dun Baldar North, 14764 Icewing, 14765 Stonehearth. Horde: 14773 Iceblood, 14776 Tower Point, 14772 East Frostwolf, 14777 West Frostwolf.
  - Captains: Balinda Stonehearth 11949, level 61, elite, life 100600, 6 casts, ranged; Galvangar 11947, level 61, elite, life 125760, 4 casts.
  - Generals: Vanndar Stormpike 11948 and Drek'Thar 11946, level 62, elite, life 161850, 4 and 3 casts.
  - Looks: bowmen and marshals have 4 displays each (13390-13393, 13398-13401, 14793-14796, 14797-14800), marshals and generals and captains hold weapons, so the sheets are `<display>.<mh>.<oh>` keys; they enter `worldLooks` / `worldDisplays`, so `sheets.test.ts` waits for their bake.
- Pictures (the store, `assets.lock.json`): the 20 looks baked from the client's models with their sequences (`bake:export`: Vanndar `11896.12883.14880`, Drek'Thar `11894.11019.13718`, Balinda `12823.14618.0`, Galvangar `11895.14879.0`, the marshals `14793`-`14796.14533.1984`, the warmasters `14797`-`14800.17463.0`, the bowmen `13390`-`13393` and `13398`-`13401`), the 44 new items' icons (`client:pixelize`), and the map's tower and graveyard icons, `bgPoi:tower:*` and `bgPoi:graveyard:*` (the client's `Minimap/POIIcons` cells, `tools/lib/ui-spec.ts`).
- The generals' and captains' casts come from the dump's EventAI (`creature_ai_scripts` has timers for all 14): no `bosses/*.json` was needed, nothing was transcribed from the core's scripts.

## Decisions

- Alterac Valley's events are read apart (`readAlterac` in `tools/import-cmangos/pvp.ts`): a graveyard is an event whose spirit guide stands on one of the map's graveyards, a tower an event with an Alliance or Horde Banner object, its marshal found by the same letters in the event's name (the dump spells `Frostwolf east Tower` and `East Frostwolf Warmaster` differently).
- `creature_battleground` is keyed by `event1` alone, shared by the three battlegrounds: only spawns on the battleground's own map count.
- The factions come from the config (`pvpFactions`), the one input the dump cannot give: the zone's quests pay Ironforge, Darnassus and the Horde's cities too.
- A faction's goods are the items asking its standing that an officer of its own side sells. The dump gives 15 goods (the tomes, the lei, the rings, the bandoliers, Don Rodrigo's Band…) to Stormpike's standing and lets all four officers sell them, so Frostwolf has 14 goods and Stormpike 29; the report counts the 15.
- The four « For Great Honor » quests (one mark of each battleground) are counted and left out; the four Alterac-only turn-ins (8369, 8375, 8383, 8387) come in by the existing rule.
- The graveyard names are the dump's event names (`Stoneheart Grave`, `Firstaid Station`), the towers' too (`Dunbaldar South`, `Frostwolf east Tower`).
- The core has a reinforcements score (600 a side, 1 per death, 100 per captain, 75 per tower, +1 per mine tick); the game has none, by the owner's choice, and the page says so.

## Rejected

- Writing boss spell lists for the generals and captains: the dump has their timers.
- Importing the ground troops, mines' creatures, graveyard defenders and wing commanders: the plan names only the generals, captains, marshals and bowmen.

## Open

- The towers' and graveyards' names are the dump's (typos included: `Stoneheart`, `Frostwolf east Tower`); a nicer name is a later step's call.
- Frostwolf's 15 missing goods: Horde players cannot buy the shared tomes and rings with the data as it is (the item asks only Stormpike's standing); how the later reward step handles it is its call.
- The core's `SpawnEvent` (in `BattleGround.cpp`, not read) decides whether a tower's bowmen despawn on an assault; the page flags it as unverified.

## Measured

- `world.json`: 19,314,744 -> 19,350,420 bytes. Added: 44 items (14 Frostwolf goods, 29 Stormpike goods, the Mark), 14 creatures, 5 spells (Avatar, Stormbolt, Cone of Cold, Ice Block, Polymorph), 4 turn-ins, 4 vendors. `bg:2`, `bg:3`, `rankGoods`, the four other factions and the 44 older turn-ins are identical.
