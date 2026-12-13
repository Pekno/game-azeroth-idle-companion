# Save, offline and roster

Part of the design docs (docs/design.md).

## Decided

- Offline catch-up: the save carries the time it was written (`savedAt`, written by the UI; the sim never reads the clock); at start and when a hidden tab returns the absence is played in one go by the same sim with the player's settings, capped at 8 h; the zone at full yield, no dungeon and no raid at first (changed on 9 Nov, see below); the guild advances meanwhile (`guild.offline`, through a journaled `guildAway` command); a summary on return, and the save is rewritten at once.
  24 Oct 2026 (v27).
- The outing is saved (route, step, quest in hand, meal, ghost run, night, trip, with life and mana of the hero and the companion), so a reload cannot reset life: a fight interrupted by a reload restarts from zero at the life the hero had, and wins nothing.
  23 Oct 2026.
  Encountered partners on the road are still not saved.
- One tab writes the save at a time, the most recent one: it claims the save before reading it; the others write their last state once, then stop under « Partie ouverte ailleurs » with « Jouer ici ».
  Why: a second open tab rewrote its own copy on the same key while the world loaded, so a reload brought back the other tab's zone.
  25 Oct 2026.
  A travel is saved as soon as requested, changed or cancelled.
- The simulation follows the clock, not the frames: a hidden tab catches up (zone) and a dungeon or raid keeps running live by a timer, with the absent player doing what he would do on screen without clicking (rolls follow the policy, the loot window lets time pass, the report waits for the click).
  26 Oct 2026 (v39).
  « Alt tabing seems to slow down even stop the game ».
  This is not the "reduced yield of dungeons in absence" of the vision: the page is open here.
- Dungeons in absence (R4): "reduced yield" means a share of time (25 % to begin with), no multiplier; the player's own roll rules stay (the summary says how many were passed); a box « Donjons en mon absence », checked by default; the same rule at 60; never a raid (reversed for a planned raid night only, issue #235, 2026-12-04: « resolved by the simulation alone with the report »); a run that overruns the end of the absence is carried to its end because a run is not in the save.
  9 Nov 2026 (v113).
  Settles the open question on offline caps: 8 h cap, the zone, 25 % of the time in random dungeons at full loot, no raid.
  Measured: from 41, level 60 reached in 19.9-21.4 h instead of 28.3 h, net gold x3 to x6; the median gap between frank rewards stays about 13 min, so R4 shortens the 41-60 desert without pacing it better.
- New save fields are added to v4 without a version bump, sanitized field by field, because nothing is live; old dev saves are disposable and are neither fixed nor migrated after a rule change.
  22 Oct 2026 onward (the route's fields, `hearthWhenFull`, `count`, the outing, `cell`, `role`...).
  CLAUDE.md says a change of shape deserves a bump and a migration; the owner's call so far has been not to.
- One storage key for the one world (`groupe-aleatoire-v4`, no `@classic` variant) after the packs were removed; a save pointing at an invented zone restarts in its race's starting zone.
  25 Oct 2026 (v32).
  From 3 Nov 2026 the key is `groupe-aleatoire-v5`, a roster (`RosterV5`), and a v4 save is read as a roster of one.
  From 16 Nov 2026 the key is `azeroth-idle-v5` (issue #89, `cardinal-rules.md`): a roster under `groupe-aleatoire-v5` (`LEGACY_KEYS.v5`) is read when the new key is absent and written under the new one by the next write; the old key is left in place, as every legacy key.
- Saved dates of achievements come from a `clock` command sent by the UI; the sim never reads the clock; the raid's week is passed by the UI in `startRaid`.
  23-28 Oct 2026.
- Dungeons in absence stay, to help the player keep up with loot; offline gold is gold, earned as online; the absence's share of dungeons should follow the player's own habit (how many dungeons they queue while online) rather than a fixed 25 %.
  10 Nov 2026 (issue #11, built).
  « Why gold is gold, offline, online it should be the same. »
  Built: the share is the player's habit (`Player.awayHabit`: online ms in the zone or a non-raid dungeon, and in a dungeon; the share is dungeon over play, blended with the old 25 % as 2 h of play at that share, forgetting past 24 h of play); a hero with no history gets 25 %.
  Offline gold was checked and is the online gold: the catch-up is the live sim (same seed, same save: the same figures with the same share); the « × 3–6 » is the dungeons' own yield over a zone that nets almost nothing (see `docs/design/balance.md`, offline).
- When the zone was grey for the hero during part of the absence, the return summary says so with the time (e.g. « Elwynn Forest était grise pour toi pendant 2 h 40 : presque pas d'expérience. Le voyage automatique t'aurait emmené plus loin. »), and the auto-travel setting (« Voyager automatiquement vers la meilleure zone ») can be switched on from that line; the offline report carries the grey time.
  13 Nov 2026 (issue #97, built).
  Built: the catch-up counts the game time the hero's zone was grey to them (`OfflineReport.grey`: its top at their gray level or under); the summary names it from a minute on, and while auto-travel is off adds « Le voyage automatique t'aurait emmené plus loin. » and an « Activer le voyage automatique » button that switches it on, the summary staying open.

## Rejected

- Fixing the reload exploit by saving the fight itself with its encounter partners.
  Why: much heavier; losing the fight's gains is enough. 23 Oct 2026.
