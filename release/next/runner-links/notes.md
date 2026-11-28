## Summary

- A worktree's links to `local/` and `node_modules/` are symlinks on a hosted runner, which the repository's ignore rules (directories only) did not match: the first hosted build (#30) did its step and was then stopped as « changes uncommitted ». The links' names now go in the repository's exclude file when a link is made off Windows, and `.gitignore` ignores both names as links too.
- The release worktree's links go through the same helper.

