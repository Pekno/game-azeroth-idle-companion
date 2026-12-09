## Summary

- The importer writes the world's `transports`: Classic's eight boats and zeppelins between the continents and the zones (docks with their zone and position, side, crossing time each way, stops and the dump's period), from the dump's `transports` and `gameobject_template` type 15 and the client's `TaxiPathNode.csv` / `TaxiNodes.csv` (`tools/import-cmangos/transports.ts`, `docs/content/transports.md`). Data only: nothing in `src/sim` reads it yet.
- Types in `src/content/types/transports.ts`, a strict validator `validate/transports.ts` (last in the list), tests in `tests/unit/content/transports.test.ts`.
- `world.json` gains only the new `transports` section (every other section is byte-identical, compared key by key).

Part of #306.

## Decisions

- The owner, 2026-12-09: « yes use real boats, and then real wait be added in 307, in the meantime it's instant boarding ». The period is imported now for #307.
- The cycle's origin is the arrival at `docks[0]`; the crossings and the stops fill `periodMs` exactly. #298's flat `seaMs` becomes `rideMs` of the transport the trip takes.
- A dock's side is the sides of the flight nodes within 600 yd; a crossing takes the sides every dock with a node shares (the Forgotten Coast has none).

## Measured

- The core's timing algorithm ported over the client's path nodes reproduces the dump's period within 0.1 s for all eight (the importer fails past 5 s).
