## Summary
- During a flight's map leg the hero is drawn seated on the side's flyer (their rider sheet), facing the heading.
- Each mate of the group rides a flyer of their own in a V behind the hero, on their own bob and wing beat, with a shadow each.

Closes #63

## Decisions
- A V behind the hero, not a line, and one flyer each, not a shared one (the spec's recommendations, taken at the plan; Classic's party taxis carry one rider each).
- The ±2 px jitter of each slot comes from a hash of the member's name, never an Rng stream.
- The mates are drawn far to near, the lead last, on top.
- The V's spacing comes from the sprite's drawn width (0.8 back and 0.7 across per rank, jitter ±2 px from the name's hash), (jitter ±2 px from the name's hash). When the V at full size does not fit the live picture, the whole formation, the lead's included, is drawn at one scale: the largest of 3/4, 2/3, 1/2 that fits (else the exact step), sprites at integer sizes with smoothing off (Game Designer, autopilot, #63, after the review measured ≈ 103 px sprites; it amends the earlier « no scaling »). A group of one or two stays at 1. What still leaves the picture is translated as one, never clamped slot by slot.

## Open
- The flight's trail can end under the minimap and the tracker; the lead was already there before this change. A follow-up, no HUD inset here.

## Measured
- Scale factor of the V (`flightScale`, flyers 103 × 76 px), the same at 384 and 504 wide because the 216 px height is the limit: groups of 1 and 2 → 1 at every heading; a group of 5 → 1/2 heading east, 2/3 at 45°, 3/4 heading north.
- The `02-flight-map-g5-*` and `g5-end-*` shots (1152 and 1512): five flyers and riders told apart, no wing cut by the edge, no two sprites merged; the hero reads as seated on the flyer, small at 1/2.
