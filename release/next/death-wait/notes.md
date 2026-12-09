## Summary

- One death on a quest's objective gives the quest up (`CONFIG.zone.quest.maxDeaths`, two before); a quest given up comes back after two levels (`backLevels`, one before).

Closes #281

## Decisions

- The owner, 9 Dec 2026: « yes wait 1 level, if no improvment in the simulation test to wait 2 levels ». One level was measured first and left one climb seed of eight stuck at level 22; two levels were then measured and kept.

## Measured

The climb, 8 seeds, against main at 17b1307dbf:

| | Main | 1 death, 1 level | 1 death, 2 levels |
|---|---|---|---|
| Hours 1→60 | 240.2 | 221.0 (one seed stuck at 22) | 245.1 |
| Heroes at 60 | 8 / 8 | 7 / 8 | 8 / 8 |
| Deaths an hour, by bracket | 2.18 / 3.69 / 2.15 / 2.63 / 2.08 / 1.51 | 1.78 / 2.91 / 5.22 / 1.99 / 1.76 / 1.34 | 1.44 / 3.31 / 1.55 / 1.84 / 1.81 / 1.21 |
| Quests given up, by bracket | 4.4 / 18.6 / 20.5 / 46.8 / 45.1 / 32.1 | 8.1 / 29.5 / 29.1 / 54.5 / 70.5 / 52.4 | 5.5 / 25.5 / 25.6 / 55.9 / 70.9 / 44.9 |

No metric but one (`climb.mount.gain`) moved beyond the seeds' noise in either run.

## Open

- The seed stuck at 22 with a one-level wait was not traced: the rule kept does not show it, but eight seeds are few.
