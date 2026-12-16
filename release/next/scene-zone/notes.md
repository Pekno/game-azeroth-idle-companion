## Summary

- The road scene draws the zone under the hero's place in the world, not `player.zone` (which switches only in `landing()`, once every leg of a trip is done). Closes #475.
- `npm run walk-grids -- zones` writes `src/assets/zone-maps/areas.json` (42 KB, a managed file of the pictures' store): the zone of each 33-yard terrain chunk, from the MCNK's AreaTable id taken up its parents; read by `assets/zone-areas.ts` (`zoneAt`), fetched at boot by `main.ts` and the workshop.
- `render/scene-zone.ts`: `heroWorld` (the hero's world place on every leg of a route: walk, wait, ride, and the minimap's place otherwise), `stepSceneZone` (a border from the right that goes by with the road, a dithered fade for a jump, a snap after another scene), `drawMixed` (the new zone's scene on a layer cut to 2 px Bayer cells over the old) and `mixedNear` (each near piece from one zone).
- The minimap's title (`#loc`) names the zone the road draws (the owner, 2026-12-16: « Yes »); the minimap's picture and arrow stay the sim's zone's.
- The workshop's Zones tab, road view: « Cross into » a zone, « Walk across » or « Jump ».

## Decisions

- The owner, 2026-12-16: « rather display the zone the player is in based on his current location. This way it would be more dynamic, and nothing would be tied directly to zeplin or flight », with « a way to "blend" 2 zone by changing progressively the assets used and the terain colors ». He agreed to the moving border with a time cross-fade as the fallback.
- The blend is dithered, not an alpha cross-fade: the house's rule (`render/pixel.ts` `dither`: « Fades by dithering, never by transparency »). Every layer changes cell by cell across a 150 px band; the near pieces are each of one zone.
- No zone (the open sea, a capital, an area the world has no zone for) keeps the zone drawn last. The coast's water is the coast's zone, as the client files it.
- The data is a new file in an existing managed folder (`zone-maps/`), so the pictures' store needs no new path; it is not in the walk grids' file, so it builds in 6 s without the grids' 100 s build.
- A new zone is drawn once it held 600 ms (no flicker along a border); a ride across the sea places the hero on the departure dock for its first half and the arrival dock for its second.
