## Summary

Closes #487
Closes #406

- The road's water (the swim and a ship's dock and crossing) wears the client's own liquids: `lake_a` for lakes and rivers, `ocean_h` for the sea (`LiquidType.csv`), 30 frames each, cut by `client:pixelize` to 64 × 64 in 4 grey levels (`liquids` in `client.json`), laid in perspective and animated (`src/render/water.ts`).
- Each zone has its own near and far water colours (`waters` in `client.json`): the client's midday `River/Ocean Close/Far` colours (`LightData.csv`) of the light whose sphere holds the zone's middle (`Light.csv`), otherwise the continent's global light (`tools/lib/water.ts`). The depth is the colour: near at the shore, far 40 yd out.
- The shore is a 6-yd Bayer dither, never transparency. The scene behind is never clipped. The far bank's props are redrawn smaller and paler by steps as the hero swims out (down to 0.47 at 60 yd), each piece whole.
- `drawSeaGround`, `drawSceneSea` and the flat colours of `road-water.ts` are gone. `bayerAt` moved to `render/pixel.ts` to be shared.
- The pictures' lock is rewritten (`client.json` gained `liquids` and `waters`); the branch holds the import lock.

## Decisions

- The owner, 2026-12-17, on the flat band: « the water pixel art is ugly, secondly it breaks everything, the tree are cut in half, there is no more background… It should be progressive where the water get deeper and deeper, and trees in background should be smaller and further away », then « yes, open the issue and build it, docks too ». Recorded in `docs/design/decisions/zones-and-quests.md`, beside #406, which this builds.
- The far trees are the client's own pictures, area-averaged down (the method of `ui/dock-icon.ts`). The flora atlas holds each piece at 3 sizes within 15 %, too close together for a receding bank.
- The colours come from the client's lights, not picked by hand. The textures are grey in the client, which tints them with exactly these colours.

## Rejected

- Fading the coast tiers by dither: it gave a screen-door look on the trees. Whole pieces at size steps read better.

## Open

- #488: at the end of a boat crossing the sea eases out under the ship, which then stands on land. This is the dock's existing arrival choreography, kept as it was.
