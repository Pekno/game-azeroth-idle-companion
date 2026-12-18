## Summary

- Records the owner's decision of 2026-12-18 (issue #494, part D of #480): the player orders the hero from the zone map, the hero meets what stands where he walks, and the zone map zooms.
- `docs/design/decisions/zones-and-quests.md`: the order from the map, how long it holds, encounters by the cell of the zone's grid, the flight path learned on an order. The route by hand, not picked on 16 Dec, is marked reopened.
- `docs/design/decisions/ui-and-windows.md`: the zoomable zone map, a departure from the client's.
- Nothing is built here; #494 stays `decided` until the owner says it is ready.

## Decisions

- The owner: « Since we can see hearstone icon and quest giver and flight master, would be nice if we could click on it... it would make it more interactive ! »
- Asked four questions, he answered by number:
  - an order from the map: « 1 reopen route by hand, so it adds an "order" as priority to the stack »;
  - it holds until its job is done or is cancelled: « 2 Yes »;
  - it ends at the third death, not the first the session recommended: « 3 push it to 3 death like other rules »;
  - the zone map zooms, a departure from the client's map: « 4 yes we need it ».
- Encounters by place, in his words: « we'd use the player position and use the map's grid to estimate what mobs can be spawned inside », for monsters and for the herbs' and veins' nodes.
- Automatic levelling stays the default: an order overrides the next stop only, and there is no manual mode.

## Open

- #494 lists what is left for the refine: one order or several stacked, an order's fate when the player leaves, the dock's mark (read-only since #416), the cell's size and whether the importer writes it, the aggro range by level, whether a master is still learned with no order.
- #481 is planned and waits for the owner: whether it is replanned with the encounters by cell in it, or built first, is his call.
