## Summary
Closes #27

- The fight estimate gets `Profile.events` (per-second event lines), `procGain` (expected value of each talent proc: chance or ppm, internal cooldown, extra attacks, damage, power, combo points, haste uptime) and a `TalentScript.estimate` hook for scripts (Seal of Command, Deep Wounds, Anger Management, Ignite, Master of Elements, Omen of Clarity, Improved Aspect of the Hawk, Relentless Strikes, Ruthlessness, Blade Flurry).
- Combo units are priced as a builder/finisher cycle (fixed point capped at 4 passes).
- The `builds` block prints `est … (gap ±N %)` and records `estGap` and `builds.<level>.estGapMax`; `estimate-talents.test.ts` bounds each class's gap at 58.

## Decisions
- (Game Designer, autopilot, #27) Every hook number comes from the world's spell, the talent's values or `CONFIG`; the fixed-point cycle is capped at 4 passes.

## Measured
`estGap` at 58, each class on its solo build 0 (est / sim - 1), before → after: Guerrier +2.8 % → +2.8 %, Paladin -6.4 % → -6.4 %, Chasseur -2.0 % → -2.0 %, Voleur +54.2 % → +27.2 %, Prêtre -21.1 % → -21.1 %, Chaman -8.1 % → -8.1 %, Mage -10.1 % → -10.1 %, Démoniste +0.4 % → +0.4 %, Druide -6.3 % → -6.3 %. Build 0 holds none of the other classes' talent scripts at rank, so only the rogue moves there; the other builds do (e.g. `builds 58` Voleur build 1 +21 %).
The ttk timing before/after and the climb's comparison were not measured in this run: the climb comes from the batch gate.

## Open
- The priest's -21 % and the druid's -6 % at 58 are the engine's rotation (Renew, Rejuvenation and Swiftmend cast on themselves take time from the damage casts, which the estimate does not price), not a missing proc; their bounds stay as measured. To be filed as a follow-up issue.
