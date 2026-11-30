## Summary

- Every skill an agent may pick now has one shape: a description that ends on what the skill is not for and names the neighbour that owns that job, one `## Gotchas` section (symptom, cause, remedy), a `## Check` the agent runs itself, and a dated `## Version notes` section for durations and other facts that go stale.
- Two new skills: `skill-authoring` (how a skill or a persona's definition is written, and where a lesson goes) and `windows-shell` (which shell runs what on the owner's PC, and what Git Bash and PowerShell 5.1 mangle).
- The `bake` and `client-asset` skills no longer say the sheets and `client.json` are committed: they go to the pictures' store and the lock is committed.
- The personas share one proof rule: the builder sees a new test fail once, the reviewer reads a test's assertions and not its name, QA says what its proof is and what it could not see. The planner's spike says what each answer would change in the plan.
- `tests/unit/workflow.test.ts` checks the skills' shape.

## Decisions

- The manager's skill is left out of the shape: it is a role the owner starts by hand, not a procedure an agent picks.
- A persona's definition gets no Gotchas section: a trap becomes a rule there, with the issue and the date that taught it.
- Measured durations moved out of the steps of `gate`, `balance-ab`, `bake` and `release` into their « Version notes », so a step is not wrong the day a number moves.
