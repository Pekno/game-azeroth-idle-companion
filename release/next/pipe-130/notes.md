## Summary
- Refs #130. The only floating banner mark is `orc.emissary` (banner at [26, 18], over the tent's open air); moved to [26, 22], onto the tent's cross-piece (as the owner said; [26, 28] would hang the cloth in the tent's opening), in `tools/bake-models/town.json`. The other 23 banner marks (3 pieces × 8 styles) lie on opaque pixels.
- New unit test: every `banner` mark of the store's `sheets/town.json` lies on an opaque pixel of its piece.

## Open
- (local) The store's `sheets/town.json` still has the old mark: re-bake (or edit that entry) and `npm run assets:push`; until then the new test fails on `orc.emissary`.
