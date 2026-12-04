## Summary
- A death in the zone or in a dungeon or raid wipe holds the hero in a new `mourn` beat: 2 s lying dead, then a 15 s game-time « Libérer l'esprit » popup, then the ghost run, started by the journaled `releaseSpirit` command or the countdown's end.
- A death recap (the last 10 hits taken, read from the fight's records) is sim data, saved with the outing, shown by the popup and by a button on the ghost run's line.
- The autopilot (away, headless, balance) and a hidden tab release at once.

Closes #224

## Decisions
From the spec (the Game Designer on the owner's behalf, autopilot, #224):
- 15 s timer (`CONFIG.zone.death.releaseMs`), a departure from Classic's about 6 min, for an idle pace.
- The countdown keeps running while the recap is open; the recap stays reachable from the ghost line.
- The hero lies dead 2 s (`lieMs`) before the popup.
- A rez under way shows the healer's cast and never releases by itself; « Libérer l'esprit » still works.

From the plan (Game Designer, autopilot, #224):
- One mourn beat for dungeon and raid wipes; `CONFIG.dungeon.timing.deadMs` is retired.
- The popup sits in `#confirmPop`'s slot at the top centre, the recap pane below it, the scene dimmed with a filter and no veil.
- A hidden tab releases at once.

## Measured
Not measured by this run: the balance blocks (`climb`, `dungeons`, …) are measured by the pipeline's gate. The autopilot releases at once, so these blocks cannot see the up to 17 s a watching player pays per wipe; a move there is recorded and explained, never tuned away.

## Open
- QA saw moves in the climb (31-40, 41-50), the routes (Ossirian fightS +42 %), dungeons-high repairs and a few zones' questsH. They are band- and seed-level (few seeds) and nothing the plan changes explains them (the autopilot releases on the first tick); a follow-up can compare them with the base on more seeds.
- « Vie » in the recap reads the fight hero unit's `hpMax`, the same maximum as the fight's own frame; QA's `0 / 187` came from the spec forcing `hp`.
