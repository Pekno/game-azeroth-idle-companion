## Summary
- The ghost run lasts as long as walking the road from the inn to the body: `ghostRunMs` = (`inn.walkMs` + `zone.walked`) × the race's `ghost` perk ÷ `mountK`. `death.ghostMs` and `death.ghostPerFightMs` are gone.
- For the whole run the zone scene scrolls the road under the hero's walking ghost (`ghostBackPx`), the bodies coming in from the right; the outing bar's arrow reads the same progress. A won fight with the hero down and no rezzer scrolls the same way.

Closes #68

## Decisions
- (Game Designer, autopilot, #68) The run has no cap: it is the walk's time, `inn.walkMs` + `zone.walked`, × the `ghost` perk ÷ `mountK`; `roadK` does not apply.
- (Game Designer, autopilot, #68) A death at step 0 costs the inn's walk plus the walk to the first step.
- (Game Designer, autopilot, #68) A partner down with the hero standing and no rezzer: the scene stays as today (no scroll, the partner's ghost walks in over the last 2.4 s); a rezzer raises them with no ghost run, today's cast.
- The owner, 2026-11-29: « camera should follow the player ghost when he is coming back to its body, and it should go the same pace as when the player leaves or goes into journey, it should take the same time to go to that point. Except night elves which passive is a faster ghost »

## Measured
Step 1, this branch against its base (`a86044e`), same seeds, on the pipeline's runners:
- `zone`, `zone-race`, `zone-grouped`, `combat`: nothing moved beyond the noise.
- `outing-length`: 6 of 75 metrics moved, all for the mage:
  - level 30: sinks share 0.48 → 0.29 (-38.8 %), deaths/10 min 1.00 → 0.83 (-16.7 %), XP/min 126 → 111 (-11.9 %), level/min 0.19 → 0.18 (-8.5 %)
  - level 20: deaths/10 min 0.58 → 0.50 (-14.3 %)
  - level 15: sinks share 0.24 → 0.26 (+11.0 %)
- The climb is the batch gate's. `walked` includes the time a loot window stood, a small difference from Classic's corpse run.

## Open
- The mage's outing-length moved: a deep death now costs a minute, so XP/min at level 30 fell about 12 % and the optimum moved toward shorter outings. No cap was added (option a, the walk's time as it is). Follow-up for the owner: cap the run (option b)?
- A partner down with the hero standing and no rezzer: the group waits `ghostRunMs` (up to about a minute) on a still scene, the partner's ghost walking in over the last 2.4 s. Follow-up: draw the partner's run, or keep it?
- The heavy `offline` and `pvp` blocks are read at the release; their move is not fixed here.
