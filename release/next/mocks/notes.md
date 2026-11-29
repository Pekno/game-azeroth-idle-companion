## Summary

- **Mocks:** a spec that changes a window has that window drawn by the game itself, before its plan, beside the spec's ASCII mock.
- **What a mock is:** a spike with one fixed question, asked by the pipeline (`refine`), at most one per issue, outside the two-spike budget. In about 15 minutes, with no measure, the spiker screenshots the window as it is, makes the least throwaway change that gives it the spec's look, and screenshots it again, at 1152 and 1512 wide.
- **When:** a feature's spec passes, draws a window (`## Windows`) and touches the interface (`area: ui`, or `src/ui/` or `src/styles/` named): `mockWanted` in `tools/pipeline/spikes.ts`. The issue takes `pipe:plan` at once, and the planner starts once the mock reports, so it and the advisors read the pictures. A queued spec isn't mocked, and a mock that can't start or dies lets the plan start as before.
- **The report:** a « 🖼️ Mock » comment under the spec, its pictures first as a before / after table, one row per width (`mockTable`), shown from the spike's branch and deleted with it once settled.
- **A mock never starts from a work branch** an earlier build left (#53 had one): it starts from the feature or `main`.

## Decisions

- **Automatic, and the plan waits for it** (the owner, 2026-11-29: « Usualy we have a UI done in ASCII, would it be hard to have instead real UI drawn from the game files similar to a spyke but maybe lighter ? », then « Perfect add it »).
  - « Only on request » was offered; I took automatic, as the proposal described.
  - The plan waits 10 to 20 minutes so the planner and the advisors read the pictures, not only the owner.
- **The ASCII stays in the spec** as the contract. The mock is a hack that shows it, and its report says how close the hack is to the real change.

## Rejected

- **Running the mock alongside the plan:** the planner would start before the pictures exist and never read them.
- **A mock on a bug:** a bug's refine is its plan, and its fix is built, not mocked.

## Measured

- Unit tests: `tests/unit/pipeline.test.ts` and `workflow.test.ts`, 223 passed. New cases cover `mockWanted` (a feature spec with a window and UI paths, never a bug), the mock's ask round-trip and its budget, the before / after table, the report's layout, and the spiker's mock brief.
- Not tried on GitHub before landing: a mock end to end (the e2e harness drawing the window before and after on a runner). The next feature spec that changes a window is that trial.
