## Summary

Closes #490

- The lift's car, landing and a new top walkway are baked at the Town's scale (0.6, like the zeppelin and the ship): `transports/360`, `10360` (yaw 219, the ramp side-on), `40360` (yaw 188.4, the client's two top planks seen side-on, the cliff to the car) and the near halves `20360` and `30360`, drawn again over the group. The bake's `near` option takes a model point `[x, z]` to cut through.
- The ride takes the client's own time: `tools/walk-grids/lifts.ts` reads `TransportAnimation.csv` (every Mesa Elevator moves 10 s between two 5 s waits), so every lift link of the grids is 10,000 or 10,033 ms instead of the distance at run speed (18.8 s at Freewind Post).
- The scene (`render/lift-ride.ts`, `render/road-water.ts`, `render/walk.ts`, `render/zone-scene.ts`): both stops are features of the road, walked to before the ride and left behind after it; the ride is the car leaving its stop out of the scene, the stops swapping out of sight (dithered) and the car coming in to the other one. The group stands on the car's floor, squeezed between its posts. Past the walkway's cliff end the near bands show sky, no land (`drawSceneDrop` in `render/scene.ts`): one cliff edge going by with the walkway (not leaned by band like a shore), painted in each zone's scene so a zone border dithers it too, the props whole on the cliff's side and faded out past it, over about a second, in eighths on the piece's own dither cells (a moving piece under the screen's fixed pattern flashed), and the zone's land far below, its ground hazed and its trees small (from the owner's review of the first build).
- The dithers (`drawMixed` in `render/scene-zone.ts`, `ditherOver` in `render/scene.ts`) lay nothing when they keep no cell: a `destination-in` fill of an empty path masks nothing, so the incoming layer showed whole for a few frames, the next zone as a lift set off, the landing at the swap's start (found by recording the ride frame by frame after the owner saw it flash).
- `heroRideAhead` now leads a descent too (the walkway comes up the road).
- The workshop's Crossings tab: the lift jumps follow the new steps.

## Decisions

- Scale, ride time, floor, overlays and the walkway in the air: the owner on #490 (« as the zeplin, boat, town building, ect... it scale should be the same as them », « the lift in itself should go faster, like in classic », « the chracter should be properly set on the surface of the lift, on not over it », « when going DOWN, you should see the lift's deck, in the air (...) there shouldn't be any land beneath it »). Recorded in `docs/design/decisions/zones-and-quests.md`.
- Classic's time is the client's transport animation, not a guess: the same 30 s cycle (two 5 s waits, two 10 s moves) for every Mesa Elevator. Only the move is the ride; the wait at the stop is not played (the sim had none for lifts, and this branch does not add one).
- The car leaves and comes in out of the scene's frame, rather than rising in place over a fading scene (#323): at the Town's scale a 130-yard rise is out of any scene, and the stops change while nothing is in sight.
- The top stop is the client's own walkway (`elevator0` of the Thousand Needles elevator WMO), not a drawn one. One walkway and one landing for every lift (Thunder Bluff's towers hold the same pieces), as #323 decided for the landing.

## Rejected

- Baking Thunder Bluff's top platform (image 3 of the issue) on its own: it is part of `thunderbluff/lowermesac.wmo` and `midmesaa.wmo`, huge models whose elevator pieces are the Thousand Needles ones; the one walkway serves every lift, as the one landing does.

## Open

- While the walkway is in view, the scene's sky may change mid-ride: the scene's zone border follows the hero's place (an existing mechanism of the road scene). Not changed here.
- The workshop's jumps right after a ride start a fresh view, so the stop left behind is not drawn there (the game's continuous walk draws it); played continuously it is.
