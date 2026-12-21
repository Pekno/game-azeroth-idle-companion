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
