## Summary
- Towns of the world (`src/sim/towns.ts`): each inn, each flight master's camp and the six capitals, with the people who stand in them. Nothing reads them yet (steps 2 and after).
- `CONFIG.towns`: `peopleYd` 150, `joinYd` 250.
- Home and the night's town (step 3): `homeTown` / `townNameOf` (`zone/walk.ts`), `ZoneState.town` saved as the outing's `town` (no bump, sanitized: `town:…`, at most 64 characters; a stale id loads as none), `homeSpot` and `standAt` read the towns, the sim's chat lines name the night's town. A town of another zone is named only: the leg to it comes with step 5.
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
Asked of the pipeline (`.pipeline/measure.json`: `climb`, `zone`); the numbers go here once it answers.
