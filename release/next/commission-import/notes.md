## Summary
- #34's hand step: `world.json` re-imported on the owner's machine (the CMaNGOS dump is on no runner). Its only change is `conditions.cond:237`, `{ holds: 'item:12846', count: 1 }` → `{ wears: 'item:12846' }`, so v0.183.0's commission rule (`commission.ts`, `dressCommission`) now plays: Scourgestones drop only while the Argent Dawn Commission is worn.
- `tests/unit/loot-conditions.test.ts`: the real-world assertions flipped (`cond:237` is `wears`, and the condition kinds gain `wears`).
- The docs that said « until the owner's re-import » now say it landed (`docs/sim/zone-loot.md`, `docs/content/importer.md`, `docs/commands/test.md`, `docs/design/decisions/loot-and-gear.md`).

## Decisions
- The owner's split on #34 (« Option 1, the split »): the batch `world-endgame` built the code in v0.183.0, and the import and the `reputation` measure are this hand step on `main`. The batch's release closed #34 through its `Closes` lines although its notes said `Refs #34`; #116, the state for such hand steps, covers that case.

## Measured
The `reputation` block, the Argent Dawn arms (6 seeds, 48 h of farm), v0.183.0 before and after the re-import on the same base:

| Arm | Before | After |
|---|---|---|
| Eastern Plaguelands, turn-ins: points/h | 354.0 (sd 5.3) | 356.7 (sd 2.4) |
| Eastern Plaguelands: Scourgestones handed in an hour (Minion's / Invader's) | 8.9 / 7.3 | 9.4 / 7.4 |
| Eastern Plaguelands: Exalté | 129 h | 127 h |
| Scholomance and Stratholme, turn-ins: points/h | 652.7 (sd 9.7) | 651.7 (sd 16.4) |
| Scholomance and Stratholme: Scourgestones handed in an hour (Invader's / Minion's / Corruptor's) | 8.1 / 6.6 / 2.0 | 7.8 / 6.5 / 2.0 |
| Scholomance and Stratholme: Exalté | 80.8 h | 81.6 h |

Within the seeds' noise, as expected: the arm's farmer carried the commission before, and `dressCommission` now wears it where the loot asks for it. The raid arms (`craftraid`) move by a few tenths of a boss either way, every move within its paired noise.

Closes #34
