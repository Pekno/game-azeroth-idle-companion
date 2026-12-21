## Summary

- A walk that follows a loot window asks its « Sur la route » moment like any other: the walk remembers what the window took off its start (`WalkLeg.skipMs`), and its first tick is counted from there. Before, the first tick was already past the one that asks, and the question was never put.

Closes #555
