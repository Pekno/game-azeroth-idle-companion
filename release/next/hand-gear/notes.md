## Summary

- The Hands tab's precast plays where the point is clicked: a staff in the cast pose and a shield in the channeling pose get their own point per race × gender (`staff`, `shield` in `src/render/hand-points.json`), set on the sprite, instead of the fixed `STAFF_CAST` and `SHIELD_HEAL` offsets added to the hand.
- The workshop's Pose select reads « cast » and « channeling »; the sheets' row keeps its name `heal`.
- The table carries the owner's tuned cast points; each entry's new points start where the offsets put them, so nothing moves in the game until they are tuned.
- Refs #575.

## Decisions

- The owner, 2026-12-25: « the gnome anchor point cast as a default offset even when I try to move it », and « the pose cast and heal are not correct, it's cast and channeling ». One offset for every race can't follow a gnome's staff and a tauren's, so the staff's and the shield's places are points of the table like the hand's.
