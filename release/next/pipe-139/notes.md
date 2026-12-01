## Summary
- Every fear on a monster (Psychic Scream included) is #10's flee for the aura's length: its window, its reinforcement roll, its return; a fear on the party or an enemy player stays a hold. The `fear` condition (step 1) exists. Refs #139 (the Fear import and the warlock's slots are the owner's `(local)` step 4).

## Decisions
- A fear's run does not set `fled`; a life-threshold flee that starts during a fear's run only lengthens it, never shortens it.
- One Fear up per caster (a new one frees the old target).
