## Summary
- Planner: a zone's worth counts the chain its list holds a little ahead (`chainAhead`, `plan.followAhead` = 3).
- A hero in his race's starting zone, within its band and with work left, stays (`why: stay`) instead of going to a richer valley.
- The departure chat line follows the planner's reason and names the way (maître de vol, bateau, zeppelin).
- Test: every race's first `planWork` keeps its starting zone.

Closes #469

## Decisions
- The chain counting alone did not keep the undead (Durotar still outbids Tirisfal on estimated XP per second), so a rule was added (see Open).

## Open
- The rule « a new hero stays in his starting zone while it has work for his level » is a call the issue leaves to the owner: confirm or overrule on #469.
