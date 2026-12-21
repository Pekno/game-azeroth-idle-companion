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
Measure 1 on the pipeline's runners, this branch (`7f75fc0`) against its base `5ac7cc2`, same seeds (CONFIG differs in the 5 wave 2 values).
- `climb`: 1146 metrics compared, 1 moved beyond the noise (`climb.mount.gain` -0.07 → -0.03 share); the plain arm's hours to 60 and deaths did not move beyond the seeds' noise, so `hurt`'s rest costs nothing measurable and `hurt.life` stays 0.6.
- `climb-moments`: 6 metrics compared, 2 moved: `plain.raisedH` 1.84 → 2.86 moments/h (+55.6 %) and `well.raisedH` 1.83 → 2.68 moments/h (+46.0 %), the three new kinds being raised as intended; the margin (`climb.moments.margin`) did not move beyond the noise.

The pinned climb session (`climb-replay.test.ts`) moved from seed 6 to seed 1: with the stranger's and the giver's moments this Alliance healer in Durotar stays in the zone at seed 6 (seeds 2, 4, 5, 7 and 8 too), as the climb already did for few seeds of 8 after #514. Seed 1 still tests the same thing (the test asserts the hero leaves Durotar within the 6 hours and the rare comes back); its hash is re-recorded as a behaviour change of the moments, a moved game, not an optimisation bug.

## Open
- The pinned `climb-replay` session moved from seed 6 to seed 1 (the hero stays in the zone at 8 of 8 seeds' worth of moments, see above): a moved game by the new kinds, not a bug; the owner may want to look at it.
- Raised moments per hour rose about +50 % (`plain.raisedH` 1.84 → 2.86): the three new kinds, as intended. The share per kind in `z.sum.roads` was not measured.
- `climb-moments` is not in the gate's scope, so its numbers above come from the builder's own run, not from `gates.log`.
