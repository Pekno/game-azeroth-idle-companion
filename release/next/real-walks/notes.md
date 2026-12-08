## Summary

Closes #285

The hero's walks cost the real straight-line distance between the quests' spots (the third sub-issue of #24): a place in the zone kept through the outing and saved with it, hubs at the givers' spots, the nearest quest worked first, hand-ins grouped at the nearest ender, ordinary fights drawn among the monsters within 150 yards, the walk home as one config value, the ghost's run from the nearest graveyard at +25 %. `docs/sim/outing.md` (« The real walks ») has the rules.

- Importer: spawn clusters of every zone monster (`MobDef.at`, 2,589 of 2,617) and the zones' graveyards (87); `world.json` changed by additions alone (checked by walking both files).
- Sim: `src/sim/zone/walk.ts` (new) and hooks in `step`, `track`, `log`, `fight`, `mobs`, `cast`, `inn`, `trip`, `travel`, `mount`; config `CONFIG.zone.walk`; save `OutingSave.pos` (sanitized, no bump).
- Balance report: the climb block's walk metrics by bracket; `--walkHome inn|vendor|vendor+hearth`.
- What the UI reads (read-only, `src/sim/zone.ts`): `heroNow`, `heroAt`, `legProgress`, `g.zone.leg`, `homeSpot`, `vendorSpot`, `graveyardSpot`, `nearestSpot`, `realWalks`, `walkTally`.

What changed in the track: the draws are the same (nothing draws from a stream in a walk; an ordinary fight's monster is read on a copy of the zone stream and the pull takes it). The behaviour differs in: `logWork` (nearest quest, easiest breaks a tie), giver steps (walk to the nearest ready ender or open giver, hand in and offer only within 60 yards), the outing's end (a hand-in tour before the way home), the ordinary fight's monster (within 150 yards), the walk home on foot (the distance to the inn, not the road walked out), the ghost run.

## Decisions

- **The walk home (issue #282, built here, the owner, 7 Dec 2026: « go with your recommendation for #282 »)**: options 2 and 3 together, `vendor+hearth` is the default; `inn` and `vendor` are kept and measured.
- A place in another zone or in a capital is not walked to: the quest line or hand-in is played where the hero stands (the first run walked 6,000 to 9,000 yards to a giver in another zone, 40 to 68 % of the yards in the middle zones, and left the hero stuck far from its quests). Crossing zones is the flight's; the capitals' errands wait for #282's travel and #286's paths. This is a departure from the brief's « real distance » and the owner may want it otherwise.
- A hub placed for a group quest walks to that quest's own giver, not to the zone's nearest one (found by `quest-group.spec.ts`: the nearest giver offered another quest first). The climb did not move: 221.5 h (205.7 to 245.5) on the final code against 221.7 h.
- `pullRadius` 150 yards is the spike's value, not Classic's; `hubRadius` 60 yards is the importer's measure of a hub; `ghostK` 1.25 is Classic's Ghost aura.
- `suggestZone` is unchanged: it already takes the zone with the most quests left and leaves a geared zone that is dry (2026-12-06), so step 5 of the plan needed no new rule.
- The flat-walk switch is gone (see the owner's answer below). The 25 test files that pinned the flat walk of #105 are re-pinned: `walk.test.ts` and `climb-replay.test.ts` on the real walk (new expected values, the replay's fingerprint re-recorded, seed 1), the others in a world with no positions (`tests/unit/helpers/no-positions.ts`), the test world of the one rule for a step with no spot. The new rules are in `tests/unit/real-walks.test.ts`.

- **The views (the interface half of #285; UI decisions the brief did not dictate):**
  - The placement formula of `docs/content/quest-places.md` was checked by eye on five zones (Elwynn, Westfall, Durotar, Teldrassil, Tirisfal): the inns, flight masters and graveyards sit on their towns; it needed no change. Graveyards of other zones' boxes (Bulwark) fall slightly off the picture and are not drawn.
  - **The graveyard has no client picture** in `client.json` or the atlas, so it is not drawn on either map: it is in the world map's legend as text (« Cimetière 305 m »). Likewise the client's objective *areas* (the gold blobs): no picture, so an objective is its goal's own icon (`objPack`, `objCollect`, `objGather`...) at the two biggest spots of its line, no drawn disc. The dotted line to the destination is plain geometry like the flight's trail.
  - **The minimap** keeps its round window and its arrow: the picture scrolls with the hero's real place (`heroPlace`), the arrow turns the way it walks, and the client's icons stand on it (inn, flight master, food vendor, « ! », « ? »), the destination at the end of a dotted line held at the rim. The old random wander and the fixed inn spot are gone.
  - **The world map** gets the hero, its destination and the marks only on the hero's own zone, zoomed; a legend of four short lines in the panel (a fact is never only a tooltip), live. It takes about 65 px from the zone list (4 rows to 3 at 1152 wide).
  - **The outing bar's caption** says the walk (words, metres, game seconds left); the tracker has the same line without the time. Per-quest distances on the tracker were built and dropped: at 196 px a title wraps to two lines and the five quests no longer fit.
  - Chat: the vendor line says metres, the ghost's line says it runs from the graveyard, the way home on foot says the metres; the Aide's « Rentrer » says a straight line.
  - A walk's time left is game time at the hero's pace, like the other countdowns of the bar (at ×8 it runs eight times as fast).
- **Mocks** (1152 wide; `→` marks what changed).
  Outing bar, before: `[ 2/10 étapes ]` centred over the road. After:
  ```
  +----------------------------------------------------------+
  | 2/10 étapes · En route vers le donneur de quête · 141 m · 22 s   (-)(+)(gear) |
  |  [inn]---.--.--(o)--------?----------!---------[inn]       |
  +----------------------------------------------------------+
  ```
  Tracker, before / after (one gold line added under the quests):
  ```
  Quêtes                          Quêtes
  ! Un donneur de quête t'attend  ! Un donneur de quête t'attend
  Westfall · 0/30 quêtes          → En route vers le donneur de quête · 136 m
  Éloignement : étape 2 ...       Westfall · 0/30 quêtes ...
  ```
  World map panel (hero's zone, zoomed), after:
  ```
  Elwynn Forest
  Niveau 1 à 10 · À ton niveau.
  Équipement conseillé ...  Quêtes faites ...  Faction ...
  -------------------------------------------
  → [!] En route vers le donneur de quête · 136 m · 22 s
  → [!] 15 à prendre  [?] 2 à rendre  [obj] 3 objectifs
  → [inn] Auberge 141 m        [vol] Maître de vol 850 m
  → [food] Marchand 138 m      Cimetière 305 m
  Monstres : ...        [ ] Voyager quand la zone devient trop facile
  ```
  and over the picture: `[!]` `[?]` `[obj]` `[inn]` `[vol]` `[food]` icons, the hero's arrow, a dotted line to the destination's icon.
  Minimap, after: the round picture scrolls under the arrow; `[inn]` `[!]` `[food]` icons on it; a dotted line toward the destination.
- **The owner, 2026-12-08, on the landing's three questions:** accepted the slower climb, 221.5 h against 144.9 h (« Okey for 1 »); keeps a step in another zone or a capital played where the hero stands for now, with a linked issue, #298 (« for 2 okey but create linked issue »); and had the flat-walk switch removed (« for 3 agree with recommandation remove »). The one rule left for a step with no spot (no `extent`, no place, another zone or a capital, a chest, a skipped walk) is played where the hero stands for 40 yards; it is chosen by the content and the step, never by a config value.
- The render's road px (`render/walk.ts` `waitPx`, the loot window's skip) read the leg's real yards (`footMs`, `stepWaitMs` times `roadK`) instead of the flat `waitMs`: the outing bar's arrow jumped when a real walk was longer or shorter than 40 yards (found when `walk.test.ts` played on the real walk). A step with no spot gives the same px as before.
- **A new hero starts at its race's own spot, and that is its home (the owner, 2026-12-08, on a first walk of over a minute out of an inn: « Why tho' ? A dwarf of gnome spawn at like 1meter of his first few quests »):** the importer writes the dump's `playercreateinfo` as `hero.startAt` (race → `[x, y]`; `hero.startAtClass` only where a class differs, none in Classic), validated inside the start zone's picture, `world.json` changed by that one key alone (checked by walking both files). `newSave` sets `Player.startBind` (saved, sanitized, no bump); `homeSpot` is that spot, in the starting zone, until the hero first stands within `walk.hubRadius` of an inn of its side (Classic's re-binding at an innkeeper) or enters another zone; an old save has none and starts at the inn as before. The tests that make a hero of any level in a zone (`quest-play`, `scale`, a `bags` replay) set `startBind` to null: such a hero is no new hero.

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

- **The flat-walk switch removed, the proof (2026-12-08):** the default climb rerun on the code without the switch (8 seeds, `local/workflow/real-walks-final-climb.json`) is 221.4 h (205.7 to 245.5), and every number of the climb block equals the v3 run of the vendor+hearth walk (`real-walks-vendor-hearth-v3-climb.json`), seed by seed: the walk the climb plays did not move, only the wall time of the run differs.

- **The real starting spot, measured (2026-12-08, `local/workflow/real-walks-start-climb.json` against `real-walks-final-climb.json`, the same 8 seeds):** hours to 60 235.2 h (206.0 to 261.8) against 221.4 h (205.7 to 245.5); minutes a level 1-10 27.9 against 30.0 (the first walks are short now, as expected), 11-20 105.5 against 97.4 (a start that changes every later draw moves the later brackets too: 51-60 415.5 against 402.5); with dungeons 168.1 h against 169.4 h. Whether the 11-20 move is the start or the seeds' own paths is not told by 8 seeds: the owner decides whether it needs more.

## Open

- The first run of the climb, before the cross-zone rule, took 285 h on one seed (x2): the rule above is the one change made to the rules after a measure, from the data (long legs), not a tuned number.
- Not built here, waits for #282's travel and #286's paths: walks across zones, a capital's errands, roads and terrain. The owner kept the in-place rule for now and asked for a linked issue: #298.
- The 37 quests and 26 objectives with no spot, and every quest line or hand-in in another zone, are played where the hero stands, which is cheaper than a real hero's trip: a share of the slowdown is missing there.
