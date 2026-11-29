## Summary

Closes #13

- The flat vulnerabilities (`damageTakenFlat`: Judgement of the Crusader, Flame Buffet, Mark of Flames) are played on melee blows and, scaled by the coefficient, on spells of their school.
- Two shamans' same-totem auras: the stronger applies, and a blocked weaker one comes back when the stronger totem retires. Fire Nova is the dump's one explosion, with a test.
- A monster hitting Stoneclaw Totem walks to it; the water totem stands clear of the shaman; a dungeon e2e screenshots the totems.
- Known gap: reductions (Blessing of Sanctuary, Shadow Barrier) stay on melee blows only.

## Decisions

- « every point as advised » (the owner, 2026-11-13), the six points: activate the vulnerabilities and list what stays display-only (`docs/sim/combat-engine.md`); same-totem auras do not stack (the stronger applies); Fire Nova's one explosion; a monster walks to Stoneclaw; the water totem's placement; a dungeon e2e of the totems.
- (Game Designer, autopilot, #13) Firemaw's flip is recorded, not tuned; reductions on spells stay melee-only.

## Open

- Firemaw (BWL) goes from 5/5 kills to 0/5 with Flame Buffet played: for the owner to rule on.
- The `raid` block crashes, before and after this change, on a Blackwing Lair pack with no mobs (`patrolKind` in `sim/run.ts`), so the owner's raid A/B could not be run; the builder has no way to GitHub, so the pipeline or the reviewer must file it as a `bug` issue and cite it here (no number yet).
- The dungeon e2e shoots at `setSpeed(1)`, not 0 as planned: the scene canvas goes blank at speed 0.

## Measured

`npm run balance -- --blocks dungeons,dungeons-high,bosses` on the step-1 parent (f7e9a34, "before") and on this branch ("after"), 12 seeds, 5 boss seeds, same runner.

| Measure | Before | After |
|---|---|---|
| Dungeons, usual (50): wipes / deaths per run | 1.04 / 6.43 | 1.04 / 6.36 |
| Dungeons, skilled (75): wipes / deaths | 1.00 / 8.29 | 1.07 / 9.39 |
| Dungeons-high, full blues: wipes per run | 1.50 | 1.61 |
| Bosses: every dungeon boss and every raid boss but one | won 5/5 | won 5/5 (casts, lengths within noise) |
| **Firemaw (BWL)**: won (skilled 80: won) | **5/5** (5/5) | **0/5** (1/5) |

- Firemaw flips from a kill to a wipe: Flame Buffet (his cast, 23341) now stacks its flat fire vulnerability on the group. Ebonroc and Flamegor still win 5/5. Left as is for the owner, not tuned here (the plan's risk).
- The dungeons' moves are within the seeds' noise (one run, 1 to 4 seeds a row).
- **`raid` block not run:** it crashes before and after this change (`raid:all:raid:469` seed 11: `patrolKind` in `sim/run.ts` reads `pack.mobs[0].id` of a Blackwing Lair pack with `mobs: []`, "Blackwing Guardsman" / "Blackwing Taskmaster" `whole` packs). A patrol joining a boss fight there throws. To be filed as a bug; the bosses block is the raid signal here.
