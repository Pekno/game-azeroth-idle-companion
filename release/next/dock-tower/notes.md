## Summary

- A zeppelin is waited for on its tower: the group walks up the road to the dock's tower, goes in, the camera rises to the platform where it waits, then walks onto the zeppelin docked beside it; on the crossing the tower goes by and the camera comes back down (`src/render/dock-tower.ts`, `render/zone-scene.ts`, `render/walk.ts`).
- Two new baked sheets from the client's WMOs the terrain places at the zeppelin docks: `transports/13031.png` (`orczeppelinhouse.wmo`, Orgrimmar and Grom'Gol) and `13032.png` (`lorderonzeppelin.wmo`, Undercity), mapped by `tower:<dock>` kinds in `transports.json`.
- The sim's `DockView` (read-only) gains `from`, `into` and `dockAt`, which time the tower's steps. No balance or save change.
- The workshop gets a Docks tab: every dock's wait and crossing played by the game's own `drawZone`, with play, speed, a scrub bar and jumps to each step (boats included).

## Decisions

- Asked by the owner in a session (2026-12-16): « add an animation of the player going towards the zeppelin tower, entering it, then the camera should move up to show the top deck and your player waiting. Add this animation to the workshop so I can review it easily, same for the boat wait. » The boat's wait already plays on its pier; it is in the workshop as it is.
- The towers are drawn at the zeppelin's own scale (both baked at 0.3 of the heroes'), so the zeppelin docks at a platform of the right size; the camera's rise is the platform's height less the zeppelin's cruise (`HOVER_PX`), about 40 px, so the group stands on the platform exactly where it stands on the crossing.
- The steps fit in the time before the zeppelin docks (2.5 s at least): a short wait plays them faster, and the group boards only once on the platform.
