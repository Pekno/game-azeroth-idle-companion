## Summary
- Refs #130. The only floating banner mark is `orc.emissary` (banner at [26, 18], over the tent's open air); moved to [26, 22], onto the tent's cross-piece (as the owner said; [26, 28] would hang the cloth in the tent's opening), in `tools/bake-models/town.json`. The other 23 banner marks (3 pieces × 8 styles) lie on opaque pixels.
- New unit test: every `banner` mark of the store's `sheets/town.json` lies on an opaque pixel of its piece, and the rod above it (for each crest width that piece's cloth can wear) lies at least 80 % on the piece.

- `goblin.emissary`'s mark moved from [18, 4] to [22, 4]: with the 16 px crest its rod overhung the tent's edge (75 % on the piece); at x 22, 92 %.

## Open
- (local) The store's `sheets/town.json` still has the old mark: re-bake (or edit that entry) and `npm run assets:push`; until then the new test fails on `orc.emissary` and `goblin.emissary` (both marks edited in `tools/bake-models/town.json`).
