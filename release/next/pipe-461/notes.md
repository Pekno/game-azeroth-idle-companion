## Summary

- Closes #461. The battleground scene's effects stuck on screen: the precast charge at a caster's hand was released only while that caster was in the `party` passed to `FxDirector.step`; when the hero's fight ended, `drawBg` passed the lone hero's own Mate, so the fight's charge was never visited and looped forever.
- `FxDirector.step` now lets go of any charge whose caster is not in the party. Suspects 1 (lag drain) and 3 (the shared tag) were not proven by the test and are left alone.

## Measured

- Unit: the director test (`fx-director.test.ts`, a charge whose caster leaves the party) and the match test over bg:1, bg:2, bg:3 (`bg-render.test.ts`) were run against the base's `fx-director.ts`: the director test and the bg:2 case fail there, bg:1 and bg:3 pass either way (the seeded fights of those two never leave a charge behind), all pass with the fix.
- E2e: `battleground.spec.ts` « Warsong Gulch … no spell effect is left » passes (`view.fx.size === 0` 2.5 s after the hero's fight, screenshots `bg-w9-fight-over-1152/1512`, the hero dead under the map window). It also passes on the base code: the seeded run does not reproduce the stuck charge, so the e2e is a regression screenshot, not proof of the fix; the unit tests are.
- The arena and the zone scene share `FxDirector.step`; they were not played by hand here (no arena spec was run; the whole unit suite and check were).
