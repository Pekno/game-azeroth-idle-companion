## Summary

- `classes.X.dualWield` is now the level Dual Wield is learned at (warrior 20, hunter 20, rogue 1) instead of a flag; `fitSlots` takes the wearer's level, and the off-hand swing, poisons, generated gear and the hero's look check it.
- An off-hand blade saved below that level moves to the bag on load (with no room left it is dropped, the existing rule for a piece a class can't wear); a guild member's is removed.

Closes #569

## Decisions

- Classic's level for Dual Wield, the owner: « Hunter is ambidextrous too early, it should be level 20 ».
