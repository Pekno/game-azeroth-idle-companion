## Summary

- The minimap's click, the M key and the micro-button open the world map zoomed on the hero's zone (`heroMapZone`, `toggleWin`'s `mapZone` option), with no grow animation.
- The zoom bar's caption ellipsizes and carries a `title`.
- An e2e step in `walk-views.spec.ts` covers the three entries at both widths.

Closes #410

## Decisions

- M and the micro-button follow the client (Game Designer, autopilot, #410): the issue says they keep today's behaviour « unless the client does otherwise », and the client's M opens the current zone.
- A dungeon, a raid or a zone with no picture opens the world; a battleground keeps its match map.
- `__ga.toggleWin` without options keeps opening the world, for the tests.
