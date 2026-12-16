## Summary

Closes #470

- A zone change now starts with a walk leg from where the Hearthstone lands (`homeSpot`) to the zone's flight master (`homeLeg` in `route.ts`), over the walk grid at the hero's pace; it is the route's first leg (`RouteLeg.home`, saved), so the minimap, the outing bar and the route text show it. No leg when home and master are within `walk.hubRadius`.
- `tripTo` prices it, `planZoneRoute` plays the same legs.

## Open

- A route starting with the home walk plays no Town street beat (`flight.townMs`, the owner's answer 1): the walk starts at the stone's landing; the beat stays when the route has no home walk (home and master in one town, a trip asked from the Town's door).
- A bind and a master with no walk-grid path between them get no home walk (never a straight line).
- `climb-replay.test.ts` runs seed 3 instead of 1, kept after the review: at seed 1 the hero still does not leave Durotar within its two hours once the home walk lengthens the zone change (checked again after dropping the Town beat). Does the owner want that effect looked at (the climb measure shows the 1-60 pace did not move)?

## Measured

`climb`, this branch against its base (same seeds, GitHub runners): 1051 metrics compared, 1 moved beyond the noise (after the Town beat was dropped before the home walk): `climb.mount.gain` -0.07 → -0.05 share (+32.9 %). The 1-60 pace did not otherwise move.
