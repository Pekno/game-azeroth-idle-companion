## Summary

- `end` (`src/sim/bg/fights.ts`) gives life, mana and the idle state back to the living units of a fight only. It also reset the players who had fallen there, although one may have been raised and be fighting elsewhere: he became idle at 0 life in the middle of his new fight, and could be seated twice in it.
- A test that every living seat belongs to a player who is fighting, once each.
- Closes #549

## Measured

Alterac Valley, seeds 1 to 6, a match played to its end (6 game hours at most), with the game's rule (`av.crowd` 10):

| | Length in minutes, by seed | Median | No winner in 6 h |
|---|---|---|---|
| Before | 140, 147, 170, 360, 298, 92 | 158 | 1 |
| After | 212, 96, 350, 69, 133, 35 | 114 | 0 |

The length itself says nothing sure: the `bg` block's four Alterac matches got longer (71 to 142 min on average as the Alliance; as the Horde one match of 104 min and one cut at 6 h before, 249 min on average after). Both samples agree that no match is left without a winner.

The crowd rule is still needed: without it seed 3 ends with no winner after 6 hours (seeds 2 and 3 before). `alterac.test.ts` therefore shows the stall on seed 3 instead of 2, and the pinned Arathi matches are re-recorded.
