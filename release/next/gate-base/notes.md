## Summary

- The batch gate measures `main` itself when it has no base run. In a GitHub job, the blocks no `main-v<X.Y.Z>-*.json` of the version holds are run on `origin/main` in the same gate run, beside the batch's own blocks, and kept in `local/workflow/` (the climb and the routes each in the file `balance:main` makes, the others in one).
- The light blocks get a base too, not only the climb and the routes: they were compared with the v124 ref, more than fifty versions old.

## Decisions

- The gate makes its base instead of waiting for someone to run `npm run balance:main`. The first batch gate (#54, 2026-11-29) found no run of main in the runners' cache: every job saves what it restored, so a job that started before a release's base climb shadows it. Its QA could tie no move to a member, and the autopilot handed the stop back, asking for the base (the owner: « Do A »).
- Both trees run in one gate run (`runSides`): the base costs runners, not time. A base that fails is only missing; the batch's own run still decides the gate.

## Open

- `integrate` on a runner (a single issue's QA) still only warns when the climb's base is missing. Not changed here.
