## Summary

- Step 1 of the zone loop rework: **places**, a pure data layer with no behaviour change. `src/sim/zone/places.ts` gives, for a quest, where each of its steps (the giver, every goal, the ender) is done, from the content as it is: `questPlaces`, `nextStepPlaces`, `zonesOf`, `mapsOf`, `spotsIn`, `reachOf`, `placeCensus`. A step the dump gives no place for is `unplaced`, one with no place by nature (`bring`, `standing`) is `free`; nothing is guessed.
- `placeSpots` and `remotePlace` (`walk.ts`) and `questTargets` (`mobs.ts`) take an optional zone (the hero's by default): their callers read what they read before. `tests/unit/climb-replay.test.ts` passes with its pinned hash unchanged.
- `node tools/quest-places.ts` and `tests/unit/quest-places.test.ts` count the world's steps by kind and by where they stand against the quest's listed zone (the table is in `docs/sim/outing.md`): about a quarter of the quests have a step outside their listed zone, nearly all of them the giver or the ender; the goals are worked in the listed zone.

Closes #339
Closes #326

## Decisions

- The places are read from `QuestDef.at` and each goal's `at` only; no fallback to the zone's monsters (the importer's goal `at` covers every kill and drop the dump can place).
