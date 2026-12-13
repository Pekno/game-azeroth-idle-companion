## Summary

- Refs #236 (step 3 of 12). `CONFIG.bg.av` holds Alterac Valley's numbers: its own 51-60 bracket, the core's clock, honor and reputation (re-read from `BattleGroundAV`), and the departures `bossSeats`, `crowd`, `hold`, `rushMarshals`, `longMs`. `officers` gains the two factions' emissary zone (Alterac Mountains).
- `bracketFor(def, level)` replaces the bracket index in `rollStranger` / `rollTeams`, the guild candidates, the calendar's sign-up count and the finder's text; Alterac Valley meets 51-60 with no twink, the other two are unchanged.
- `BgPlayer.feats` is a list (`BgRules.feats` a list of ids): Alterac Valley has four counters; the score board draws one column per counter.
- Step 4: the engine seats NPCs (`Match.npcs`, `BgNpc`, `BgRules.seats` / `blocks`, `bgNpcDead`); no battleground uses it yet, `bg/npcs.test.ts` tests it with a stub rule set.
