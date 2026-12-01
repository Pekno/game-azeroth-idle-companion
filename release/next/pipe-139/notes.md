## Summary
- Every fear on a monster (Psychic Scream included) is #10's flee for the aura's length: its window, its reinforcement roll, its return; a fear on the party or an enemy player stays a hold. The `fear` condition (step 1) exists. Refs #139 (the Fear import and the warlock's slots are the owner's `(local)` step 4).

## Decisions
- A fear's run does not set `fled`; a life-threshold flee that starts during a fear's run only lengthens it, never shortens it.
- One Fear up per caster (a new one frees the old target).
- Choices: "no tank" means no living hero or mate with role `tank` on the caster's side (a pet does not count); `focusFoe` leaves a feared monster alone; the slot change sits in the `(local)` step because validation rejects a rotation line the world lacks. The tank gate is a rotation heuristic (the owner's choice for the AI, #10, 2026-11-30), with no CONFIG field.
- Balance is a measure, not a gate: the batch gate's `climb`, `dungeons`, `builds`, `pvp` numbers go under `## Measured` when they exist.

## Open
- Step 4 (Fear's import, the warlock's slots, their tests) is the owner's, in `world-import`'s one re-import (#134): `Refs #139`, not `Closes`.
