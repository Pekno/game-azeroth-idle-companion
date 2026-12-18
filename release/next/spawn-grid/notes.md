## Summary

- The world holds the exact spawn point of every zone monster and gathering node (`ZoneDef.spawns`), in place of the clusters `MobDef.at` and `NodeDef.at`: who spawns there or the alternatives, the respawn's minimum and maximum, the pool, the pools above it and the point's own chance in its pool.
- The camps the sim walks to are derived from the points when the content is built (`src/content/camps.ts`, the importer's clustering moved there), so no reader of `at` changes. #481's new plan and #499 read the points themselves.
- The world also says who stands where (`ZoneDef.people`, 1,511 people of service with their role, title, side, what a trainer teaches and the capital they stand in). Data only: the towns of #502 will read it, with no import of their own.
- An inn is an innkeeper's: eight creatures that only carried the innkeeper's flag are no longer inns.
- Closes #497

## Decisions

- The owner, 2026-12-18: « Since we won't be using "clusters" anymore replace the import step by the new exact location into grid », and « Let's start the whole work to make this changes live ! ».
- The world stores whole yards, not cell indexes: the walk grid's origin is in the grid's own file and aligned on the terrain's tiles, so the world cannot name a cell. The sim maps a point to its 4.17-yard cell.
- The clustering's two numbers (50 yards, 20 camps) have one home, `CAMP_RADIUS` and `MAX_CAMPS` of `camps.ts`; `positions.clusterRadius` and `maxClusters` leave `config.json`.
- A quest's own places (giver, ender, goals' spots) stay clusters in this import: a goal's place is made of monsters, objects and areas together, of which only monsters and nodes are in the grid. #481's new plan says how a kill goal reads the grid.
- An innkeeper is a creature with the innkeeper's flag whose gossip menu has the option that binds a Hearthstone (`innkeeperRule`), CMaNGOS's own rule, never a list of names. The zones' inns, the people's `innkeeper` role and the innkeepers' supplies read that one rule.
- A capital's people are told from the neighbouring zone's by the client's area of the ground under them, and by the capital's own box of the client's map where the terrain does not name it (Undercity lies under the Ruins of Lordaeron, Ironforge's ground is Dun Morogh's).

## Rejected

- Storing the points with the dump's decimals so that the derived camps equal the old clusters exactly: 0.6 MB more and the only fractional positions of the world, for a grouping #481 and #499 stop reading.
- Rebuilding the walk grids with the exact points in this import: the stored grids stay, and what the exact points change there is #499's to decide (below).

## Open

- #499: 364 monster points and 270 node points stand on a blocked cell of the walk grid, 2,279 and 573 on water, 2 outside it. Built again with the exact points as its places (a trial, nothing stored), the walk-grid tool finds three pieces of land in Durotar the road does not reach, holding Armored Scorpid points, and 32 places farther than 25 yards from walkable ground (14 today).
- #499: 62 pools of the dump have members in more than one zone; each zone's table carries its copy with the dump's limit.
- #502: the Undercity's box also takes the people who stand above it in the Ruins of Lordaeron; 14 trainers (weapon masters and the like) have no subject.
- CMaNGOS's `PoolManager` is not in the local checkout of its source: what a member's chance of 0 means (the members with none share equally what the explicit ones leave) is the importer's existing reading, not re-read in the core.

## Measured

| | Before | After |
|---|---|---|
| `world.json` | 19,353,349 bytes | 20,014,958 bytes (the grid 0.46 MB, the people 0.20 MB) |
| Monsters' and nodes' places | 22,577 clusters | 41,224 monster points and 17,439 node points, 102 sets of alternatives, 3,970 pools in the zones' tables |
| Pooled points | (not in the world) | 16,997 node points, 1,481 monster points; 4,065 node points with a chance of their own |
| Inns | 53 marks | 45 (Elwynn Forest, Tirisfal Glades, Durotar and Teldrassil lose one, Dun Morogh and Mulgore two) |

- The unchanged importer rebuilt the committed world byte for byte before the change (35 s); the new one is stable over two runs.
- Outside `spawns`, `people`, the monsters' and nodes' `at` and the eight inn marks, the world is identical to the one before.
- With the points left unrounded the derived camps equal the old clusters exactly, all 2,926 placed monsters and nodes: the point sets, the strays and the places nobody can walk to are the same. Rounded to the yard, 1,175 are identical and 1,751 differ, each standing for the same number of points: the old biggest camp's centre is within 1 yard of a new camp's for 90 % of them, within 25 yards for 99 %, 225 yards at most.
- The pinned climb session is re-recorded for that rounding, and two tests take another seed (a walk's speed on a leg too short for its tick, a battleground match that now ends early). Neither the people nor the inn rule moved a pinned session.
- The climb against the base's run: in the pull request's description.
