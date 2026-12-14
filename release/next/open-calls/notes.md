## Summary

- Records the owner's four answers of 14 Dec 2026 on the questions #24 left without an issue, in `docs/design/decisions/zones-and-quests.md`.
- `docs/content/flights.md` and the importer's comment name the core's real constant, `TAXI_FLIGHT_SPEED`, now read in CMaNGOS's public source; no number changes.

## Decisions

- Feathermoon's isle is reached by the ferry only by an Alliance hero (« Alliance: ferry only »): to build, #405.
- The dock's sea takes the client's own ocean texture: to build, #406.
- Thunder Bluff's lifts keep the one landing (« Keep one landing »): no issue.
- The flights' speed is checked against CMaNGOS's public source: `#define TAXI_FLIGHT_SPEED 32.0f` in `src/game/MotionGenerators/PathMovementGenerator.cpp` (commit `e3e1c6872e2e`), set by `TaxiMovementGenerator::Move`. It is the 32 yd/s the importer already used, under another name than the one recalled (`PLAYER_FLIGHT_SPEED`).
