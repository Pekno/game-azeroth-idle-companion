## Measured

`npm run balance` blocks `climb` and `zone`, same seeds, GitHub runners, base `0a7dd84` (merge-base) against head `3eff796` and the variant `c351443` (bags-full on). The run measured the head and `bags-full on`; the `old-defaults` variant of the plan was not measured (a measure was asked twice at most).

| | main | head | bags-full on |
|---|---|---|---|
| `climb.stuck` (share of seeds, no level in 48 h) | 0.13 | **1.00** | **1.00** |
| `climb.dungeons.stuck` | 0.00 | 0.88 | 0.63 |
| level reached (`simReached`) | 54.5 | 23.8 | 21.5 |
| hours simulated (`simH`) | 265 | 113 | 92 |
| min/level, 1-10 | 30 | 34 | 34 |
| min/level, 11-20 | 112 | 129 | 130 |
| min/level, 21-30 | 290 | 476 | 473 |
| min/level, 31-40 | 441 | 809 | 800 |
| min/level, 41-50 | 408 | 508 | 508 |
| deaths/h, 1-10 / 11-20 / 21-30 | 1.4 / 1.6 / 1.1 | 2.9 / 2.6 / 1.0 | 2.2 / 2.5 / 0.7 |

Brackets from 31 up on head and the variant come from the few seeds that got there: not comparable with main's. The hours to reach levels 10, 20, 30, 40, 50 and 60 are not in the run's output (no seed reaches 60, almost none 30). The `zone` block (level 40-44 solo): XP/min 73.3 → 47.4 (-35 %), gold/h 805 → 566, level/min 0.14 → 0.11, share of outings that end on a sink 0.09 → 0.26.

Seeds stopped as stuck on head (no level in 48 h): levels 18-27 after 72-122 h. This is a pace collapse, not a stall: the hero does gain XP, but a level takes more than 48 h.

## Open

- **The route's pace is far under main's, and `climb.stuck` is 1.00 where the plan asks 0.** The gap starts at level 21-30 (+64 %) and doubles the deaths at 1-20. No XP number was tuned (no Classic lever left), `grindPulls` was not moved, and the cause is not traced: this run only had the measure to read. The next run should trace one seed at level 20-27 (where the route's fights, hand-ins and returns spend the hours) before any UI step.
- Step 6 is therefore not done to its bar. Steps 7 and on build on a route that does not pass the pace check.
