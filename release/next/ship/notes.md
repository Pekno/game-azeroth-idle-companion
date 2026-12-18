## Summary

Closes #489
Closes #488

- A ship's dock is a pier now (`src/render/dock-pier.ts`, pure): the walk goes on up the road at its pace, the shore and the sea come into view with the land, and the group walks out along a 480-px pier to its end, where only the sea is in sight (the shore and its dither just past the view's left edge). The ship's way in takes 16 s (`shipPath`): it sails by small on the horizon, bow left, behind the group and out past the view's left edge. It turns about out of sight, then comes back near from the left at its full size, bow right, and eases alongside. The group steps aboard (1.4 s). At the far end the far pier glides in alongside and the group steps down onto it, then walks off onto the land.
- The group walks the pier's deck middle, behind its near posts: the pier's near half (`13057`, the same model cut through its middle by a new bake option, `near`) is drawn again over the group. Each post's ring is split: its back half goes under the pier, its front half over it.
- The shore goes by at the ground's paces: each band of the ground (0.8, 1, 1.3 of the road) has its own shoreline about the hero's column (`shoresAt`, `groundK`, `BANDS` moved to `stage.ts`). The water, the verge's dither and the surf (a new `shift` option of `shore-surf`) follow it, so the ground no longer slides at the water's edge. The near grass keeps 12 px off the water instead of a per-cell dither test, which flickered.
- The ship is baked at the Town's scale (0.6, like the zeppelin, 745 px), with `rail` and `hull` marks. Its bulwark (and the pier) are drawn again over the group's legs, so the group stands in the ship's waist.
- New sheets (pictures' store): the ship's far view `13034` (`kinds['ship:0']`, transportship.wmo at yaw 0), the pier `13056` (`kinds.pier`, the client's `darkshoredock01.m2`, pitch 12, `post` mark) and its near half `13057`. `transports.json` and the lock are rewritten.
- Three pixelfx effects (`fx/water/shore-surf`, `hull-wake`, `post-lap`, authored in the pixelfx library and synced) are played by `src/render/water-fx.ts`: surf at the shore, a wake along the hull, rings at the posts. They hide the land/water and water/hull seams.
- `shipScale`, `dockSurface`, `TRANSPORT_SCALE`, `WalkView.dock.sea` and `sailFrom` are gone. `scene.ts` `shrunk` is exported and generic (the far ship is the client's picture averaged down).
- The workshop's Crossings tab jumps to each of the ship's steps.
- The pier's near half covers the group only below its front feet line, its bollards whole: cut at the deck's middle, it hid the legs of a hero on the road's front line (the owner: « the character is IN the deck and not ON it »).
- Under a pier the water's ripples go by at the path's pace, as its posts do: each row went by at its own (0.8 to 1.3), so the water slid under the deck (the owner: « the water is sliding too fast instead of staying at the same place under the deck »). `WalkView.held` totals the road walked with the water held (eased as the pier comes into and goes out of sight), and `drawWater` takes it (`held`), so the ripples change pace without jumping. Measured walking out along the pier: before, the water under it moved 402 px for the deck's 320; after, 1 px for 1 once the shore is past the view's edge.

## Decisions

- The owner, 2026-12-17 (#489): « Water is coming into view, rather than the player going near the water. There is no visible deck, the chracter should go on the deck to get aboard the boat. Boat should be the same size as the rest like town building, zepplin, ect... […] have it come from further away in the background towards the coats, then do a turn and arrive at the deck the way it should depart, point towards the sea. » On the first build: « The boat size is great, the water effect also! First issue I see is the Z-index the player appear in front of some of the deck's pillars, same for the water effect that is going through it. Also be carefull to remove the assets near the water shore as they tend to flicker on screen, also there should be a slight parallax issue […] », then « have the deck be as long as needed to have the player stand on the deck with only water in view, no shore, and have the boat come in background past the player to the other side of the screen, and come back facing the other direction bigger near the deck, this way it would look like it turned outside of the view », then « Don't make the boat get bigger, and shorten the deck ». Recorded in `docs/design/decisions/zones-and-quests.md`.
- One pier for every port: the Darkshore dock section. The Classic root has no `horde_goblin_docks.wmo` (its export fails), and the other candidates (Redridge's, Menethil's) read as a fence side-on. Pitch 12 shows the planks without the deep perspective of pitch 30.
- The ship's deck mark was raised (392 to 384 at scale 0.6), and the group stands 14 px over the pier's line, so a 20-px hero shows over the bulwark.

## Rejected

- The ship turning about in view through five baked angles (yaw 0, -45, -90, -135, 180): built first, replaced by the turn out of sight at the owner's word. Its three middle views are gone from the sheets.
- A ship scaled down to fit the view (the old `shipScale`): the owner wants it at the Town's scale, cut at the view's edges like the zeppelin.

## Open

- In the workshop, a jump after the landing rebuilds the view, so « Off along the pier » shows no far pier or ship. Continuous play keeps them. This is a workshop artefact, not the game.
