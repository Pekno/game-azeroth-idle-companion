## Summary
- On the zoomed world map, a click on a learned flight master's icon is the travel (the client's taxi gesture); « Voyager ici » is gone. The click sends the same zone-level `travel` command: no sim, save or balance change.

Closes #413

## Decisions
- The owner, 2026-12-15: « Replace the "Voyager ici" button from the world map, to clicking the flight master icon directly. »
- A zone with no learned master gets a button « Y aller » (the Game Designer, autopilot, #413: not « à pied », since the trip can go by hearth, flight or boat). It shows for « no learned master », not only « none », so a zone whose masters are all gray stays reachable.
- « Rester ici » goes: a master of the hero's own zone cancels a trip not yet set off (« Annuler le départ »), known or not. The button stays only where that zone has no master on its picture.
- The world (not zoomed) view has no icons; a click there picks the zone and zooms in.
- A zone with several masters: every icon starts the same zone-level trip; the tooltip names the master clicked.
- A gray (unlearned) master is inert, as in the client; its tooltip gives the learning rule and « Non découvert. ».
