## Summary
- Test-only fix of the flaky `hidden-units.spec.ts` › « a Voleur in Stealth is on the road, hidden ».
- Cause: the outing's track is random per seed. A short outing could end, with the hero going back to town, before the test's phases came, so the test waited on a state that never arrived.
- The spec now stretches the outing (`stretchOuting`) and makes its steps fights, the same workaround the file's other tests use.

## Decisions
- No player-visible change: level `none`, empty `changelog.md`.
