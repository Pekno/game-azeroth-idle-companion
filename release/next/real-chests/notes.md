## Summary

- Classic's real treasure chests replace the rolled road chest. The hero's walked path meets the chest points of his zone within `CONFIG.zone.route.chestYd` (90 yd); each is spliced once as a `met` `chest` step (`chestsAlong`, `walkLeg`/`planLeg` beside the nodes' `nodesAlong`), walked to like any stop and opened with no profession.
- A chest pays its own `gobject:` loot table (Group Loot as before, a pile named for the chest) and its own coins (`ChestDef.coins`, the dump's `mingold` to `maxgold`, read by the importer; a crate or a clam holds none). The point is away for its row's respawn (`openChestPoint`, `g.rng.spawn`), pools honoured (`pools.ts`, a new kind `c`), a set's point rolls which chest comes back.
- A locked chest (`ChestDef.lock`) is never walked to (`chestOpens`, the one predicate to change).
- Removed: the rolled chest (`outing.chest`, `zone.chest`, `scale.chest`, `chestCoins`, the chest roll of `extrasFor`, the dashboard's chest curve). Strangers stay rolled.
- Save: `spawnDown[zone].c` (added without a bump), `OutingNodeSave.chest`; an old save's rolled chest step is no outing (a new one from the inn), the rest loads.
- UI: the outing bar's title and tooltip and the chat line name the chest (« Tu ouvres : Solid Chest. »); the baked road chest is kept.
- Closes #545

## Decisions

- **Distance 90 yd** (`route.chestYd`, not the gatherer's 392): Classic has no tracking for chests, the player sees them. 90 yd is CMaNGOS's default `Visibility.Distance.Continents` as remembered; the dump holds no mangosd.conf and the client's own draw distance for a small model was not read, so it is unverified (said in the config's comment).
- Same machinery as the nodes (the walk's avoidance of camps, `meetAlong` for what stands near, pools, respawn, save), with one new down table `c` beside `m` and `n`; existing saved ids keep their meaning (pool member ids: monsters, then nodes, then chests).
- A chest already on the track is not spliced again (read from the track, so a reload needs no extra state).

## Rejected

- A flat copper for a chest or a multiplier on its loot: the owner's « nothing is added flat on the route/step ».
- A clickable or tracked chest mark on the maps: not asked.
- Key items and a lockpicking skill: locked chests stay closed until the owner decides who opens them.

## Open

- Who opens the locked chests (footlockers, `lock.pick` 70 to 250, 328 of the 1,553 points; every footlocker's lock also holds the Open slot at skill 0)? Until then none is walked to.
- Chest loot is now worth much more than the rolled chest (table below, up to ×20 in item value at 50): a Solid Chest's table gives about 1.5 random greens there (a blue in 6 % of them at most), as Classic's. Whether that moves the 50s' economy is for the climb and the owner to judge.

## Measured

`simulate` + `autopilot`, a hero geared with `dollOf` (green, his level), 6 seeds × 3 h per row, no travel, in a zone that fits the level; before = the base with the rolled chest (worktree of the same commit), after = this branch. Opened = `Tu ouvres` lines; item value = the vendor price of the items in the pile when it opened (taken or not).

| Level | Zone | Chests opened per hour | Copper per hour from chests | Item value per hour (cp) | Items per hour |
|---|---|---|---|---|---|
| 8 | zone:12 | 8.8 -> 5.6 | 394 -> 12 | 70 -> 354 | 2.8 -> 42.2 |
| 20 | zone:11 | 7.6 -> 2.8 | 1,252 -> 216 | 388 -> 2,487 | 1.9 -> 18.9 |
| 35 | zone:45 | 5.4 -> 1.1 | 2,446 -> 266 | 1,158 -> 8,978 | 2.6 -> 15.7 |
| 50 | zone:46 | 3.5 -> 1.6 | 2,867 -> 1,706 | 1,199 -> 22,183 | 0.9 -> 12.8 |

The climb replay's fingerprint moved (re-recorded, #545).
