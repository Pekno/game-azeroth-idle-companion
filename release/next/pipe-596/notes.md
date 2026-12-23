## Summary

- `dungeon-loot.spec.ts` no longer depends on where the bodies fall: it folds the damage meter with its « – » and aims at any uncovered pixel of a fallen monster. What it checks is unchanged.
- Cause: since #569 the seed's first looted fight leaves one loot spot only, on the right of the scene, under the damage meter.

Closes #596
