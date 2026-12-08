## Summary

- The planner gets 80 turns instead of 40 (`personaOf`, `tools/pipeline/lib.ts`).
- Its definition tells it that the run stops at a fixed number of turns, and to write the plan as soon as it knows the steps.

## Decisions

- The owner approved raising the limit to 80 (2026-12-08: « yes I want this ticket merged, so apply the fix needed »). The reviewer's limit was raised the same way, 15 to 30, after #83.

## Measured

- #225's plan stage stopped twice on `Reached maximum number of turns (40)`, with no file written: 41 turns in 2 min 19 s, $2.18 at list price for the second run.
