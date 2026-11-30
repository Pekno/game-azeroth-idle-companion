## Summary
- A release already running re-reads the issue's labels (a batch: the tracking issue's and every member's) before `--finish --push`, before `--land` and, inside `--land`, after CI right before the merge (`RELEASE_GUARD`, `tools/pipeline/release-guard.ts`). Without `pipe:release` it closes the pull request it opened, keeps the feature branch, posts no report and logs that the owner stopped it.
- Milestone: `--finish --push` already looks up `state=all` milestones by title and creates one only when none matches, so a cancelled run's open `v0.179.0` is reused (test added).
- After a failed `--land`, `release.ts` re-reads the labels (`stoppedByOwner()`) rather than testing the guard's exit code 3; the guard's exit 3 is refused inside `--land` itself. A failed read is retried 3 times, then ends as a normal block naming the error (guard: exit 1, merge refused).
- `/stop` removes the `pipe:*` label, which is what frees the `PIPELINE_WIP` slot: I did not change that path.

Closes #85
