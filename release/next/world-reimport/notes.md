## Summary
- Noth the Plaguebringer's Cripple (29212) moves from his boss list's `left` to `scripted` (`tools/import-cmangos/bosses/naxxramas.json`): CMaNGOS casts it on the raid on a spell hit of each Blink's leap (`boss_noth.cpp` 204-208), not on a timer. The importer now writes the spell into `world.json`. Nothing casts it yet: #36's `noth` encounter script will, right after each Blink.
- `world.json` re-imported. Its only change is `spells.29212`.

## Decisions
- #36: the owner chose B, « ship the Blink's threat wipe and Cripple together »: the world change comes first, from a session on his machine (no runner has the CMaNGOS dump), then #36's builder casts Cripple.

Refs #36
