## Summary
- The party frames and every pet frame draw no client texture and no name plate: portrait, level badge, name, bars and auras sit on the scene.
- The hero's frame sits on one dark translucent CSS panel (`.ubg`); `petTopPx` places the pet under it.
- The target frame is unchanged.

Closes #53

## Decisions
- The portrait's ring goes with the texture: a bare circle with a 1 px dark outline.
- The target's frame stays textured, with its red name plate.
- The pet frames (`#petf`, `pp<i>`) follow the party's rule: no backdrop.
- The blue name plate goes from the hero's, party's and pets' frames, as part of the "background" the owner asked to remove. This and the textureless frame are two **departures from Classic**; the reason is the owner's words (2026-11-29): « removing the background for groups and player frame, just have a darker opacity background for the player ».
- The hero's panel is alpha .6, the glance's anchor.
- `tools/workflow/scope.ts` lists `src/ui/unit-frame-layout.ts` with the other HUD files: `workflow-scope.test.ts` fails for any `src/` file no scope rule maps, and the new helper positions the hero's and pet's frames, so a change to it plays the on-screen e2e like `hud.ts`.
