## Summary

- Road moments: a rare, a resource node, an elite pack on the path or a camp of enemy players can stop the walk on a timed « Sur la route » frame; the cautious default is taken when nobody answers.
- The zone map marks the moments ahead with a ★; the summary back home counts the choices; the climb gets a `climb:moments` arm.

Closes #482

## Decisions

- The default is the cautious pick (skip, or go around); the other pick plays the node as before. No multiplier anywhere.
- The time shown includes the fight's estimate (`foeSeconds`): the spec's table wrote « Combattre : 0 s », which a fight is not and the bot's ratio needs.
- Budget: none in the first minute, then one per 6 min, at most 3, 90 s apart.

- Gate timing (fix round 1): The first integrate stopped on its timeout: the `climb` block took 4,737 s on the branch against 2,205 s on main, the fourth arm (`climb:moments`) being in it. The arm is now its own block `climb-moments` (`needs`: `climb:plain` and `climb:moments`), so the gate's `climb` has the arms it had before; the margin is measured when asked for by name (`--blocks climb-moments`).

## Measured

Step 8, climb, outing-length and zone blocks, this branch (`a9bf3b3`) against its base (`696fd93`), same seeds:

- Plain climb (defaults) stays within ±10 %: the only move beyond the noise is `climb.bracket.51-60.zones` 487 → 523 min/level (+7.5 %); `climb.mount.gain` is a 0 → 0 rounding artefact.
- `climb.moments.margin` (the pilot that answers moments well, against the plain climb, minus 1): mean -0.063, sd 0.178, n 8 (min -0.50). Answering well does not beat the plain climb at this mean: the margin is within the seeds' noise.
- Outings no longer: `length.invite.20.sinks` 0.19 → 0.26 (+36 %), `invite.15` +7.8 %, `invite.10` -5.2 %: the sinks share moved, the lengths did not.
- `zone`: 0 metrics moved.
- The plain climb's total hours with the 2×SE band were not kept from that run, so no headline number is written here: only the bracket moves above are known. The `climb` block is the one to read in the pull request's gate.
- `climb.moments.raisedPerH` (the tally of moments raised and picked per seed) was not added: `climbSeed` has no natural place for it, and the margin above already shows what answering well is worth.

## Open

- Wave 2 (a stranger, a giver passed by, the hurt moment) is not built: to open as a new issue.
- The margin of the pilot that answers well is -6 % ± 18 % (n 8): not the +5 to +10 % target. The band is the owner's call; the levers are the budget and the bot's ratio, never a multiplier.
