## Summary

- The autopilot's loop guard counts, for a same stop, only the decisions taken since the owner last wrote on the issue: an answer he gives after `/auto` reaches the Game Designer, whose brief already carries his words.
- Closes #71

## Decisions

- **The issue's total stays the ceiling** (`MAX_PER_ISSUE`), whatever the owner writes: only the same-stop count starts over with his words.
- Built at once because the owner wants the issues to run without him (2026-11-29: « I need to have all issues managed autonomously in the future »).

## Measured

- #15, 2026-11-29 08:22 UTC: « /auto okey do (a) » on a review stop decided twice was answered by the guard, « a third time would be a loop », and no model read it. The same comments now give no reason to hand the stop back (the unit test of the guard).
