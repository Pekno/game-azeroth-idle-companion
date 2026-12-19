## Summary
- Towns of the world (`src/sim/towns.ts`): each inn, each flight master's camp and the six capitals, with the people who stand in them. The sim, the UI and the map's marks read them.
- `CONFIG.towns`: `peopleYd` 150, `joinYd` 250.
- Home and the night's town (step 3): `homeTown` / `townNameOf` (`zone/walk.ts`), `ZoneState.town` saved as the outing's `town` (no bump, sanitized: `town:…`, at most 64 characters; a stale id loads as none), `homeSpot` and `standAt` read the towns, the sim's chat lines name the night's town. A home town in another zone (the side has none in the hero's zone) is a real trip: one `train` leg priced by `townTrip` (`tripTo`'s parts), drawn with `drawTravel`, its fare paid out and back, the caption « Trajet : <town> »; the graveyard or the map's middle is used only when no town exists.
- Docs and fragment (step 10): `docs/sim/travel-and-town.md` (the towns, kinds, radii, pages, errands, the trainer's trip; « every town has an innkeeper and a blacksmith » and the quartermaster in every Town superseded), `docs/ui/town-and-trips.md`, `docs/save/outing-and-quests.md` (`town`, `train`), `docs/sim/offline.md`, `docs/design/balance.md`, the decisions of `combat.md` and `zones-and-quests.md`.

Closes #502

## Decisions
- Radii (`CONFIG.towns`): a person belongs to a town within 150 yards of its anchor; a flight master within 250 yards of an inn joins it (Lakeshire, Theramore, Ratchet stand 185-225 yd away).
- No cap on the trip to a class trainer: it happens when a rank is learnable and affordable with auto-train on, Classic's own condition. The climb is measured, not tuned (#494).
- The emissary page keeps today's « the zone has a faction » rule (a carry-over, not tied to a person).
- The training dummy and the PvP quartermaster stand in the capitals only (the dummy is a stated departure: Classic has none).
- A town's name is the nearest flight node's place, the capital's English name, else the anchor person's name. Only the hero travels to train; partners' spells come with their level.

## Open
- The importer should name the inns' subzones (towns without a flight node show the innkeeper's name), and the emissary page should be tied to a person: both follow-ups to be filed as issues by the pipeline's reviewer (the builder has no `gh`).

## Measured
The pipeline's climb (8 seeds, solo, auto-travel) and zone blocks, this branch against its base `b2d292b`:

| | base | branch |
|---|---|---|
| Climb 1-60, simulated, hours at ×1 | 264.7 h (reached level 54.5) | 269.5 h (reached level 55.1), +1.8 % |
| Climb at the zones' rates | 365.5 h | 370.7 h |
| Levels 1-10, minutes per level | 29.7 | 29.8 |
| Levels 11-20, minutes per level | 139.2 | 145.4 (+4.5 %) |
| Levels 21-30 | 217.5 | 238.5 (+9.7 %) |
| Levels 31-40 | 391.6 | 386.7 |
| Levels 41-50 | 497.2 | 499.3 |
| Levels 51-60 | 560.3 | 558.3 |
| Halfway level (by time) | 40.0 | 39.6 |
| Nights the Forge left a worn item unpaid | 1 | 3.6 a seed |

- Beyond the noise: `climb.mount.gain` (-0.06 → -0.04 share) and, in `zone`, `zone.solo.sinks` (0.09 → 0.15 share) and `zone.solo.out10` (0.58 → 0.92 per 10 min). Nothing else moved.
- The slowdown sits in levels 11-30, where the class trainer's town is farther than the inn: the trainer trips are new walks. The levels 1-20 band as a whole goes from 168.9 to 175.2 minutes (the two brackets summed) (+3.7 %).
- **The share of the time spent on trainer trips**, read by hand off `climbSeed` (the climb's own pilot, seeds 1-4, 60 simulated hours each, a trip counted once per night, out and back): 3.3 %, 3.2 %, 18.3 % and 3.8 % of the time overall; over levels 1-20 alone, 5.0 %, 4.4 %, 7.5 % and 3.0 % (mean ≈ 5 % of the band, which fits the +3.7 % of its minutes above). Seed 3 is the outlier (35 trips, 11 h: its class trainer's town is far from the inns it sleeps in). Measured on this branch only (a hand script, not a block of the report: the base has no trip), the `trainTrips` stat counts the trips.
- The « Des sorts t’attendent » line is gold for a trainer trip (plan step 5), dim for the trip to a home town in another zone.
- Reported, not tuned (#494): no number was changed to hide it.
