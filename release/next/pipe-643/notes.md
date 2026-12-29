## Summary

- The pipeline's builder now gets, on a bug (no plan), the latest spec as the approved fix and the owner's words since it, in a first build and in a fix round; before, it built from the issue's body alone.
- The reviewer's brief of a bug holds the spec too.
- A brief with a plan is unchanged. Tooling only: level none, no line for the player.

Closes #643

## Decisions

Settled on #643:

- The reviewer's brief gets the spec too, in this change.
- QA's test brief is left as it is, not in this change.
