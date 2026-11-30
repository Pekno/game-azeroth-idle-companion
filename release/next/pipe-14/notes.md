## Summary
- An enemy player who fights from range (caster, healer, shooter) no longer counts as « on » a party hunter (`range.ts standsOff`, used by `closed`, `closesAt`, `meleeReach` and `area.ts standsBack`): the hunter keeps shooting instead of dropping into melee, as against a monster that stands back.
- The world map shows each zone's territory, « (Contesté) », « (Alliance) » or « (Horde) », on the band and in the list's name tooltip, coloured from the hero's side.

Closes #14

## Decisions
The owner's five answers of 2026-11-13:
- `ganker.damage`: no lever, already removed on 2026-11-06 (a better level and gear only). No code.
- The 40-58 % win rate and its class gaps are kept. No code.
- `CONFIG.pvp.gs` stays 1.2. No code.
- An enemy caster stays back and casts, as the hero's partners do (same rules for everyone): built.
- The world map's zone tooltip shows Classic's territory: built.
- (Game Designer, autopilot, #14) The label's word is the zone's own side, its colour follows the hero's side (green own, red enemy, orange contested).

## Measured
Not run in this step: the batch gate runs the climb once, and the `pvp` block still has to measure the hunter's PvP win rate against main's (a rise is expected and is not reverted).

## Open
- An *enemy* hunter is never dead-zoned in the sim (`closed()` only reads `fight.foes`, his own side), while the render puts him in melee once a melee party member is after him. Fixing it needs a « since when » for a party unit's focus, which the sim does not keep. To be filed as an issue by the manager.
