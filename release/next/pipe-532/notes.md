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

Measure 2, the gate of `feat/road-moments-2` (rebased on `main` `38ecefb`, the real chests and the skirted camps included), on the runners, same seeds:
- `climb` against `main` `38ecefb`: 1147 metrics, 1 moved (`climb.mount.gain` -0.05 → -0.12 share); hours and deaths did not move; solo 58.1 levels in 298.7 h, no seed stuck; with dungeons seed 7 stops at level 53 after 241 h.
- `climb-moments` against `5ac7cc2`: `plain.raisedH` 1.84 → 3.59 and `well.raisedH` 1.83 → 3.48 moments/h; the well-answering pilot picks the non-default 62 % of the time; the active margin `climb.moments.margin` is -3.5 % (sd 9.6 %, -18 % to +10 % over 8 seeds), short of #530's +5 to +10 %.
- `zone`, `zone-grouped`, `outing-length`: nothing moved; `zones`: 12 of 429 per-zone rates moved, Winterspring (`zone:618`) the most (gold/h 1598 → 298, XP/min 147 → 70.6) on the block's few seeds.

Rebased on the real chests, the skirted camps and the onboarding, the pinned climb session keeps `main`'s seed 8 and only its fingerprint is re-recorded. The night-bag replay (`bags.test.ts`) waited for a dropped bag, which seed 33 now finds after 351 minutes: the rule « buy a bag at night » is switched on there, and the test asks for a merchant's sale.

## Open
- Raised moments per hour rose about +50 % (`plain.raisedH` 1.84 → 2.86): the three new kinds, as intended. The share per kind in `z.sum.roads` was not measured.
- The active margin is below the target band (#530): see the issue for the levers.
