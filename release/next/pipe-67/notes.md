## Summary
- Every spell's and category's cooldown now carries from one fight to the next, by unit id on the game's clock (`sim/battle-rez.ts` ledger, written back when the next fight is built); the global cooldown does not. Evocation's break utility shares the ledger.

## Open
- The rotation estimate (`combat/estimate.ts`) still assumes cooldowns up at each pull; to check with the measure.
