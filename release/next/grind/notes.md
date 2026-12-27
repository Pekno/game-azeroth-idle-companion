## Summary

- With automatic travel on, a hero whose zone has no work left goes to the best zone with work he can reach. The grind where he stands no longer weighs against it. With no work anywhere, nothing changes.
- The departure line says there is no quest left, and « trop facile » only when the zone's monsters pay nothing any more.
- Closes #631

## Decisions

- The owner, 2026-12-27, on #631: the recommendation, which was to measure the grinding pace first, then build this if heroes still grind for hours.
- `grindMs` stays at 100 s. The issue said the planner overrates grinding, from traces in The Hinterlands; over eight climbs of v0.199.0 (2,228 hours) a kill takes 104 s. Single zones can be far from it.
- Heroes did still grind for hours: 44 % of their time in zones with no work left, up to 43 hours in a row.

## Measured

Eight solo climbs, 300 h cap, main (e2d08781) against this change:

| | main | This change |
|---|---|---|
| Mean level reached | 55.6 | 57.9 |
| Stuck heroes | 0 | 0 |
| Time in a zone with no work left | 44 % | 8 % |
| Hours for levels 41-50 | 105 | 91 |
| XP an hour, travel included, 31-40 / 41-50 | 9,977 / 11,482 | 10,822 / 13,329 |
| Time travelling, 31-40 / 41-50 | 4 % / 6 % | 17 % / 12 % |
| Zone changes, 31-40 / 41-50 | 21.0 / 37.6 | 62.5 / 68.3 |

At levels 11-20 the XP an hour does not move (5,375 and 5,326). One run of eight seeds: read the sizes as approximate.
