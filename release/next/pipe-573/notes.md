## Summary
- A zone fight can end a third way: a member whose fight is lost by the pre-pull estimate (`fightCost`) casts an instant slow or root and an escape, runs for 6 s and leaves (`sim/zone/retreat.ts`, `Fight.retreat`, `over = 'fled'`).
- No XP, loot or quest credit; the pack on the way is gone around; a third of a death toward the outing's cap.
- Shown in the scene and the chat, counted in the statistics, the offline summary and the balance report (retreats/h, retreats/10 min).

Closes #573

## Decisions
- The owner (2026-12-22): « a way for the player to retreat, like for a too big pull, or a near death where it try to leave the fight by slowing the mob (if possible) and running away ».
- (Game Designer, autopilot, #573) Run when under 25 % life with the fight lost, or when the fight is priced over 1.5 times his life.
- (Game Designer, autopilot, #573) The run is sure only with a slow, a root or a threat drop; otherwise the foes in melee keep their swings.
- (Game Designer, autopilot, #573) A retreat is a third of a death toward the outing's cap; each member decides and leaves alone.
- (Game Designer, autopilot, #573) Instant spells only; the leash is the run; a retreat from a quest target is not a try; a new `retreats` statistic.
- (Game Designer, autopilot, #573) The estimate is read in a fight only for a member under 25 % life or when the foes changed.
- The retreat kit is read from the class's lines and their effects. Not in it: Wing Clip, Sprint, Vanish, Blink, Dash and Ghost Wolf (no class line holds them), so rogues, priests, paladins and druids run unslowed (`tests/unit/retreat-kit.test.ts`).

## Rejected
- A free run with unslowed foes landing no blow.
- A group retreat on one call.
