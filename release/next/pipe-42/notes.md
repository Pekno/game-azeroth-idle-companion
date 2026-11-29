## Summary
- A rooted monster whose victim is out of its melee reach no longer idles: its white blows and melee spells land on the living party unit at it with the most threat, and go back to the victim once the root fades or the victim comes in reach. With nobody at it, it idles as before.
- `Unit.target` is untouched, so threat, Taunt and `retarget` behave as before.

Closes #42

## Decisions
- (Game Designer, autopilot, #42) Option A, CMaNGOS's target selection. The turned blow is a swing target only and the monster keeps its victim: a root does not undo the tank's threat work. Plan approved by the Game Designer (autopilot).
- Monster melee spells follow the same target, closing the gap in #246's rule that list casts skipped the root check.
- `tests/unit/battle-rez.test.ts` `turnTo` also sets the top threat on the chosen unit: the druid's root holds the monsters, and a rooted monster whose victim is out of reach now strikes the highest-threat unit at it, so without that threat the blows went to another unit and the rez tests lost their fallen unit. Test setup only, no behaviour change.

## Measured
- `dungeons` and `climb` run once at the batch gate (batch `combat-rules`, #54); numbers to be added from that run.
