## Summary

- One issue lands at a time: a green QA, or a rerun of a blocked landing (the owner's `/go` or the autopilot's), starts the land stage only when no issue is landing and no older one waits; otherwise the issue waits at a new state, `pipe:land-queued`, which keeps its slot (`toLand`, `tools/pipeline/lib.ts`).
- When a landing ends (merged, `pipe:local`, blocked, stopped, died, stuck), `apply` starts the oldest queued issue (`nextLanding`), reading the board with the labels it just wrote (`labelsAfter`); the poll does the same as a safety net.
- `/go` on a queued issue is answered and moves nothing, `/stop` takes it out; the board, the status comment, its wait step and the progress bar name the state. The label is made on the fly the first time it is used, as `pipe:credits` is.
- The land lock stays for a session's `npm run land` and the cut.

Closes #458

## Decisions

- The owner, 2026-12-15, after nine of #410-#424's landings ran at once and five timed out at the merge step's 75 minutes waiting for the land lock: « Can't we instead add a queue for landing instead of just "waiting" ? », then « yes, file it and build it now ».
- The queue's order is the issue's number (as the slots' queue, `promote`), not the time QA passed: the board carries no label times, and reading each issue's timeline on every move would cost a call per queued issue.

## Rejected

- GitHub's `concurrency:` group on the land job: it keeps one pending run and cancels the others (the router's runs were cancelled so on 2026-12-15), so it cannot hold a queue.
- A longer `mergeMin`: nine jobs would still wait in no order, each catching up and running CI again after every merge.
