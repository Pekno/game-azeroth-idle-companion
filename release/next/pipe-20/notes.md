## Summary

- New `bake:models -- --glues --marks [--only <scene>]` flag: rewrites `sheets/glues.json`'s marks and hero point from `tools/bake-models/glues.json` with no render (`glueInfoOf`).
- The dwarf scene's hero foot point moves from x 252 to x 280, so the dwarf and the gnome no longer hide the Ironforge gate's door. Camera and picture are not re-baked; the other scenes are unchanged.
- The hero stays at ×3.
- The managed `glues.json` is updated by the owner's `(local)` step (`--marks`, `assets:push`), so this is `Refs #20`, not `Closes`.

## Decisions

- The baked scenes' cameras: no re-bake, only the dwarf's hero point moves.
- The hero at ×3: kept, as in the zones; ×4 widens the pixel mismatch with the backdrop and pushes the head into the door.
- A true logout without a page reload: not done; the reload stays.

Refs #20
