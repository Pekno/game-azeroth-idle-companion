## Measured

Step 8, climb, outing-length and zone blocks, this branch (`a9bf3b3`) against its base (`696fd93`), same seeds:

- Plain climb (defaults) stays within ±10 %: the only move beyond the noise is `climb.bracket.51-60.zones` 487 → 523 min/level (+7.5 %); `climb.mount.gain` is a 0 → 0 rounding artefact.
- `climb.moments.margin` (the pilot that answers moments well, against the plain climb, minus 1): mean -0.063, sd 0.178, n 8 (min -0.50). Answering well does not beat the plain climb at this mean: the margin is within the seeds' noise.
- Outings no longer: `length.invite.20.sinks` 0.19 → 0.26 (+36 %), `invite.15` +7.8 %, `invite.10` -5.2 %: the sinks share moved, the lengths did not.
- `zone`: 0 metrics moved.
