## Summary

- Noth's Blink wipes everyone's threat on him and Cripple (29212) falls on the raid right after (`boss-scripts/noth.ts`, a new `onFoeCast` hook of `BossScript`, a `noth` encounter in `CONFIG.raid.encounters`).
- Closes #36

## Decisions

- CMaNGOS `boss_noth.cpp` 210-220: `OnSpellCast` on any Blink calls `DoResetThreat()` (`modifyAllThreatPercent(-100)`); 204-208 casts Cripple after the Blink. Both are script actions, so the script plays them.
- Cripple ships with the threat wipe, per the owner's B answer.
