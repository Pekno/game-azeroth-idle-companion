## Summary
Step 5 of #26: the re-measure, written into the design docs. Closes #26 once steps 5-6 are done; step 6 (the fragment's final text and the other pages) comes next.

## Measured
Measured by the pipeline on GitHub's runners (the plateau's base could not run: it has no `plateau` block). Climb: base `ef7a807` against this branch.
- Climb, 8 seeds: 200.2 h → 173.5 h solo (-13 %), 148.9 h → 134.6 h with dungeons; levels 51-60 467 → 428 min a level. The fall is a change of hero (a damage build instead of Restoration), not a sim improvement.
- Plateau, 6 seeds × 60 h: GS 654 → 933 (10 h) → 1,156; 4.7 blues/h, 4.2 purples/week, 1.6 runs/h, 1.0 wipes/run.
- Level-60 dungeons in greens: 2.13 wipes a run, 33 % gave up (same at `statK` 1 and 0.85: not moved by this work); a finding for the owner, nothing tuned.
- Offspec, `statK` 1 against 0.85 (12 seeds): Ombre as healer 0.25 against 0.33 wipes a run, 1.5 against 1.6 runs/h, GS 161 both: inside the noise.
- Not run: `offline`.
