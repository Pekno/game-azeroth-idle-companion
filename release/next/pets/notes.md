## Summary

- Refs #225 (not Closes): the local step of the hunter pets, the import. The spec, the plan and the sim and UI build stay with the pipeline.
- Importer: `tools/import-cmangos/hunter-pets.ts` and config `hunterPets` write `world.hunterPets`: Classic's 17 tameable families, each with its lines by rank, its Tamed Pet Passive modifiers (damage, armor, health %), its CreatureFamily row and its French name; the general Growl and Cower; and the one growth every hunter pet shares (`pet_levelstats` of creature 1).
- 528 creatures of the world carry `tame: { family, spells? }` (CMaNGOS `isTameable`), 288 of them with the abilities their `CreatureSpellData` row teaches.
- `petLine()` is split out of `petSpells()` in `spells.ts`; the demons' lines and the race beasts' `petSpells` / `petStats` are unchanged.
- `validate/hunter-pets.ts`, `tests/unit/content/hunter-pets.test.ts`; `client:pixelize` keeps every hunter pet line's icon (499 spell icons).
- The re-import also brings in #200's script summons (the Onyxian Whelp and the Son of Flame, both already baked): their tests are updated (Onyxia's melee now fight the whelps in her air phase; one more school-masked creature).

## Decisions

- The import carries the families whole before their spec: no runner can read the dump, so the world must already hold what a Classic taming or a simpler choice needs. Recorded in `docs/design/decisions/content-and-import.md`.
- Each family's lines are its skill line's active abilities in `SkillLineAbility`, checked both ways against the config. The CMaNGOS core learns the family passives from the same table (`Pet::LearnPetPassives`). The creatures' `CreatureSpellData` lists are narrower: they are what each creature teaches, kept per creature as `tame.spells`.
- No bake: every family has tameable creatures in the world with baked sheets (7 rare ones lack a sheet, none needed).
- The Turtle's Shell Shield gets the warrior's « wall » effect: it cuts damage taken as Shield Wall does.

## Rejected

- Cobra Reflexes: the modern client files it under the Raptor's line, but no creature of the 1.12 dump carries it.
- The pet trainer's passives (Great Stamina, Natural Armor, the five resistances), happiness and loyalty: left for the spec to ask for.

## Open

- The families' and abilities' French names (Célérité, Plongeon, Cri perçant, Bouclier de carapace, Choc de tonnerre, Dérobade…) are typed from Classic's frFR as remembered: no exported table holds French (#23).
- #200's local step: this import is its re-import and needs no bake; its heavy `raid` block was not measured here.

## Measured

- The rebuilt world differs from `main`'s only by: 45 spells added (the new lines' ranks, Boar Charge's stun 25999, and #200's Lava Shield 21857 / 21858), Furious Howl rank 1 (24604) named as a line, 528 creatures with `tame`, the two #200 creatures, and `hunterPets`.
- No sim code reads the hunter pet data. #200's whelps and Sons of Flame do play now, in Onyxia's and Ragnaros's fights; the heavy `raid` block is the cut's.
- The integrate gate (check, all unit tests, the full e2e, the zone, combat, dungeons, zones, bosses, routes, rares and climb blocks) passed in 13 min. Its routes and climb comparisons ran against `main`'s runs of b70de5cd60, 4 to 6 commits of `main` older, whose CONFIG differs in 46 values: the climb moved only at 31-40 and 41-50 (+7.9 %, +7.4 % min/level), the routes in 29 of 367 metrics, which this branch cannot explain (no sim code reads its data); `npm run balance:main` after the landing measures the new base.
