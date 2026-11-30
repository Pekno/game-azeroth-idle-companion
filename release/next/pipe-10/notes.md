## Summary
- A fleeing creature is chased for `escapeMs` (3 s); alive after that it is off screen, unhittable, and rolls 0 / 1 / 2 reinforcements of its own kind that come back with it at the end of its 10 s run (a rare comes back alone). Zone fights and dungeon packs count the extras; the scene plays the exit and the return.
- Closes #10

## Decisions
- `escapeMs` 3000, `reinforce` [50, 35, 15], the roll on a `Rng.branch` of the fight's stream (a fight with no flee draws as before), no cap, a rare alone. An abstraction of Classic's flee-for-assistance for lack of positions (the owner, 2026-11-12: « make it leave the visible battlefield and come back with 1 or more mobs »; accepted 2026-11-30).
- The chat line « revient avec du renfort (n) » is the planner's wording; no line when it leaves.

## Open
- The batch gate's measures to read, not gated: the climb's 1→60 time and gold per hour, `outing-length`, the `dungeons` and `dungeons-high` wipe rates, the monster count per fight, the `offline` kill totals.
- Fear is #139.
