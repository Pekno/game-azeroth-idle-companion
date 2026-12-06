## Summary

- The guild calendar plans a « Soirée JcJ » (Arathi Basin) beside a raid night: same 3 h window, one event a day whatever its kind, one weekly budget a member, the sign-ups leaning on each member's mind (#244).
- At the hour the hero queues by himself, match after match, with the signed-up guildmates online; « Pas ce soir » and « Arrêter la soirée » are the ways out. Away, the catch-up plays the same rule with real matches, and the nights past the 8 h cap too (3 at most).
- Every night writes a result on its event (matches, wins, honor, marks, renown, who came, who shone), read on the calendar's past day and as a block of the absence summary.
- Issue #235 (raid nights in absence) reuses `Game.night.kind`, `NightResult`, `OfflineReport.nights` and the `nights` phase.

Closes #245

## Decisions

- (Spec choice 1) A night past the 8 h cap is played all the same, alone, in date order, at most `CONFIG.calendar.awayNights` (3) an absence; the others are « Manqué ».
- (Choice 2) Real matches, never numbers, and no cap on a night's matches (#240's CPU figures said a night fits the bar; the measure below says otherwise, see Open).
- (Choice 3) The minds lean the sign-ups continuously: a battleground night × `min(1, 0.5 + s)`, a raid night × `min(1, 1.5 − s)`.
- (Choice 4) The present night starts by itself, with « Pas ce soir ».
- (Choice 5) The proposal during a night is accepted by itself; « Arrêter la soirée » is the way out.
- A night the player stopped stays stopped across a reload (`result.stopped`); the report's two names are picked among the hero and the guild members who came; a night with no match shows « ✗ » and its reason.

## Rejected

- A night's result by numbers (a formula in place of played matches) and a flat honor bonus for a night: a night pays what the same matches pay by hand.

## Measured

`npm run balance -- --blocks calendar --seeds 4` and `--blocks bg --seeds 4`, run on this branch only (4 seeds, a smoke test):

| Row | Value |
|---|---|
| A battleground night played away (Arathi Basin) | 7.8 matches, 14.0 guild members a match on the hero's team |
| Honor an hour of that night | 5,245 |
| `bg.60.*.honorH`, hand-queued, one match plus the road in between (Druide / Prêtre / Mage at 60) | 3,930 / 4,201 / 3,870 |
| CPU of an absent night's catch-up | 12.9 s (the bar: 10 s) |
| Sign-ups, a battleground night alone in its week | 15.0 of 15 |
| Raid sign-ups with the minds' factor (first / second event, at the night's open) | 21.0 / 23.0 |

The pipeline's side-by-side run of `calendar` and `bg` (same seeds, base `c285398` against this branch):

| Row | Base | This branch |
|---|---|---|
| `calendar.signups.first` (raid, players) | 29.0 | 21.2 (-27.0 %) |
| `calendar.signups.second` | 31.0 | 23.2 (-25.3 %) |
| `calendar.signups.secondPlanned` | 19.6 | 14.7 (-25.1 %) |
| `calendar.second.strangers` (seats) | 0.89 | 2.18 (+143.5 %) |
| `calendar.planned.strangers` (seats) | 1.08 | 2.58 (+139.5 %) |
| `bg` block | 78 metrics, none moved beyond the noise | |

The raid sign-ups fall by about a quarter with the minds' factor (choice 3), more than the plan's « a little »: the sign factor for a raid night is `min(1, 1 + base − s)`, so only JcE-minded members keep their full chance. Recorded, not tuned; the `raid` block at the cut shows the effect on the raid itself. The `bg` block is unchanged, as expected (a headless game has no clock, so no night).

The night's honor an hour (5,245) stands beside the hand-queued `bg.60.*.honorH` above.

## Open

- The catch-up of an absent night costs 12.9 s of CPU on this run, above the spec's 10 s bar (the #240 figures said 4 to 9 s); a long absence with three such nights could take about 40 s. No cap is built (the spec says never numbers, and the builder invents none). The lever would be to play only the first part of an absent window: for the owner to judge, as a new issue if wanted. The figure comes from a shared runner and four seeds, so it is noisy.
- The absent night's honor was not measured beside the absence's dungeons: the `offline` block that holds them is heavy and no run of both was made, so the comparison is open. A measure of the `offline` block on this branch against its base would settle it; for the owner to ask if wanted.
