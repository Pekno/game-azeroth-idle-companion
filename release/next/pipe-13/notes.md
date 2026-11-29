## Summary

Closes #13

- The flat vulnerabilities (`damageTakenFlat`: Judgement of the Crusader, Flame Buffet, Mark of Flames) are played on melee blows and, scaled by the coefficient, on spells of their school.
- Two shamans' same-totem auras: the stronger applies, and a blocked weaker one comes back when the stronger totem retires. Fire Nova is the dump's one explosion, with a test.
- A monster hitting Stoneclaw Totem walks to it; the water totem stands clear of the shaman; a dungeon e2e screenshots the totems.
- A crash found and fixed here: `patrolKind` (`sim/run.ts`) read `pack.mobs[0]` of a Blackwing Lair pack with no mobs and threw when a patrol joined; it now skips empty packs (and the patrol adds no foe when none has mobs).
- The dungeon e2e shoots at `setSpeed(1)`, not 0 as planned: the scene canvas goes blank at speed 0.
- Known gap: reductions (Blessing of Sanctuary, Shadow Barrier) stay on melee blows only.

## Decisions

- « every point as advised » (the owner, 2026-11-13), the six points: activate the vulnerabilities and list what stays display-only (`docs/sim/combat-engine.md`); same-totem auras do not stack (the stronger applies); Fire Nova's one explosion; a monster walks to Stoneclaw; the water totem's placement; a dungeon e2e of the totems.
- (Game Designer, autopilot, #13) Firemaw's flip is recorded, not tuned; reductions on spells stay melee-only.

## Open

- Firemaw (BWL) goes from 5/5 kills to 0/5 with Flame Buffet played, and the raid A/B shows Blackwing Lair stalled there every week: for the owner to rule on.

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

### Raid A/B (the pipeline's measure, `raid` block, 12 seeds, same runner)

The base is `measure-base`: the merge-base with `feat/combat-rules` plus the `patrolKind` guard alone (the `raid` block crashes on the unguarded base). Everything else on the base is without the vulnerabilities.

| Raid (a full guild, bosses a week / wipes a week / epics a week) | Base (guard only) | This branch |
|---|---|---|
| Molten Core (all four guild kinds, 10 bosses) | unchanged | unchanged |
| Onyxia's Lair, Zul'Gurub, Ruins of Ahn'Qiraj, Temple of Ahn'Qiraj | unchanged | unchanged |
| Naxxramas | 1.7 to 2.3 bosses, 3.5 / 2.5 | 1.7 to 2.4 bosses, 3.6 / 2.6 (within noise) |
| **Blackwing Lair** | **8.0 bosses, 0.1 wipes, 20.0 epics, cleared week 1 on 12/12 seeds** | **3.0 bosses, 3.0 wipes, 7.8 epics, never cleared in 6 weeks** |

- Blackwing Lair is the only raid that moved beyond the noise: the guild stops at Firemaw every week (3 bosses down, 3 wipes a week), the same flip as the `bosses` block's (Flame Buffet's flat fire vulnerability now played). Molten Core, Onyxia, Zul'Gurub and the two Ahn'Qiraj raids kill as before.
- The stalled Blackwing Lair also moves the weekly totals of the raid's one-line summary (clear 1.00 to none, rez 4.99 to 5.85 a week).
- Firemaw's flip stays recorded, not tuned, as decided (Game Designer, autopilot, #13).
