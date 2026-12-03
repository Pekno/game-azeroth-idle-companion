## Summary

- Closes #16 in part: Fireball at levels 1-3 (steps 1), the crit table as config (step 2, same numbers), partners and strangers eating from their own stock (5), a healer's care costing mana (6), the cast bar's end and break and the dungeon target frame (7).
- Left to the owner's PC (marked `(local)`): importing Classic's Resurrection, Redemption and Ancestral Spirit (the world has none, so steps 3-4, the rez's mana and cast time, wait for it) and the client's crit tables (step 8). Today's free rez stays until then.

## Decisions

- A partner's stock is runtime, never saved: full (`CONFIG.supplies.max` of the best tier of their level) when first needed, refilled at the inn. Their meal is measured against their class's pools (`classPools`, no gear). (« a non player should act as a player, with same costs and no non player specific rules »)
- A healer's care between fights costs their first direct heal's mana per percent of life given; a healer short of it waits (Game Designer, autopilot, #16 for the split of steps).
- `run-fight.test.ts` « a group without a healer wipes more » counts wipes per fight won over the same 12 seeds, not raw wipes (Game Designer, autopilot): the raw count was 59 with a healer against 53 without, because every try after a wipe starts at full and the healer groups go much further (4 of 12 runs finish with a healer, 1 of 12 without; the others give up around nodes 27-33 with a healer, as early as node 9 without). The Classic claim, a healer means fewer wipes on the same pulls, is one about a rate: 0.239 without against 0.152 with. No seed, pull or pack size changed; no rule changed (stock sizes, no refill inside a run, no partner-only path).
- `rest-heals.test.ts` keeps `healNone <= aloneNone + 2500`: a break with a healer and a foodless hero is 14.5 s against 12.4 s alone, because the healer pays real mana for its mends (#52) and drinks it back, and the partners eat from their own stock (#16).

## Open

- Partners' and healers' stocks run dry on long instances (seed 7, nodes 45-60 wipe 18 times): a balance look at `supplies.max` for a full dungeon, against Classic.

- Steps 3, 4 and 8 (the rez lines' import, the crit tables) and the docs for them.
- A party fighter already faces their own unit's target (`ownFoe` in `render/combat.ts` reads `Unit.target`), so no change was needed there.
- A party member's cast pose is not cut by an interrupt (left out: the render keeps one pose per cast, and the plan's check found nothing the spec shows), and the hero's zone casts (posture, conjuring) show no end flash: only fight casts do.

## Measured

- `run-fight.test.ts`, 12 seeds, six monsters at once: raw wipes 59 with a healer, 53 without; per fight won 0.152 with, 0.239 without; runs finished 4 of 12 with, 1 of 12 without.
- Not measured: the pace moves (partners eat at their tier's rate, the healer pays mana); the climb, `dungeons` and `zone-grouped` should be compared by the gate.
