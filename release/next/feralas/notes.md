## Summary

- Since the ferry is the only way across (#405), an Alliance hero in Feralas spent about 77 of 180 minutes at the pier or on the boat. Most crossings were food runs: he carries five of each provision, and every Alliance vendor stands on Feathermoon's isle.
- Out of provisions with the Hearthstone on its cooldown, he no longer walks to a vendor when the way boards the zone's ferry. He hunts on and rests without provisions.
- The Hearthstone when it is ready, a vendor on his own bank, the Horde and every other zone are unchanged.
- Closes #632

## Decisions

- « Alliance: ferry only » (the owner, #405) is kept.
- The rule is the one a broke hero already follows: a trip that costs more than it brings is not made. A rest without provisions costs some 20 seconds more, two crossings some eight minutes.
- The issue's 440 and 30 XP a minute came from a level-45 hero in level-1 gear over a short session, where one 3,900 XP quest made the difference. The table below uses a hero in green gear with money and his spells learned.

## Rejected

- Counting the ferry's time when the next stop is chosen: built and measured, it changed nothing on six seeds.

## Measured

A level-45 night elf druid in Feralas, 3 hours, 8 seeds:

| | Before the ferry rule | main | This change |
|---|---|---|---|
| XP a minute | 198 | 115 | 188 |
| Minutes at the pier and aboard | 4 | 77 | 50 |
| Quests handed in | 4.9 | 1.8 | 3.5 |
| Deaths | 4.0 | 5.4 | 12.3 |

The deaths are fights against monsters of level 49 and 50, met more often since less time is lost. In the traced seed none came in a fight begun without food. This test hero never leaves the zone; in the climb, where the planner moves him, they stay in the range of the zones nearby:

| Feralas in the climb, Alliance seeds | XP an hour, main | This change | Deaths an hour, main | This change |
|---|---|---|---|---|
| Human | 6,959 | 7,587 | 0.84 | 1.51 |
| Dwarf | 9,406 | 11,358 | 0.78 | 1.01 |
| Night elf | 9,539 | 14,321 | 1.77 | 1.75 |
| Gnome | 6,428 | 11,476 | 1.08 | 1.44 |
