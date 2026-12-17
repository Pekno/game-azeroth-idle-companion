## Summary

Closes #489
Closes #488

- A ship's dock is a pier now (`src/render/dock-pier.ts`, pure): the walk goes on up the road at its pace, the shore and the sea come into view with the land, and the group walks out along the pier to its end. The ship sails in from the horizon over 16 s (`shipPath`): small past the view's right edge, along the coast bow left, then it turns about through five baked views and docks bow right. The group steps aboard (1.4 s). At the far end the far pier glides in alongside and the group steps down onto it, then walks off onto the land.
- The ship is baked at the Town's scale (0.6, like the zeppelin, 745 px), with `rail` and `hull` marks. Its bulwark (and the pier) are drawn again over the group's legs, so the group stands in the ship's waist.
- New sheets (pictures' store): the ship's views `13034`-`13037` (`kinds['ship:<yaw>']`, transportship.wmo at yaw 0, -45, -90, -135) and the pier `13056` (`kinds.pier`, the client's `darkshoredock01.m2`, pitch 12, `post` mark). `transports.json` and the lock are rewritten.
- Three pixelfx effects (`fx/water/shore-surf`, `hull-wake`, `post-lap`, authored in the pixelfx library and synced) are played by `src/render/water-fx.ts`: surf at the shore, a wake along the hull, rings at the posts. They hide the land/water and water/hull seams.
- `shipScale`, `dockSurface`, `TRANSPORT_SCALE`, `WalkView.dock.sea` and `sailFrom` are gone. `scene.ts` `shrunk` is exported and generic (the far ship is the client's picture averaged down).
- The workshop's Crossings tab jumps to each of the ship's steps.

## Decisions

- The owner, 2026-12-17 (#489): « Water is coming into view, rather than the player going near the water. There is no visible deck, the chracter should go on the deck to get aboard the boat. Boat should be the same size as the rest like town building, zepplin, ect... […] have it come from further away in the background towards the coats, then do a turn and arrive at the deck the way it should depart, point towards the sea. » Recorded in `docs/design/decisions/zones-and-quests.md`.
- One pier for every port: the Darkshore dock section. The Classic root has no `horde_goblin_docks.wmo` (its export fails), and the other candidates (Redridge's, Menethil's) read as a fence side-on. Pitch 12 shows the planks without the deep perspective of pitch 30.
- The turn uses negative yaws: a positive yaw turns the stern toward the camera, and the owner asked for the bow first.
- The ship's deck mark was raised (392 to 384 at scale 0.6), and the group stands 14 px over the pier's line, so a 20-px hero shows over the bulwark.

## Rejected

- A ship scaled down to fit the view (the old `shipScale`): the owner wants it at the Town's scale, cut at the view's edges like the zeppelin.

## Open

- In the workshop, a jump after the landing rebuilds the view, so « Off along the pier » shows no far pier or ship. Continuous play keeps them. This is a workshop artefact, not the game.
