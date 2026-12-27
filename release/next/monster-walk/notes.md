## Summary

- A monster's walk to a victim who stands at range is now the range over the monster's own run (`range.ts walkInMs`), where every walk took 2 s: 35 yd for a bow, 30 for a caster or the range its opener was cast at, blows landing at 5 yd and the hunter's dead zone starting at 8.
- The importer keeps each creature's run (`CreatureDef.run`, creature_template `SpeedRun`). The world was imported again: nothing else in it changed (checked by dropping `run` and comparing).
- The estimate's free time and the scenes' walk follow the same rule. `closeMs` (2 s) stays where two units run at each other: a pet or a melee victim, a tank running at a caster.

## Decisions

- The owner, 2026-12-28: « yes, build the range and speed walk », after asking « Did you properly test the maximum attack range of the player vs move speed of the mob ? ».
- It holds wherever a monster walks to a victim at range, not at the pull alone: a monster that turns on a hunter or a caster in a dungeon or a raid too, and an enemy player (at a player's 7 yd/s).

## Open

- The missile's flight (0.9 s for an arrow at 35 yd) still does not delay the monster: it reacts as the shot is loosed.
- A slow (Frostbolt's chill, Concussive Shot) does not lengthen the walk, and the range talents (Hawk Eye, Arctic Reach…) are still without a mechanic. Both could have one now.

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
