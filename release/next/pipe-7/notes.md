## Summary

- The guild window's third tab becomes « Calendrier » (replaces « Raid »): raid nights planned on real local dates up to 4 weeks ahead, optionally weekly; the signed-up members are online during the 3 h window (10 min lead), a chat line and a prompt offer « Lancer le raid »; a missed night is one line of the return summary.
- Refs #7 (step 10, the client's calendar frame as a skin, is `(local)`, so not `Closes`).

## Decisions

- A departure from Classic's client (Classic Era has no calendar), asked by the owner on 2026-11-11 (« you'd use the calendar to plan guild event »).
- Settled by the Game Designer on the owner's behalf (thread of 2026-11-30): real dates; the minimap's clock stays on game time (a click opens the calendar); a 3 h window with 10 min of lead; sign-ups by weekly budget (by tag) and loyalty, from the name's hash, no stream drawn; no reward of an event's own; the raid is launched by hand; the lockout is unchanged; one event a day.
- Taken by the plan: no raid icon exists, so a cell shows the raid's initials; the calendar is the hero's (beside `raidLocks`); the hour is a half-hour list, 21:00 by default; the sim learns the offset from the `planEvent` command; a weekly repeat is `at + 7 days`; the prompt shows once per event and session, between two steps or in Town; past events are kept 14 days, at most 40 events; the catch-up's slices also open the window (bounded, no raid starts there).

## Rejected

- The minimap's clock on real time (decided otherwise on 2026-11-29).
- A raid launchable only from an event.
- A « start now » shortcut.
- Mastery in the sign-ups.

## Open

- The dungeon night, with #4.
- Should the minimap's clock start from the real local hour? (asked on #7)
- Step 10, the `(local)` skin from the client's calendar frame.

## Measured

Left for the batch gate: the `calendar` block's planned against unplanned numbers, and `raid.full` against `raid.half` from the ref.

- story-dungeon: 5/5 green after hardening its two waits (the `#mapf` wait's `toPass` 90 s → 180 s, the `runs >= 1` poll given 60 s), before 4/6 on the branch in QA's gate. No assertion changed.
