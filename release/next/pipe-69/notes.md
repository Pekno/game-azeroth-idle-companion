## Summary
- An enemy's Blizzard (or any foe's rain channel) is one storm, not one per damage tick.
- Ground areas over the pack or the party keep the spot they first drew at, instead of following the bodies each frame.
- A member's channel (the hero's or a partner's Blizzard): the sim writes its ticks as `periodic` records, which only drop the ice on the body struck and never start an area, so the cast's one held area is the storm. The `rain` case now also skips a channel's `hit` ticks (same guard as the foe branch), should a tick ever arrive as a blow. A test plays a member's channel of four ticks: one area id.
- Director: a held Blizzard area is one instance across frames (`fx-director.test.ts`).
- Not done: the on-screen check at 1152 and 1512 wide and a PvP-mage fight in `sim/pvp.ts`; the pin is read only from the render frame, no sim file changed.
