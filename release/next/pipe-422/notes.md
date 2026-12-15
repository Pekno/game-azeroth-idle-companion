## Summary
- The battleground scene's ground (and the walk frames drawn from it) was read on `match.time`, which moves once per map step (1000 ms): walks stepped once a second. It now reads `match.time + match.acc`, as the hero's fight does. The sim is not touched (only `src/render`), so the climb is unchanged.

## Open
- Follow-up to open: Battleground: spell effects stay on screen. Not tested in this branch. Three suspects, the three places a battleground frame can be dropped without ending its effects:
  1. The lag drain: `bgFightIn` lacks the arena's `after`/`t` handling.
  2. A null frame: the held loops are not released through their `end` hooks.
  3. The shared `'arena'` tag: the director is not cleared on a mode change.
  Plan: test first (a test that fails while an effect outlives its fight frame), then the fix. The issue is opened at the landing and its number added to the pull request.
