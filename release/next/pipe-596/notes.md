## Summary

- `dungeon-loot.spec.ts` no longer depends on where the bodies fall: it folds the damage meter with its « – » and aims at any uncovered pixel of a fallen monster. What it checks is unchanged.
- Cause: since #569 the seed's first looted fight leaves one loot spot only, on the right of the scene, under the damage meter.

Closes #596

## Open

- Bug, to file as a `bug` issue: a fallen monster can lie under the damage meter, or past the scene's right edge, where it cannot be right-clicked.
- Follow-up in `tools/workflow/scope.ts`: add `dungeon-loot.spec.ts` to the e2e scope of the sim changes that shift fights (#569 landed without playing it).
