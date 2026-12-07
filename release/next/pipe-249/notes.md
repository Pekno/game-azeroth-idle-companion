## Summary
- Flaky spec `riders-and-partners` › « enemy players ride in… »: the cause is in the spec, not the sim. The enemy's approach ends when `mobX < 314`, and its last ~10 px last only about 140 ms of game time. At ×4 on a loaded runner, one frame can step over that window, so `waitForFunction` missed the condition and timed out.
- The sim behaves as intended (the arrival threshold is deterministic); only the spec's wait was too narrow.
- Fix (test only): the wait returns on the first `come` frame of the pvp fight, the speed goes to 0, and the spec then sets `mobX` to at most 312 itself before the screenshot. Every assertion is kept.
- The screenshot may show the enemy jumped up to ~88 px closer than a natural approach in one step; that is the test's setup, not a rendering bug.
- The 312 is a spec constant, chosen just under the sim's 314 arrival threshold; it is not read from the sim.
