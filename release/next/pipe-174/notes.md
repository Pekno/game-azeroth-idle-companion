## Summary
- A plain plan step whose builder made no commit and reported `ALREADY DONE: <what holds it>` is verified (the step's named files are on the branch, a clean tree, `npm run check`) and ticked with no commit, instead of stopping the build; the report says so under `## Pipeline`.
- A fix round that changed nothing, a report without the line, and any failed verification still stop as before. The builder's brief and definition carry the line's rule.

Closes #174

## Decisions
- Verification strictness (a): the named files on `HEAD` or changed on the branch, a clean tree, `npm run check`; the step's own test is not run (the gates and QA catch a half-done step). (Game Designer, autopilot, #174)
- The builder says it with a fixed line, `ALREADY DONE: <the commits or files that hold it>`. (Game Designer, autopilot, #174)

## Rejected
- Detecting « already done » without the builder's word (diffing the step against the branch): outside the spec, and it cannot tell a finished step from a half-done one.
