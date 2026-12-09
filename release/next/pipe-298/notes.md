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
The climb against main's 241.7 h (trips, minutes and hours per bracket, the worst seed) is asked of the pipeline in this fix round (`.pipeline/measure.json`); the numbers go here once it answers.
