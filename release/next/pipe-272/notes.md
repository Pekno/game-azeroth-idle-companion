## Summary
- `config/bg.ts` marks Warsong Gulch's numbers (`win`, `dropMs`, `respawnMs`, `captureKills`, `winKills`, `rep.capture`) as re-read from mangos-classic `BattleGroundWS`; no value moved. New `warsong.winKills: 1` (`BG_WS_NORMAL_WIN_KILLS`).
- A won Warsong match pays the hero one kill's honor of his level once, at the end, through a new optional rules hook `won` called by `bgEnd` before the event. A loss, a draw, a desertion and a forfeit pay nothing. Arathi Basin has no hook and is untouched.
- Closes #272

## Decisions
- The owner's feedback of 2026-12-12: the cap, the draw, the carrier and the three-place map stay; the re-read is done, no value moves, and the win pays `winKills`. Arathi Basin's win pays no honor, as its own numbers are not re-read.

## Measured
`npm run balance -- --blocks bg`, 12 seeds, honor an hour, base (step 1) then branch: Warsong level 15 Druide 448.9 / 448.9, Prêtre 526.5 / 567.3, Mage 501.7 / 527.9; level 60 Druide 1796.5 / 1796.5, Prêtre 2147.0 / 2147.0, Mage 2313.1 / 2348.3, Maîtrise 20 2558.2 / 2558.2, Maîtrise 80 2015.3 / 2073.6. Only the seeds that won move (one kill's honor per win); Arathi's rows are unchanged.
Standard error: the report keeps no per-seed honor (only the means above and the CPU times), so no seed's standard error can be read from it, and there are 4 matches a row. It is a paired comparison on the same seeds: the sim is deterministic, the base and the branch play the same matches, and the only difference is `winKills` paid on a win, so the move carries no sampling noise from the seeds' draws. Prêtre 15 +40.8 (2 wins of 4), Mage 15 +26.2 (1 of 4), Mage 60 +35.2 (1 of 4), Maîtrise 80 +58.3 (1 of 4), and nothing where no seed won. A 2σ verdict on the means themselves cannot be given: I did not run more seeds.
Dungeon honor/income: no same-hero row exists to compare with. The report does hold dungeon gold an hour (`dj.<level>.goldH`, copper/h, at 60 with greens), but it comes from the `dj` block, a separate run with its own hero setup (a grouped party, its own gear), while the `bg` block plays a solo hero in a battleground; and copper and honor are different currencies, so a ratio between them would be a reading, not a verdict. I did not run the `dj` block. The move is at most +58 honor/h on rows of 450-2,550, so it does not change which activity pays more.
