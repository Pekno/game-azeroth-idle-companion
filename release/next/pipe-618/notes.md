## Summary

- The rez after a won fight costs the spell's cast time and mana, and the body rises with the rank's life and mana (`src/sim/rez.ts`), in the zone, in dungeons and raids, and offline.
- A rezzer short of mana drinks first; in a dungeon several rezzers cast at once.
- `CONFIG.zone.death.rezCastMs` is gone; `rebirthCastMs` is new.

Closes #618

## Decisions

- The owner, on the spec's questions: Q1 Classic's fixed amounts by rank; Q2 Rebirth's highest-rank mana with a 10 s cast; Q3 drink first; Q4 parallel rezzers in a dungeon.
- The mana is paid at the end of the cast, as Classic and the break's heals do.
- No new limit on the wait: natural regeneration already bounds it (tested).
- Any living member who knows the line raises, not only a healer by role.
- A target with no mana pool rises with its mana at 100.
- Pets and demons are still revived free: a kept departure.

## Measured

The `zone`, `dungeons` and `climb` blocks, this branch (`f5f2990`) against its base (`f8ce281`), same seeds, on the pipeline's runners. The base run stands in for a committed ref.

| Number | Base | Branch | Reading |
|---|---|---|---|
| Zone, solo, a new hero: XP per minute | 81.8 | 81.8 | no change (no death in the block, so no rez) |
| Dungeons (level 18): XP per minute | 272.0 | 272.0 | no change |
| Dungeons (level 18): runs per hour | 1.00 | 0.92 | -8 %, within the noise |
| Dungeons: minutes a run, `dungeon:36` | 31.8 | 32.5 | +2 % (`dungeon:389` and `dungeon:43` unchanged) |
| Dungeons (level 18): wipes per run | 1.00 | 1.00 | no change (`dungeon:36` alone: 0.33 to 0.40) |
| Dungeons (level 18): items per hour | 5.08 | 4.58 | -10 %, small sample |
| Dungeons (level 18): blue items per hour | 0.58 | 0.50 | -14 %, small sample |
| Climb, zones' rates: hours | 458.7 | 458.7 | no change |
| Climb, simulated solo: hours (level reached) | 292.2 (53.6) | 292.2 (53.6) | no change |
| Climb with dungeons: hours (level reached) | 259.7 (59.9) | 244.7 (57.9) | within the noise, see below |
| Climb with dungeons: seeds stopped as stuck | 0 of 8 | 1 of 8 | seed 8, level 44 after 165.8 h |

- Neither dungeon time a run nor XP an hour moved by more than 10 %.
- The fewer hours of the climb with dungeons are not a faster pace: the stuck seed stops early, at level 44, which lowers both the hours and the level reached.
- The cause of the stuck seed was not traced (the solo climb has two stuck seeds on both sides). A throwaway soak of back-to-back dungeons at levels 22 and 44 (seven class and role arms, about 13,000 breaks) found no break longer than 58 s, so no frozen break showed up.
