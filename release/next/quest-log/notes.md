## Summary

Part of #24 (sim and save half; the UI is a separate branch).

- A log of up to `CONFIG.zone.quest.logMax` (20) quests (`ZoneState.log`, `src/sim/zone/log.ts`) that outlives outings, nights, dungeons, flights and reloads; quests of other zones stay in it and are worked only in their own zone.
- A giver step is a hub: it hands in the ready quests of its zone, then offers every open quest the log lacks. An objective step is unbound and works the first unfinished quest of the zone; kills and drops credit every quest of the log.
- Open-ness is judged per quest; grey quests are not taken by themselves.
- Two journaled commands, `skipQuest` and `takeQuestBack`, and one saved field, `Player.questChoice`. The autopilot and the absence send neither.
- Save: the outing keeps the whole log and the active quest; an old single `task` loads as a log of one. No version bump.
- The track is unchanged in its draws (`questEvery`, the fog horizon, `stretchOuting`); only what a giver step and an objective step do changed.
- The climb reports the log's average and peak size, quests handed in per giver step and the share of kills paying two or more quests.

## Decisions

- The owner, 2026-12-06 (issue #24): « Abandon quest » is a real command (the 22 Oct 2026 rejection is lifted), each quest is judged on its own level (changes the 26 Oct 2026 cut), a grey quest is not taken by itself but can be taken by hand.
- A grey quest of another zone that was not met is dropped when a new outing starts or a giver is reached, so the log does not fill with outgrown quests.

## Measured

The climb, 8 seeds, against the base of `3337129` (the nearest stored climb to the merge-base):

| | Before | After |
|---|---|---|
| 1 to 60, plain climb | 178.6 h | 153.7 h (-14.0 %) |
| 1 to 60, with dungeons | 142.9 h | 125.8 h |
| Minutes per level, 21-30 | 145.3 | 122.8 |
| Minutes per level, 41-50 | 273.9 | 242.2 |
| Minutes per level, 51-60 | 399.3 | 300.0 |
| Quest XP share, 51-60 | 0.28 | 0.44 |
| Quests an hour, 51-60 | 1.75 | 3.63 |
| Gold an hour, 51-60 | 77.7k | 90.8k |
| Log size, mean (peak) | 3.5 (13.8) | 10.6 (19.4) |

Every seed reaches 60. The move is the rule's (more quests held and handed in), no number was tuned. Quests given up rose in every bracket (mostly loot quests and « trop fort pour toi » skulls), as more quests are held and tried.
