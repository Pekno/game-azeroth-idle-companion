## Summary
- The hero's frame name plate is now dark and translucent (`NAME_BAR.self`, `rgba(0,0,0,.55)`) instead of the friendly blue. Every texture and every other frame's plate is unchanged.

Closes #53

## Decisions
- The owner, 2026-11-29: « just have a darker opacity background for the player », on the player's frame only (the first build, which removed every texture, was stopped: « I just asked about the blue background color »).
- A third `NAME_BAR` entry (`self`) rather than a CSS rule on `#unit > .tnb`, to keep every plate colour in one function.
