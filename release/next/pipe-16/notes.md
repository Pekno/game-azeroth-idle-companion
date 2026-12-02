## Summary

- Closes #16 in part: Fireball at levels 1-3 (steps 1), the crit table as config (step 2, same numbers), partners and strangers eating from their own stock (5), a healer's care costing mana (6), the cast bar's end and break and the dungeon target frame (7).
- Left to the owner's PC (marked `(local)`): importing Classic's Resurrection, Redemption and Ancestral Spirit (the world has none, so steps 3-4, the rez's mana and cast time, wait for it) and the client's crit tables (step 8). Today's free rez stays until then.

## Decisions

- A partner's stock is runtime, never saved: full (`CONFIG.supplies.max` of the best tier of their level) when first needed, refilled at the inn. Their meal is measured against their class's pools (`classPools`, no gear). (« a non player should act as a player, with same costs and no non player specific rules »)
- A healer's care between fights costs their first direct heal's mana per percent of life given; a healer short of it waits (Game Designer, autopilot, #16 for the split of steps).

## Open

- Steps 3, 4 and 8 (the rez lines' import, the crit tables) and the docs for them.
- A party fighter already faces their own unit's target (`ownFoe` in `render/combat.ts` reads `Unit.target`), so no change was needed there.
- A party member's cast pose is not cut by an interrupt (left out: the render keeps one pose per cast, and the plan's check found nothing the spec shows), and the hero's zone casts (posture, conjuring) show no end flash: only fight casts do.

## Measured

Not measured: the pace moves (partners eat at their tier's rate, the healer pays mana); the climb, `dungeons` and `zone-grouped` should be compared by the gate.
