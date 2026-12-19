## Summary

- `docs/design/decisions/zones-and-quests.md`: the aggro rule of #494 is written as CMaNGOS has it. The record read « 25 at most », which #481's plan took for a cap of 25 yards; the cap is on the level difference.
- Nothing is built here. Refs #481, #499.

## Decisions

- No new decision: the owner chose CMaNGOS's aggro range as is (#494, 2026-12-18). The rule, read again in `Unit::GetAttackDistance` (mangos-classic, `src/game/Entities/Unit.cpp`): the creature's detection range, plus one yard for each level the monster is above the hero, counting 25 levels at most, minus one yard for each level below, never under 5 yards.

## Measured

- The dump's `creature_template.Detection`: 18 yards for 10,253 of 10,384 creatures, 10 yards for 54, 25 to 80 yards for about 70. The world does not carry it yet.
