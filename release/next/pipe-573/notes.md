## Summary
- A zone fight can end a third way: a member whose fight is lost by the pre-pull estimate (`fightCost`) casts an instant slow or root and an escape (tried again as each global cooldown ends during the run), runs for 6 s and leaves (`sim/zone/retreat.ts`, `Fight.retreat`, `over = 'fled'`).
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
- The low-life retreat needs a way to get away: a member with no ready root, slow or drop fights a melee foe out (the session, for the owner, 2026-12-24, #573). A speed entry (Sprint) alone is no way; the add call (cost over 1.5 times his pool) stays for everyone. It narrows choice 2(a) of the spec and does not overturn it: it keeps the route's walks going, as a level-6 Druid with only Entangling Roots (a cast) died twice to a Skullthumper (`route-progress` seed 7).
- The retreat kit is read from the class's lines and their effects. Not in it: Wing Clip, Sprint, Vanish, Blink, Dash and Ghost Wolf (no class line holds them), so rogues, priests, paladins and druids run unslowed (`tests/unit/retreat-kit.test.ts`).
- Tests that stage a death or a wipe (`death-recap`, `death-release`, `guild` wipe quitter/tryharder, `sim` quest given up) now stand and fight to the end with `noRetreat()` (`tests/unit/helpers/fight.ts`: `life = 0`, `cost = Infinity`, put back when the test ends, the way `flee-reinforce` already did). Staging, not a game fault: since #576 a pull's foes are not yet engaged for about a second, so a mage a hair from death (Frost Nova ready) or the survivors of a felled group read the fight as lost and break off before the first blow, as the rule intends. What each test asserts is unchanged (the session, for the owner, 2026-12-24, #573).
- `offline` « three weeks away » takes ≈ 21 s on main (over the 20 s default on a loaded PC) and ≈ 32 s with the retreat's estimate: its timeout is 60 s (the session, for the owner, 2026-12-24, #573).
- `route-progress`: a level's hero carries that level's bags, and a window is extended while training trips keep coming: staging, as the greens of `dollOf` (the session, for the owner, 2026-12-24).

## Rejected
- A free run with unslowed foes landing no blow.
- A group retreat on one call.

## Open
- Time to level rises on the zones' rates (51-60: +26.7 %, 41-50: +11.7 %, 1-60: 419 → 453 h). Recorded as a follow-up, not tuned.
- Priests and paladins (and rogues and druids) have no instant snare in their kit: their retreat is a run under the foes' swings. A follow-up, not tuned. The climb's bands mix the races' classes, so it does not measure them apart.
- The catch-up does not replay the live game's dungeon-finder nights exactly: it queues for dungeons and the test's live pilot never does. A retreat is not the cause: with seed 11 and the finder on, the two games part at about second 17, with retreats switched off too. The town-night test covers the case with the finder off only. No issue is opened for it yet.

- In the second measure one solo seed of the simulated climb stopped as stuck (seed 5, no level in 48 h at level 50); before the retry fix none did solo (one did with dungeons, at 53). One seed, cause not investigated, and `main` not compared on this point. No issue is opened for it yet.

## Measured
Two pipeline measures on the same seeds (8 for the climb). « Before » is `main` (`03b72c0`), from the first; « after » is `94c875f`, from the second, with the slow retried after the global cooldown. The second measure compared it with the branch before that fix (`176c279`): only `climb.mount.gain` moved beyond the noise (-0.09 → -0.05), and `gear`, `zones`, `zone` and `zone-grouped` did not move. The `offline` block did not run.

| Climb, solo, by band | 1-10 | 11-20 | 21-30 | 31-40 | 41-50 | 51-60 |
|---|---|---|---|---|---|---|
| deaths/h, before → after | 1.42 → 1.06 | 2.09 → 1.66 | 2.51 → 2.09 | 2.14 → 1.69 | 1.70 → 1.34 | 1.35 → 1.01 |
| retreats/h, after | 2.0 | 2.4 | 1.6 | 1.8 | 1.5 | 1.6 |
| min/level, simulated | 34 → 37 | 185 → 129 | 252 → 254 | 355 → 374 | 540 → 606 | 540 → 562 |
| min/level, zones' rates | 49 → 49 | 175 → 185 | 542 → 552 | 724 → 720 | 592 → 661 | 483 → 611 |
| `plan.guard.deaths` | 0.9 → 1.1 | 8.4 → 3.6 | 7.1 → 5.5 | 6.6 → 4.1 | 5.3 → 3.1 | 2.8 → 3.0 |

- Time to 60: the zones' rates give 419 → 453 h. The simulated climb stops at its 300 h cap: level 58.3 → 56.5 on average (50 to 60).
- With random dungeons: 254.7 → 248.4 h, all 8 seeds at 60.
- All six deaths/h bands are lower than `main`'s. No band comes near the cap's 9 retreats in 15 minutes on average.
- `zone` and `zone-grouped` (10 min from level 1): 0 deaths and 0 retreats per 10 min.

| Other blocks, against `main` | Before | After |
|---|---|---|
| `gear`, deaths/10 min, level 45 Druide and Mage in greens | 0.17 | 0.08 |
| `gear`, deaths/10 min, level 29 Druide, no gear | 0.25 | 0.42 |
| `zones` (36 metrics moved in the first measure; 10-min Druide runs, 12 seeds, wide spread), mean XP/min over 39 zones | 182 | 173 |
| `zones`, mean quests/h | 2.10 | 1.88 |

- `combat`, `bosses`, `routes`, `class-gear` and `dungeons` did not move against `main` (QA's gate, before the retry fix).
- Retreats with a slow landed, before → after the retry fix (level 30, 6 seeds × 2 h a class): mage 3/32 → 15/31, warrior 8/31 → 11/33, hunter 0/22 → 0/22, shaman 3/31 → 3/31. What is left is mostly no rage or mana, and the hunter's dead zone.
- Compute time (first measure): the `climb` took 2641 s before and 4303 s after (+63 %), `zone-grouped` 9.5 → 16.8 s, on separate runners. It is not the retreat's computing: in a CPU profile of 6 heroes played 6 game hours each from level 1 (106 retreats, 33 s), `retreatCheck` (its estimates included) is 0.4 % of the time and `retreatKit` 0.1 %. `zone-grouped` moved no number and had no retreat, yet took 1.8 times as long, which points to the runners. So `checkMs` is left as it is.
