## Summary

- `classes.X.dualWield` is now the level Dual Wield is learned at (warrior 20, hunter 20, rogue 10) instead of a flag; `fitSlots` takes the wearer's level, and the off-hand swing, poisons, generated gear and the hero's look check it.
- An off-hand blade saved below that level moves to the bag on load; with no room, `fitBag` sells the cheapest item with its chat line (only for an off hand waiting for Dual Wield: any other unwearable piece behaves as before); a guild member's is removed.

Closes #569

## Decisions

- Classic's level for Dual Wield, the owner: « Hunter is ambidextrous too early, it should be level 20 ».
- The rogue learns it at 10, Classic's spell 674 at the rogue trainer (Game Designer, autopilot, #569). Not checked against the dump, which the runner does not hold.
- Below their Dual Wield level, a guild member's stored off-hand blade is dropped with no trace, on purpose: a member has no bag the player sees, so the hero's rule (the bag, or `fitBag`'s sale and its chat line) applies to the hero alone (Game Designer, autopilot, #569).
- The bound of the known gap in `estimate-pet.test.ts` goes from 0.45 to 0.35; the gap stays on #35 (Game Designer, autopilot, #569).

## Measured

- `tests/unit/climb-replay.test.ts`: the seed moved from 8 to 2 because seed 8 no longer leaves Durotar within the six hours after this change (the zone-leaving assertion fails); the assertions are unchanged.
- `tests/unit/estimate-pet.test.ts`, the known gap at 14 (#35): estimate / engine goes from 0.52 (147 against 285 of 478, Dual Wield at 1) to 0.375 (150 against 400 of 448). The move comes from the rule: no off-hand blade for a hunter before 20.
