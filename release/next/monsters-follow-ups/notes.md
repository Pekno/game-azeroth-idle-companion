## Summary
- The offline summary says what a trip on foot cost: its fights, the deaths in them and the trips given up (« Sur la route : 12 combats · 2 morts · 1 voyage abandonné »), counted in `OfflineReport.travel` from a new `tripFight` event of the sim.
- The climb report gains `trip deaths/h` and `trips given up` by bracket (`climb[.dungeons].bracket.A-B.tripDeathsH` and `.tripGaveUp`), read from the same event.
- The world map's auto-travel hint is level with its box again at 1152 wide: a bar along the screen's foot that the hinted control lies over no longer holds the bubble up, and the strict check of `tips.spec.ts` is back.
- Two comments whose backticked words a shell once ate (`n`, `travel`, `broke`) are restored.
- Closes #538
- Closes #540
- Closes #542

## Decisions
- One `tripFight` event a fight: won where its loot ends (`lootDone`), lost in `death`, with `gaveUp` at the outing's death cap. A fight the hero dies in is one fight and one death: the trip that goes on after the ghost run says nothing more. The save is untouched and the sim's results too (`climb-replay` passes on its record).
- The hint's floor leaves out « a bar the control overlaps », not « a bar the window overlaps »: the map window's own rectangle ends above the outing bar (its panel of zones hangs outside it), and a tall window (the spellbook, the guild) overlaps the wide outing bar while its bubble sits over the part of the bar that shows.

## Open
- #541 (the planner's cold plan): profiled, not built. The time is the ground path search of the trips that walk across zones, not the fights' price; the numbers and three ways to fix it are on the issue.
- #537 (an Alterac Valley match outlasting the block's cap): untouched, it starts with the owner's call on whether a 6-hour match is meant.
