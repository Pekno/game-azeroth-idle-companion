## Summary

- `integrate` scopes a change from `scopeBase` (`tools/workflow/lib.ts`): the branch's merge-base with its feature, or with `origin/main` when the branch was caught up with a newer main than the feature holds. Before, a pipeline build rerun after main moved left `feat/issue-<n>` on its old base. `feature...branch` then counted main's new commits as the branch's own: #570, a UI change, ran every light balance block and the climb, 4,668 s against QA's 75-minute limit.
- A feature ahead of main, and sides that diverged, keep the feature's merge-base, as before.
- Test: `tests/unit/workflow.test.ts` « integrate's scope », on a temporary repository with #570's shape and with a feature ahead of main.
- Closes #613

## Decisions

- Fixed in the scope rather than by fast-forwarding the feature in the build stage, which was the other option the issue gave. The scope is the one place every caller of `integrate` reads, the pipeline's QA and a session's run alike, and moving a feature branch from the build would be one more push that can race another issue's (the session, for the owner, 2026-12-25).
