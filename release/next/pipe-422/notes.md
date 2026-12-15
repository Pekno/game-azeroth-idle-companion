## Summary
- The battleground scene's ground (and the walk frames drawn from it) was read on `match.time`, which moves once per map step (1000 ms): walks stepped once a second. It now reads `match.time + match.acc`, as the hero's fight does.

## Open
- The stuck spell effects were not reproduced or found by reading the code (the director's loops end when their frame is gone); left for the owner to look at after this fix.
