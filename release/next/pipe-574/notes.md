## Summary

Closes #574

- A dead night elf (the hero or a mate) is drawn on the road as pixelfx's `arcane/spirit-wisp` instead of the tinted ghost body; the other races keep their ghost.
- New `src/render/ghost-wisp.ts` (one instance per ghost, one shared frame, released when no longer placed), used by the zone scene's two ghost draw sites. Render only.

## Decisions

- The owner, 2026-12-22: « Import the elf's wisp for when they are dead ». Played by the effect, not baked: display 1825's wisp is particles, which the bake does not draw.
- All night elves are wisps, mates included, found by the racial whose `world.what` is `ghostSpeed` (Game Designer, autopilot, #574).
- Each ghost has its own wisp: the hero's key cannot be a mate's, even with the same name (Game Designer, autopilot, #574).
- No facing and the effect's default `light`; the hero's yellow arrow stays above the wisp.
- Only the road draws a ghost body, so dungeons, raids and battlegrounds are unchanged and the changelog names only the run back.
- The player frame is unchanged: the portrait keeps the hero's face and the life bar reads « Fantôme » (Game Designer, autopilot, #574).
- `tools/workflow/scope.ts` has one line for `src/render/ghost-wisp.ts` (e2e `death-release`, `story-zone`, `wide`) that no plan step named: `workflow-scope.test.ts` requires a rule for every source file.
- « The UI and scenes topic page » of the plan is `docs/design/decisions/pictures-and-effects.md`.

## Rejected

- Baking display 1825 into a sheet: a dark square, or a 3-pixel dot with additive blending.

## Measured

- Render only: no sim, config or save change, no balance block.
