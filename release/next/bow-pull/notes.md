## Summary

- A hunter with no opener to cast (below level 6, or with no mana) now pulls with his bow: `Fight.openPull` keeps the monsters idle until his first Auto Shot, hit or miss, then they walk in over `closeMs` like after any opener (#576 left him out).
- The estimate prices that pull too (`openerCast`: 0 s of cast, then the walk).

## Decisions

- The owner, 2026-12-27, playing a hunter: « ranged should be able to cast freely without being targeted for their first attack ». The bow is the fallback, after Aimed Shot and Arcane Shot.

## Open

- A hunter still gets one Auto Shot a fight before the dead zone, at any level: the walk (`closeMs`, 2 s) is shorter than a starting bow's reload (2.3 s). A longer walk is the owner's call.
- The estimate underprices a low-level hunter's solo fight, before this change as after it: 0.72 of the simulated life lost at level 3 on `main` (0.67 now), 0.94 at level 5 (0.92 now). It expects 15.1 s of fight at level 3 where the fights last 20.4 s (21.4 s now). Not fixed here.

## Measured

- Level 3 hunter, no pet, against a same-level plain creature: its first bite came 0.1 to 0.3 s into the fight in the two seeds read before the change, and comes at least 2 s after the first arrow now.
- 300 fights each on `main` and here, life lost: level 3 34.0 to 31.4 %, level 5 59.7 to 55.3 %, level 8 (Arcane Shot) unchanged at 86.1 %.
- 200 fights each at a walk of 2 / 3 / 4 s: 1 / 2 / 2 bow shots before melee; life lost 31.2 / 30.3 / 29.4 % at level 3, 86.6 / 82.7 / 65.6 % at level 8 (bare test hero, no gear or pet).
