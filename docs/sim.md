# The simulation (`src/sim`)

The detail behind the rules in CLAUDE.md (moved out of it on 2026-10-25, unchanged).
Update it when you change the simulation.

This layer's detail is a folder of topic pages (docs/sim/); read the page of the topic you touch.

- `docs/sim/game-loop.md`: the `Game` object and its state, the fixed-tick time, the seeded random streams.
- `docs/sim/combat-engine.md`: the engine in `src/sim/combat/`: modules, balance, the hunter, wands, enemy players, the battle rez, the Soulstone.
- `docs/sim/combat-casts.md`: what a creature casts and when, casters and shooters at range, lockouts, silence and reactivity, flee.
- `docs/sim/combat-estimate.md`: the estimate of a stand-off caster and of the hero with a pet, the areas and avoiding.
- `docs/sim/zone-fights.md`: the zone: random suffixes, who you meet, the level gap and a zone fight in full.
- `docs/sim/zone-road.md`: the road's estimate, the monster's charge, the pace, elites, the hero's role, deaths in the group, the combat log.
- `docs/sim/spells-and-rotation.md`: the trainer, the rotation bar, what the melee classes press, stacking, `castBlock`, reactive spells, the hunter's pet.
- `docs/sim/zone-loot.md`: drops, selling at the inn, Group Loot, the loot log and the loot window.
- `docs/sim/outing.md`: the outing track, PvP on the road, distance, healing potions, meals, the cast phase, utilities in the rest.
- `docs/sim/quests.md`: quests are the hero's own, done by quest entry (v120, v121).
- `docs/sim/travel-and-town.md`: flight from the Town, the hearthstone, the way home, the Town and its inn.
- `docs/sim/plan.md`: the planner (`bestWork`): where the hero's work is, worth over cost, a zone finished before it is left, where he can fight, the Town's hand-ins, the work estimate and its error, the trace.
- `docs/sim/flights.md`: the flight paths, the price of any trip (`tripTo`) and the zone change played as a route: discovery, fares, boats, the ground between zones.
- `docs/sim/gear.md`: the other players' gear, saved tracked members, and gear as the progression.
- `docs/sim/loot-and-wear.md`: loot rolls and patience, reputation, durability and the Forge.
- `docs/sim/scale-and-io.md`: the scale tables, the command inputs and the event outputs.
- `docs/sim/honor.md`: honor, the weekly standing against a simulated realm, the rank points and the 14 ranks.
- `docs/sim/battlegrounds.md`: the battleground engine and Arathi Basin: the map, teams and twinks, the picks, the fights and `versus`, death, the score, honor, the queue and the deserter, the departures from Classic.
- `docs/sim/offline.md`: the absence caught up through `simulate()`, the goals of the return and `goTown`.
- `docs/sim/stats.md`: statistics, exploration, achievements and where the balance numbers live.
- `docs/sim/hero-and-finder.md`: the starting outfit, the hero, teammates' looks, character creation, the teleport, the finder, off-spec play, the class trainer.
- `docs/sim/professions-and-crafting.md`: the gathering professions and real crafting.
- `docs/sim/buffs-and-enchanting.md`: the timed buffs and enchanting.
- `docs/sim/class-mechanics.md`: the training dummy, postures, poisons, polymorph and spell uses.
- `docs/sim/guild.md`: the world's other guilds, the recruits and the guild, the guild's renown.
- `docs/sim/dungeons.md`: dungeon runs and their maps.
- `docs/sim/endgame.md`: the Dungeon Set and the wishlist, the zones' factions and the mounts, the weekly raid, the rares.
