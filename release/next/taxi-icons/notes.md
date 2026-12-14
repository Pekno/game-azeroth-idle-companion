## Summary

- The world map marks a zone's flight masters with the client's own taxi-node icons (`taxiKnown` = `ui-taxi-icon-white.png`, `taxiUnknown` = `ui-taxi-icon-gray.png`, 16 px native) instead of one dimmed winged boot with a green halo; the caption strip gives each master its own icon and the legend's « Maître de vol » row shows the icon the map draws.
- The minimap's winged boot (`townFlight`) stays the flight master's service mark (Town, « Voyager ici », tracker, the strip's heading).
- Closes #371

## Decisions

- Only white (known) and gray (unknown) are mapped: the map has no « the node the hero stands at » state, so green, yellow and red are left out.
- The client's taxi icons are boots (a white one, a dark one), not round dots; they read at native size on both widths, so nothing is scaled.
