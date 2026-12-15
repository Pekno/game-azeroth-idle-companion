## Summary
- The zone change's walks (the way home before the flight, the route's walk legs to a master, a dock or a Town) are read by the render in `src/render/trip-walk.ts` and drawn on the minimap and the zoomed map: the path left, the arrow on it, the destination's icon and the legend line « En route vers le maître de vol ». No `src/sim` change.
- Closes #415

## Decisions
- The walk to a master is not a sim leg kind (it would change the balance tally); the render adds the `goal` that tells it apart.
- The taxi icon follows `Player.taxi`, which the sim fills at the landing, so it stays gray for the whole walk.
- The route line is a departure from Classic, asked by the owner on 2026-12-15 (#415).
