## Summary
- The Town's class trainer is drawn with the zone's race (`zoneRace`) when that race plays the hero's class, else with today's `mateLook` pick (`trainerLook` in `src/render/inn-scene.ts`).
- Closes #8

## Decisions
- Outfits (Q1) kept as they are; the female troll look (Q2) is settled by `LOOK_RULES[16]`; the trainer takes the zone's race (Q3); no names (Q4: « Names: no. Keep the titles »).
- The seed key stays `<zone>:trainer`, so the fallback is exactly today's trainer; no second coin flip for the gender.
- The pick lives in `render/`, not `sim/hero.ts`: it is a picture choice, and no sim path means no balance block.

## Rejected
- Personal names for the Town's people: a generated name is invented content and the dump has no French sub-titles.
