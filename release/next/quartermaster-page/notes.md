## Summary

- Closes #516
- The Town's « Émissaire » page is the faction quartermaster's page (`src/sim/emissary.ts`): `quartermastersHere(g)` says whose page is open where the hero stands, apart from `factionOfZone` (the reputation of the zone's play, which keeps its meaning).
- In a town: open only where a quartermaster the hero may use stands; goods only where a person `sells` the faction, turn-ins only where one `takes` it; two factions at one place show both.
- In no town (Felwood's Timbermaw Hold quartermasters and ten more): an outpost `town:qm:<entry>` (`buildTowns`), never a night's or nearest town; the player's town order from the new `emissary` mark on the zone map walks there and the window opens on arrival.
- In a run: `CONFIG.towns.quartermasterStops` gives each stop as a route node; the page opens when the group reaches it and stays until the run ends (tracker line to reopen it).
- A town order that is the outing's last node now holds the outing until its window closes (`afterShop`), so the window keeps the order's town.

## Decisions

- Lokhtos Darkbargainer's stop is the node of Plugger Spazzring (BRD boss `ref` 15), floor 1 (Shadowforge City): the importer's projection puts him 5.1 units from it; Knot Thimblejack stops at the North wing's Gordok Warlock pack (node 28) and has no stop in the East and West wings (their pictures do not contain him); Kandrostrasz at the Temple Gates (`raid:531` node 7).
- The tabard, the exchanges and the raid doors have no quartermaster of their own in the data: they follow any quartermaster who sells or takes the faction, so a city faction's tabard is bought at its quartermaster (Kharanos and Ironforge for Ironforge's) and no longer in every town of the zone. The battlegrounds' goods (no quartermaster in the data) and the stables' mount discount keep the zone rule they had.
- Orders to an outpost are never made by the autopilot or by an away hero.

## Rejected

- A new window for the run's page: the Town window on one tab is reused, opened by arrival and by a tracker line.
- A new save field: the run's page and the outpost need none (runtime state; the order is the existing `mapOrder`).

## Measured

- Unit: `quartermaster-page.test.ts` 12 tests; the old tests that opened the page at the home town now go to the quartermaster's town (`helpers/quartermaster.ts`).
