## Summary

- Removes `CONFIG.zone.far` whole: the monsters' damage by step (`damage`, `damageFrom`, `farDamageAt`, `farDamage`, `farSteps`), the gear's reach (`safe`, `safeSteps`, « Ton équipement tient… étapes », its red tick and tooltips) and the per-step rare roll (`rare`; all 39 zones have spawn points, so it never ran).
- `fightDamage(g)` and `restFloor(g)` lose their `at` parameter; `extrasFor(g, yd)` loses `absYd` and the zone state's `routeYd`, which only fed that roll.
- The balance report's « by gear » and class blocks no longer print or record the `safe` metric ("holds (steps)"); the pinned refs keep it as history.
- On a route `farSteps` was already 0: fights, rests and random draws are unchanged.
- Refs #514

## Decisions

- « Remove it entirerly, nothing is added flat on the route/step as it doesn't fit the game now. even bonus and malus » (the owner, #514, 2026-12-21).
- Kept: road chests and strangers rolled by yards walked, the death cap, the real rares at their spawn points.
