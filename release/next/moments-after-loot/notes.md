## Summary

- A walk that follows a loot window asks its « Sur la route » moment like any other: the walk remembers what the window took off its start (`WalkLeg.skipMs`), and its first tick is counted from there. Before, the first tick was already past the one that asks, and the question was never put.

Closes #555

## Measured

- Climb, 8 seeds, against `main` before the real chests (5ac7cc2, so the chests of #545 are in the difference too): 1,149 metrics compared, 5 beyond the seeds' noise, all of the zones' own rates or the mount's gain. No solo seed is stuck any more (one was, at level 16).
- Moments raised an hour: 1.84 to 1.90 for the pilot who takes the defaults, 1.83 to 2.06 for the one who answers well.
- The active margin (#530) reads -9.1 % with a deviation of 27 % between 8 seeds: no gain shown, and too noisy to place against the +5 to +10 % target. It is measured again with more seeds once the second wave of moments (#532) is in.