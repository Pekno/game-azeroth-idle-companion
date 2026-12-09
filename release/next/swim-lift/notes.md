## Summary

Closes #301

The scene half of the swim and the lift: the road scene draws the group swimming on a `water` stretch and riding the elevator's car on a `ride` stretch, from the pictures landed with the swim row and the car. Render and UI only; the one sim addition is a pure reading helper.

- **Swim:** everyone with a baked hero sheet is drawn with the `swim` row on a `water` stretch (on foot, mounted or not), low in a band of water across the road's ground (`render/road-water.ts`), sinking in and climbing out over 220 ms. The scenery scrolls at the swim's speed (`waitK`), and the buff row drops the mount (`mountBuff`): the two faults the issue recorded. A painted hero keeps its walk; a druid form keeps the form's walk.
- **Lift:** `heroRide(g)` (sim, read-only) says which lift the hero is on, how far and which way; the scene draws `transports/360.png` under the group, which slides down or up for the ride, the scenery standing, a rider staying on its mount.
- The outing bar and the tracker already said « à la nage » and « dans l’ascenseur » (#286): unchanged.
- E2E `road-swim-lift.spec.ts` and a unit test of `rideOf` / `heroRide`.

## Decisions

- **The water is a flat translucent band** (`#2f6f9a` at 28 %, a pale surface line, ripples): no picture of the client's water is in the store, nothing is drawn as art, this is a colour and a line.
- **Which way a lift goes:** the sim has no heights, so the way is the grid link's own: the dump's lifts are stored top platform first (`tools/walk-grids/build.ts`), so `a` to `b` goes down. To confirm with the owner.
- A lift's car rests on the road's ground at its lowest stop (its base never goes under the ground line, the owner, 2026-12-09) and rises `RIDE_PX` = 20 px from there for the ride, drawn at 0.7 of its baked size; the group stands on the deck, raised over the ground. A ride down ends on the ground, one up starts there.

## Open

- **The committed walk grids hold no `lift` link** (`docs/content/walk-grids.md`: the decks join what the lifts joined), so on the real world no `ride` stretch is a lift and the car never shows in play; only a `hand` or `auto` link is a `ride`, and it is walked. The scene is proven with a lift link put in the grid by the e2e. To decide whether the lifts should link again (a walk through the car) or the car stays for a later grid.
- The escortee has no swim row (`NPC_POSES`) and keeps walking in the water; a druid in a beast's form keeps the form's walk. No bake was done here.
- **The lift's ramp is not drawn** (the owner, 2026-12-09: the client has a ramp up to the car). Read-only search of `local/client/terrain/wmos.json` and `doodads.json` near the dump's lift gameobjects: both Thousand Needles lifts have `world/wmo/elevators/thousandneedleselevator/thousandneedleselevator.wmo` 11 yards from their lower platform (the only elevator WMO placed, twice); the two Thunder Bluff lifts have no model of their own near them: the closest is `world/wmo/kalimdor/thunderbluff/lowermesac.wmo` (51 yards from one lift's top stop), so their ramp is probably part of the mesa's terrain or WMO. No `ramp` doodad is placed near any lift (the only one in the files is `darkshoredockramp01.m2`, Darkshore). The ramp's picture is a follow-up bake; until then the group stands on the deck with the car on the ground, and no hand-made ramp is drawn.
