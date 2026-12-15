## Summary

- Closes #461. The battleground scene's effects stuck on screen: the precast charge at a caster's hand was released only while that caster was in the `party` passed to `FxDirector.step`; when the hero's fight ended, `drawBg` passed the lone hero's own Mate, so the fight's charge was never visited and looped forever.
- `FxDirector.step` now lets go of any charge whose caster is not in the party. Suspects 1 (lag drain) and 3 (the shared tag) were not proven by the test and are left alone.
