## Summary
- Towns of the world (`src/sim/towns.ts`): each inn, each flight master's camp and the six capitals, with the people who stand in them. Nothing reads them yet (steps 2 and after).
- `CONFIG.towns`: `peopleYd` 150, `joinYd` 250.
- Home and the night's town (step 3): `homeTown` / `townNameOf` (`zone/walk.ts`), `ZoneState.town` saved as the outing's `town` (no bump, sanitized: `town:…`, at most 64 characters; a stale id loads as none), `homeSpot` and `standAt` read the towns, the sim's chat lines name the night's town. A town of another zone is named only: the leg to it comes with step 5.
