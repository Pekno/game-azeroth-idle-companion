## Summary
- « Prendre la quête » (`giver`) is priced with the quest's work, `questWorkMs`, the planner's own estimate, on top of the detour; its reward reads « XP à la remise ». It announced the quest's whole XP for the detour's 13 s.
- A road fight (`help`, `rare`, `pack`) is priced with what the code plays around the kill: the loot window and the rest that gives back the life it costs; its risk pips weigh that cost against the hero's life now, as « arriving hurt » does.
- The frame shows a time of 90 s or more in minutes.
- Closes #564
- Closes #565

## Decisions
- The rest a fight owes is its cost at the rest's rate (food carried, natural rest, Regeneration), not a measured overhead: the hero rests only below `rest.hpBelow`, so each fight pays its share of that rest.
- The walk to a stranger is not added to « Aider »: the stranger's node is the next stop either way.
