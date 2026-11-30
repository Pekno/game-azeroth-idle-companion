## Summary

- A healer who survives a won fight resurrects the dead in place at Classic's price: a 10 s cast a body (it was 1.5 s for all at once), the hero first, the loot held until the last one stands.
- The scene lights the one body being raised; the outing bar counts the whole wait down in `m:ss` (ghost run, resurrection, a partner's ghost).
- No save field, no new picture, no new window.

Closes #6

## Decisions

- 10 s a body, from Classic's Resurrection, Redemption and Ancestral Spirit. `rezAt` 50 is kept from before this issue (one value for the ghost run and the rez). The cast is flat: no mastery, no haste, no mana.
- The druid's out-of-combat resurrection is the owner's difference with Classic, kept. The owner on this issue: « Death be punishing player more » and « you can just be resurected in place if the healer survives ».
- The corpse run (a real way back to the body) is issue #68's, already built, and untouched. A dungeon's or a raid's wipe keeps its own rules.
- The countdown is the whole wait (0:20 with two bodies, falling once to 0:00), not the cast under way; the light on each body shows the casts.
- Pets take no cast (they are not in `g.group`), get no light, and are revived after the phase as before.
- The tooltip's « Encore m:ss » is a snapshot at hover; the live number is the caption's.

## Rejected

- Classic's ×1.25 ghost speed: #68 decided the walking pace, and the owner asks for a costlier death.
- A `min(rezCastMs, ghostRunMs)` cap: an invented gate.

## Open

- A shallow death where the cast outlasts the ghost run (`ghostRunMs` under 10 s). From `ghostRoadMs` = `inn.walkMs` 2 500 + `zone.walked` (5 714 per walk step): figures on foot only (a mount or a night elf's ghost trait shortens both the walk step's increment and the run, so their counts are not derived here): at most one walk step (8.2 s) on foot. With several bodies the casts add up while one ghost run raises everyone. Accepted as Classic's rule, no cap.
- Healer groups move slower (8.5 s more per body). An issue is opened only if the batch's `zone-grouped` or `climb` shows a band beyond the noise.
- The plan's reload case "two down, reload mid-cast of the second" is not written, and cannot be: a reload rebuilds the group with `zoneGroupInit` (the hero and at most one companion; temporary partners do not survive a save), so with a rezzer alive at most one body can lie in a saved `fallen` state. Two casts in a row therefore never span a reload; the existing « a fallen member » case in `tests/unit/resume.test.ts` covers the saved wait (`z.t` kept, pile held). The multi-body cast is covered in `tests/unit/guild.test.ts`.

## Measured

- By arithmetic: 10 s against 1.5 s, 8.5 s more per body raised by a healer; 20 to 30 s of standing with two or three down.
- No balance block at this member's gates: the batch gate runs the climb once and its difference is shared with the batch's other issues.
- The `offline` block was not run; it plays the same deaths. No deaths-per-hour figure of a healer group is taken here, the batch's `zone-grouped` block gives one when it exists.
