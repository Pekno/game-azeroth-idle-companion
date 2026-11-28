## Summary

- Every pipeline stage now runs on GitHub's hosted runners (`ubuntu-latest`): `pipeline-local.yml` becomes `pipeline-runner.yml` (the build, QA and its gates, the batch gate, the release, a bug's refine), `pipeline-poll.yml` runs on a hosted runner too, and the PC's runner window and watcher (`npm run pipeline -- pc`, `watch`) are gone. This is the first cut of #46: the hosted job rebuilds what the PC had and runs the same scripts.
- A job starts from a fresh clone, so each stage restores from `origin` what the one before pushed (`restoreBranch`, `openWork`, `worktree:new --resume`); the build now pushes `work/pipe-<n>` after every run (before ticking the step), QA pushes the feature and the work, the batch gate pushes its catch-up with main.
- `local/workflow/` (the base climb files, the durations) is kept between jobs by an Actions cache; the pictures come from the private store into the home checkout, and every worktree copies them from it with no network.
- The release's pull request push and merge run as the owner's `PIPELINE_TOKEN` secret (CI and the tag start from them), taken out of the environment before anything else runs; the release stops with a message when it is missing.
- A refine or plan labelled `needs: local` stops, blocked, with a note that it is session work (its raw exports are only on the owner's PC).
- Docs: `docs/commands/pipeline.md` (« The runner job »), `agents.md`, `assets.md`, `CLAUDE.md`, the `manager` and `gate` skills, the three agents' PowerShell lines, and the decision.

## Decisions

- No runner on the PC any more. The owner: « There won't be any runner on PC now, everything will be on github ». It replaces the 20 Nov rule that put the build, the gates, QA and the release on a self-hosted runner (decisions/tooling-and-workflow.md).
- `needs: local` stops the stage with a note rather than being dropped: dropping the handling would send the planner to guess at a dump it cannot read, and the label still says why the issue needs a session.
- Git pushes go through a credential helper that reads `GH_TOKEN` from the process environment (`GIT_CONFIG_*` in the job), with `persist-credentials: false`: no token in `.git/config`, and a persona (whose environment has no `GH_TOKEN`) cannot push. The checkout is not given the release token; the release script passes it to the two calls that need it.
- The release is `--finish` (gate and commit, job's token) then `--finish --push` (push and pull request, `PIPELINE_TOKEN`), so the owner's token never meets the code the tests run.
- A work branch's opening commit records its feature (`Feature: feat/<topic>`): a stage that starts with no `.worktree.json` reads the base from it (#83's plan-rewritten case still holds).
- The PC's queue lines (`queueLine`, « waiting for the PC (3rd in line) ») are no longer shown; the pure functions and their tests stay for a later cleanup.

## Rejected

- Persisting the checkout's credentials (the default of `actions/checkout`): the builder's shell could read the job's token from `.git/config`.
- Copying the pictures into worktrees through a bare store clone fed from the action's checkout: more moving parts than copying from the home checkout, which already holds them.
- Fanning the gates out over matrix jobs: a later issue.

## Open

- #46 stays open: the fan-out of the unit tests, the e2e specs and the climb over matrix jobs, the climb's « before » as a job on `main`, and the removal of the unused PC queue functions in `lib.ts` remain.
- Not run on a real hosted job from here: the points to watch on the first runs are listed in the hand-off of this branch (the credential helper through `GIT_CONFIG_*`, `claude` on a runner, `npm install -g`, the cache's restore keys, `gh pr create` with the job's token).
