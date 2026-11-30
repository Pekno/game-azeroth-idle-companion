## Summary
- The fight estimate's threat race (`estimate.ts threatRace`) prices a stand-off caster, the Brainwashed Noble, against a hunter and his beast as the engine plays it: the foe looks again after each cast, a Polymorph holds its victim (`SpellPhase.hold`), Mend Pet heals in ticks (four of five), and the race is averaged over three paces of the monster's damage (`CONFIG.combat.racePaces`). The fitted level-18 floor (`standOffShare`) is gone.
- Level 18: est 97, engine 69 of 580, in the 35 % tolerance (and on the safe side, asserted). Level 14 stays a known gap.

## Decisions
- (Game Designer, autopilot, #35) The engine is the reference: no new mechanic, no invented number. Chains of Ice (a root) is left unpriced: the hunter shoots and mends on while rooted, and in the engine's seeds the beast stays the victim through it. Frost Armor stays unpriced (its slow is on melee attackers).
- The dump's Polymorph: Chicken is a silence and a 66 % cut of the damage done, not a stun with a `morph`: it is priced as a hold weighted by its cut (the `morph` stun is counted whole when a spell has one).
- The engine's Mend Pet gives four ticks of five (the fifth falls as the channel ends and the aura is cancelled first), 80 of 100: this is why the estimate healed the beast more than the engine did.
- The three paces of the monster's damage (0.7, 1, 1.3, equal weights) are a builder's choice, kept in `CONFIG.combat.racePaces`.

## Open
- Level 14 against the Noble: est about 200, engine 105 of 478, outside the tolerance (est is above the engine, the safe side); kept as an explicit known-gap test in `estimate-pet.test.ts`. Proposed as a follow-up issue.
- Not explained: the engine's hunter casts his first Mend Pet at about 6 s, the race's at about 1.25 s (the step test compares the life once the channel is over, not at 6 s).
- Pipeline: a bug's build and fix-round brief should carry the latest `pipe:spec` and the autopilot's answers since it (today it reads only `pipe:plan`).

## Measured
- Noble, hunter + beast, 12 engine seeds, hero's damage taken: level 14: est 12 → about 200 (engine 105 of 478); level 18: est 153 (the floor's safe side) → 97 (engine 69 of 580), no floor.
- The estimate moves pull sizing, so gave-up quests, the dungeon share and the pull sizes can move, in absence too. The batch gate's climb is the reading; no balance block ran at this member's gates.
