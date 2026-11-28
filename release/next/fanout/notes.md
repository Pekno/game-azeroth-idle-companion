## Summary

- **A gate's long parts run on GitHub runners of their own, in parallel** (#46): the unit tests in four shards, the full e2e in three, the climb, the routes and the light balance blocks apart. The job that runs the gate pushes the tree under test to a throwaway branch `gate/<id>`, dispatches the new `pipeline-gate.yml` with the parts as its matrix, waits, and reads each part's artifact (its log, its result, a balance snapshot, the e2e's screenshots). `tools/workflow/fanout.ts`, `tools/workflow/gate-part.ts`.
- It is used by `integrate` (QA's gates), the batch gate, `release --finish` and `balance:main` whenever they run in a GitHub job; `GATE_FANOUT=1` sends a PC session's gates there too, `GATE_FANOUT=0` keeps a job's gates in the job. A PC's gates stay local by default.
- **`release --land` reads the pull request's checks themselves** after the wait and refuses unless every one passed or was skipped and one ran (#44): a red, cancelled or pending check is named with its link. `checksVerdict` in `tools/workflow/lib.ts`.
- The cache of `local/workflow/` keeps the base climb of the two newest versions only (`balance:main --prune`, a step before each save).
- The PC runner's queue is gone from the pipeline's code: no « waiting for the PC » line, no `pc` runs, no place in a PC queue; a run is on GitHub's runner or « queued for a runner ».

Closes #44
Closes #46

## Decisions

- The gate's job stays the one orchestrator and idles while the parts run, rather than the stage being cut into a prepare job, a matrix and a finish job: the rebase, the merge agent, the comparison, QA and the report keep their one script, and the same code serves `integrate`, the batch gate and the release. Idle minutes are free on a public repository.
- The gate workflow gets the part as data (`GATE_PART`, validated by `parsePart`), never as a line of shell, and has read-only rights: it runs the code under test, with no login of the subscription and no token of the owner's.
- The climb is not cut across runners: its three kinds of seeds would need a merge at the unit level. It is the longest part, so a gate with the climb lasts about as long as the climb alone.
- `ci.yml`'s `test` job keeps the 30-minute limit it got with the pictures' store; the limit no longer decides a merge, the check's own conclusion does.

## Measured

A live run from the PC on 2026-11-29 (`GATE_FANOUT`'s code path, the gate workflow at a test branch), six parts on six runners, three unit shards at the time:

| Part | Its own run | Done after |
|---|---|---|
| unit 1/3 | 157 s | 179 s |
| unit 2/3 | 147 s | 179 s |
| unit 3/3 | 233 s | 260 s |
| e2e, two specs | 36 s | 81 s |
| balance: zone, dungeons | 34 s | 65 s |
| balance: combat, zones | 24 s | 49 s |

283 s of wall from the push to the artifacts read, all green, 17 screenshots and one merged snapshot of four blocks back in place. The same unit tests took about 9 minutes in one job (#30's QA: 36 minutes of gates in all); the third shard's 233 s is why there are four now.

The branch's own integration then went through it (`GATE_FANOUT=1 npm run integrate`): every unit test in four shards of 97 to 136 s, the gate done 176 s after it started, against about 9 minutes in one job.
