## Summary
- The fight estimate's threat race (`estimate.ts threatRace`) prices a stand-off caster, the Brainwashed Noble, against a hunter and his beast as the engine plays it: the foe looks again after each cast, a Polymorph holds its victim (`SpellPhase.hold`), Mend Pet heals in ticks (four of five); a hunter the monster holds has his Mend Pet channel cut. The fitted level-18 floor (`standOffShare`) is gone.
- Level 18: est 114, engine 69 of 580, in the 35 % tolerance (and on the safe side, asserted). Level 14 stays a known gap.

## Decisions
- (Game Designer, autopilot, #35) The engine is the reference: no new mechanic, no invented number. Chains of Ice (a root) is left unpriced: the hunter shoots and mends on while rooted, and in the engine's seeds the beast stays the victim through it. Frost Armor stays unpriced (its slow is on melee attackers).
- The dump's Polymorph: Chicken is a silence and a 66 % cut of the damage done, not a stun with a `morph`: it is priced as a hold weighted by its cut (the `morph` stun is counted whole when a spell has one).
- The engine's Mend Pet gives four ticks of five (the fifth falls as the channel ends and the aura is cancelled first), 80 of 100: this is why the estimate healed the beast more than the engine did.
- The race's pace stays the monster's mean damage: a three-pace average was tried and dropped (a fitted constant). A stand-off caster's first damage lands `listTickMs` plus its cast time in (`rate.start`), from the engine's own timing; for a foe that does not stand back `start` is 0.

## Open
- Level 14 against the Noble: est 209, engine 105 of 478, outside the tolerance (est is above the engine, the safe side); kept as an explicit known-gap test in `estimate-pet.test.ts`. Follow-up issue not yet opened by this build (no `gh`): the reviewer or the manager opens it.
- Not explained: the engine's hunter casts his first Mend Pet at about 6 s, the race's at about 1.25 s (the step test compares the life once the channel is over, not at 6 s).
- Pipeline: a bug's build and fix-round brief should carry the latest `pipe:spec` and the autopilot's answers since it (today it reads only `pipe:plan`).

## Measured
- Noble, hunter + beast, 12 engine seeds, hero's damage taken: level 14: est 12 → 209 (engine 105 of 478); level 18: est 153 before #185's change (83 at its landing) → 114 (engine 69 of 580), no floor (the fix round's run, same as the docs and the test).
- The estimate moves pull sizing, so gave-up quests, the dungeon share and the pull sizes can move, in absence too. The batch gate's climb is the reading; no balance block ran at this member's gates. The race's cost (4 phases × 3 crit nodes, one pace) was not timed.
