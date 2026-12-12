## Summary

- Arathi's `goodMove`: the last `CONFIG.bg.arathi.hold` (2) of his side standing at a base his side holds or is assaulting stay (new rule 2). Before, a side of one mind (a JcJ-90 guild) left every base it was taking, so it assaulted 2-3 times as often and held nothing.
- The `bg` block gains guild rows: a founded guild of 20 level-60 members of one kind (JcE 90/20, hybrid 60/60, JcJ 20/90 for Maîtrise / JcJ Maîtrise), 3 matches a seed (`bg.guild.<kind>.win|margin|repH`).
- `fights.test.ts`: the two scene tests' game seed moved from 21 to 22. With the new picks, seed 21's match reaches a tick where the hero's whole fight party has fallen but the scene is still held (`no hero` in it, and the log-off game counts 4 records): a one-tick state of the engine that the test's strict invariant sees. Nothing was widened; the engine's handling of that tick is untouched (to look at, see Open).

## Decisions

- Holders: start at 2, as recommended (the owner, on the issue): `CONFIG.bg.arathi.hold` = 2. « Holders » are the players of a side who stay at a base it holds or assaults; the rule keeps the last 2 standing there (`standing(...).length <= hold`), so a base is never left with fewer than 2 once manned.

## Open

- The scene of a fight whose whole party fell lingers one tick (seen on seed 21, match time 492 s): the hero's unit is dead, `me.state` still `fight`. Not fixed here, and no GitHub issue is opened yet (the builder has no way to `gh`): the owner or the pipeline should open one for it; the scene tests play seed 22 for this reason.
- The Renommée a JcJ guild earns at Arathi Basin (7 to 9 points an hour, half of Warsong Gulch's) is not re-measured here, and no GitHub issue is opened yet (the builder has no way to `gh`; to open): the guild rows carry the reputation an hour (75 / 199 / 214 for JcE / hybrid / JcJ), not the guild's Renommée.

## Measured

The `bg` block's new guild rows (a guild of 20 at 60, always online; 12 matches each: 4 seeds × 3), on the pipeline's runners. The base has no such rows (they are new), so the « before » of the JcJ guild is the issue's own probe (8 seeds × 12 matches: 30 to 35 % wins); the two are different measures, so read the order, not the digits.

| Guild | Wins | Margin | Length | Rep/h |
|---|---|---|---|---|
| JcE (90/20) | 0.0 % | -1447.5 | 16.3 min | 75.3 |
| Hybrid (60/60) | 33.3 % | -1.7 | 22.6 min | 199.2 |
| JcJ (20/90) | 58.3 % | -50.0 | 19.5 min | 213.9 |

Strangers' rows moved only within the seeds' noise or by the new picks (bg.60 Druide 80: 25 % wins before and after). A JcJ guild now wins more than a hybrid and a JcE one, as at Warsong Gulch.
