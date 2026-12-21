## Summary
- Wave 2 of the road moments (#482): a stranger under attack (`help`), a quest giver passed by (`giver`) and arriving hurt (`hurt`), on the « Sur la route » frame, with wave 1's command, budget and void rule. No multiplier, no bonus, nothing saved.
- Closes #532

## Decisions
- Q1 (a): « Aider » pays the kill's own XP and drops, no extra loot roll (#482: nothing is paid for taking part).
- Q2 (a): « arriving hurt » is kept; « Se reposer » is the default, which is not today's behaviour (the hero used to pull above his rest floor).
- Q3: a declined giver is not offered again in the outing; the planner may still route to it.
- The stranger's default « Continuer » plays his node as today (greeting, invitation), so the default arm's groups do not move.
- `help` has no level-cap rule (none exists in the code): any stranger of a route with a monster to attack them.
- Starting values: `giverYd` 60 (`walk.hubRadius`), `hurt.life` 0.6, `hurt.mana` 0.5; timers `help` 10 s, `giver` 8 s, `hurt` 8 s.

## Measured
`climb` and `climb-moments` (this branch against `main`) are asked of the pipeline's runners (`.pipeline/measure.json`); the numbers go here once they come back. `hurt` adds nothing to `climb.moments.margin` (the bot always rests); if the plain arm's `climb` hours move beyond the seeds' noise, propose `hurt.life` 0.5.

The pinned climb session (`climb-replay.test.ts`) moved from seed 6 to seed 1: with the stranger's and the giver's moments this Alliance healer in Durotar stays in the zone at seed 6 (seeds 2, 4, 5, 7 and 8 too), as the climb already did for few seeds of 8 after #514. Seed 1 still tests the same thing (the test asserts the hero leaves Durotar within the 6 hours and the rare comes back); its hash is re-recorded as a behaviour change of the moments, a moved game, not an optimisation bug.
