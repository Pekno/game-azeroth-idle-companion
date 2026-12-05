## Summary

- The battleground engine (`src/sim/bg/`) and Arathi Basin's rules on it: 15 against 15 at Classic's real time, five bases, first to 2,000; teams of strangers and the hero's online guildmates, twinks in the low brackets, picks by each player's PvP Maîtrise, fights at the places as real engine fights, graveyard waves, honor in a match, the queue and the deserter, the save field `bg.deserterMs`, the pilot's `bg` option, the `bg` and `bg-full` balance blocks.
- A new fight option `versus` (a fight between two groups of players with no favoured side), off everywhere but a match.
- Simulation only: no window, no chat line, no line for the player (#241 opens it). Docs: `docs/sim/battlegrounds.md`.

Closes #240

## Decisions

- Every fight of a match is a real engine fight, at most 5 a side at a place, the others waiting (spike 1: the « kill draws » rule named the engine's winner in 67 % of skirmishes, under the 80 % bar; a 5 against 5 costs 8-15 ms).
- `versus` for both sides (spike 2: the engine's party side won 62-68 % of even 5 against 5 fights with the hero always on it, a hidden presence bonus; with `versus` 44-50 %). No battle rez, Soulstone or threat-shed in a match.
- The queue's wait: 1 to 5 min of game time, uniform. The deserter: Classic's 15 min in its own field (the dungeon finder's 45 s is untouched). A tab closed mid-match: the match is lost, the hero is a deserter.
- The twinks: the spec's numbers (15 / 10 / 5 % of stranger slots at 20-29 / 30-39 / 40-49, gear score 2, both sides), not raised to be felt.
- The `bg` block is light in the gates (levels 25 and 60, three classes, 1 match a seed, the swap check at 100 seeds), `bg-full` heavy in the cut's full report.
- Classic's numbers are the spec's reading of CMaNGOS `BattleGroundAB`, not re-read from the source; they are flagged in `config/bg.ts`.

## Rejected

- A rule by numbers for the fights away from the hero (the kill-draws rule: 67 % agreement with the engine), a class × level table (≈ 500 invented numbers), a side constant.
- A flat presence bonus for the hero (the owner: « no flat presence bonus »).

## Measured

`npm run balance -- --blocks bg` (4 seeds a row, one match each, 17.9 s of compute; 4 matches a row, so win rates move by 25 points a match: read the rows as a smoke test, not a rate):

| Hero | Won | Length, min (p10-p90) | Deaths | Kills | In a fight | Honor/h | CPU a match | CPU 20 min road |
|---|---|---|---|---|---|---|---|---|
| 25 Druide | 75 % | 24.6 (24.5-26.9) | 3.5 | 12.5 | 5.8 % | 1,352 | 1,409 ms | 638 ms |
| 25 Prêtre | 50 % | 23.2 (7.2-26.6) | 4.0 | 13.3 | 8.7 % | 1,233 | 595 ms | 247 ms |
| 25 Mage | 25 % | 13.7 (13.4-28.0) | 5.3 | 10.0 | 6.6 % | 1,399 | 508 ms | 270 ms |
| 60 Druide | 50 % | 24.6 (24.3-26.4) | 9.0 | 29.0 | 10.7 % | 3,950 | 1,335 ms | 262 ms |
| 60 Prêtre | 50 % | 22.9 (11.8-27.1) | 10.5 | 29.5 | 12.8 % | 4,757 | 1,146 ms | 189 ms |
| 60 Mage | 25 % | 23.3 (10.1-26.0) | 8.8 | 22.5 | 13.7 % | 4,289 | 769 ms | 189 ms |

- The side-swap check of `versus` (party side's share of wins, 100 seeds): 3v3 at 25 48.0 %, 3v3 at 60 48.5 %, 5v5 at 25 47.0 %, 5v5 at 60 50.0 %. All within the bands (38-62 % and 40-60 %).
- The 60 bracket's win rate sits at 25-50 % over 12 matches: near a symmetric draw within the noise of 4 seeds; `bg-full` holds the real number.
- CPU: a match costs 2.5 to 6 times 20 min of the same hero's road, above the plan's target of twice. Per game second a match costs ≈ 0.4-1 ms of CPU, so ×8 holds with a wide margin (well under 250 ms per 8 game seconds). The fights were not thinned. The light slice is 17.9 s of compute, under the 120 s bound, so no seed or class was cut.
- Matches last 23-25 min at the median (Classic's 15-25 min); the p10 of 7-13 min is a one-sided stomp (a team holding four or five bases).
- The climb and the older blocks are measured by the gate against the base: `versus` is off outside a match and `bg` is forked last, so no difference is expected.

## Open

- Both sides casting battle rez and Soulstone in a match (Classic's truth) is left out: unmeasured, it could tip the fights. Worth a spike before #241 if the owner wants it.
- Whether the JcJ Maîtrise should be learned from a match (`learnFromPvp`): nothing learns from a match today.
- Whether the realm's honor floors need rescaling once `bg.<bracket>.honorH` is read: a 60 in a match earns ≈ 4,000-4,800 honor an hour here against the road's few hundred.
- #241 must show the deserter's countdown and « match lost » after a reload.
- The CPU of a match is 2.5-6× 20 min of road; the owner may want the fights thinned if a window runs several matches at ×8.
