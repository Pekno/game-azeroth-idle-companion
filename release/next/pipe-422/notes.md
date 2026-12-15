## Summary
- The battleground scene's ground (and the walk frames drawn from it) was read on `match.time`, which moves once per map step (1000 ms): walks stepped once a second. It now reads `match.time + match.acc`, as the hero's fight does. The sim is not touched (only `src/render`), so the climb is unchanged.

## Open
- The stuck spell effects were not reproduced or found by reading the code (the director's loops end when their frame is gone). Suspects, to settle test-first (a test that fails while an effect outlives its fight frame): the three places a battleground frame can be dropped without ending its effects. A follow-up issue is due (the builder cannot run `gh`; the pipeline or the owner opens it, then cites its `#n` here).
