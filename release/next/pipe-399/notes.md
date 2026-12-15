## Summary
- Closes #399.
- Alterac Valley's road swaps Stormpike Grave and the Dun Baldar towers, so each end runs keep, towers, graveyard.
- A unit test pins both ends' order, the yards behind it and the starts' joins.

## Decisions
- The owner, 2026-12-14: "Swap the road's order and keep the dump's start."
- The starts stay the dump's (`world_safe_locs` 610 and 611).
- The lean that remains is Classic's own map, accepted.

## Rejected
- Moving a start (a mirror place would be invented).
- Evening the sides by `crowd`, `hold`, `rushMarshals` or the guards (option 3, an invented correction).

## Measured
- The owner's replay, 16 matches, JcJ guild: median 67/27 min (Alliance/Horde) became 64/34; the first assault on the enemy's two-tower place 23.4/8.3 min became 8.7/14.4 (the latter with a start moved back).
- 8 seeds a side: about ±15 min.
- `bg-full`'s Alterac Valley rows are measured after the landing, not by the gate.
