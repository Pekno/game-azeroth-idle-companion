## Summary
- A party unit's self-centred area spell (range 0) never reaches a foe standing back, even when it is the cast's focus; the bar holds a shaped area spell that would reach nobody.
- `fightCost` gives a damage-role pet (the Imp, the Succubus) the monster's blows between the pet's first threat and the hero's (`petLeadShares`).
- The EventAI check was not done: the build runner has no `local/import/data-report.txt` (recorded in `docs/content/importer-spells.md`; no rebuild).

Closes #15

## Decisions
The owner's answer of 2026-11-13: « 1a, 2b, 3 drop, 4 drop, 5 drop, 6b ».
- 1a: the reaction-time values of the Maîtrise stay as they are (confirmed).
- 2b: a party area around its caster spares a caster that stands back.
- 3, 4, 5 dropped: no code (the EventAI of other creatures only as a check, the `spellK` re-measure, more miner and crafting rows). 6b is the Imp's rough share (step 2).
- Deviation from the plan, for the owner to confirm: `petLeadShares` counts a first threat only from 5 threat (`FIRST_THREAT`) and ignores a lead of 1 s or less (`LEAD_MIN_SEC`). With the plan's plain `threatBy > 0` and no floor the estimate / engine at 8 is 64 / 108 (outside the 35 % test) and the share at 17 is 0.91 (test wants within 0.05 of 1); narrowing to the warlock's demons would not change either, so the test was not loosened and the threshold kept.
- 6b: the Imp gets a rough share (a window between the pet's first threat and the hero's), not the cast-by-cast replay rejected on 2026-11-08.
- (Game Designer, autopilot, #15) Built on the batch's branch; step 3 is recorded as not done when the report is missing.

## Measured
Estimate / engine of the hero's damage taken (12 seeds), warlock with his Imp: 45 / 66 at 7, 76 / 108 at 8, 130 / 141 at 17.
The climb and combat blocks are read once at the batch gate (no balance block at a member's gates).

## Open
- The EventAI check (three points in `docs/content/importer-spells.md`) still has to be made on a PC with `local/import/data-report.txt`. No creature is known to be left out.
