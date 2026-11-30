## Summary

- The outing bar draws a quest as a stretch of road (giver's tick, segment, pin at the objective); on the objective the arrow walks it at `Σ got / Σ need` of the counted lines, never backwards, and the pin's tooltip lists each line's count.
- UI only: no sim, save or balance change.

Closes #55

## Decisions

- The whole quest moves the bar, not each line (Game Designer, autopilot, #55): the arrow only goes forward, the tooltip lists the lines.
- A drawn stretch with the arrow walking it, no ring on the pin (Game Designer, autopilot, #55): the bar and the scene tell the same story with the count the sim already holds.
