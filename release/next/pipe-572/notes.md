## Summary

Closes #572

- A fallen member (hero, mate, pet) stays on the spot they fell on, in the fight, after it and during the ghost run, and the fall plays there.
- After a wipe the monsters still standing walk off to the right (zone and arena); the killed ones lie where they fell.
- The same after a PvP wipe: the enemy players still standing walk off (mount, beast or on foot) without fading; those who only fled a long fight ride off and fade, as before.
- Battleground: a fallen member keeps the choreography's place, and the hero, whose fall takes the fight's scene with it, lies on the spot they were last drawn on and plays the fall there (`heroStands` / `heroLies`, `render/bg-scene.ts`). The enemy players and NPCs still alive on the hero's last fight frame walk off from their places, at the zone's wipe timing (`foesStand` / `foesLeave`).
- `GHOST_REACH_PX` sits in `walk.ts` beside the other road timings.
- The arena keeps its leavers: they walk on past the canvas’s right edge and are not dropped from the list, which only draws them off screen.
- No effect stays held at the old spot once the fight is over: the first frame without a fight stops the held loops and the casters' precasts (`FxDirector.step`), and the one-shots play out. The « two red glows » were not identified; the death screenshots show none.
- The road moment frame over the score board, fixed here too at first, is left to #588's rule (under every window and the veil), which landed first.
