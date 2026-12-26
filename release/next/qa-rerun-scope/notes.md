## Summary

- `scopeBase` (`tools/workflow/lib.ts`): when the feature already holds the whole work branch, the scope starts where the branch left `origin/main`, not at the branch's own head. A QA rerun (after a QA that ran out of turns, a `/go` or a `/redo`) now plans and runs the same e2e specs and balance blocks as the first run, instead of « 0 changed paths ».
- A case added to the scope test in `tests/unit/workflow.test.ts`; the rule in `docs/commands/workflow.md`.

Closes #622

## Decisions

- Fixed in `scopeBase`, which `integrate` uses for every branch, rather than in QA's call: a session that integrates twice with nothing new gets the same scope too. On a feature that integrated several worktrees, that rerun scopes all of them, which runs more, never less.
