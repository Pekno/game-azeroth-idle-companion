## Summary

- A stage whose agent run ends at the subscription's credit limit (« You've hit your 5-hour limit · resets 8:10pm (UTC) ») is recognised (`creditStopOf`, from the run's result text, for the hosted and the runner stages alike) and recorded as `pipe:blocked` + the new `pipe:credits`, with the reset and the retry time in the comment and a hidden marker `<!-- pipe:credit-stop … -->` that also keeps the stage's rounds and feedback.
- The poll restarts each such stage once its retry time has passed (`restartCredits`): the owner's `/go` effect on a blocked stage, earliest stopped first, within `PIPELINE_WIP`, with a comment saying why. A stage that hits the limit again stops again.
- A credit stop advances no review or QA round, the restart keeps the rounds it had, and the batch autopilot has no stop for it.
- The board, the status comment, the batch table and `/manager` say « waiting for credits (resets HH:MM UTC) » apart from the blocked stops that need the owner. Never sooner than ten minutes after a stop; four stops in twelve hours leave a plain block.
- New: `tools/pipeline/credit.ts`, `tests/unit/pipeline-credit.test.ts`; pages `docs/commands/pipeline.md` (« The credit limit »), the `/manager` skill.

Closes #155

## Decisions

- **Label and marker.** `pipe:credits` is the state (any move of the issue takes it off with the other `pipe:*` labels, so a stale marker never restarts a stage the owner already moved); the marker carries the times, the rounds and the feedback, which a label cannot. The label is made on the fly by `apply` when it does not exist yet, so no `npm run pipeline -- labels` is needed first.
- **The restart keeps the rounds.** A plain `/go` on a blocked stage starts at round 0 with no feedback; a credit restart dispatches with the rounds and feedback recorded at the stop, so a fix round of a build is not lost and the budget is not reset.
- **Time rules.** A reset time with no date is today, or tomorrow once it has passed, except that a time that passed by under 30 minutes is taken as now. The restart is two minutes after the reset, never less than ten minutes after the stop. Unreadable (another zone, no time, further than a week): one hour, doubling, six at most, said in the comment.
- **Detection.** The run's result text decides when it opens with the message; the report's « Stopped by the pipeline » line decides for a stage that ended blocked (the runner scripts write the agent's error there). A report that only quotes the message is not a stop.
- **Waiting is not a stop for the autopilot.** `stopOf` returns null at `pipe:credits`. A decision run that itself hits the limit is read as a decision that wrote nothing: that stop is the owner's.

## Rejected

- A separate state instead of `pipe:blocked`: every consumer of `pipe:blocked` (`/go`, `/stop`, the slot count, the batch tables) would have needed a second branch. The label beside it changes only the places that should say something different.
- Counting a credit stop as one of the stage's rounds, or as a block that the autopilot decides: it is neither a finding nor a decision.
- Restarting from a scheduled workflow of its own at the reset time: the poll already runs every five minutes and holds the board's reading.
