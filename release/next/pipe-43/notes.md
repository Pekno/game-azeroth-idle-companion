## Summary
- `release --land`: a failed fast-forward of the main checkout (uncommitted changes) is said and skipped; the tag wait and the milestone still run.
- The pipeline's release reads the merge from GitHub after `--land` fails, and a rerun that finds the pull request merged goes straight to the clean-up.

Closes #43
