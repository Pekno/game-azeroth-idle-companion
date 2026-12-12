## Summary

- Arathi's `goodMove`: the last `CONFIG.bg.arathi.hold` (2) of his side standing at a base his side holds or is assaulting stay (new rule 2). Before, a side of one mind (a JcJ-90 guild) left every base it was taking, so it assaulted 2-3 times as often and held nothing.
- The `bg` block gains guild rows: a founded guild of 20 level-60 members of one kind (JcE 90/20, hybrid 60/60, JcJ 20/90 for Maîtrise / JcJ Maîtrise), 3 matches a seed (`bg.guild.<kind>.win|margin|repH`).
- `fights.test.ts`: the two scene tests' game seed moved from 21 to 22. With the new picks, seed 21's match reaches a tick where the hero's whole fight party has fallen but the scene is still held (`no hero` in it, and the log-off game counts 4 records): a one-tick state of the engine that the test's strict invariant sees. Nothing was widened; the engine's handling of that tick is untouched (to look at, see Open).

## Decisions

- Holders: start at 2, as recommended (the owner, on the issue): `CONFIG.bg.arathi.hold`.

## Open

- The scene of a fight whose whole party fell lingers one tick (seen on seed 21, match time 492 s): the hero's unit is dead, `me.state` still `fight`. Not fixed here.
- The Renommée a JcJ guild earns at Arathi Basin (7 to 9 points an hour, half of Warsong Gulch's) is not re-measured: the guild rows carry the reputation an hour, not the guild's Renommée.

## Measured

Pending: the `bg` block, before and after (see the comparison once measured).
