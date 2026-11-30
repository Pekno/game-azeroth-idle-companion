## Summary
- The fight estimate's threat race (`estimate.ts threatRace`) prices a stand-off caster's first cast landing late and averages the beast's fate over three paces of the monster's damage (`CONFIG.combat.racePaces`): the Brainwashed Noble against a level-14 hunter and his beast is back under the 35 % tolerance (est 108, engine 105 of 478). Issue #35 is only partly fixed: the level-18 case (est 0, engine 69 of 580) stays a known gap, on the unsafe side.

## Decisions
- The start offset (`rate.start`, `listTickMs` plus the cast time): nothing hurts the beast before a stand-off caster's first cast lands. For every other foe `start` is 0, but the guard `st.y > w.a + start` also drops the beast's damage at the window's first instant (a step of zero length in effect).
- The three paces of the monster's damage (0.7, 1, 1.3, equal weights) are a builder's choice, kept in `CONFIG.combat.racePaces`: the engine's seeds split between a beast that falls (seven of twelve at 14) and one that does not, which a mean rate cannot show.

## Open
- Level 18 against the Noble stays off (est 0, engine 69 of 580, tolerance 58): the estimate's hero threat is about 0.7 of the beast's where the engine's is 1 to 1.3, so the monster never turns on him. The cause is not found (#35 stays open). The plan's fixes 1 (the race looks again at each foe cast), 2 (Polymorph and Chains of Ice as a hold on the victim) and the tick-by-tick heal, with an L18 estimate ≥ engine floor, are not built: the plan's text was not in this run's brief.

## Measured
- Noble, hunter + beast, 12 engine seeds, hero's damage taken: level 14: est 12 → 108 (engine 105 of 478); level 18: est 0 (engine 69 of 580), unchanged.
- The estimate moves pull sizing, so gave-up quests, the dungeon share and pull sizes can move, in absence too. QA's climb reading: `climb.bracket.51-60.gaveUp.kill` 0.25 → 2.13, `dungeons.bracket.31-40.gaveUp` 0 → 0.38.
- `threatRace` runs three times as much per phase; not timed.
