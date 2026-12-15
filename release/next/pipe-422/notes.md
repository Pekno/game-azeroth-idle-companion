## Summary
- The battleground scene's ground (and the walk frames drawn from it) was read on `match.time`, which moves once per map step (1000 ms): walks stepped once a second. It now reads `match.time + match.acc`, as the hero's fight does. The sim is not touched (only `src/render`), so the climb is unchanged.

## Open
- Follow-up to open: Battleground: spell effects stay on screen. Not reproduced in this branch (the director's loops end when their frame is gone). Three suspects: the three places a battleground frame can be dropped without ending its effects. Plan: test first (a test that fails while an effect outlives its fight frame), then the fix. The issue is opened at the landing and its number added to the pull request.
