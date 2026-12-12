## Summary
- `config/bg.ts` marks Warsong Gulch's numbers (`win`, `dropMs`, `respawnMs`, `captureKills`, `winKills`, `rep.capture`) as re-read from mangos-classic `BattleGroundWS`; no value moved. New `warsong.winKills: 1` (`BG_WS_NORMAL_WIN_KILLS`).
- A won Warsong match pays the hero one kill's honor of his level once, at the end, through a new optional rules hook `won` called by `bgEnd` before the event. A loss, a draw, a desertion and a forfeit pay nothing. Arathi Basin has no hook and is untouched.
- Closes #272

## Decisions
- The owner's feedback of 2026-12-12: the cap, the draw, the carrier and the three-place map stay; the re-read is done, no value moves, and the win pays `winKills`. Arathi Basin's win pays no honor, as its own numbers are not re-read.

## Measured
`npm run balance -- --blocks bg`, 12 seeds, honor an hour, base (step 1) then branch: Warsong level 15 Druide 448.9 / 448.9, Prêtre 526.5 / 567.3, Mage 501.7 / 527.9; level 60 Druide 1796.5 / 1796.5, Prêtre 2147.0 / 2147.0, Mage 2313.1 / 2348.3, Maîtrise 20 2558.2 / 2558.2, Maîtrise 80 2015.3 / 2073.6. Only the seeds that won move (one kill's honor per win); Arathi's rows are unchanged. I did not compute the standard error (4 matches a row): the move is information only, and I did not compare with dungeon honor/income.
