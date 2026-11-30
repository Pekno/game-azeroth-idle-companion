## Summary
- During a flight's map leg the hero is drawn seated on the side's flyer (their rider sheet), facing the heading.
- Each mate of the group rides a flyer of their own in a V behind the hero, on their own bob and wing beat, with a shadow each.

Closes #63

## Decisions
- A V behind the hero, not a line, and one flyer each, not a shared one (the spec's recommendations, taken at the plan; Classic's party taxis carry one rider each).
- The ±2 px jitter of each slot comes from a hash of the member's name, never an Rng stream.
- The mates are drawn far to near, the lead last, on top.
- The V is scaled to the sprites (0.8 and 0.5 of the widest flyer's width per rank) rather than fixed at 14 and 9 px, as the owner's answer 5 allows: the rider sheets are 60 to 100 px wide, so fixed spacing would blob. Every slot is clamped into the picture (`MX` = 14 px from the sides).
