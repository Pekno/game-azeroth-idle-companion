## Summary
- A `wears` loot condition and the rule that plays it: `commission.ts` finds the places whose loot asks for a worn item, `dressCommission` wears the Argent Dawn Commission there and swaps the trinket back elsewhere, and auto-equip leaves it in place. The importer now folds CONDITION_AD_COMMISSION_AURA (type 10) as `wears`.
- The committed world still says `holds` for type 10: the re-import is the owner's hand step, so the game plays as before and the changelog is empty until it lands.
- Refs #34

## Decisions
- (Game Designer, autopilot, #34) Worn, not held: Classic's rule. The places come from the loot tables, not a list. The auto-equip locks the commission's slot there; `isJunk` stays unlocked so the displaced trinket is never sold.
- The owner's split, on the issue: « Option 1, the split: approve the plan with it », the import and the `reputation` measure being his hand step after the batch's release.
- (Game Designer, autopilot, #34) The batch builds the code, tests and docs; the owner runs the import and the `reputation` measure himself on `main`.

## Open
- The hand step, #34 and #116: `npm run import:cmangos -- build`, check that the world diff is the commission's conditions alone, flip the real-world assertions in `tests/unit/loot-conditions.test.ts` (`cond:237` is `{ wears: 'item:12846' }`, the kinds list gains `wears`), write the French changelog line, then measure the `reputation` block's Argent arms before and after on `main`.
