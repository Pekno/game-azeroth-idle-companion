## Summary
- The pipeline's reviewer gets 80 turns in place of 30 (`personaOf` in `tools/pipeline/lib.ts`): the review of #481 (145 files, a diff of 493,569 characters cut at 300,000) stopped twice on `error_max_turns` before writing its report, as #83's did on 15 turns. The planner already has 80.
- `tests/unit/pipeline.test.ts` pins the number; `docs/commands/pipeline.md` says it.
