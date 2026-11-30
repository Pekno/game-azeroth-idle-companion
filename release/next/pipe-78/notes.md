## Summary
- Every pipeline comment, new or edited, goes through `tools/pipeline/comment.ts`, which ends it with one `<!-- pipe:run -->` line linking the job (else the run) that wrote it, labelled by stage.
- An edited comment's old link is replaced; off a runner nothing is added; the parsers read past the line.
- A guard test fails on any other file that writes a comment.

Closes #78

## Decisions
- Job link where known, run link otherwise; every comment carries it, the short notes too; old comments are left as they are.
- (Game Designer, autopilot, #78) The job id is looked up through the Actions API at runtime, not passed by workflow steps: no workflow file changes, because the pipeline's token can't push them and widening it is the owner's call.

## Open
- Job links need `actions: read` on the token that posts; if QA saw run links only, grant it or pass `PIPELINE_JOB_ID` from the workflows (needs `workflows` permission for the push). The owner's call.
