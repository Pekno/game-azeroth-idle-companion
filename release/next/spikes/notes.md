## Summary

- **Spikes**: a question of fact answered by building before it decides a plan or a stop. A spiker (`.claude/agents/spiker.md`, Sonnet, a shell, 45 minutes) builds the least that answers it on a throwaway branch `spike/<issue>-<k>` and reports `ANSWER: yes | no | numbers | inconclusive` with its evidence: screenshots from a throwaway Playwright spec, numbers from the build's own measure fan-out, or tests.
- **Three ways to ask**, at most two spikes per issue:
  - the planner, whose file is a `## Spike` section alone; it is run again with the report;
  - the Game Designer on autopilot, with `DECISION: spike`; it decides the stop again with the report;
  - the owner, with `/spike <question>`; the report lands and the issue stays where it is.
- **The report on the issue** shows the screenshots inline from the spike's branch, linked by the branch's name. The poll's new `spikes` job (`stage.ts unspike`, no model, `contents: write`) deletes the branch once the issue moves past the report, validated or not. Nothing is merged.
- **While a spike runs**, `pipe:spiking` holds the issue: no stop is decided and no plan is counted stuck. A spike that dies reports itself inconclusive (the runner's last step, or `stuck`), so nothing waits on it.
- **New code:** `tools/pipeline/spikes.ts` (pure) and `tools/pipeline/spike.ts` (the runner's job), plus `stage.ts spiked` and `stage.ts unspike`. `spike` is a new decision verb, and `/spike` a new owner command (also read back when Git Bash mangled its slash).

## Decisions

- **Built after the owner's go** (2026-11-29: « support "spike" or "proof of concept" where an agent would build and report, either by performances, screenshot or other on things that he is unsure of »). His choices: the planner, the autopilot and himself may ask one.
- **The screenshots go on the issue, from the spike's own branch, deleted once settled.** The owner: « What if the spike are made on their dedicated branch, and it share the image in the issue, and then delete the branch the spike is seteled (either validated or not) ».
  - This is the one exception to the client's pictures staying out of this public repository. It is recorded in `docs/design/data-and-rights.md`, with what deleting does not purge: GitHub keeps a deleted branch's commits reachable by hash until its own garbage collection, and its image proxy may cache a picture.
  - The report states its answer in words, so the decision doesn't depend on pictures that will be gone.
- **One question per spike, two per issue, a time box.** An honest `inconclusive` is an accepted answer. A spike decision settles nothing for the next stages: it asks a question, it doesn't answer one.

## Rejected

- **The private pictures' store for the screenshots:** offered first; turned down by the owner, who wants the pictures inline on the issue.
- **Several questions in one spike:** a spike that answers two things answers neither well, and the chair needs one clear answer to go on.
- **Merging a spike's code:** the real build follows the plan. A spike's diff is a hint, never a change.

## Measured

- Unit tests: `tests/unit/pipeline.test.ts` and `workflow.test.ts`, 219 passed. New cases cover the question read from each kind of request, the ask comment round-trip, the report (badge, inline links by branch name, who goes on), when a branch is settled, the chairs' briefs, `stopOf` and `stuckRun` while a spike runs, the `spike` decision verb, and the workflows' steps.
- Not tried on GitHub before landing: a spike job end to end (the worktree off a work branch, the spiker, the push, the report with its screenshots, the poll deleting the branch). The first `/spike` is that trial.
