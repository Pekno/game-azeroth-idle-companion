## Summary

- Bakes the landing of Classic's lifts from the client's own model (`thousandneedleselevator.wmo`: deck on stilts, ramp, stone base) as `transports/10360.png` with `foot`, `ramp` and `car` marks, beside the car (`360.png`), at the car's scale. New `top` option in the transports bake (clips the tall post).
- The road scene draws the landing at the lower stop; the group walks the ramp onto the car before an ascent and down it after a descent. `heroRide` also returns the ride's time; `heroRideAhead` (new, pure, read-only) gives the time before an ascent so the landing comes up the road.
- The car is drawn at 0.5 of its size (was 0.7): the real deck is 12 yards over the ground, the car 12 more.

Closes #323

## Decisions

- Thunder Bluff's lifts are the same tower (same `elevator*`/`bottom*` pieces and materials in `lowermesac.wmo`, with a second ramp and a longer deck): one landing serves every lift.
- The top stop is the road's ground and the sim has no heights, so the cut between stops is a fade of the group, car and landing, not a drawn stair.

## Open

- The landing is the Thousand Needles one for Thunder Bluff too (one ramp, not two); say if the second ramp should be drawn.
