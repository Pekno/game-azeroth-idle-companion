# The save (`src/save`)

The detail behind the rules in CLAUDE.md (moved out of it on 2026-10-25, unchanged).
Update it when you add or change a saved field.

This layer's detail is a folder of topic pages (docs/save/); read the page of the topic you touch.

- `docs/save/roster-and-migration.md`: the v5 roster, the SaveV4 the sim reads, the migration and the shape of a hero.
- `docs/save/fields-progression.md`: zone, gender, attuned, crafts, enchants, reputations, spells and bar, bags, professions, buffs, potions, postures, totems and poisons.
- `docs/save/outing-and-quests.md`: the outing, the hearthstone cooldown, the pet, PvP steps, plans, shirts, templates, member gear, `savedAt`, quests.
- `docs/save/late-fields-and-storage.md`: `honor`, `bg` (the battleground's deserter wait), `marksDone` (the Marks' quests handed in), `notesSeen`, `tipsSeen` and `tipsOff`, the first visit, mastery and tags (the second Maîtrise's four fields: `pvpMastery` of the hero and of a member, `insightPvp`, `train.kind`), a bag item's cell, the migrations' rules, storage and the one tab that writes.

- `calendar` (the guild calendar, #7): the hero's raid nights, sanitized by `sanitizeCalendar` (`docs/save/late-fields-and-storage.md`).
- The hunter's pet and stable (`hunterPet`, `stable`, issue #225): `docs/save/late-fields-and-storage.md`.
- The order given from the zone map (`mapOrder`, issue #500): its kind, zone, place, quest, monster, point or town and the deaths since it was given, `src/save/sanitize/map-order.ts` (an invalid one is null). The nodes it puts on the outing's track are runtime: the outing's save drops them.
- The outing's goal (`outingGoal`, `wornBelow`, `rareSeen`, #481), sanitized by `sanitizeGoal` (`src/save/sanitize/goal.ts`): `docs/save/fields-progression.md`.
