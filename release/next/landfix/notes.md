## Summary

- A landing now catches up when its branch conflicts with `main` whatever the paths, not only when `main` gained game code: the conflict reaches the merge agent instead of failing at `gh pr merge` (#174).
- A rerun with an open pull request gates and pushes the branch its rebase rewrote, instead of merging the stale one on origin.
