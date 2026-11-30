## Summary
- A release already running re-reads the issue's labels (a batch: the tracking issue's and every member's) before `--finish --push`, before `--land` and, inside `--land`, after CI right before the merge (`RELEASE_GUARD`, `tools/pipeline/release-guard.ts`). Without `pipe:release` it closes the pull request it opened, keeps the feature branch, posts no report and logs that the owner stopped it.
- Milestone: `--finish --push` already looks up `state=all` milestones by title and creates one only when none matches, so a cancelled run's open `v0.179.0` is reused (test added).

Closes #85
