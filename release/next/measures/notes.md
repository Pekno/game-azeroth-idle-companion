## Summary

- A builder no longer runs heavy balance blocks: it writes `.pipeline/measure.json` and the build stage measures the branch, its base and up to three candidate commits side by side on GitHub's runners, then starts the builder again with the comparison (`tools/pipeline/measure.ts`, twice a run at most).
- One gate run can test several trees (`runSides` in `tools/workflow/fanout.ts`, `Part.ref`, `pipeline-gate.yml` checks out each part's own branch).
- A branch that changed the pictures builds on a runner: the runner job seeds the store's clone with the pictures its work and feature branches name (`tools/assets/cli.ts seed`), with the deploy key, for that step alone.
- A build that stops before its builder posts what failed (`setupFailed`), and a stage job that fails blocks its issue itself, at once (`stage.ts died`); the poll also starts when a stage run ends badly.

## Decisions

- **Builds request, scripts run** (the owner, 2026-11-29, on the batch `combat-rules`, #54: « Builds request, scripts run. The builder stops running balance blocks. It names the blocks it wants measured in a file of the build »). The comparison goes back to the builder, not only into its report, so a value is chosen from numbers; the request may name variants for that.
- **The base may be a commit the builder made.** #13's `raid` block crashes on its base (`patrolKind` on an empty Blackwing Lair pack), so a before/after needs a base that carries the guard alone: the request's `base` names it.
- **The level-band split of the climb is not built** (the owner, 2026-11-29: « Skip this split »). What it would take is recorded under `## Rejected`.
- **Seed shards are not built yet.** Every side of a measure already has a runner per block; the `raid` block was 77 CPU-minutes in the v124 ref, which fits a runner's 90 minutes. To be done when a block does not fit.

## Rejected

- **A longer time limit for the builder** (the autopilot's option 2 on #13): two `raid` runs in a row may still not fit, and a run that times out commits nothing.
- **Leaving the deploy key in the job for the scripts' worktrees:** a persona has a shell in that job. The key is written for the seeding step and deleted at its end.
- **Splitting the climb by level band, for now:** a save holds nearly all of a hero mid-climb, but not the RNG streams, the clock or a dungeon run under way, so a band resumed from a checkpoint only compares with another resumed from the same checkpoint, and `climbSeed` has no start-from-a-save option.

## Measured

- #11's failed build (run 46208517653, 2026-11-29 00:52 UTC): `work/pipe-11` names the store's commit `562f994`, `main` and the batch's branch `7bf8e08`; its worktree fell back to an https fetch with the job's token, « Repository not found ». The same seeding run on the owner's PC: « refs/remotes/origin/work/pipe-11 names other pictures (3825 files, 139 MB): the store's 562f994fb is in the clone. »
- The poll's runs that night: 00:51 UTC, then 08:09 UTC, none between.
