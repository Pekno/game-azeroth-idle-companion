## Summary

- The world gains an optional `pvp` section (`src/content/types/pvp.ts`), written by a new importer module (`tools/import-cmangos/pvp.ts`): Warsong Gulch and Arathi Basin (levels, team sizes, starts, graveyards, the five bases or the two flags, the buffs, each spot in yards and on the zone picture), the rank gear the ten PvP quartermasters sell, the Arathi Basin factions' goods, the Marks of Honor turn-ins and the creatures involved.
- Data only: no sim module reads it. Nothing is added to `reputations`, `factionGoods` or `turnIns`.
- A strict validator (`src/content/validate/pvp.ts`) and its tests (`tests/unit/content/pvp.test.ts`).
- 432 items join `items`; `client.json` and the UI atlas carry their icons (`assets.lock.json`).
- Closes #237

## Decisions

- One self-contained section and not the existing `reputations` / `factionGoods` / `turnIns`: those are played by the sim, and an emissary of the Defilers selling gear would have appeared before honor, battlegrounds or the rewards exist (#239, #240, #243).
- The PvP items are kept out of `peersOf` (`src/sim/items.ts`), the pool a piece of gear's worth is read against: 404 blue and epic pieces nobody can get would have moved Need rolls and upgrades around item levels 50 to 78. #243 decides when they count.
- A vendor's side comes from its faction template's group, or, for the seven neutral quartermasters, from the side every sided creature of its spawn map belongs to (the Champions' Hall, the Hall of Legends); the build throws when that is not unanimous.
- Both battlegrounds' pictures were already in the pictures' store; no client export was needed. The points of interest's icons are left to #241, which decides what the top view draws.

## Rejected

- Filling what the dump lacks by hand: the 165 rank items no vendor sells, the Warsong Gulch factions' rewards (the dump has none), the one-mark quests with no giver.
- Alterac Valley (#236).

## Open

- What Warsong Gulch's reputation pays, since the dump has no vendor or gear for the Warsong Outriders and the Silverwing Sentinels: for #243.

## Measured

- The import: 40 s. `items` 9,729 → 10,161 (296 rank goods, 134 faction goods, 2 marks); every other section of the world is unchanged, and no existing item changed.
- Rank goods: 296, the same for each side and rank. Faction goods: 67 each for the League of Arathor and the Defilers (10 / 24 / 24 / 9 by standing). Turn-ins: 44 (Warsong Gulch 12 a side, Arathi Basin 10 a side). Vendors: 14.
