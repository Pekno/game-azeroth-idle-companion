## Summary

- Spell pushback takes CMaNGOS's numbers: 1000, 800, 600, 400, then 200 ms a hit on a cast, the same off a channel's time left; the pushback resist is a chance to ignore the hit, rolled on a side stream of the fight. The resist talents' tooltips say so.
- The resist talents' values come with the world's re-import, which lands separately.
- `release/next/pipe-579/changelog.md` still states 0.5 s and a quarter: the cut drops or merges that line.
- Closes #604

## Decisions

- The estimate tests' bounds widen to the fight as played, as #579 did (the estimate does not price pushback): druid 0.34, priest 0.40, shaman 0.26, mage vs Riverpaw Taskmaster's lower bound 0.6.
