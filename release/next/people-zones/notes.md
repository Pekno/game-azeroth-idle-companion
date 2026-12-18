## Summary

Closes #507

An import of the world (the import lock held by `feat/people-zones`), asked by the owner on 2026-12-18: « Do the import for #507 and the detection range ».

- **The people of service are listed in the zone of the ground they stand on** (`tools/import-cmangos/places.ts`, `listedIn`): the first area of the client's terrain under the spawn point, up its parents, that is a zone of the world. The picture boxes and the dump's labels filed a border town's people under the neighbour.
- **A capital's people are all listed in one zone**, the one the capital is entered from (`config.json`, `positions.cities.<city>.zone`, checked against the two pictures). They were spread over the neighbours' boxes.
- **The landmarks and the flight nodes follow their person**: `places.inns`, `places.flights` and `places.vendors` are written with the person, and a flight node's `zone` is the zone its master is listed in (`flights.ts` no longer asks the boxes; `build.ts` drops its second `ZoneLocator`).
- **A zone the side has no flight master in** takes the border town's master in its picture before the nearest to the picture's middle (`zoneNodes`): the same landing as before for every side and zone.
- **`MobDef.detect`**: a monster's detection range (`creature_template.Detection`), written only when it is not the usual 18 yards. Nothing reads it yet: it is there for the walks' aggro (#481, #499).
- The validator lets a capital's person stand outside the zone's picture (Orgrimmar's Valley of Honor lies past Durotar's box).
- No change to the monsters, the nodes, the spawn grid, the quests' places, the flight lines or the transports: the two worlds were compared key by key.

## Decisions

Taken by the session, the owner being away (« Please manage this on your own I'll be away and need this merged in main »):

- **People alone, not every spawn point.** The same rule over every spawn point was measured and rejected for the monsters and the nodes (#317, the owner, 2026-12-14, option A), so `positions.strays` stays as it is. The one person it names, Ogunaro Wolfrunner, is now listed with Orgrimmar's instead of nowhere.
- **Thalanaar is Feralas'.** Its ground is Feralas and its flight node is named « Thalanaar, Feralas ». Thousand Needles therefore has no flight master of the Alliance: an Alliance hero's home there is the nearest graveyard (`homeSpot`) until the towns of #502 read the people.
- **A zone the side has no master in takes the border town's** (`zoneNodes`, `src/sim/flights.ts`): among the side's masters standing in its picture, the one nearest to a graveyard of the side that the picture holds; else the nearest to the picture's middle, as before. Without it the Alliance's flight to Thousand Needles landed at Marshal's Refuge in Un'Goro Crater (1,638 yards from the picture's middle, Thalanaar 2,082). Four rules were tried against the world of `main`: this one gives every side and zone the master it had, the others moved one to six pairs.
- **Moonglade's people are listed nowhere.** Moonglade is no zone of the world; its 13 people (the two flight masters among them) stood inside Winterspring's box and were listed there, 2,300 yards and more from Everlook. Its two flight nodes stay on their lines with no `zone`, so no landing teaches them. Adding Moonglade as a zone is the owner's call; nothing was invented to stand in for it.
- **The capital's zone is authored**, six ids in the config beside the capital's area and name, not derived: the boxes give Orgrimmar 44 people in Durotar and 38 in Azshara, too close to trust a majority.
- **`detect` is sparse**: 18 is not written, so the world grows by 79 short fields. The reader takes `mob.detect ?? 18` (#481's `CONFIG.zone.route.aggro.detect`).

## Measured

On the real dump, the world before (`origin/main`, b2718ec2) against the world after:

| | Before | After |
|---|---|---|
| People listed | 1,511 | 1,499 |
| Listed in another zone than before | | 86 (58 of the capitals', 28 others) |
| Listed nowhere (Moonglade) | 0 | 13 |
| Newly listed (Ogunaro Wolfrunner, Orgrimmar) | | 1 |
| `places.flights` | 61 | 59 |
| `places.vendors` | 244 | 241 |
| `places.inns`, graveyards | 45, 77 | 45, 77 |
| Flight nodes with another zone | | 5 (Darkshire, Tarren Mill, Kargath, Thalanaar, Nijel's Point) |
| Flight nodes with no zone | 0 | 2 (Moonglade) |
| Monsters with a `detect` | 0 | 79 (10 yards: 54, 25: 9, 30: 9, 40: 6, 50: 1) |
| `world.json` | 20,014,958 bytes | 20,014,285 bytes |

- A side gains its flight master in Duskwood and Desolace (Alliance), Hillsbrad Foothills and Badlands (Horde); it has none left in Deadwind Pass and Thousand Needles (Alliance) and Alterac Mountains (Horde), where the master was a neighbour's.
- Each capital's people in one zone: Orgrimmar 84 in Durotar (44 before, with 38 in Azshara and 1 in the Barrens), Thunder Bluff 85 in Mulgore (75, 10 in the Barrens), Undercity 101 in Tirisfal Glades (92, 8 in Western Plaguelands, 1 in Silverpine).
- Two imports in a row write the same file (SHA-256 5fd73d44…).
