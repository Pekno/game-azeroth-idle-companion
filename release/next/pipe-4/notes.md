## Summary

- At level 60 a founded guild's idle members farm their gear in 5-player dungeons: up to five go together (`own.farm.mates` 4 besides the leader), to the dungeon whose bosses hold the most upgrades for the group (`farmDungeon`), also while the player is away (`guildStep` runs in the catch-up).
- Each gear drop goes by a Need roll among the members it upgrades (`needWinner`); a piece nobody needs is a stranger's. The end line counts the pieces worn.
- Below 60 the own runs play as before. No window and no save field change.
- The `guild` balance block gains the `guildFarm` measure (members' gs, share at `raidRec()`, items worn an hour).

Closes #4

## Decisions

- Members pick the dungeon on their own (the owner, 2026-11-13: guildmates farm dungeons for their best-in-slot pieces; recommendations accepted 2026-11-30).
- Need is a uniform roll among the members for whom the piece is an upgrade, class-aware through `isUpgrade` (Game Designer, autopilot, #4): « biggest gain wins » would be an invented rule.
- Groups of five at 60 (`own.farm.mates` 4); below 60, a leader and up to `own.mates` as now.
- A run never fails: a timer and the boss tables, unlike the hero's dungeons which can wipe. A headless dungeon fight per guild run is too heavy for the catch-up. The level band is the only gate.
- Purples and Upper Blackrock Spire are out by the game's choice (« the epics are the raid's »), not by a Classic rule.

## Rejected

- « Biggest gain wins » for the drops: not Classic's Need.
- A headless fight per guild run: too heavy for the catch-up.
- Dungeon purples for the guild.

## Measured

Step 1, the « before » (today's code, `npm run balance -- --blocks guild`, 12 seeds, 63 s of wall): the guild at 60, ten members (2 tanks, 2 healers, 6 DPS) at the par stranger's gear, 40 h of their own random runs, everyone online.

| | 0 h | 10 h | 20 h | 30 h | 40 h |
|---|---|---|---|---|---|
| mean gs | 1009 | 1044 | 1054 | 1065 | 1071 |
| share at `raidRec()` (1057) | 38 % | 50 % | 57 % | 65 % | 66 % |

Items worn a member an hour: 0.2.

Step 4, the « after » (same seeds and block, `npm run balance -- --blocks guild`, 12 seeds, 130 s of wall against 63 s before, ≈ 2 × for the block, which also runs the level-18 guild and the renown runs; a catch-up cost signal, not tuned):

| | 0 h | 10 h | 20 h | 30 h | 40 h |
|---|---|---|---|---|---|
| mean gs, before | 1009 | 1044 | 1054 | 1065 | 1071 |
| mean gs, after | 1009 | 1083 | 1099 | 1108 | 1114 |
| share at `raidRec()` (1057), before | 38 % | 50 % | 57 % | 65 % | 66 % |
| share at `raidRec()` (1057), after | 38 % | 66 % | 69 % | 70 % | 71 % |

Items worn a member an hour: 0.2 before, 0.4 after. Nothing was tuned. The farm is flat by 10 h (gs +39 in the first 10 h, then +31 in the next 30), and Naxxramas stays walled: blue gear is the tier the raid block's recommended guild already wears; purples (raid loot) are what climb past. The raid block's drift (Molten Core, Onyxia, Zul'Gurub) is read at the batch gate.
