## Summary

- Auberdine's and Ratchet's docks are ground now: two hand entries of `tools/walk-grids/ground-wmos.json` (the inn's placement, uid 292313; Ratchet's dock, uid 451823), each with a `why` that is a fact of the client's data or the dump. `towns --write` keeps the entries marked `"hand": true` (`withHandEntries`).
- Booty Bay needed no change: the dry way is joined and the swim is the search's own cheaper choice.
- The grid file changes (3 zones: Darkshore, the Barrens, Durotar's box holds Ratchet's dock too); `world.json` does not.
- Part of #331: Ratchet is solved (94 to 18 yards swum). Auberdine's pier is joined by dry land and its test now pins that, but the routes from the flight master still swim by the search's costs (see Decisions and Open); Booty Bay is unchanged.

## Decisions

- The owner's rule (« don't invent or tweak it, look into how theses quests/zone are realy accessed by a player ») held: no raised slope limit, no change in `src/sim/zone/path.ts`, no generic « never swim near a pier » rule.
- **Auberdine.** The raw model (`auberdinedock_000.wmo`, read through wow.export's `/raw`) is one group of 4,923 faces, all render faces (0x20 or 0x60), the top, underside and sides of a 2-yard slab, with 28 doodads that are posts and lanterns: no stair or ramp, and none of the tiles' placements within 100 yards stands at the deck's height. The "wall" of 72 to 74 degrees is the slab's end face. The only floor of the client at 13.5 yards there is the inn's second storey (14 to 15 yards, x 6408..6433, y 541..562, within 1.5 yards of the deck's end). The dump agrees: gameobjects at 14.4 to 14.7 yards inside the inn over a terrain of 8, Auberdine Sentinels at 13.3 to 13.8 on the pier's end, and Cerellean Whiteclaw (quest 963, For Love Eternal, giver and ender) standing on the pier at z 9.7. The towns' proof could not stamp the inn (no place of its list stands on its upper floor), hence the hand entry.
- **Ratchet.** Wharfmaster Dizzywig, the ender of quest 1492 (the Barrens), stands at (-986, -3797), z 5.2 on the dock; the importer's spawn label files that quest's ender under Durotar, so the towns' proof never looked at him. The dock's deck starts on the beach at its height.
- **Booty Bay.** The dry flood from Gringer reaches within 10 yards of the stop; the walkways round the bay are joined; the walk is 299 yards on the cells (about 290 smoothed, 42 s at the run speed) against 98 walked and 110 swum (37 s): the swim is quicker by the sim's own costs (swim 4.72 yd/s, run 7). A shorter dry walk needs a way across the bay the client does not have. Left alone.
- **Auberdine's routes still swim.** From the flight master (on a platform 16 yards high) the dry way to the pier goes through the inn (125 yards) where a wade and 20 yards of swim cost less; the notch of the pier's L is a 55-yard swim against a 136-yard walk; the second ship's arm is a 221-yard swim against a 400-yard walk. All are quicker swum by the same costs, so the ceilings of the two Auberdine docks only come down by 15 yards. What the fix changes: the dry flood reaches within 12 yards of both stops (214 and 221 before), and from the inn the route to the pier's quest giver swims 0 yards (30), to the stops 70 and 86 (99 and 115).

## Rejected

- A rule that charges more for swimming near a pier, or never swims to a ship's stop: it would be a new rule for an effect the data does not ask for, which the owner forbade.
- Putting the whole `ratchet_dock.wmo` model on the deck list by name: the model is placed three times and only this placement has a quest ender standing on it; the list is per placement.

## Open

- Whether the hero should walk to a ship's stop even when the search finds a swim quicker (Auberdine 99 and 221 yards, Booty Bay 110): that is the cost rule's call (the owner's), not a grid fact. Left for the owner to file as a `decision` issue if he wants it.

## Measured

Yards swum / total yards on the sim's route from the zone's flight master to the ship's stop (`routeBetween`), before / after:

| dock | from | before | after |
|---|---|---|---|
| Ratchet | Bragok | 94 / 139 | 18 / 154 |
| Booty Bay | Gringer | 110 / 208 | 110 / 208 |
| Auberdine (Rut'theran boat) | Caylais Moonfeather | 99 / 355 | 99 / 355 |
| Auberdine (Menethil boat) | Caylais Moonfeather | 221 / 283 | 221 / 283 |
| Auberdine, from the inn, first stop | Innkeeper Shaussiy | 99 / 358 | 70 / 353 |
| Auberdine, from the inn, second stop | Innkeeper Shaussiy | 115 / 353 | 86 / 347 |
| Auberdine, inn to Cerellean Whiteclaw | Innkeeper Shaussiy | 30 / 104 | 0 / 100 |

The other docks (Menethil 15 and 14, Theramore 12, Rut'theran 29, Feathermoon 14, the Forgotten Coast 13) are unchanged. Dry flood from the flight master, distance from the nearest dry-reached node to the stop: Auberdine 214 and 221 yards before, 12 and 12 after; Ratchet 84 before, 13 after; every dock is within 14 yards now. Walked yards on the dry flood: Auberdine 411 and 401, Ratchet 136, Booty Bay 299.

Islands 13 and 13, automatic links unchanged (24 in all, 2 by hand), passable cells 20,297,171 and 20,297,171 (ground plane 20,196,593 both); cells with a floor 399,500 and 399,877 (Darkshore +203, the Barrens +87, Durotar's box +87 less 1 water cell). File 1,544,119 and 1,545,838 bytes. Grid build of the 39 zones 60 s. The ceilings of `walk-grids.test.ts` come down to Ratchet 20, Booty Bay 115, Auberdine 105 and 225; 14 new tests (12 on the real grid, 2 on the list), and 6 of the grid file's tests fail on the grid before.
