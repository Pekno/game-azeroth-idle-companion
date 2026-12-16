## Summary

- A new hero no longer leaves his zone by himself: `DEFAULT_SETTINGS.autoTravel` is `false`. A save that stored the box keeps its value; the balance pilot switches it on itself (`travel: true`), so the climb is untouched by the default.
- The world map has a second first-open hint, `hint.wMap.auto`, pointing at the box « Voyager automatiquement vers la meilleure zone » and recommending it. `hintDue` gives a window its first unseen hint in `HINT_TIPS` order (`hint.<window>`, then `hint.<window>.<name>`), and a hint read is replaced by the window's next. A roster that already read the map's first hint still gets the second.
- `placeHint` counts what a window draws beyond its frame (`scrollWidth`): the map's panel of zones hangs outside `#wMap`'s rect, so the map's existing hint and the new one landed on that panel, over the control they point at (the new e2e could not click the box under the bubble). At 1512 the bubble is right of the panel; at 1152, where neither side has room, it is left of the panel, over the map's picture. The other windows' hints do not move.
- The story's quest-giver steps (`05-quest-giver.ts`, `06-tracker-and-quest-log.ts`) refused « Burning Blade Medallion » at level 3, which only the import bug offered: they refuse « Vile Familiars » now, the same giver at the same spot.
- `openMenu` (`src/ui/unit-menu.ts`) clamps the right-click menu with its real size rather than `offsetWidth`, which rounded a fractional width down: `queue-eye.spec.ts` failed on `main` too, the menu 0.23 px past the 1152 edge.
- `12-travel-and-flight.ts` hovers the own zone's flight master again until its tooltip answers: under load the first hover landed on the Barrens' marks before the layer was redrawn for Durotar (twice in parallel runs, never alone).
- The importer keeps a quest every class but one gets (`ownQuest` in `tools/import-cmangos/build.ts`): Durotar's « Vile Familiars » (792, `RequiredClasses` 1247, all but the Warlock), the one quest of the dump with such a mask, was left out as a class quest, so « Burning Blade Medallion » (794, 675 XP) was offered at level 1 with nothing before it.
- The world is re-imported: quest 792 with its four reward weapons (items 4923, 4924, 4925, 5778), `prev` on 794, and nothing else (the build of the unchanged importer was byte-identical to the committed world). `client:pixelize` after it changed `client.json` only (the four icons were in the atlas already); the pictures are pushed and `assets.lock.json` names them.

Closes #471

## Decisions

- The owner, 2026-12-16: « Fix the inflation, then set the checkbox unchecked by default but add an info tooltip like we do for the other tutorial when you first open the map to recommend using it, but it's too odd to have your newly created char spend minutes getting to a specific zone before doing anything ». It reverses the default of 2026-12-13 (#339, « Yes land it with auto travel on by default ») and takes its cost: with the box off a hero reaches the hand-ins that stand in other zones only when the player sends him. Recorded in `docs/design/decisions/zones-and-quests.md`.
- The kept quest is given to every class, the Warlock included: his own version (1485, 1499) is a class quest the world leaves out, and with 792 closed to him he could never open 794. The world's quests carry no class field.
- The hint's text reads the same with the box ticked (« Conseil : avec … »), so it needs no rule for a hero whose box is already on.

## Open

- #469 (in the pipeline, built apart): with the box ticked at level 1, a new undead still leaves for Durotar after this import (1,454 XP against 1,220 over the planner's 30 minutes, above the 10 % margin). Its fix is the planner's (the chain a quest opens in its zone counts), and its tests must tick the box themselves now that the default is off. #470 prices the walk from the stone's landing to the flight master. #472, filed by this branch for the same question, is closed as a duplicate of #469.

## Measured

The planner's first decision for a new undead (Warrior, seed 1, `planWork` on a new game), XP over the 30-minute horizon:

| | Durotar: offers | Durotar: gain | Tirisfal Glades: gain | Goes above |
|---|---|---|---|---|
| Before the import | 5, worth 1,445 XP | 2,067 | 1,220 | 1,342 |
| After the import | 4, worth 770 XP | 1,454 | 1,220 | 1,342 |

The seven other races stay before and after. The import: 1,677 to 1,678 quests, 10,205 to 10,209 items, 2,086 to 2,087 candidates; 28.6 s.

The gate's balance blocks against `main-v0.198.0@e9b26e97db` (`integrate`, 4 e2e workers; the e2e ran three times, see the Summary's test fixes): the played climbs (plain, mount, dungeons) and the routes (0 of 388 metrics) did not move beyond the noise. What moved is the measure, not the game: `zoneAtSeed` (`tools/balance/lib.ts`) drops a hero into the zone it measures and never touches the box, so from 2026-12-13 to now that hero left the measured zone. `climb.zonesH` (the climb at the zones' rates) 2,715 → 366 h, and the `rares` block (`rares.hoursToComplete` 45.5 h on main's base) moves with it. Those blocks read their zone again.
