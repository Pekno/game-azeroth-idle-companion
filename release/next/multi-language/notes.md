## Summary

- The game plays in French (the default) and in English. A button on the login, the character select, the creation screen and in the Game Menu changes it, by loading the page again. How it all works: `docs/content/languages.md`.
- Every text a player reads goes through `tr` (`src/i18n/index.ts`), written in French, with its English in `src/i18n/en.json` (about 4,780 texts). `npm run i18n` lists what is missing, and a unit test fails on it.
- Classic's names are in French, laid over the English `world.json` when the game loads (`src/content/names/fr.json`, 2.3 MB, `npm run names`). Where the code tells things apart by name it reads Classic's English one with `enOf`.
- A save goes from one language to the other: items are named again from their ids, and a trip under way has its route planned again with its fare still paid.
- The e2e specs play in French and take the world's names from `tests/e2e/content.ts`; `language.spec.ts` plays the switch.

Closes #23

## Decisions

- The owner, 2026-12-28, on the source of the creatures' and quests' French, which no table of the client holds: « Use both databases ». AzerothCore first, then MangosZero; what neither has stays English and is listed in `local/import/names-fr.txt`. Both are credited in `NOTICE.md`.
- The owner, 2026-12-28, on the places: « Hurlevent, Forgefer ». Retail's French tables come before Classic Era's, which still say « Stormwind ».
- The owner, 2026-12-28: « One landing » for the names, the English interface and the choice of the language.
- The release notes stay in French, and so do the rival guilds' names (the save keeps them by name).
- The achievements' titles follow the language too, over the 28 Oct 2026 decision to keep them in English.

## Open

- 319 of 5,107 creature names and 273 of 1,675 texts of a quest's end have no French in either database (AzerothCore's own French rows are the English text for about 170 of them). Most of the creatures are proper names.
- An artisan's disenchant order waiting under an item's old name may be dropped when the language changes.
- The spell and talent names typed by hand gave way to the client's. The ones that were in doubt: Concussion Blow « Bourrasque », Nature's Grasp « Emprise de la nature », Mana Tide Totem « Totem de Vague de mana », Slice and Dice « Débiter », Seal of Command « Sceau d'autorité », Holy Shock « Horion sacré », Sweeping Strikes « Attaques circulaires », Cold Snap « Morsure du froid », Presence of Mind « Présence spirituelle », Arcane Power « Pouvoir des arcanes », Prayer of Healing « Prière de soins », Stormstrike « Courroux naturel », Trueshot Aura « Aura de précision », Wyvern Sting « Piqûre de wyverne », Siphon Life « Siphon de vie », Curse of Exhaustion « Malédiction de fatigue », Hamstring « Brise-genou », Sap « Assommer ».

## Measured

- Ten minutes of one seed end alike in both languages (experience, gold, bag, quests), and the world has the same ids in the same order.
