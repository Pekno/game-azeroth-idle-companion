## Summary

- Closes #242
- Warsong Gulch (`bg:2`) as a second rule set on the battleground engine: 10 against 10, two flags, first to three captures, from level 10 (a 10-19 bracket); orders by a click on a flag or the middle; windows, balance rows and e2e.
- The engine gained rule-given places, routes, moving aims, counters' names, pay, orders, draws and a first-seated player; Arathi Basin's matches are held by a pinned test written before the refactor.
- Caught up with the battleground nights (#245, landed first): a night's report adds up the rules' two counters (`feats`), and a Warsong Gulch night, which can now be planned, reads « Drapeaux » where an Arathi Basin one reads « Bases » (`nightFeatWords`, `src/ui/calendar-model.ts`).
- No save change, no import.

## Decisions

(Game Designer on the owner's behalf, pending the plan's approval, #242)
- No timer (patch 1.12), plus an **invented** safety cap at 2 h (`CONFIG.bg.warsong.capMs`): more captures wins, an equal score is a draw paid as a loss (1 Mark).
- The 10-19 twink share is 15 %, the 20-29 bracket's number (reused, invented).
- A capture pays two kills' honor of the hero's level and 35 reputation: recalled, not re-read from the core (`win`, `dropMs`, `respawnMs` too).
- The backdrop is Ashenvale for both sides.

## Measured

`npm run balance -- --blocks bg` (4 seeds a row, 22.5 s of compute, about the same as before the Warsong rows), Warsong Gulch:

| row | won | median min (p90) | past 30 / 60 min | capped | captures, returns | honor/h |
|---|---|---|---|---|---|---|
| 15 Druide | 25 % | 18.6 (26.7) | 0 / 0 % | 0 % | 1.8, 2.8 | 643 |
| 15 Prêtre | 50 % | 20.4 (26.0) | 0 / 0 % | 0 % | 2.0, 2.8 | 717 |
| 15 Mage | 75 % | 19.2 (25.0) | 0 / 0 % | 0 % | 2.3, 3.0 | 742 |
| 60 Druide | 25 % | 22.8 (45.3) | 50 / 0 % | 0 % | 1.5, 6.3 | 2,664 |
| 60 Prêtre | 0 % | 22.7 (67.8) | 25 / 25 % | 0 % | 0.5, 6.8 | 1,793 |
| 60 Mage | 0 % | 21.2 (52.7) | 25 / 0 % | 0 % | 1.0, 6.3 | 2,793 |
| 60 Druide, Maîtrise 20 / 80 | 0 % / 50 % | 16.8 / 27.7 | 0 / 50 % | 0 % | 0.3 / 1.8 | 1,895 / 3,182 |

Four seeds a row is noise-level; nothing is tuned. No match reached the cap. Arathi's rows in the same run: level 25 won 75-100 %, level 60 won 25 % (4 seeds), side swap 47-50 %; they were not compared with main's here (the gate does).

## Open

- Level 60 Warsong wins sit low at 4 seeds (0-25 % for the three classes): a read for the owner on a larger run (`bg-full`, heavy, not run here).
