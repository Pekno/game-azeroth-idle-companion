## Summary

- The planner's grind candidate when nothing anywhere is worth a quest: when `suggestZone` names a zone the planner does not count (the other side's territory, or a zone the hero died out of), every fightable zone of his level is a candidate in its place. Before, none was, and a hero over his grey home zone stayed in it.
- Found on the balance climb: `climb-moments` seed 4, the arm that answers road moments well, stood at level 22 in Teldrassil from 32.6 h until the stuck rule stopped it at 80.6 h. With the fix, the same seed reaches level 55 at 300 h.

Closes #567

## Decisions

- The fix is in the planner, not in `suggestZone`: `suggestZone` keeps naming the other side's zone when it's the only one the hero's gear reaches (it sorts that territory last, as decided). The planner only replaces a pick it can't use, so nothing changes when the pick is one it counts.
