## Summary
- The `bg` block's Arathi Basin guild rows gain `bg.guild.<kind>.renownH` (the guild's net Renommée an hour, `changeRenown`'s points).
- New Warsong Gulch guild rows (`wsg:60:<class>:3:<kind>`): `bg.wsg.guild.<kind>.win|repH|renownH`. No sim number changes.

Closes #346

## Decisions
- Net Renommée (end less start of the seed, a desertion's loss netted in), over the same hours as `repH` (queue, match and road).
- Full Warsong rows (win, rep/h, renown/h), so the two battlegrounds read side by side.

## Measured
`npm run balance -- --blocks bg`, a guild of 20 at 60 (always online), 4 seeds × 3 matches = 12 matches a kind. The existing `bg.guild.*` and `bg.wsg.*` values are identical to the base's run (checked on the parent commit).

| Kind | Battleground | Won | min/match | rep/h | renown/h | paid in |
|---|---|---|---|---|---|---|
| jce | Arathi Basin | 0 % | 16.3 | 75.3 | 0.0 | 0 % |
| hybrid | Arathi Basin | 33.3 % | 22.6 | 199.2 | 4.2 | 33.3 % |
| jcj | Arathi Basin | 58.3 % | 19.5 | 213.9 | 16.2 | 58.3 % |
| jce | Warsong Gulch | 0 % | 14.1 | 0.0 | 0.0 | 0 % |
| hybrid | Warsong Gulch | 41.7 % | 31.9 | 84.3 | 3.2 | 41.7 % |
| jcj | Warsong Gulch | 83.3 % | 39.4 | 120.6 | 10.2 | 83.3 % |

Yardstick: `guild.renown.perHour` in the newest ref holding it (`balance/refs/0.6.0-be8b2c8-bosses.json`, recruiting and training on) is 1.67 points/h (sd 5.8, n 12).
A match pays only with `bgSeats` titularised members on the team, and a JcE guild earns about half a win's 10 points by the `kind.floor` rule, so its 0 here is a guild that never won in 12 matches, not a fault of the measure.

## Open
Nothing tuned. For the owner, as a `decision` (the builder cannot open issues):
- Arathi Basin pays a JcJ guild 16.2 renown/h against 10.2 at Warsong Gulch, though Warsong wins more often (83 % against 58 %): Warsong's matches are longer (39 against 20 min), so the rate an hour is lower. Is that gap wanted?
- Both rates sit far above the guild dungeons' 1.67 points/h (sd 5.8), and a JcJ guild's 10 to 16 points an hour is several times it. With 12 matches a kind the rates are noisy; the gap is large against that noise for JcJ, not for hybrid.
