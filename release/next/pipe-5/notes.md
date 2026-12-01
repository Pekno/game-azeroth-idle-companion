## Summary
- Each race carries Classic's racials read from the dump (29 in all): passives ride the talents' path onto every unit, actives are rotation lines with real conditions, and Diplomacy, Wisp Spirit, Cannibalize, Regeneration and Cultivation act on reputation, the ghost run, rest and Herbalism. `CONFIG.perks`, `PerkKind` and `perkK` are gone.
- The creation screen and the character window show them; the spellbook's « Général » lists them.
- Refs #5: step 10 (the import, the pixelize, making `world.racials` required, the measures) is the owner's, on his machine. Until it runs, no race has a racial.

## Decisions
- Every racial that acts on something the game plays; Classic's numbers; actives fired by the rotation; the same rules for every fighter; every invented trait deleted; the client's icons; the import as a `(local)` step (Game Designer, autopilot, #5).
- `world.racials` is optional until step 10, `buildContent` giving each race an empty set meanwhile (as the talents' `pending`).
- Diplomacy acts on faction reputation only, not the finder's `p.rep`. The human's +10 % is Classic's.
- A hero's actives play after the bar's lines; taking one off the bar does not switch it off (a racial is innate, as for the mates).
- Aura 117 becomes the `mechResist` stat for racials and talents alike (Hardiness, Iron Will); Beast Slaying is `damageVsType`; DISPEL_MECHANIC reads root and snare.
- Berserking: the dump's base points plus CMaNGOS's scaling with missing health; marked « to check », never tuned.
- The pace move per race is expected: the old traits were small, the real ones are not.

## Rejected
- Hero-only racials: the same rules apply to every unit, as in Classic's simulation.
- Tuning the racials back to the old traits' size.

## Open
- Step 10 and its `## Measured` (the moves per race on `climb`, `zone-race`, `dungeons`, `bosses`…), and an issue for any race that falls far behind.
- The « to check » numbers of `config/racials.ts` against the dump.

## Measured
- `tests/unit/estimate-talents.test.ts`: the Druide bound moved from 0.10 to 0.14 (#5 step 6). The tauren's invented +8.7 % damage trait is deleted, so the engine's druid (a tauren in the test) is slower by that share and the estimate reads 12.8 % under it. The bound is re-recorded for that reason only; the estimate was not changed.
- Blood Fury and Berserking fire against a dungeon's or a raid's boss only (`Unit.boss`, set on a boss node's creature), a boss at the hero's own level included, never against a pack's elite nor in zone play (review fixes).
