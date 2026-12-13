## Summary

Closes #236. Alterac Valley on the battleground engine: `bg:1` from level 51, 40 against 40, the general's death as the only end, the pay in honor, Marks and the two reputations, the tall map window. Steps 1 and 2 (the import) landed apart as `a5ca7222`.

- Refs #236 (step 3 of 12). `CONFIG.bg.av` holds Alterac Valley's numbers: its own 51-60 bracket, the core's clock, honor and reputation (re-read from `BattleGroundAV`), and the departures `bossSeats`, `crowd`, `hold`, `rushMarshals`, `longMs`. `officers` gains the two factions' emissary zone (Alterac Mountains).
- `bracketFor(def, level)` replaces the bracket index in `rollStranger` / `rollTeams`, the guild candidates, the calendar's sign-up count and the finder's text; Alterac Valley meets 51-60 with no twink, the other two are unchanged.
- `BgPlayer.feats` is a list (`BgRules.feats` a list of ids): Alterac Valley has four counters; the score board draws one column per counter.
- Step 4: the engine seats NPCs (`Match.npcs`, `BgNpc`, `BgRules.seats` / `blocks`, `bgNpcDead`); no battleground uses it yet, `bg/npcs.test.ts` tests it with a stub rule set.
- Step 7: Alterac Valley pays the hero's side, once per event and wherever he stands (`Match.av.paid`): a tower destroyed, the captain, the general, then at a general's death the end pay (towers standing, graveyards held, a captain alive) through the new `BgRules.ended` hook, which `bgEnd` calls for a match neither quit nor forfeited. Reputation goes through `rewards.ts` `repGain` (Diplomacy applies). `MatchView.av` carries the sides, each place's objectives and creatures, who stands there and the seats against a boss. `RULES['bg:1']` makes it queueable from level 51.
- Fixed a stall of step 6's picks found by the whole-match tests: a tower whose guards live was no target (only an assaultable one was), so nobody ever killed the guards and one tower burnt in four hours; a place of living enemy guards is now a target.

## Decisions

- Every NPC fight is real wherever it is on the map (the owner, 2026-12-13: « All real, as players' »); the seats against a captain or a general are `av.bossSeats` 15 (« 10+ checked by a spike »).
- No bound on the match's length, no troops, mines, turn-ins or summoned lords; killed guards and marshals stay dead, a saved tower's guards return whole.
- `crowd` 10, `hold` 2, `rushMarshals` 2 and `longMs` 30 min are invented departures, with their reasons in `docs/design/balance.md`.

## Measured

Step 9, `npm run balance -- --blocks bg`, the Alterac Valley rows (the Druide at 60, 2 seeds × 1 match a side, so a win rate is 0, 50 or 100 %: read the lengths and the pay, not the rates):

| Hero | Won | Length median / longest | Honor/h | Rep/h | Marks/h | Marshals at the general's death | Wipes at a general | CPU ms a game s | 3 h night |
|---|---|---|---|---|---|---|---|---|---|
| Alliance | 50 % (Horde 50 %) | 126.4 / 171.7 min | 2893.5 | 162.3 | 0.7 | 0.0 | 54.5 | 1.3 | 13.6 s |
| Horde | 100 % (Horde 100 %) | 61.6 / 119.0 min | 5129.5 | 474.9 | 2.1 | 0.0 | 38.0 | 1.0 | 10.9 s |
| Arathi Basin (same class, 60) | | | 3474.7 | 165.6 | 5.6 | | | | |

`bg-full` (8 seeds, `bossSeats` 10 / 15 / 20) is heavy and not run here; the cut's report measures it. No number is moved.

## Open

- Step 9: a match's `wipes` counts the fights begun at a general beyond the one that killed him, both sides' attempts together (the `bgGeneral` event fires at each begin): 38-55 a match. Whether that is attackers wiped or fights that only restart is for the owner to read from the real stats; `bossSeats` is the one line to move.
- Step 9: the beaten general's marshals alive at his death read 0.0 on every match (the spike's finding: a side kills a general with no marshal left).
- Step 9: a night's CPU is 10.9-13.6 s against the 10 s `awayBarMs` bar, which gates nothing: the bar is the owner's to move.
- Step 9: no match passed 4 h (longest 171.7 min); no general stayed alive in a row. The sample is 2 seeds a side. The Horde won 100 % of its own row and 3 of 4 matches overall (75 %), above the 70 % bar: the owner's call on whether it needs tuning (a larger sample first).
- Step 11: an NPC of the hero's own side that fights beside him is not drawn in this build (as strangers' pets are not): the enemy NPCs are, with the name and life of the one in front on its plate. Whether allied NPCs should be drawn is for the owner.
- The Horde's seller has 14 goods and Stormpike's 29: the dump gives 15 shared goods to Stormpike's standing only; the rewards read `pvp.factions` as they are, nothing changed.
