## Summary
- A plan step whose title starts with `(local)` is skipped by the build; the release leaves its issue open at `pipe:local` (no slot, not a batch stop) with the hand steps listed, and the owner's `/done [words]` closes it.
- Closes #116

## Decisions
- The marker is the literal `(local)` title prefix, read by scripts (`LOCAL_STEP`), not a model.
- The build script skips local steps; no builder is handed one.
- The release reads each issue's latest plan comment; `withClosesAll` rewrites a stray `Closes #n` to `Refs #n` for a local issue.
- Two labels, not one: `needs: local` blocks a stage before it runs, `pipe:local` is a state after the release, set by different hands.
- (Game Designer, autopilot, #116) The plan was approved on the owner's behalf; a plan whose only blocker is a `(local)` step is `go`.
