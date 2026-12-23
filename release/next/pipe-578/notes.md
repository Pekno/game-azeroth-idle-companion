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

The census comment of 2026-12-23 and spike 2's report are both on issue #578. The figures below come from them, the approved plan and the reviews. Of spike 2's pieces per scene, only « 5-13 trees » is copied.

| Zone | Placements | Distinct models | Covered by the flora atlas |
|---|---|---|---|
| Elwynn Forest | 14,865 | 399 | 13.1 % |
| Durotar | 18,470 | 773 | 6.4 % |

Shares of all the zone's placements by category:

| Zone | Bushes | Other | Trees | Rocks | Grass/clutter | Critters/birds | Buildings & props |
|---|---|---|---|---|---|---|---|
| Elwynn Forest | 39.7 % | 26.0 % | 19.7 % | 8.8 % | 3.4 % | 2.1 % | 0.5 % |
| Durotar | 38.4 % | 34.5 % | 15.2 % | 8.6 % | 0.5 % | 2.0 % | 0.8 % |

Each zone's top 15 models with their share of all its placements ([atlas]: already in a flora atlas):

| Rank | Elwynn Forest | Durotar |
|---|---|---|
| 1 | `elwynnbush09`, 2,387 (16.1 %) | `barrensbush03`, 1,058 (5.7 %) |
| 2 | `swampplant04`, 11.9 % | `strangleplant08`, 4.9 % |
| 3 | `elwynnwoodfence01`, 6.9 % | `strangleplant06`, 3.7 % |
| 4 | `elwynntreemid01`, 4.9 % [atlas] | `stranglethorntree02`, 2.5 % |
| 5 | `elwynnrock2`, 3.7 % | `strangleplant10`, 2.1 % |
| 6 | `elwynnseaweed01`, 3.0 % | `duskwoodbush03`, 1.9 % |
| 7 | `swampplant05`, 2.5 % | `durotarpalm03`, 1.7 % |
| 8 | `elwynntreecanopy02`, 2.3 % [atlas] | `duskwoodbush04`, 1.6 % |
| 9 | `elwynnrock1`, 2.3 % | `durotarpalm01`, 1.5 % [atlas] |
| 10 | `westfallbush01`, 2.3 % | `durotarbush01`, 1.5 % [atlas] |
| 11 | `elwynntreecanopy01`, 2.3 % [atlas] | `orcfence`, 1.3 % |
| 12 | `elwynntreecanopy04`, 2.0 % | `generaltorch01`, 1.3 % |
| 13 | `elwynnwoodpost01`, 2.0 % | `duskwoodbush02`, 1.2 % |
| 14 | `westfallfence`, 1.4 % | `kalidarbush04`, 1.2 % |
| 15 | `wetlandgrass02`, 1.3 % | `durotarpalm02`, 1.2 % [atlas] |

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
