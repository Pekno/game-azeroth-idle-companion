## Summary

Part of #317

- The importer's `positions.noWay` drops a node's cluster nobody can walk to; Thousand Needles' Iron Deposit at (-5622,-2317) and Badlands' Purple Lotus at (-6583,-3132) are gone from the world.
- Foggy MacKreel's automatic link is an authored one in `tools/walk-grids/links.json` (new optional `fromZ` / `toZ` heights for an end).
- The walk grid has 2 automatic islands left (Azshara's two).

## Decisions

- The owner, 2026-12-13: « Ok for your 3 recommendations on #317, do them »: MacKreel keeps his link with its reason (a mounted jump from the Arathi side of the Thandol Span, warcraft.wiki.gg « Foggy MacKreel »); the two cliff nodes are dropped; Hederine places and Ogunaro Wolfrunner stay on their stand-in link until an import files them in their own zone.
- The drop is made on the finished clusters (the other clusters of both nodes are untouched), not by removing spawns before clustering, which would have moved neighbouring centres.

## Measured

- Automatic islands: 5 before, 2 after (Winterspring's Hederine places and Orgrimmar's Ogunaro Wolfrunner).
- World diff: exactly the two places gone (Thousand Needles' Iron Deposit lists 11 places instead of 12, Badlands' Purple Lotus 4 instead of 5), the other entries shifted by the array's removal; no item, display or picture field differs.
- MacKreel's link: from (-2225,-2450) to (-2357,-2423) at z 74.9, 18.9 s (132 yards).

## Open

- Filing the Hederine places and Ogunaro Wolfrunner in their own zone stays on #317.
