## Summary

- Spell pushback takes CMaNGOS's numbers: 1000, 800, 600, 400, then 200 ms a hit on a cast, the same off a channel's time left; the pushback resist is a chance to ignore the hit, rolled on a side stream of the fight. The resist talents' tooltips say so.
- The resist talents' values come with the world's re-import, which lands separately.
- `release/next/pipe-579/changelog.md` still states 0.5 s and a quarter: the cut drops or merges that line.
- Closes #604

## Decisions

- The pushback resist is a chance to ignore the hit, as CMaNGOS rolls it (not a shorter delay), rolled on its own side stream of the fight so the fight's other draws do not move, and no mastery enters it. (Game Designer, autopilot, #604)
- The estimate tests' bounds widen to the fight as played, as #579 did (the estimate does not price pushback): druid 0.34, priest 0.40, shaman 0.26, mage vs Riverpaw Taskmaster's lower bound 0.6.

## Measured

Pins re-recorded for the balance move (each test file says so beside them):

- `bg/arathi-pin.test.ts`: all six (seeds 1 to 3, levels 25 and 60).
- `bg/versus.test.ts`: two of the three fight lengths (seed order 2 and 3), measured from the run; the results are unchanged.
- `climb-replay.test.ts`: the session's fingerprint.
- `immunity-replay.test.ts`: Molten Core, Zul'Gurub and the Chasseur against a Defias Pillager.
- `talent-mods.test.ts`: Molten Core, Zul'Gurub and the three Chasseur fights.
- `bg-render.test.ts`: not a pin, its seed moves from 21 to 22 (at 21 the hero's fights now meet no enemy NPC); the assertion is unchanged.
- `immunity-masks.test.ts`: not a pin, the Frostbolt case runs 8 s instead of 4 (the foe's swings push it back).

The `combat`, `dungeons` and `climb` blocks, this branch (`813e417`) against its base (`60a56ce`), same seeds on GitHub's runners.

| Measure | Base | Branch |
|---|---|---|
| Mage, level 20: seconds to kill | 14.9 | 16.4 (+10.3 %) |
| Shaman, level 20: seconds to kill | 11.8 | 13.1 (+10.4 %) |
| Mage, level 20: DPS | 30.7 | 27.8 (-9.2 %) |
| Shaman, level 20: DPS | 38.4 | 34.7 (-9.6 %) |

- `combat`: those 4 of 378 metrics are the only ones beyond the seeds' noise.
- `dungeons`: 30 of 102 metrics moved, in both directions, on small counts. Wailing Caverns (`dungeon:36`) wipes 0.14 → 0.33 a run, the cost of a wipe 36.3 → 23.1 copper, repairs 41.4 → 32.7 copper a run.
- `climb`: one metric beyond the noise, the first mount's gain (-2.4 % → -0.6 % of the climb). 13 metrics are new and 28 gone (swum zones, ways home, quests given up: rows that exist only when a seed meets them).
- Inside the noise but leaning slower, 8 seeds in the 300 h cap: median level reached 56.0 → 53.9, minutes per level at 41-50 555.8 → 611.8, and the report no longer gives a 51-60 figure (base 585.3). With dungeons, 1-60 is 253.5 → 252.0 h.

The `bosses` block, from QA's run against the same base (5 fights a row):

| Measure | Base | Branch |
|---|---|---|
| Sir Zeliek (Naxxramas), skill 80: wins of 5 | 3 | 0 |
| Sir Zeliek, mastery 50: wins of 5 / fight | 1 / 368 s | 0 / 463 s |

## Open

- Sir Zeliek's simulated wins fall to 0 of 5 with Classic's pushback: whether the fight wants a retune is the owner's call (no issue filed yet).
