## Summary

Closes #470

- A zone change now starts with a walk leg from where the Hearthstone lands (`homeSpot`) to the zone's flight master (`homeLeg` in `route.ts`), over the walk grid at the hero's pace; it is the route's first leg (`RouteLeg.home`, saved), so the minimap, the outing bar and the route text show it. No leg when home and master are within `walk.hubRadius`.
- `tripTo` prices it, `planZoneRoute` plays the same legs.

## Open

- The 3.5 s Town street (`flight.townMs`) still plays before the walk, not after it.

## Measured

`climb`, this branch against its base (same seeds, GitHub runners): 1049 metrics compared, 1 moved beyond the noise: `climb.mount.gain` -0.07 → -0.09 share (-24.8 %). The 1-60 pace did not otherwise move.
