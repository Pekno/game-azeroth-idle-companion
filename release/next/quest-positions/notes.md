## Summary

Closes #284

- The second sub-issue of #24 (the quest log, the real walk): the importer writes where each quest happens into `world.json`. The sim reads none of it yet (#285 does).
- Each zone gets an `extent` (its picture's box in yards) and `places` (innkeepers, flight masters, food and drink vendors); each resource node an `at`; each quest an `at` (giver, ender, `from`) and each kill, loot, gather, use, escort and explore goal an `at`: clusters `[x, y, r, n]` of the dump's spawn points, in the dump's own yards (`tools/import-cmangos/places.ts`, `docs/content/quest-places.md`).
- A new validator (`src/content/validate/places.ts`) checks every position against its zone's extent (1 yard tolerance) or the zone it names.
- The importer's diagnostics: `local/import/quest-places.txt` (the counts) and `quest-places-missing.txt` (every quest or objective with no position, and why).
- `world.json` changes only by the new fields: an import of `main` and this branch's import compared field by field are identical once those keys are dropped (the import is byte-reproducible: `main`'s own import gives the committed file). No display changed, so no bake and no pixelize.

## Decisions

- A quest's objective spots are the points **inside its own zone's extent**; a giver or ender takes the own zone's points if it has any, else every zone it stands in, each place with its own zone id (a giver in a neighbouring zone keeps its real spot), or its continent when no zone's box holds it (Orgrimmar, Undercity, Thunder Bluff).
- A quest an item starts is taken where the item drops (creatures and chests, `LootChances`): the own zone first, else every zone the droppers stand in. An escort with no giver spot starts at its escortee (none needs it today).
- A summoned monster, or a loot goal whose droppers are all summoned, gets no spot and is listed (the brief: « no invented positions »). A monster with points only outside the zone's box is listed too.
- Pooled points all count (`n` counts points); points only a game event spawns do not (as `readSpawns` does for the zones' monsters).
- A point's zone is the zone whose picture box holds it; the build's own label only breaks a tie of boxes (Stormwind lies in Elwynn's box). The box is what the validator checks.
- Clusters: leader clustering within 50 yards (a camp), at most 20 per objective, the radius growing by half past it (`config.json` `positions`, with its reasons).
- The ender is written whenever it has a spot, even the giver's own: a missing list never means « the same as the giver's ».
- `extent`, `places` and every `at` are optional in the types and the validator while a bare test dump has none; the validator then refuses any position.
- Landmarks carry a `side` only when the creature's FactionTemplate is friendly to one side alone.

## Measured

| | Alliance | Horde |
|---|---|---|
| Quests (a quest for both sides counts in both) | 1,129 | 995 |
| With every position (giver, ender, each objective that asks one) | 1,077 | 939 |
| With some | 49 | 54 |
| With none | 3 | 2 |

The world has 1,677 quests. Givers by where they stand: the zone 1,270, another zone 168, a continent only 6, a dropped item 52, a game object 144, none 37 (11 creatures or objects with no spawn on the continents, 22 items nothing with a spawn drops, 4 with no relation row). Objectives with no spot: 16 loot (every dropper summoned), 7 kill (4 summoned, 3 outside the box), 3 escort (outside the box). The spike's « about 70 % usable » counted only a giver in the zone; here a giver in a neighbouring zone, an item's drop and an object are positions too.

Spawn points: 115,875 read for the spots, 19,214 spots. 51,099 creature spawn points: 50,239 in the zone the build labelled them, 714 in another zone's box, 146 in none. Landmarks: 54 innkeepers, 61 flight masters, 244 food or drink vendors; 340 of 344 nodes have spots (3 in Alterac Mountains and 1 in Felwood have no point in their box).

`world.json`: 18,463,198 to 18,943,817 bytes, +480,619 raw (+2.6 %); gzipped 2,337,568 to 2,485,076, +147,508. Import 24.0 s before, 26.5 s after. `npm run check` and the whole unit suite pass (6,492 tests), `climb-replay` keeps its fingerprint.

## Open

- Nothing for the owner. For #285: the walk between spots (no path in the dump), the zone's general monsters' spawn clusters (only the quests' targets are here), the graveyards, and what the log does with the 37 quests with no giver spot and the 26 objectives with none.
