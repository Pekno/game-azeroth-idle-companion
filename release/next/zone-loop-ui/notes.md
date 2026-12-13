## Summary

- Step 4 of #339 (the screens). Nothing under `src/sim`, `src/save`, `src/content` or `tools/` changed except one new read-only accessor, `src/sim/zone/next-zone.ts` (`questNextWhere`, `questNextZone`: where a log quest's next step is worked, from `nextStepPlaces` and `hostZone`).
- Tracker and quest log file each quest under the zone of its next step (`ui/quest-where.ts`): the hero's zone first, the others by name; « Objectifs : X », « À rendre : X », « Lieu inconnu » for a step the dump gives no place.
- Trip: the outing bar shows the stages as segments (`renderRoute`), the tracker lists them with the live time (`tripView`, `ui/route-text.ts`), consecutive flights are one stage with the masters flown through as stops; the fare and the masters learned are said. Before the trip the tracker says « Ensuite : X » with the way and price (`nextTrip`, from `ZoneState.lastPlan`).
- World map: flight masters of the side on the zoomed picture of any zone, in colour when learned and greyed when not; the zone panel says « Maîtres de vol : n/m » and, for another zone, the priced trip.
- Offline summary: « Voyages : … », fares and new flight masters, from the walk tally and `Player.taxi` at both ends of the catch-up (`ui/offline-travel.ts`); `OfflineReport` untouched.
- What already existed from step 2: `ui/route-text.ts` (`routeLine`, `routeState`), the flight line of the tracker and the map button's state. The outing bar was hidden during a trip, and the tracker showed one line; both are replaced. No trace of the old errands remains on screen (the `errands` event is the night's Town money, unrelated).

Mocks (1152 wide, text is French in game):

```
Outing bar during a trip                        Tracker during a trip
+--------------------------------------+        +----------------------------+
| > Vol : Stormwind -> Ironforge -> .. |        | Quêtes                     |
| [Foyer✓][Départ✓][Pied✓][ Vol 3:12 ][Quai][Bateau][Arrivée] | Voyage vers Darkshore · 8 min |
|  (the stage under way fills, gold)   |        | ✓ Pierre de foyer…         |
+--------------------------------------+        | ▶ Vol : A → B → C · 3 min  |
                                                | · Au quai de C : bateau…   |
World map panel                                 | Payé : 2 po 40 pa          |
 Maîtres de vol : 1/2 découverts · A, B        +----------------------------+
 Trajet : 9 min · foyer → vol → bateau · 18 pa
 (zoomed picture: winged boot in colour = known, grey = not yet)
```

## Decisions

- Quest grouping reads the next step (goals still to do, else the ender), and files it under the hero's own zone when that step also stands there. A step with no place stays under the zone that lists the quest (where the planner plays it) and is tagged « Lieu inconnu ».
- The flight masters use the client's winged boot already in the atlas, in colour or greyed, not the client's `taxiframe/ui-taxi-icon-*`: the client's colours mean current/reachable/unavailable, not learned/unknown, and a pixelize is an import-lane job. The pictures exist in `local/client/taxiframe` if the owner wants them.
- A world map zone shows its flight masters from `world.flights` nodes inside the picture's box, not from the zone's landmark list, so a capital in a neighbour's box (Stormwind in Elwynn) is on the right picture.
- The offline travel counts come from the sim's walk tally (zone changes counted at set-off) and `Player.taxi`, since `OfflineReport` could not be edited in this lane; a flat flight with no route is not counted.
- The outing bar keeps its stretch buttons hidden during a trip (a trip is not stretched).

## Open

- Should `OfflineReport` carry the travel itself (zone changes, fares, masters), so that the summary and the balance report read one source?
- Pixelize the client's taxi pictures (`ui-taxi-icon-green/gray`) for known/unknown masters, or keep the greyed winged boot?
- The planner's « Ensuite : X » reads `ZoneState.lastPlan`, which is only as fresh as the last decision point.
