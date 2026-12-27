## Summary

- A Horde hero whose bag was full at Thorium Point (Searing Gorge) slept there about 635 times an hour and never played again. The Horde's camp there has no innkeeper, vendor or repairer, so the night sold nothing and the bag sent him home at once.
- A trip home now looks for a town that has what it is for: someone who buys for a full bag, a forge for worn gear, food and drink when he is out of them.
- A full bag or worn gear sends him home at most once before he plays a step, so a night that could not help is not repeated.
- The hand points test failed on any Windows checkout, on main too, because of line endings; it now compares the file as committed.
- Closes #630

## Decisions

- All three stuck heroes of v0.199.0 were replayed on unmodified main (seeds 5 and 6 solo, seed 8 with dungeons) and froze in this same state.
- Every zone where a side has a town but no inn or capital was listed for both sides: the Horde's Thorium Point is the only one where nobody buys. The Alliance's camp there does.
- The stuck heroes of the older runs listed in the issue (levels 16 to 53) were not replayed.

## Open

- A hero with no quest left can grind one zone for hours, because the planner overrates grinding. This is slow, not stuck, and left out of this change: #631.

## Measured

The `climb` block, 8 seeds, v0.199.0 against this change:

| | v0.199.0 | This change |
|---|---|---|
| Stuck, solo | 2 of 8 | 0 of 8 |
| Stuck, with dungeons | 1 of 8 | 0 of 8 |
| Solo: mean level reached (300 h cap) | 53.6 | 55.6 |
| With dungeons: mean level, hours | 57.9 in 244.7 h | 59.9 in 251.9 h |
