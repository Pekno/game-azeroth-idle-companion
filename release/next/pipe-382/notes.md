## Summary

Closes #382. In an Alterac Valley fight, every NPC of the hero's own side seated in it is drawn behind his party (render only, `src/render/bg-scene.ts`): life bar, no name, no target frame.

## Decisions

- Every own-side NPC is drawn (the owner's « Draw them all », 2026-12-14).
- The bowmen (guards) are ranged and stand at the back; the general, captain and marshals stand nearest the enemy.
- They use the raid crowd's three back rows; capacity 33 against a maximum of 8 seated, so none is dropped.
- Full brightness (no crowd shade); view only, no sim, save or fingerprint change.
