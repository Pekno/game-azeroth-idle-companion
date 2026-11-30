## Summary
- During a flight's map leg the hero is drawn seated on the side's flyer (their rider sheet), facing the heading.
- Each mate of the group rides a flyer of their own in a V behind the hero, on their own bob and wing beat, with a shadow each.

Closes #63

## Decisions
- A V behind the hero, not a line, and one flyer each, not a shared one (the spec's recommendations, taken at the plan; Classic's party taxis carry one rider each).
- The ±2 px jitter of each slot comes from a hash of the member's name, never an Rng stream.
- The mates are drawn far to near, the lead last, on top.
- The V's spacing comes from the sprite's drawn width (0.8 back and 0.7 across per rank, jitter ±2 px from the name's hash), with no scaling of anyone (the Game Designer, autopilot, #63). When the whole formation would leave the picture it is translated as one, never clamped slot by slot, so the V keeps its shape.

## Open
- The flight's trail can end under the minimap and the tracker; the lead was already there before this change. A follow-up, no HUD inset here.
- The Game Designer's premise (flyers ≈ 33 px) was wrong: a rider on a flyer is ≈ 100 px wide in the 384×216 picture, so a V of five at 0.8/0.7 cannot fit. The spacing is shrunk (down to 0.3) until the V fits, flyers overlapping far to near, nobody scaled.
