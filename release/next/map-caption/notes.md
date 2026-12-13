## Summary

Part of #356

- The world map's zone detail loses the flight-master lines and the trip line: they are the map's caption strip under its picture (`.wmstrip`), and the zone panel grows by the strip's height.
- At 1152 and 1512 wide the zone list shows seven rows on the hero's own zone (four before), and the detail no longer scrolls: the automatic-travel checkbox stays in view. The map picture keeps its size.

## Decisions

- Option A of #356 (the owner, 2026-12-13: « Ok for A on #356, do it »): the lines go under the map. The strip sits below the frame (no room inside it without shrinking the picture) and covers the top of the chat's help text while the window is open.

## Open

- The checkbox's label text « Voyager quand la zone devient trop facile », its tooltip and the flight masters' icon are not decided, still open on #356.
