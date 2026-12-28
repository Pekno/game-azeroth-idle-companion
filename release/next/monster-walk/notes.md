## Summary

- A monster's walk to a victim who stands at range is now the range over the monster's own run (`range.ts walkInMs`), where every walk took 2 s: 35 yd for a bow, 30 for a caster or the range its opener was cast at, blows landing at 5 yd and the hunter's dead zone starting at 8.
- The importer keeps each creature's run (`CreatureDef.run`, creature_template `SpeedRun`). The world was imported again: nothing else in it changed (checked by dropping `run` and comparing).
- The estimate's free time and the scenes' walk follow the same rule. `closeMs` (2 s) stays where two units run at each other: a pet or a melee victim, a tank running at a caster.

## Decisions

- The owner, 2026-12-28: « yes, build the range and speed walk », after asking « Did you properly test the maximum attack range of the player vs move speed of the mob ? ».
- It holds wherever a monster walks to a victim at range, not at the pull alone: a monster that turns on a hunter or a caster in a dungeon or a raid too, and an enemy player (at a player's 7 yd/s).

## Open

- #639: the missile's flight (0.9 s for an arrow at 35 yd) does not delay the monster, a slow (Frostbolt's chill, Concussive Shot) does not lengthen its walk, and the range talents (Hawk Eye, Arctic Reach) do not lengthen the range.
- The estimate against pulled fights at 58 (200 seeds, `main` to here): Hunter -21.6 to -21.0 %, Mage -10.2 to -11.7 %, Priest -35.8 to -35.9 %, Druid -30.9 to -31.2 %, Rogue +37.1 % both. The hunter's and the rogue's are over the bounds of `estimate-talents.test.ts` (0.16, 0.33), on `main` as here: that test plays them unpulled, over 12 seeds, where they pass. Its bounds are unchanged; what to do with these two gaps is the owner's call.

## Measured

- Run speeds of the 3,579 creatures: 8 yd/s for 3,003, 10 for 165, 6 for 163 (151 of them among the 296 normal ones that start at level 10 or under).
- 200 solo fights each at the same level, no gear, no pet, a plain creature running at 8 yd/s, before and after:

| Hero | First monster act after the pull | Bow shots before melee | Life lost | Wins |
|---|---|---|---|---|
| Hunter 3 | 2.2 to 4.0 s | 1 to 2 | 31.2 to 28.3 % | 200 to 200 |
| Hunter 8 | 2.3 to 4.0 s | 1 to 2 | 86.6 to 67.3 % | 161 to 195 |
| Mage 12 | 2.3 to 3.4 s | | 35.3 to 33.2 % | 200 to 200 |
| Warlock 12 | 2.3 to 3.4 s | | 48.8 to 46.5 % | 200 to 200 |
| Warrior 12 | unchanged | | 93.1 % | 117 |

- A hunter behind his beast keeps the monster on it a little less (20 seeds of 20 s: 69 to 63 % of the time at 10, 32 to 24 % at 20, 46 to 44 % at 40): he shoots for longer at one that turns on him, and keeps more threat.
- Balance blocks against `main`: the climb 1 to 60 296.4 to 292.6 h, none of its 1,190 metrics beyond the seeds' noise (levels 11 to 20: 175 to 157 min a level). Beyond noise: 4 of 475 in the routes (Baron Rivendare 70.1 to 74.5 s), 16 of 1,388 and 3 of 884 in the light blocks (a mage at 29, deaths in 10 min: 0.33 to 0.42 in whites, 0.17 to 0.25 in blues; dungeon 36, wipes 0.4 to 0.8; a mage at 58, fights won 0.88 to 0.81; a priest at 30 in greens, +8 points of XP).
- The replay pins that moved (climb, Arathi Basin, Baron Geddon, Mandokir, Mage against a Defias Pillager) all return to their old values with the 2 s back in `walkInMs`.
- Tests restaged, not loosened: the wipe and rez scenarios hold their foes standing, the estimate is compared with pulled fights where it prices a pull, the Alterac one-seed check moved from seed 1 to seed 3 (seeds 1 to 6: 11 towers past 40 against 16 with 10).
