## Summary
- `bg-full` plays Alterac Valley with the `bg` block's guild of 20 (units `av:<class>:1:<side>:<jcj|hybrid>`, 8 seeds of one match a side, default `bossSeats`), with `bg.av.guild.<kind>.<side>.{win,lengthMin,renownH,renownPaid,guildIn,repH,marksH}` and `bg.av.guild.<kind>.renownH`.
- A match records `guildIn`, the guild members seated on the hero's team.
- Nothing in `src/` changes: no rate moves.

Closes #393

## Decisions
- JcJ and hybrid both: an AV match costs seconds to a minute of CPU (rows timed below, 16-61 s each), so hybrid costs little.
- No rate change: the owner's rule is one `bgWinPer` for every battleground, « measure AV after » (#363).

## Measured
Default class at 60, guild of 20 always online (the Maîtrise of its kind), 8 seeds, one match each; renown/h is mean ± standard error over the seeds, queue and road included. Run once with a throwaway script, row by row.

| Kind | Side | Won | Median length (longest) | Renown/h | Paid in | Guild seated | Wall time |
|---|---|---|---|---|---|---|---|
| JcJ | Alliance | 7/8 | 67 min (105) | 3.40 ± 0.61 | 88 % | 20 | 38 s |
| JcJ | Horde | 8/8 | 27 min (41) | 8.41 ± 0.64 | 100 % | 20 | 16 s |
| JcJ | both (16) | | | **5.91 ± 0.78** | | | |
| Hybrid | Alliance | 5/8 | 119 min (211) | 0.67 ± 0.23 | 63 % | 20 | 61 s |
| Hybrid | Horde | 8/8 | 34 min (87) | 3.03 ± 0.77 | 100 % | 20 | 28 s |
| Hybrid | both (16) | | | **1.85 ± 0.49** | | | |

Beside #384's figures for a JcJ guild: Arathi Basin 5.6, Warsong Gulch 2.7 an hour, and 3.7 for a JcE guild's dungeons. Alterac Valley's JcJ mean (5.91) sits inside that range (the 1.4-11 bound), level with Arathi Basin.

- All 20 guild members are seated on the hero's team of 40 (strangers fill the other 20). A win pays `bgWinPer` × (seated + 1) × the lean factor, uncapped, so the rate reads against `guildIn` and the length.
- The two sides differ by more than twice the standard error: the Horde hero wins faster (27 against 67 min) and wins every match, the Alliance hero's matches run long and are sometimes lost (a loss pays nothing), hence 3.4 against 8.4. The mean hides this split; the hybrid guild (lower Maîtrise JcJ) is lower still and loses 3 of 8 on the Alliance side.
- The rows rest on 8 matches each, so the hybrid Alliance figure especially is thin.

## Open
- The `raid` block's weeks to Illustre (40 guild members at the per-member pay, #384: « Keep, read at the cut ») are to be read in the cut's pull request.
- No `decision` issue is opened: the JcJ mean is inside the range. The Alliance/Horde gap (3.4 against 8.4) is the owner's to judge if it matters; this is not a rate question.
