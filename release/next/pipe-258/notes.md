## Summary
- The flake: step 14 (`14-rolls-and-partners.ts`) made the partner mortal by leaving them a hair of life and aiming every foe at them, then waited 5 s for `#party .pf.dead`. When the fight ended before a foe landed the blow (fast run, a healer, a short fight), the partner was never felled, so the dead frame never appeared and the retry then timed out on `runs`.
- The fix: the partner is felled at once through the engine's own `combat.setLife(unit, 0)`, which runs the normal fall (`m.hp = 0`, the frame dims) with no dependence on a blow landing. The hero stays immune so the group is not a wipe.
- Not run: the e2e (no browser in this run).
- Step 13 is left as it was: nothing shows its proposal lapsing at x8, and the issue's failure is at step 14.
