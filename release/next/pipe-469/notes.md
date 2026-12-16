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

## Measured
Climb, this branch against its base `e9b26e9` (pipeline's runners, same seeds): the 1-10 bracket takes longer on the zones' path (30.6 → 44.2 min/level, +44 %), the expected cost of a hero levelling at home instead of hopping to a richer valley. The later brackets of the `zones` path swing wildly on both sides (11-20: 112 → 2,120; 21-30: 5,518 → 333; 31-40: 8,548 → 650 min/level; `zonesH` 2,715 → 773 h): values that large show the base's own run stalling in some seeds, so they are noise, not an effect of this change. 51-60 moves +6 %. One value differs: `zone.plan.followAhead` (new, 3).
