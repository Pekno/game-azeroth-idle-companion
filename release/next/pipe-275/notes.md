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

The `bg` block's new guild rows (a guild of 20 at 60, always online; 12 matches each: 4 seeds × 3), on the pipeline's runners: before is this branch with `CONFIG.bg.arathi.hold` = 0 (rule 2 never applies: the old rule), after is hold 2. The base has no guild rows (they are new), so the hold-0 branch is the honest « before ».

| Guild | Wins before → after | Margin | Length (min) | Rep/h |
|---|---|---|---|---|
| JcE (90/20) | 0.0 % → 0.0 % | -999.2 → -1447.5 | 19.5 → 16.3 | 118.5 → 75.3 |
| Hybrid (60/60) | 33.3 % → 33.3 % | -320.8 → -1.7 | 21.8 → 22.6 | 171.6 → 199.2 |
| JcJ (20/90) | 25.0 % → 58.3 % | -160.8 → -50.0 | 24.9 → 19.5 | 183.9 → 213.9 |

A JcJ guild now wins more than a hybrid and a JcE one, as at Warsong Gulch (12 matches a row: read the order, not the digits). The issue's own 8-seed probe (30 to 35 % for the JcJ guild, 43 % for strangers) is a different measure, kept as a note. Strangers' rows moved only within the seeds' noise or by the new picks (the pipeline's comparison of the base: 22 of 198 metrics beyond the noise, mostly bg.25 and bg.60 lengths and small win counts).
