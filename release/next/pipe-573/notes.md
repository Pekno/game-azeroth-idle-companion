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

## Open
- Time to level rises on the zones' rates (51-60: +26.7 %, 41-50: +11.7 %, 1-60: 419 → 453 h). Recorded as a follow-up, not tuned.
- Priests and paladins (and rogues and druids) have no instant snare in their kit: their retreat is a run under the foes' swings. A follow-up, not tuned. The climb's bands mix the races' classes, so it does not measure them apart.
- The catch-up does not replay the live game's dungeon-finder nights exactly: it queues for dungeons and the test's live pilot never does. A retreat is not the cause: with seed 11 and the finder on, the two games part at about second 17, with retreats switched off too. The town-night test covers the case with the finder off only. No issue is opened for it yet.

## Measured
The pipeline's measure of `c622ab3` against `03b72c0` (`climb`, `zone`, `zone-grouped`, same seeds, 8 for the climb). The `offline` block did not run.

| Climb, solo, by band | 1-10 | 11-20 | 21-30 | 31-40 | 41-50 | 51-60 |
|---|---|---|---|---|---|---|
| deaths/h, before → after | 1.42 → 1.19 | 2.09 → 1.93 | 2.51 → 2.15 | 2.14 → 1.71 | 1.70 → 1.44 | 1.35 → 1.03 |
| retreats/h, after | 2.6 | 2.1 | 1.4 | 2.0 | 1.6 | 2.0 |
| min/level, simulated | 34 → 37 | 185 → 149 | 252 → 245 | 355 → 374 | 540 → 581 | 540 → 677 |
| min/level, zones' rates | 49 → 49 | 175 → 185 | 542 → 552 | 724 → 720 | 592 → 661 | 483 → 611 |
| `plan.guard.deaths` | 0.9 → 1.1 | 8.4 → 5.1 | 7.1 → 5.1 | 6.6 → 4.1 | 5.3 → 3.1 | 2.8 → 3.1 |

- Time to 60: the zones' rates give 419 → 453 h. The simulated climb stops at its 300 h cap: level 58.3 → 57.1 on average, 4 seeds of 8 at 60 before and 1 after.
- With random dungeons: 254.7 → 253.3 h.
- No deaths/h row moved beyond the noise by the pipeline's comparison; all six bands are lower. No band comes near the cap's 9 retreats in 15 minutes on average.
- `zone` and `zone-grouped` (10 min from level 1): 0 deaths and 0 retreats per 10 min, nothing moved.
- Compute time: the `climb` took 2641 s before and 4303 s after (+63 %), `zone-grouped` 9.5 → 16.8 s, on separate runners. It is not the retreat's computing: in a CPU profile of 6 heroes played 6 game hours each from level 1 (106 retreats, 33 s), `retreatCheck` (its estimates included) is 0.4 % of the time and `retreatKit` 0.1 %. `zone-grouped` moved no number and had no retreat, yet took 1.8 times as long, which points to the runners. So `checkMs` is left as it is.
