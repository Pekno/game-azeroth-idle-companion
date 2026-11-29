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
- (the owner, issue #15 comment of 2026-11-29 08:22 UTC, https://github.com/Pekno/game-azeroth-idle-companion/issues/15#issuecomment-7253059398, « okey do (a) »; read as: keep both thresholds, `firstThreat = 5` and `leadMinSec = 1` in `CONFIG.combat.petLead`, as built) `petLeadShares` counts a first threat only from 5 threat (`firstThreat`) and gives no window for a lead of 1 s or less (`leadMinSec`): the owner asked for « a rough share », and the plan's plain rule (64 / 108 at 8, share 0.91 at 17) fails two of the plan's own tests.
- 6b: the Imp gets a rough share (a window between the pet's first threat and the hero's), not the cast-by-cast replay rejected on 2026-11-08.
- (Game Designer, autopilot, #15) Built on the batch's branch; step 3 is recorded as not done when the report is missing.

## Measured
Estimate / engine of the hero's damage taken (12 seeds), warlock with his Imp: 45 / 66 at 7, 76 / 108 at 8, 130 / 141 at 17.
The climb and combat blocks are read once at the batch gate (no balance block at a member's gates).

Climb, this branch against its base (c9ee6f2), GitHub runners, same seeds (243 metrics, 3 beyond the noise):
- dungeons bracket 41-50, runs/h: 0.14 → 0.11 (-20.8 %); sim minutes per level: 232 → 260 (+12.1 %).
- dungeons bracket 21-30, dungeon XP share: 0.31 → 0.25 (-20.7 %).

The same climb with #15's `area.ts` / `rotation.ts` reverted (variant) against the base: 1 metric beyond the noise, bracket 31-40 quests/h 2.12 → 2.50 (+18.0 %), which this branch does not show. So the area rule does lower the 31-40 quest pace against the reverted run (beyond the noise), and this branch sits at the base's level: the move is the decided far-caster rule at work, which the batch gate has to judge. The dungeon-bracket moves appear only with it (a mage, paladin or warrior no longer hits a far caster, so a few dungeon fights run longer), and the 21-30 and 41-50 dungeon figures are low-count metrics. Kept as built; the batch gate reads the climb again.

## Open
- The EventAI check (three points in `docs/content/importer-spells.md`) still has to be made on a PC with `local/import/data-report.txt`. No creature is known to be left out.
