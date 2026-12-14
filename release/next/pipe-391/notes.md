## Summary
- `#loc` shows the battleground's name from `bgStart` to `bgEnd`, then the zone's again (src/ui/app.ts). A reload mid-match boots in the zone (match not saved).
- Checked: the minimap canvas still scrolls the queue zone's map during a match (documented in docs/ui/hud-and-road.md); not changed.

Closes #391
