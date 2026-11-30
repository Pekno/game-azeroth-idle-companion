## Summary
- Onyxia's air phase: lift-off at 65 %, landing at 40 %, only ranged units and healers reach her in the air, her Breath chains land on whoever fails a Maitrise roll (`CONFIG.raid.onyxia.breathFail`).
- Engine: `meleeOn` and the `BossScript.reachable` hook (no effect when a script lacks it).
- Refs #32 (not closing it: the local import and the next wave remain).

## Decisions
- The owner's 2026-11-30 acceptance of the recommendations; the Game Designer approved the plan on autopilot (#32).
- The wave is split: Classic content can't be stood in, and the Son of Flame, the Onyxian Whelp and Ragnaros's spells are not in the world. Ragnaros and the whelps are the next wave.
- The ranged-only reach and `breathFail` are stand-ins for positions the fight lacks, not rules of `boss_onyxia.cpp`.
- Ragnaros (next wave): the whole raid kills the eight Sons; he returns after 90 s or 1 s after the last Son; Might of Ragnaros hits the most-mana player as a threat drop.
- The line « Molten Core and Onyxia stay as the fights now play them » is superseded for Onyxia; nothing is tuned.

## Open
- #32's next wave once the local import (step 4) is done: Ragnaros's submerge and Sons of Flame, Elemental Fire, Might of Ragnaros, Onyxia's whelps.
- If Onyxia walls or her Lair's clear slows, a follow-up issue (the whelps give the melee their part back); nothing softened.

## Measured
Left for the batch gate's numbers.
