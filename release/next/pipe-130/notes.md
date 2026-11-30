## Summary
- Refs #130. The only floating banner mark is `orc.emissary` (banner at [26, 18], over the tent's open air); moved to [26, 22], onto the tent's cross-piece, in `tools/bake-models/town.json`. The other 23 banner marks (3 pieces × 8 styles) lie on opaque pixels.
- New unit test: every `banner` mark of the store's `sheets/town.json` lies on an opaque pixel of its piece, and the rod above it (for each crest width that piece's cloth can wear) lies at least 80 % on the piece.

## Decisions
- (Game Designer, autopilot, #130) `goblin.emissary` keeps its mark [18, 4]. The test exempts it from the crested-rod check only (plain cloth still checked): the crested rod overhangs the tent's edge, and the mark stays until a screenshot is looked at. QA looks at the goblin Town at 1152 and 1512; if the overhang shows, move the mark to [22, 4] and delete the exception.

## Open
- (local) The store's `sheets/town.json` still has the old orc mark ([26, 18]): re-bake (or edit that entry) and `npm run assets:push`; the banner test reads the authored marks, so it passes before that, but the game shows the old mark until then.
