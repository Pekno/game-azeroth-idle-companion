## Summary

- The path's cost counts every monster that attacks the hero on sight (`dangerCost`, `src/sim/zone/path.ts`), not only the ones that out-level him; each within its own `aggroYd`, Classic's, a yard less for each level it is below him. `avoid.from` is gone.
- The zone planner prices its candidates by an optimistic trip first and lays the real ways from the best bound down (`planWork`, `settleTrip`), with the same decision as pricing them all (`exhaustive`, the tests' reference). A cached crossing's key holds the zones of its ends.
- The night buys the spells before the potions (`errands`, `src/sim/zone/inn.ts`): a hero with the gold for every rank bought a potion first, came up 10 copper short of the last rank and made the 9-minute trip again. Refs #522.
- Closes #514
- Closes #541

## Decisions

- « Skirt every camp, note that lower level should have a lower aggro radius » (the owner, #514, 2026-12-21).
- `route-progress`: a 20-minute window that holds a trip to the trainer's town is given another one. The trip takes 18 minutes there and back from Dun Morogh and is the owner's rule of #522, not a stall of the route.
- `climb-replay` moves from seed 1 to seed 6: its hero is an Alliance healer in the Horde's Durotar, who leaves it in 2 seeds of 8 before and after the change; seed 1 is no longer one of them.

## Measured

- Deaths an hour and levels an hour, `simulate` over 2 h, 6 to 8 seeds, before and after: Elwynn at level 8, 0.06 and 0.00, 1.11 and 1.30; Westfall at 15, 0.81 and 1.19, 0.53 and 0.58; Stranglethorn at 38, 4.0 and 4.3, 0.129 and 0.127; the Alliance healer in Durotar at 13, 3.9 and 3.5, 0.085 and 0.063.
- A walk has fewer fights on the way: a level 10 human priest sent 963 yards off fights after 198 s, against 31 s when he met the camps between.
- A plan at a new level (cold), the owner's PC: 223 to 111 ms at level 10, 567 to 141 at 30, 838 to about 250 at 45, 1,364 to about 400 at 60. The rest is the exact searches over the grids of the best candidates.
- The climb (8 seeds, with the trainer's trips of #522 and the flat rules gone), against `main`: 1,122 metrics compared, 5 beyond the noise, all of them the zones' own minutes a level (levels 1-10 +7 %, 21-30 +28 %, 31-40 +9 %, 51-60 -28 %) and the mount's gain. Solo, a capped 300 h a seed: 282 to 269 h; with dungeons 230 to 240 h.

| Levels | Deaths an hour | Of which on a trip's way | Pack fights an hour |
|---|---|---|---|
| 1-10 | 1.82 to 1.97 | 0.03 to 0 | 0.92 to 0.26 |
| 11-20 | 2.56 to 3.59 | 0.41 to 0 | 0.56 to 0.14 |
| 21-30 | 1.67 to 1.72 | 0.03 to 0 | 0.31 to 0.04 |
| 31-40 | 1.30 to 1.44 | 0.01 to 0 | 0.96 to 0.62 |
| 41-50 | 0.82 to 1.06 | 0 to 0 | 0.29 to 0.03 |
| 51-60 | 0.91 to 0.93 | 0.07 to 0 | 0.29 to 0.27 |
