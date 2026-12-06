## Summary
- Picking a class on the creation screen plays that class's move (about 1.2 s): its poses and one of its fights' pixelfx effects on the hero, at 3× like the sprite (`render/glue-showcase.ts`, `GlueShowcase`, wired in `GlueScene` and `ui/create.ts`).
- Race, gender and role picks keep the pulse alone. Nothing in the sim, the save or the balance changes.
- Docs: `screen-and-boot.md`, `fx-and-scenes.md`, the UI decisions page, `test.md`, `e2e.md`; three `-fx` e2e shots.

Closes #277

## Decisions
- Owner's feedback (2026-12-06): « more a pose with effect rather than casting a spell … arcane burst (needs to be scale x3 like the sprite) ». It replaces the spec's flying spell.
- (Game Designer, autopilot, #277) A race change plays the pulse only.
- (Game Designer, autopilot, #277) A class with no effect is an error: a unit test fails on a missing row, a spell the class does not learn, or a module `fx-director.ts` does not import.
- (Game Designer, autopilot, #277) Nothing plays when the screen opens.
- Length: the hero is idle again within 1.5 s; an effect may fade up to 2 s (Fortitude, Life Tap, Lightning Shield), uncut.
- The 3× scale applies to the glue canvas only: the fights' own modules, drawn at a third of the resolution and enlarged. The table is « iconic » spells, not a level-1 kit (Arcane Explosion, Thunder Clap and Aspect of the Hawk are learned later in Classic).
- The Hunter's Aspect of the Hawk is the one row outside a rotation (the fights play aspects through their own lane); test (b) exempts it by name.

- The Mage's Arcane Explosion `reach` is 28, not the 38 of `ARCANE_REACH`: tuned down within the plan's floor of 24 so the disc does not cover the panels at 3× (the `-fx` shots of the creation e2e).

## Rejected
- A really small projectile flying toward the scene's far side.
- The first plan's scripted `Choreo` fight.
- A racial's effect on a race pick.
- A move when the screen opens.
- A new or retouched pixelfx effect.
