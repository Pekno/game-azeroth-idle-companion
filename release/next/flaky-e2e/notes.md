## Summary

- Alchemy (#504): the buff frame wrote « 60 m » for a timer between 59 min 1 s and 1 h (`timeText` rounded the seconds up to 60 minutes); it now writes « 1 h » as the sweep's `cdLabel` does. A game bug a player saw, not only a test's.
- Riders and partners (#456), hidden units (#523), battleground (#444): the specs waited at ×4/×8 for a phase that lasts a few seconds of game (the enemy players' approach, a fight, a walk, the 12 s battleground proposal). The loop plays a frame's real time in 5 s steps with nothing looked at between, so a late frame on a loaded runner plays the phase whole. New helpers `playUntil` and `bgProposal` (`tests/e2e/playthrough/fixture.ts`) freeze the game and advance it 50 ms at a time until the phase holds.
- Story windows (#524): the forced clicks of the flight step are made inside the retry that checks their effect. The cause (a click across a rebuild of the marks' layer) is likely, not proved.
- Story dungeon (#436): step 13's proposal is already frozen on `main`; step 14's timeout under heavy load is a CPU-bound run, not touched.
- Closes #504
- Refs #436, #444, #456, #523, #524

## Decisions

- A cause is named for each change; no timeout was raised and no assertion weakened. Where the cause is only likely (#444, #456, #523, #524: not reproduced locally), the issue stays open (`Refs`).
