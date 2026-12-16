## Summary

- A zeppelin is waited for on its tower: the group walks up the road to the dock's tower, goes in, the camera rises to the platform where it waits, then walks onto the zeppelin docked beside it; on the crossing the tower goes by and the camera comes back down (`src/render/dock-tower.ts`, `render/zone-scene.ts`, `render/walk.ts`).
- Two new baked sheets from the client's WMOs the terrain places at the zeppelin docks: `transports/13031.png` (`orczeppelinhouse.wmo`, Orgrimmar and Grom'Gol, turned to its door) and `13032.png` (`lorderonzeppelin.wmo`, Undercity), mapped by `tower:<dock>` kinds in `transports.json`; the zeppelin (3031) re-baked at 0.6, the Town's scale, with a `rail` mark.
- The sim's `DockView` (read-only) gains `from`, `into` and `dockAt`, which time the tower's steps. No balance or save change.
- The workshop gets a Docks tab: every dock's wait and crossing played by the game's own `drawZone`, with play, speed, a scrub bar and jumps to each step (boats included).

## Decisions

- Asked by the owner in a session (2026-12-16): « add an animation of the player going towards the zeppelin tower, entering it, then the camera should move up to show the top deck and your player waiting. Add this animation to the workshop so I can review it easily, same for the boat wait. » The boat's wait already plays on its pier; it is in the workshop as it is.
- Scale (the owner chose, of three options: « Yes do 2, as currently the tower is really small, and the zeppelin should support multiple people in real classic »): the towers and the zeppelin are at the Town's buildings' scale (0.6 of the heroes'), drawn at their baked size. The zeppelin (562 px) is wider than the view and cut at its edges; its deck holds the group. The camera's rise is the platform's height less the zeppelin's hover, about 160 px, so the group stands on the platform where it stands on the crossing; the scene's backdrop moves a quarter of it and the sky stays.
- The zeppelin comes in nose first from the left (the owner: « it would be better to have it come from the other way, this way you don't need it to flip ») and stops alongside the platform with its deck under the group, which needs no walk; its gondola's near side is drawn over the group's legs (the owner: « the character seem like pasted on top of the zeppelin and not really ON it »). The ship is unchanged: it still comes from the right, stern first, as it must come from the sea.
- The orc tower is baked from its door's side (yaw 90; the owner: « use the orientation that have a door »).
- The steps fit in the time before the zeppelin docks (2.5 s at least): a short wait plays them faster, and the group boards only once on the platform.
