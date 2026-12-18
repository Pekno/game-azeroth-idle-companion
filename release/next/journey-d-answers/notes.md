## Summary

- Records the owner's third round of answers of 2026-12-18 on issue #494 (part D of #480): every question first left for a refine was put to him one by one, nineteen in all, and nothing there waits for him any more.
- `docs/design/decisions/zones-and-quests.md`: the #494 entry holds each answer, and the list left for the refine is gone; the PvP quartermaster's entry (#243) says what #494 supersedes.
- `docs/design/decisions/combat.md` and `ui-and-windows.md`: the spells' training and the map's zoom take their part of it.
- Nothing is built here. The import of the grid is the task #497, filed and not started.

## Decisions

- The monsters are real: each spawn point holds one monster, gone for its own respawn time once killed, and the ones that stand together fight together: « Let's try together first, and if it's increase the death by too much we'll see how we fix this, but I want it true to classic ».
- The aggro range is CMaNGOS's own rule, as is; for a quest's monsters the hero walks to the nearest camp; the grid's cell is the walk grid's, 4.17 yards.
- A flight master is learned within 60 yards of him, and either icon of a town sends the hero there: « EIther one, there should be a town per hearhstone ».
- Each inn is a town, which offers only what Classic has there; the six capitals become towns, each an icon on the neighbouring zone's map; the training dummy stands in the capitals only; the hero trains at the end of an outing in the nearest town that has his class trainer.
- The planner prices a trip's fights as time and refuses skulls for the trips it picks; back from a dungeon the hero resumes from where he was.
- The zone map zooms up to 3 times; its fight marks are the log's objectives and the route's camps; nodes show on the minimap only; the minimap gives no order; an order is cancelled by its button or a second click on its mark.
- The pace is tuned with a Classic player's levers only, then reported and accepted; what good orders earn has no cap.

## Rejected

- A draw among the monsters of the cell, his first wording, once real monsters were offered.
- Every service in every town, and the capitals left with no Town: both superseded.
- Node marks on the zone map.
- A cap on the margin a player earns by his orders.

## Open

- Nothing for the owner on #494. #497 (the import) waits for his word to start; #481 gets a `/redo` once the grid has landed, and #482 after it.
