## Summary

- Records the owner's three answers of 2026-12-18 on issue #502 (part D4 of #494): what a town is where a zone has no inn. #502 is a `task` since, and nothing there waits for him.
- `docs/design/decisions/zones-and-quests.md`: the #494 entry's line on towns holds the three rules.
- Nothing is built here. Refs #502.

## Decisions

- A flight master's camp is the town of a zone where the hero's side has no inn: « The flight master's camp is the town ».
- A flight master's camp far from the inn of a zone that has one is a town too (Zoram'gar Outpost in Ashenvale, Rut'theran Village in Teldrassil): one rule everywhere, and such a town has no innkeeper.
- Where his side has neither an inn nor a flight master in a zone, the camp where a repairer of his side stands is the town; where there is none either, the hero goes to the nearest town of his side in another zone.

## Rejected

- No town at all in a zone with no inn, the hero going back to the nearest inn of another zone from every such zone.
- A flight master's camp counting as a town only where the zone has no inn.

## Open

- #507 (a bug, found while reading the towns' data): five people of a border town are listed in the neighbouring zone, so Duskwood and Badlands have no flight master in the world, and Moonglade's two masters are listed in Winterspring. It needs an import.

## Measured

Read on the world of the import of #497, the capitals' people left out:

| Side | Zones with neither an inn nor a flight master of the side | Of which a repairer of the side stands in |
|---|---|---|
| Horde | Elwynn Forest, Dun Morogh, Teldrassil, Loch Modan, Darkshore, Westfall, Redridge Mountains, Duskwood, Wetlands, Alterac Mountains, Blasted Lands, Western Plaguelands, Deadwind Pass | Westfall, Western Plaguelands |
| Alliance | Tirisfal Glades, Durotar, Mulgore, Silverpine Forest, Alterac Mountains, Badlands, Swamp of Sorrows | Silverpine Forest, Badlands |

- Nine zones have no innkeeper at all (Alterac Mountains, Searing Gorge, Azshara, Blasted Lands, Un'Goro Crater, Felwood, Burning Steppes, Western Plaguelands, Deadwind Pass); eight of them list a flight master of at least one side, Deadwind Pass's being Darkshire's (#507), and Alterac Mountains has none.
- Outside the capitals, the flight masters who stand more than 250 yards from every innkeeper of their side in a zone that has one are Zoram'gar Outpost's (2,481 yards), Rut'theran Village's (1,170) and Moonglade's two.
