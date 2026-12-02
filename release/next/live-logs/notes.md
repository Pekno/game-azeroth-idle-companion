## Summary

- The pipeline's stages show their tools' output in the Actions log as it comes, instead of one silent line until the end: `runLive` in `tools/pipeline/pc.ts` runs each long program through the new `tools/pipeline/tee.ts`. Wired into the cut (`release` stages), the landing (`land` halves, `balance:main`), QA's gates, the build's check and every persona's run (a line a minute: its turns and its last action).

## Decisions

- **A wrapper process rather than async stages:** the stage scripts are synchronous from top to bottom; a wrapper started with `stdio: inherit` keeps them so and still hands stdout and stderr back apart, which the cut parses.
- The owner, 2026-12-02: « we see the step running for 16 min, yet nothing is showing where we are ».
