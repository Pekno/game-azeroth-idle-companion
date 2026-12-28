## Summary

- The cut's full balance report no longer loses blocks to the 90-minute job limit: each half of the other blocks runs in five shards on runners of their own, and is rendered as one run, as `raid` already was.
- The job's limit and the cut's are two constants of `fanout.ts`, the job's checked against `pipeline-gate.yml` by a test.
- The cut's pull request says « Cancelled at the time limit » for blocks a time limit stopped, not « Crashed ».
- A previous full run that lacks a block its tag knows is not used as the « before »: the tag is measured again, on the blocks it knows only.
- Tests in `tests/unit/workflow.test.ts`: « does not use a previous full run that lacks a block the previous tag knows » and « gives the previous tag no block it does not know ».

Closes #637
