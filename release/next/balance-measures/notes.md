## Summary

- The road moments' active margin (`climb.moments.margin`) is the XP an hour of one arm over the other's (`momentsMargin`, `tools/balance/lib.ts`): an arm at 60 is counted over its own hours, one stopped short of it over the cap's. The block adds, per arm, the moments raised an hour and the share answered with the non-default pick (`climb.moments.<plain|well>.raisedH|picked`).
- A match still going at the balance block's 6 h cap is reported as cut at the cap (`bgAgg`'s `cut`, `bg.av.*.cut`), not as no match, and is left out of every win, loss and length average. `avSeed` takes `capH`.
- `balance-bg.test.ts` plays seed 1 again: it hits the cap on this code and is asserted as cut; a second test covers the cut and the finished match through a low `capH`.
- Closes #530
- Closes #537

## Decisions

- The game's rules do not change: a match ends only when a general dies (the owner, #537).
- The seed at -0.50 of #482's notes is read from the code as an arm stopped as stuck (`--stuckH`, 48 h by default) at half the hours of the other arm that ran to the 300 h cap: the margin was the hours' ratio, so one early stop gave exactly -0.50 and two capped arms gave 0. A stuck arm is now counted over the cap's hours. Not re-measured.
- Measuring `climb-moments` on `main` and writing the margin beside the +5 to +10 % target is left to the session's run (#530's last item).
