## Summary
- A fix round (a `/redo` on a build blocked mid-plan, a review's or QA's) no longer ends the build: the stage counts the plan's unticked non-`(local)` steps and restarts the build for them before the review.
- Review's and QA's finish and the landing's start refuse a branch whose plan still has such steps (`unbuiltFault` in `tools/pipeline/lib.ts`).

Closes #266
