## Summary

- Every timed pause out of combat now regenerates life and mana tick by tick (`standsStill`, `sim/zone/step.ts`); the loot window's lump at closing is gone.

Closes #571

## Decisions

- The owner (#571): « the regeneration / Healing shouldn't be stopped as a real action in Wow Classic, the game doesn't realy stop, it's mainly for the user to read, act… ».
