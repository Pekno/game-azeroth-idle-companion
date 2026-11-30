## Summary
- During a flight's map leg the hero is drawn seated on the side's flyer (their rider sheet), facing the heading.
- Each mate of the group rides a flyer of their own in a V behind the hero, on their own bob and wing beat, with a shadow each.

Closes #63

## Decisions
- A V behind the hero, not a line, and one flyer each, not a shared one (the spec's recommendations, taken at the plan; Classic's party taxis carry one rider each).
- The ±2 px jitter of each slot comes from a hash of the member's name, never an Rng stream.
- The mates are drawn far to near, the lead last, on top.
