## Summary

- The zoomed zone map's dock marks (built off by #416) are switched on: `DOCK_MARKS` goes, and the legend's nearest-dock row shows.
- Their icons are the game's own transport sheets, the boat (display 3015) and the zeppelin (3031), cut once into a 16 px thumbnail with a 1 px dark outline (`src/ui/dock-icon.ts`), since the Classic client has no ship icon for a map. No `client.json` entry, no `client:pixelize`, no `assets:push`.
- Tests: the thumbnails and the icon ids in `map-docks.test.ts`; an e2e per width on Darkshore (boat) and Durotar (zeppelin) in `walk-views.spec.ts`.
- Docs: the world map page, transports, the decision, the e2e and unit test lists.

Closes #416
Closes #460

## Decisions

- The picture (#460, the owner, 2026-12-15: « go with your recommendation on #460 »): the baked side-on boat and zeppelin, fitted into 16 px. The export holds no ship icon in `Interface/Minimap/POIIcons`, the minimap's object atlas (atlas 647) or `Interface/TaxiFrame`; its one zeppelin, `Vehicle-Air-Horde`, is a dark blob at 16 px.
- A 1 px dark outline round the thumbnail, so it sits on the map like the client's outlined icons. A thumbnail pixel shows when the sheet's pixels under it are at least 100/255 opaque, so the thin rigging fades rather than blurs.

## Rejected

- `Vehicle-Air-Horde` for the zeppelins: unreadable at 16 px, and no matching ship.
- A generic map icon (`poi-town`, a tinted taxi node): it does not say « boat », and #416's spike showed a stand-in beside the taxi icon hardly tells itself apart.
