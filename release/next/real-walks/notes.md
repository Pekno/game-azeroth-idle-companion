## Summary

Closes #285

The hero's walks cost the real straight-line distance between the quests' spots (the third sub-issue of #24): a place in the zone kept through the outing and saved with it, hubs at the givers' spots, the nearest quest worked first, hand-ins grouped at the nearest ender, ordinary fights drawn among the monsters within 150 yards, the walk home as one config value, the ghost's run from the nearest graveyard at +25 %. `docs/sim/outing.md` (« The real walks ») has the rules.

- Importer: spawn clusters of every zone monster (`MobDef.at`, 2,589 of 2,617) and the zones' graveyards (87); `world.json` changed by additions alone (checked by walking both files).
- Sim: `src/sim/zone/walk.ts` (new) and hooks in `step`, `track`, `log`, `fight`, `mobs`, `cast`, `inn`, `trip`, `travel`, `mount`; config `CONFIG.zone.walk`; save `OutingSave.pos` (sanitized, no bump).
- Balance report: the climb block's walk metrics by bracket; `--walks 0|1`, `--walkHome inn|vendor|vendor+hearth`.
- What the UI reads (read-only, `src/sim/zone.ts`): `heroNow`, `heroAt`, `legProgress`, `g.zone.leg`, `homeSpot`, `vendorSpot`, `graveyardSpot`, `nearestSpot`, `realWalks`, `walkTally`.

What changed in the track: the draws are the same (nothing draws from a stream in a walk; an ordinary fight's monster is read on a copy of the zone stream and the pull takes it). The behaviour differs in: `logWork` (nearest quest, easiest breaks a tie), giver steps (walk to the nearest ready ender or open giver, hand in and offer only within 60 yards), the outing's end (a hand-in tour before the way home), the ordinary fight's monster (within 150 yards), the walk home on foot (the distance to the inn, not the road walked out), the ghost run.

## Decisions

- **The walk home (issue #282, built here, the owner, 7 Dec 2026: « go with your recommendation for #282 »)**: options 2 and 3 together, `vendor+hearth` is the default; `inn` and `vendor` are kept and measured.
- A place in another zone or in a capital is not walked to: the quest line or hand-in is played where the hero stands (the first run walked 6,000 to 9,000 yards to a giver in another zone, 40 to 68 % of the yards in the middle zones, and left the hero stuck far from its quests). Crossing zones is the flight's; the capitals' errands wait for #282's travel and #286's paths. This is a departure from the brief's « real distance » and the owner may want it otherwise.
- `pullRadius` 150 yards is the spike's value, not Classic's; `hubRadius` 60 yards is the importer's measure of a hub; `ghostK` 1.25 is Classic's Ghost aura.
- `suggestZone` is unchanged: it already takes the zone with the most quests left and leaves a geared zone that is dry (2026-12-06), so step 5 of the plan needed no new rule.
- Tests that pin the flat walk of #105 (25 files) play it with `walk.real` off (`flatWalks()`, one comment each); none is deleted. The new rules are in `tests/unit/real-walks.test.ts`.

## Measured

The climb, 8 seeds, from `local/workflow/real-walks-*-climb.json`, against the base `main-v0.196.1@8639f48104` (mean 144.9 h). Per-seed values are not in the report, the range is (min-max).

| | base | vendor+hearth (default) | inn | vendor |
|---|---|---|---|---|
| hours to 60 | 144.9 (130.7-165.6) | 221.7 (191.6-245.8), x1.53 | 230.8 (207.5-255.3), x1.59 | 224.5 (207.1-241.9), x1.55 |
| heroes at 60 / stuck | 8 / 0 | 8 / 0 | 8 / 0 | 8 / 0 |
| broke nights a seed | 0.9 | 0.4 | 2.6 | 1.9 |
| min/level 1-10, 11-20, 31-40, 51-60 | 19.4, 61.5, 186.6, 294.1 | 30.0, 97.7, 319.9, 394.8 | 32.3, 106.2, 326.5, 407.6 | 31.2, 100.8, 300.8, 407.1 |
| quests/h 1-10, 11-20, 31-40 | 12.0, 8.2, 3.9 | 6.9, 5.2, 2.3 | 6.6, 4.8, 1.9 | 6.6, 5.2, 2.4 |
| gold/h 1-10, 31-40, 51-60 | 2.4k, 40.8k, 94.1k | 1.6k, 23.8k, 71.7k | 1.6k, 23.9k, 70.4k | 1.6k, 24.2k, 69.7k |
| deaths/h 1-10, 11-20, 51-60 | 3.29, 6.24, 2.09 | 2.63, 3.68, 1.55 | 2.84, 4.06, 1.48 | 3.02, 4.11, 1.63 |
| share of time walking 1-10, 11-20, 31-40, 51-60 | n/a | 0.51, 0.59, 0.47, 0.39 | 0.48, 0.51, 0.41, 0.34 | 0.51, 0.60, 0.47, 0.40 |
| grind share (fights paying no quest), 31-40 | n/a | 0.14 | 0.16 | 0.14 |
| trips home 31-40 (end / out or vendor) | n/a | 137 / 166 | 78 / 174 | 125 / 176 |

Hours walking by kind and the yards per walk by bracket and setting are in the report's metrics (`climb.bracket.<A-B>.walk.h.<kind>`, `.walk.yd.<kind>`, `.walk.home.<why>`). At 11-20 the default spends 1.95 h walking to givers, 2.42 h to objectives, 1.29 h to hand in, 1.94 h between pulls, 1.06 h home and 0.95 h as a ghost; a hand-in walk is about 565 yards, a giver walk about 500, an objective walk about 116.

The slowdown (x1.53 to x1.59) is larger than the spike's (about x1.36). It is the real walking: about half of the zone's time is spent on foot in the first brackets. Nothing was tuned to bring it back; it is the owner's to accept. Reading it: the hero now walks to its quests (the old 40 yards a step paid for none of it), deaths per hour fall (less fighting per hour), the gold per hour falls with the quests per hour. `inn` costs 4 % more than `vendor+hearth` and leaves heroes broke more nights (2.6 against 0.4). The seeds' noise is about 10 % (the ranges), so `vendor` and `vendor+hearth` are not told apart.
8 h of absence: 2.2 s of CPU before and after (flat and real, same machine, one hero).

## Open

- The first run of the climb, before the cross-zone rule, took 285 h on one seed (x2): the rule above is the one change made to the rules after a measure, from the data (long legs), not a tuned number.
- Not built here, waits for #282's travel and #286's paths: walks across zones, a capital's errands, roads and terrain.
- The 37 quests and 26 objectives with no spot, and every quest line or hand-in in another zone, are played where the hero stands, which is cheaper than a real hero's trip: a share of the slowdown is missing there.
