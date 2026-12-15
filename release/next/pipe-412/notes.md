## Summary

Closes #412

- The party members' and the pets' names lose their blue band: `nameBar('friendly', …)` is no longer drawn on the party frames and `#petf`, and `friendly` is gone from `NAME_BAR`.
- The hero's frame keeps its dark translucent plate and the target frame its red bar.
- Docs rewritten in place: the decision, the HUD page, the e2e and test pages.

## Decisions

- No band at all, not the hero's plate: the owner asked « Remove the blue background from group's name and pet names. » (2026-12-15), and the client's party and pet frames draw no plate.
- This reverses the friendly blue of 2026-11-25 (#235) for the party and the pets.
- A name that fails to read on a pale floor gets a stronger shadow, never a plate back without asking the owner.
