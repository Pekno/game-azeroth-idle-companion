## Summary

- Renommée is no longer rounded gain by gain: the guild's total is kept to the hundredth, the player reads whole points, a gain that does not move the whole part prints no line. Arathi Basin (15 × 0.15 = 2.25) now pays more than Warsong Gulch (10 × 0.15 = 1.5) over time.
- The raid of 40 keeps its double pay (kept as it is).

Closes #384

## Decisions

- Kept to the hundredth, not the tenth (the issue's 1b said tenths): a tenth would shift every 2.25 to 2.2 or 2.3 and the kind factor gives values like 1.125. The sim and the save's sanitizer round the same way (`renownStep`), so a reload changes nothing; precedent: `kickHeat`, kept to the thousandth.
- 2a, kept: a raid of 40 pays 16 a boss and 80 a clear (see Open).
- `bgWinPer` stays 0.15 (see Measured and Open).

## Measured

`npm run balance -- --blocks bg,guild`, this branch against `origin/main` (4 seeds a unit, noisy), and the `bg` block alone on this branch with `BG_SEEDS` raised to 16 (not committed):

| Metric (Renommée an hour) | main, 4 seeds | branch, 4 seeds | branch, 16 seeds |
|---|---|---|---|
| `bg.guild.jcj.renownH` (Arathi Basin) | 4.18 | 4.70 | 4.20 |
| `bg.wsg.guild.jcj.renownH` (Warsong Gulch) | 2.12 | 1.59 | 2.04 |
| ratio AB / WSG | 1.97 | 2.96 | 2.06 |
| `bg.guild.hybrid.renownH` | 1.75 | 1.98 | 1.45 |
| `bg.wsg.guild.hybrid.renownH` | 0.30 | 0.22 | 0.41 |
| `bg.guild.jce.renownH` / WSG jce | 0.00 / 0.00 | 0.00 / 0.00 | 0.00 / 0.02 |
| `bg.dungeon.guild.jce.renownH` (T) | 4.17 | 4.17 | 3.70 |
| `bg.dungeon.guild.hybrid.renownH` | 4.17 | 4.17 | 3.84 |
| `bg.dungeon.guild.jcj.renownH` | 2.00 | 2.06 | 1.31 |

- The ratio measured at 16 seeds is 2.06, not the ≈ 1.5 the pay per win alone gives (15 × 0.15 against 10 × 0.15); I did not measure the wins an hour of each battleground, so I do not explain the gap, and the 4-seed run's 2.96 shows how noisy it is.
- `guild.renown.perHour` is 0.00 on both sides at level 18 (the `guild` block's guild is not founded in the hour); no rank is reached in that block, so no hour-per-rank figure exists. Dungeon pay did not move in the 4-seed runs (4.17 both sides; the 16-seed column is another sample, not a comparison).
- Off-kind gains that were lifted to 1 are now small: the JcE guild's battlegrounds read 0.00 an hour and the hybrid's Warsong Gulch 0.2–0.4.
- The rule (`docs/design/balance.md`) on the 16-seed column: 0.15 × 3.70 / 3.12 = 0.178, which rounded to 0.05 is 0.20, not 0.15. I did not apply it: the two samples (0.17 before, 0.178 now) sit either side of the midpoint 0.175 and the move is a pay rise of a third, so it is the owner's call (see Open). `bgWinPer` stays 0.15.
- Not measured: Alterac Valley's Renommée an hour for a JcJ guild (a match runs one to two hours of game time, so it is not in the light `bg` block, and adding a guild row to `bg-full` is more than a few lines).

## Open

- Question for the owner: the rule's result is 0.20 (0.178 rounded to 0.05, on 16 seeds); the code keeps 0.15. Set 0.20, or keep 0.15 as the sample's noise allows? Read again on the cut's `bg-full`.
- A raid of 40 guild members pays 16 a boss and 80 a clear (twice the old flat pay), unmeasured: the `raid` block runs at the cut. Weekly clears to Illustre (3,000), kind factor 1, from `raidBossPer` 0.4, `raidClearPer` 2 and `world.json`: Onyxia's Lair (1 boss) pays 48 at 20 members and 96 at 40, so 63 and 32 weeks; Molten Core (10 bosses) 120 at 20 and 240 at 40, so 25 and 13 weeks.
- Alterac Valley's JcJ guild Renommée an hour: not measured anywhere, to be added to `bg-full` by someone who can afford the lines.
