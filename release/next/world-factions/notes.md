## Summary

- The world says, for every zone monster and quest monster, which faction it is of (`MobDef.faction`, its FactionTemplate id), the side it attacks on sight when that is not both (`aggro`), that it never answers a neighbour's call for help (`assist: false`) and how far its own call carries when that is not 10 yards (`call`). One import; the diff of `world.json` is those four keys and nothing else.
- The rules are CMaNGOS's, read in its source (`Relations.cpp` `GetFactionReaction`, `Unit::IsNeutralToAll`, `UnitAI::MoveInLineOfSight`, `Creature::CanAssistTo`, `CreatureAI::OnCallForHelp`), over `creature_template.Faction`, `ExtraFlags` and `CallForHelp` and the client's `FactionTemplate.csv` and `Faction.csv` (`stanceLookup` in `tools/import-cmangos/people.ts`).
- A walk no longer meets a monster that does not attack the hero on sight (`attacksOnSight`, read by `meetAlong`): 207 zone monsters are neutral (yellow in the client), 12 attack the Alliance only, 58 the Horde only. The hero still pulls them for a quest or a goal.
- `faction`, `assist` and `call` are data for the packs of #499, which today take every neighbour within 10 yards.
- Closes #535

## Decisions

- Found while reading why #499's gate is red: its failing scenario dies on a Large Crag Boar met on the path, a creature that never attacks on sight in Classic. The owner, 2026-12-18, on the monsters met on the way: « I want it true to classic ». So the fix is Classic's rule, not a softer number.
- A faction with a reputation is read at the standing a race starts with (`Faction.ReputationBase`), as CMaNGOS reads the rank for a creature's reaction: the Syndicate, the Bloodsail Buccaneers and Timbermaw Hold attack on sight; Desolace's Gelkis and Magram centaurs start Neutral and do not. The hero's own standing later is not followed.
- The four races of a side must be met the same way by a faction: the import stops otherwise (no creature of the dump does it).
- A fix, not a balance decision: the route's rule was already CMaNGOS's aggro (`docs/sim/outing.md`), and a neutral monster attacking was never meant.

## Rejected

- Importing the dump's `creature_linking` in the same run: 146 spawns of the open world, the named NPCs' entourages (Princess's boars, Fozruk's escort), which no zone fight reads yet.
- Following the « at war » flag for a creature's aggro: CMaNGOS reads the reputation rank on the creature's side, the flag on the player's.

## Measured

- By these rules 14.7 % of the world's 41,224 spawn points do not attack an Alliance hero on sight (13.2 % a Horde one): 42 % of Dun Morogh's, 38 % of Durotar's, 27 % of Darkshore's, 25 % of Teldrassil's and Elwynn's, 24 % of Mulgore's and Tirisfal's, 23 % of the Barrens', under 5 % in 13 of the 39 zones (Redridge, Stranglethorn, Duskwood, the Wetlands).
- 550 of the 2,617 zone monsters never answer a call (28 % of the spawn points): most hostile beasts (Durotar's tigers, the spiders, the basilisks) and the neutral ones.
- `call`: 5 yards for 74 zone monsters (the starting valleys'), 20 for one, 10 for the others; none has the NO_CALL_ASSIST flag.
