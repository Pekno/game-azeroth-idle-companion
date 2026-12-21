## Summary

- `trainWaits` now holds when the purse pays the whole `learnable` list (summed) or a rank of a line on the bar (`playedBar`); otherwise the ranks wait for the next night in a town with the trainer.
- `autoTrain` buys the bar's lines' ranks first when the purse is short of the whole list; unchanged order when it covers it.
- The climb report gains `climb.bracket.A-B.trainTripsH` (trainer trips an hour).
- Closes #522

## Decisions

- The owner, 2026-12-21 (#522): he leaves for his trainer when his gold covers every rank waiting, or a rank of a spell on his bar; no new setting.
- `learnable` lists one rank a line (a rank opens the next of its line only once learned), so « every rank waiting » is that list, what is learnable right now.
- The bar is `playedBar` (the bar the fight plays, with the class's start spells), matched by the line's id.
- Known and measured, not tuned: a hero whose ranks are each a bar spell can still make a trip a rank; the new `trainTripsH` metric shows it.

## Measured

- The climb before and after (8 seeds, `climb`): 1,141 metrics compared, none moved beyond the noise. The solo climb's hours say little here: the report stops a seed at 300 h, which nearly all reach either way (282 h and 299 h on average, one seed at 161 h before).
- Trips to the class trainer an hour: 0 at levels 1-10, 0.12 at 11-20, 0.13 at 21-30, 0.08 at 31-40, 0.05 above.
