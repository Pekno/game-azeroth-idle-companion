## Summary

- Spike answer: **no**. Raw counted ADT shares of a zone's doodads, used as the flora pieces' weights, do not make Elwynn Forest or Durotar read more like themselves than today's hand-set weights (spike 2, one reading of its pictures, medium confidence). The hand-set weights stay.
- Docs only: the rejection is recorded and `docs/content/baked-sheets.md` says how the census was read. No game file, no picture, no store change.

Closes #578

## Rejected

- Raw counted ADT shares of a zone's doodads used as the flora pieces' weights (Game Designer, autopilot, 2026-12-23, #578).
  - A counted share treats every small rock or palm like a large one. One scene holds only 5-13 trees, so a model at 7 % of the spike's tree weight (Durotar's `tree01`) disappears.
  - Folding the missing models into the existing pieces removes signature pieces (`cactus01`).
  - Palms take 80 % of the tree weight the spike gave Durotar's pieces (810 of 1,012), probably from the coast.
  - The large rock pieces (60-90 px) change the picture far more than their share suggests.
  - Kept: draw cost is not an obstacle, and the counts can guide hand tuning (a floor for signature pieces, counting by sub-area or away from the coast, weighting by visible size).
  - Only the raw shares as weights are rejected, not the zone's real doodads in its scene. New evidence can reopen it.

## Open

- Left to the owner, as a possible `decision` issue (none is open yet, so there is no number): bake the zones' top models that have no baked piece (Elwynn's `elwynnbush09`, `swampplant04`, `elwynnrock1/2`, `elwynntreecanopy04`; Durotar's `barrensbush03`, the `strangleplant0x`, `stranglethorntree02`, `durotarpalm03`, the badlands cacti). The store cost of each piece is not measured; measure it before any build.

## Measured

The census comment of 2026-12-23 on issue #578 holds the full top 15 models per zone with their shares and atlas marks; spike 2's report there holds its pieces per scene and frame times. The top 15 lists are not copied here (only each zone's first and fifteenth model): the text of the census comment was not in the build's brief. Of spike 2's pieces per scene, only « 5-13 trees » is kept. The figures below come from the approved plan, the review and spike 2's spec (`tests/e2e/spike578.spec.ts` on `spike/578-2`).

| Zone | Placements | Distinct models | Covered by the flora atlas |
|---|---|---|---|
| Elwynn Forest | 14,865 | 399 | 13.1 % |
| Durotar | 18,470 | 773 | 6.4 % |

Shares of all the zone's placements by category:

| Zone | Bushes | Other | Trees | Rocks | Grass/clutter | Critters/birds | Buildings & props |
|---|---|---|---|---|---|---|---|
| Elwynn Forest | 39.7 % | 26.0 % | 19.7 % | 8.8 % | 3.4 % | 2.1 % | 0.5 % |
| Durotar | 38.4 % | 34.5 % | 15.2 % | 8.6 % | 0.5 % | 2.0 % | 0.8 % |

The first and fifteenth models of each zone's top 15:

| Zone | 1st model | 15th model |
|---|---|---|
| Elwynn Forest | `elwynnbush09`, 2,387 (16.1 %) | `wetlandgrass02`, 1.3 % |
| Durotar | `barrensbush03`, 1,058 (5.7 %) | `durotarpalm02`, 1.2 % |

Limits of the census: the zone is a rectangular box, so it takes in edges of neighbouring zones (Elwynn takes in Stormwind's and Westfall's); the categories come from the models' file paths, and « other » is large.

Spike 2's variants: **A** today's scene; **B** the counted weights; **C** the counted weights with the trees, bushes and rocks layer counts rescaled to the census's categories.

| Zone | B against A | C against A | Median frame at ×8, A / B / C |
|---|---|---|---|
| Elwynn Forest | close to a tie | worse | about 1.0-1.6 ms in all |
| Durotar | worse | worse | about 1.0-1.6 ms in all |

Today's layers in `flora.json`, which A and B use: the gap between two back-row trees is 30-64 px in Elwynn and 78-143 px in Durotar (a `[min, max]` distance, not a count); Elwynn has 12 bushes, 4 rocks and 80 grass, Durotar 8 bushes, 7 rocks and 55 grass. C's rescaled values are not copied.

B and C gave the pieces the same weights, below (the counts folded into the existing pieces; their sums are not the census's category totals). C also rescaled the layer counts:

- Elwynn: `treemid01` 893, `canopy01` 441, `canopy02` 448, `canopy03` 279, `pine01` 70, `bush01` / `bush03` / `bush04` 796 each, `rock01` 614, `rock03` 543, `stump01` 64.
- Durotar: `palm01` 440, `palm02` 370, `tree01` 70, `tree03` 132, `bush01` 394, `bush03` 192, `cactus01` 0.01, `rock01` 185, `rock04` 230, `rock06` 227, `rock07` 183.
