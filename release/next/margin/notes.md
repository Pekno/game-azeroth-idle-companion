## Summary
- The balance pilot that answers the road moments well judges a detour by what it pays: a monster by its XP a second, a resource node by its loot's vendor value a second (`nodeWorth`), each against the hero's own rate this outing; it no longer fights enemy players (honor, which neither rate counts). `bot.nodeMaxMs` goes.
- The `climb-moments` block reports the active margin in gold earned and in quests done an hour (`climb.moments.goldMargin`, `climb.moments.questsMargin`) beside the XP.
- Nothing the player sees moves: the pilot is the balance's only.
- Closes #562

## Decisions
- The owner, 2026-12-21, on #562: « Measure better first », then set the band on the numbers.
- A node's worth is one gathering's loot (the mean of 8 rolls of its table on a stream seeded by its id, no game stream drawn) at the vendor's price; its other uses are not counted, as the frame says « 1 récolte ».
- The hero's copper rate this outing counts coins and sales made during it, not the items carried home: a node's worth is set against a rate that leaves its own kind out, so the pilot leans toward taking nodes.
