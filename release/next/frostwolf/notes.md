## Summary

- The importer gives the Frostwolf Clan the 15 goods the dump names Stormpike's standing alone for and both sides' supply officers sell: a good that names the pinned pair's other faction and that a side's own officers sell is that side's good too, at the same rank and price. `world.json` is regenerated and only `pvp.factions` differs (faction 729: 14 goods to 29). No picture changes: the 15 items were already Stormpike's.
- Records the owner's answers on Alterac Valley as measured (#381) and on its allied NPCs (#382, to build) in `docs/design/decisions/zones-and-quests.md`.

Closes #383
Closes #381

## Decisions

- The owner, 2026-12-14, #383: « Give the Horde the 15 ». A gap of the dump (an item row holds one faction), not Classic's rule.
- The owner, 2026-12-14, #381: the hero's side's win rate is accepted, `av.bossSeats` stays 15, the length stays Classic's rule with no bound, a night's catch-up cost is accepted as a raid night's.

## Measured

`npm run balance -- --blocks bg-full` on `main` at `d91ff835`, Alterac Valley, the Druide at 60, 8 seeds a row (the full table is on #381):

| Hero's side | Boss seats | Hero won | Length median / longest | 3 h night's CPU |
|---|---|---|---|---|
| Alliance | 10 | 75 % | 125 / 189 min | 17.9 s |
| Horde | 10 | 87.5 % | 103 / 216 min | 18.1 s |
| Alliance | 15 | 75 % | 130 / 237 min | 13.9 s |
| Horde | 15 | 87.5 % | 76 / 187 min | 12.2 s |
| Alliance | 20 | 57 % of 7 | 104 / 187 min | 11.6 s |
| Horde | 20 | 86 % of 7 | 93 / 229 min | 11.3 s |
