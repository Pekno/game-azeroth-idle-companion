## Summary

- A planned raid night whose hour falls in an absence is played by the catch-up as a real raid on the live code (inside the 8 h cap and in the `nights` phase past it), its result kept on the calendar event, and reported in the return summary and on the calendar's past day (`Closes #235`).
- A present player is unchanged: the raid is still launched by hand. No `CONFIG` number moves.

## Decisions

- The owner, 2026-12-04: « resolved by the simulation alone with the report on how your guild performed for the event »; no flat presence bonus. Approved 2026-12-12: « a real run, if the measure fits ».
- Six choices: a real run on the live code; lock, wipes and wear as live; the guild's loot rule and the player's roll policy as live (« Je décide »: the timer lets pieces go, counted in the report); any raid `raidBlock` allows; a block a night in the summary and on the calendar's past day; measure, don't tune.
- One line more than the mock, asked by two advisors: « Réparations à prévoir » (the repair bill the night added), and the event pane states the stakes (the raid plays alone, lock, wear and loot as live).
- The docs that said « never a raid in absence » now say « except a planned raid night ».

- The owner, 2026-12-13, on the 24.1 s of CPU against the 10 s bar (4.6 to 9.4 s for one raid alone on his PC, up to 3 nights caught up): « Keep the real run ». The bar is a reported measure, not a condition: `calendar.raidNight.cpuMs` stays in the report as information, `awayBarMs` as its reference line.

## Rejected

- A result by a formula in place of a played raid; a flat bonus for being present.

## Measured

`npm run balance -- --blocks calendar` (12 seeds, Molten Core, the raid block's guild of 40 at 60), an absent raid night beside the same night present:

| | away | present |
|---|---|---|
| bosses down | 9.4 | 8.8 |
| wipes | 0.4 | 0.7 |
| CPU of the catch-up | 24.1 s (bar 10 s) | n/a |

The `calendar` block took ≈ 280 s of compute for the whole run.

## Open

- Nothing for the owner. `tests/e2e/offline.spec.ts` does not show a raid night's report (the e2e step seeds the event and reads the calendar's pane); the absence summary's raid block is covered by the unit tests and QA.
