## Summary

- Renommée is paid per titularised guild member present (hero included, trials not) in a dungeon, a raid boss or clear and a battleground win, replacing the flat `dungeon`, `raidBoss`, `raidClear` and `bgWin` with `dungeonPer`, `raidBossPer`, `raidClearPer` and `bgWinPer`; one rounding after the #244 kind factor. The Profil's lines and the guild chat (« +13 (5 guildés, donjon de guilde) ») follow.
- Closes #367

## Decisions

- The owner, 2026-12-13, on #363: « since it's a bigger scale battleground AV also should give more reputation since Renomée is based on the number of your guild that participate in the event (raid or battleground) »; he chose « by members, raids and dungeons too ».
- The hero counts as a paid member; the floors (`dungeonSeats` 4, `bgSeats` 4 beside the hero) stay; a raid has no floor and strangers are not counted; a ten-seat dungeon (Upper Blackrock Spire) counts its other guild seats; the sum is rounded once.
- `bgWinPer` 0.15 from one fixed rule on the `bg` block: 0.5 × T / mean(AB, WSG jcj), T = a JcE guild's random dungeons.
- Rank thresholds left at 100 / 400 / 1200 / 3000.

## Measured

`bg` block, 16 seeds a unit (the block's 4 raised for the run, not committed), a guild of 20 at 60, Renommée an hour (dungeons · Arathi Basin · Warsong Gulch):

| Guild kind | Base | At 0.5 | At 0.15 |
|---|---|---|---|
| JcE | 3.5 · 0.0 · 0.2 | 3.7 · 0.0 · 0.1 | 3.7 · 0.0 · 0.0 |
| hybrid | 3.7 · 6.7 · 2.4 | 3.9 · 5.4 · 1.4 | 3.9 · 1.3 · 0.5 |
| JcJ | 1.1 · 17.7 · 14.5 | 1.3 · 14.2 · 7.3 | 1.3 · 3.5 · 2.9 |

A JcJ guild's battlegrounds (3.5, 2.9) are within ±30 % of a JcE guild's dungeons (3.7). A JcE guild's Warsong Gulch is won about 2 % of the time and pays about 0: recorded, not tuned. Ranks: « Respectée » after about 108 h and « Illustre » after about 810 h for a JcE guild; no kind reaches « Illustre » in under 40 h or misses « Respectée ». The heavy `raid` block is left to the cut's report (the raid rates equal today's at 20 members, double at 40).

## Open

- Alterac Valley (#236) is built on the flat win: it takes `bgWinPer` × its members once both are on `main`, and its hourly Renommée is to be checked then.
- Old saves keep their renown total; no migration.
