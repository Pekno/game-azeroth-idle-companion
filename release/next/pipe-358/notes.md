## Summary
- The `bg` balance block gains dungeon rows: the same guild of 20 at 60 (`BG_GUILDS`, the three kinds, always online, no recruiting) queues as a random group through the finder for `BG_DJ_MIN` (180) game minutes a seed, and its net Renommée an hour, queue and road included, is reported per kind as `bg.dungeon.guild.<kind>.renownH` (with `.runsH`, `.guildIn`, `.gaveUp`), beside the Arathi and Warsong rows.
- Report only: no sim number, config value or existing metric id or value moves.

Closes #358

## Decisions
- Option A: rows of the `bg` block, ids `bg.dungeon.guild.<kind>.*` (`guildRun.*` already means something else in the `guild-run` block). Measure unit `bgdj:60:<kind>`.
- The dungeon is the finder's pick (`random: true`, no list), as the game's own guild runs do; the header line names the dungeons and their counts.
- The span is a fixed number of game minutes a seed (180), not a number of runs, so it is comparable with the battlegrounds' hours; the header prints the Arathi rows' mean hours a seed (1.1 h) beside it.

## Measured
`npm run balance -- --blocks bg` (4 seeds a unit, 93 s of compute for the whole block, `local/bg-dungeon.json`). Rule set in advance: a gap beyond twice the standard error of the difference (SE = sd / √n) is a difference; within it, none.

| Kind | Dungeons renown/h (± SE, n=4) | Runs/h | Guild members a run | Arathi `bg.guild.<kind>.renownH` | Warsong `bg.wsg.guild.<kind>.renownH` | Span a seed |
|---|---|---|---|---|---|---|
| jce | 2.50 ± 1.60 | 1.33 | 4 | 0.00 ± 0.00 | 0.00 ± 0.00 | dungeons 3 h, Arathi 1.1 h |
| hybrid | 3.33 ± 1.36 | 1.17 | 4 | 4.73 ± 2.13 | 2.62 ± 0.89 | same |
| jcj | 1.42 ± 0.72 | 1.00 | 4 | 9.02 ± 3.76 | 11.28 ± 1.61 | same |

- The finder picked Scholomance (13), Dire Maul – West (8), Dire Maul – North (6), Dire Maul – East (6), Blackrock Depths (6), Blackrock Spire – Lower (3).
- Every group held 4 guild members besides the hero, so each run is a guild group that pays. No cap was hit, every kind finished runs, and all 20 members were still in at the end. The jcj kind gave up 12.5 % of its runs (a −3 loss each).
- Both activities start at 0 and are floored there, so the jce rows' 0 at the battlegrounds is a floored loss, not an absence of play.
- Reading: hybrid and jce are within the noise of both battlegrounds. The jcj guild earns about 1.4 points an hour in dungeons against 9.0 at Arathi (gap 7.6, SE of the difference 3.8, so 2 × SE is 7.7: on the edge) and 11.3 at Warsong (gap 9.9, SE of the difference 1.8: beyond the noise).
- Only 4 seeds, so the SEs are wide; a longer run (`--bg` more seeds) would settle the Arathi edge case.

## Open
- The jcj guild earns well below its battleground Renommée in dungeons (1.4 against 9 to 11 points an hour at 60), beyond the noise at Warsong. This is for the owner's call on #354, the open decision on the battlegrounds' Renommée; nothing is tuned here.
