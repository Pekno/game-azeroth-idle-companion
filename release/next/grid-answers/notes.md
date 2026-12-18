## Summary

- Records the owner's answers of 2026-12-18 to the twelve questions left on issue #494 (part D of #480) and on the journey's other parts, put to him one by one in a session.
- `docs/design/decisions/zones-and-quests.md`: the #494 entry now holds each answer; the list left for the refine shrinks to what is still open.
- Nothing is built here. #483 got his `/go`; #481 is on hold until the grid is in; #482 waits for #481.

## Decisions

- Exact spawn locations in the zones' grid replace the clusters, by an import first: « Since we won't be using "clusters" anymore replace the import step by the new exact location into grid ». #481 is replanned on the grid afterwards.
- A flight master is learned only when the hero passes in his town: « Since he can't target a landing point he didn't discover yet, (LAnding master is not possible), so only passing in the town ».
- One order at a time; an order pending when the player leaves is kept and played by the catch-up; after the third death the planner's ban on the zone does not bind the player.
- Another zone's map shows its quests too, and a click there is the trip followed by the order.
- Crossing a zone, the hero goes around the camps when he can, with the grid as a cost on the path.
- Every trip fights what it crosses, the automatic zone changes and the offline catch-up included.

## Rejected

- Filling the cells from the clusters with no import, and keeping the clusters beside the grid.
- A queue or a stack of orders, for now.
- A click on a dock: #416 stands, the mark stays read-only.
- The shortest path through the camps, and going around them only on an ordered trip.
- Keeping the trips the hero decides by himself safe.

## Open

- #494 lists what is left for the refine: the grid's cell and the world's size, what the hero walks to once the clusters are gone, how wide « in his town » is, the aggro range by level, how the planner prices a trip's danger, the active margin.
