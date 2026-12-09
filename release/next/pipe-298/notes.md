## Summary
- Quests whose giver or ender stands in another zone or a capital are priced as a round trip (flight master, flight, walk to the NPC and back), grouped by destination, once per destination per outing.
- A done quest of another zone is handed in where its ender stands when the hero is there anyway.
- The outing bar and maps name the trip; the climb reports `walk.trip.n` / `walk.trip.min`.

Closes #298

## Decisions
- Flight: the zone flight already decided (no fee); trip cost is the walks.
- Across continents a flat `walk.trip.seaMs` (60 s); capitals a flat `walk.trip.capitalYd` (250 yd) each way.
- One leg out and back, frames at its end; a reload loses the time spent.
- Grouping by destination, only when nothing nearer is left, each destination once per outing.
- Explore objectives in another zone stay played in place.
- Not followed from the advisors: trips in the offline report's summary (a later issue).

## Measured
Climb block, 8 seeds, this branch against its base (the #285 branch, `17b1307`), on the pipeline's runners. Main's 241.7 h is the plan's reference; the base measured 240.2 h in the same run.

| | base | with trips |
|---|---|---|
| Simulated climb 1→60 | 240.2 h (220.1 – 268.0) | **259.9 h (233.9 – 299.4)**, +8.2 % |
| Worst seed | 268.0 h | 299.4 h (under the plan's 300 h stop; the mean is under its +10 %) |

Per bracket, trips (mean per hero), their minutes, and the minutes per level the bracket takes:

| Bracket | trips | trip min | min/level base → trips |
|---|---|---|---|
| 1-10 | 2.3 | 12 | 30.0 → 31.5 |
| 11-20 | 22.4 | 170 | 107.7 → 132.0 |
| 21-30 | 27.4 | 163 | 187.2 → 211.8 |
| 31-40 | 29.5 | 190 | 353.8 → 357.9 |
| 41-50 | 37.4 | 211 | 391.6 → 426.0 |
| 51-60 | 38.4 | 268 | 412.2 → 445.0 |

About 157 trips and 17 h of trip time per climb. The `climb.zonesH` figure (277 → 375 h) and `climb.bracket.*.zones` are the zones' rates estimate, which prices a trip's walk time per quest and so overstates it (51-60: 460 → 928 min/level); the simulated hours above are the real cost.
