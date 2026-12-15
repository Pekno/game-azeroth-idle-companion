## Summary
- The zoomed zone map gets one mark per dock of the hero's side (boat, zeppelin, ferry), a tooltip with each crossing and its ride time, and a legend row for the nearest dock.
- The marks are off (`DOCK_MARKS = false`) until the client's ship and zeppelin icons are pixelized (local step), so the player sees nothing yet.
- Docs: world map page, transports page, decisions.

Refs #416

## Decisions
- (Game Designer, autopilot, #416) No minimap marks; only the hero's side's docks; shown on any zone picked; docks with the same name or under 0.03 of the picture apart are one mark; the mark is read-only (no travel).

## Open
- The icons and the switch: the local step of #416, at `pipe:local`.
