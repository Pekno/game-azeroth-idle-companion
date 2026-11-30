# Statistics, exploration and achievements

Part of the simulation's docs (docs/sim.md).

- **Statistics, exploration and achievements** (`stats.ts`, `explore.ts`, `achievements.ts`; the « Hauts faits » window, 2026-10-28).
  They are a record: nothing in them moves the game (the balance numbers are unchanged).
  - **Statistics** (`Player.stats`, by id;
    `STATS` is the table `{ id, label, cat, money? }`, `STAT_CATS` the nine categories in the window's order: Personnage, Victimes, Morts, Quêtes, Voyages, Donjons & raids, Social, Métiers, JcJ (`honorKills` « Victoires honorables », one per enemy player killed who isn't gray to the hero;
    `pvpFights`, `pvpWins`, `pvpDeaths`: the road's PvP steps, `zone.ts` `pvpFightStart` / `pvpEnd` / `fall`) (`nodesGathered` « Nœuds récoltés », one per node the hero gathers;
    `skinned` « Créatures dépecées », one per corpse the hero skins);
    `stat(g, id, n)` adds).
    Counted at: `loot-window.ts take` and `run.ts finishRun` (`goldLooted`, copper from corpses, road chests and the dungeon chest: the `gold` achievements' counter), `zone.ts questDone` (`goldQuests`, `questsDone`), `questOver` given up (`questsGivenUp`), `player.ts innSale` and `sellAt` (`goldSold`), `forge.ts repairGear` (`goldRepairs`), `road.ts` restock and `buySupply` (`goldSupplies`), `Game.step` (`fortune`, the most gold ever held, a high-water mark), `zone.ts fightEnd` (`kills`, and `elites` for an elite fight) and `run.ts win` (a pack's monsters, a boss: `kills` and `elites`), `rares.ts rareKilled` (`rares`), `bossDown` (`dungeonBosses`, `raidBosses`), `zone.ts fall` (`deaths`), `run.ts wipe` (`wipes`), `zone.ts markStep` (`outings`, on the first step of an outing), `startInn` with `why` `'hearth'` (`hearths`: the stone really cast, not the toggle of `useHearth`), `setOff` (`flights`), `explore.ts` (`discovered`), `run.ts finishRun` (`dungeonsDone`), `raid.ts raidClear` (`raidsDone`), `zone.ts acceptInvite` (`groups`), `group-kick.ts startHeroVote` passed on a known ninja (`ninjas`), `guild.ts joinGuild` (`recruits`), `loot.ts` a roll won by the hero (`rollsWon`: dungeon rolls;
    a raid's DKP and master-looter wins are not counted).
    A save from before has no counts (the `quests` achievements read the zones' lists too).
  - **Boss kills** (`Player.bossKills[instanceId]`: counts by boss index): `bossDown(g, inst, boss, raid)` from `run.ts win` (a dungeon; the index is the node's `ref`) and `raid.ts raidBossDown`; `bossKills(g)` lists `{ inst, boss, name, kills }` for the statistics (« <boss> (<instance>) »).
  - **Exploration** (`Player.explored[zoneId]`: area ids; `CONFIG.explore.every` 3): `explore.ts exploreStep`, called by `zone.ts markStep` after a step counts, discovers one undiscovered `ZoneDef.areas` entry when `(outing − 1) % every === 0` (the first step of each outing, then every third), drawn on `game.rng.explore`.
    It says `Découverte : <area>.`, emits `{ type: 'discover', zone, area }`, counts `discovered`, touches `achievements` and `save`, and checks the `explore` achievements.
    No XP: the climb does not move.
    Measured on 4 climb seeds (v46): every zone the hero leaves is explored at 100 %, from the 11-20 bracket to the 51-60 one, so the Explore achievements come with the climb; raising `every` would make exploring a goal of its own, and the XP WoW pays for a discovery would be a genre rule to propose (none today).
    Helpers: `exploredIn`, `undiscovered`, `exploredShare`.
  - **Achievements** (`Player.achievements[id]` = the clock's stamp, 0 unknown; `World.achievements`): `achIndex(content)` (by id, by criterion kind, and `metaOf`: which metas list an id; built once per content in a `WeakMap`), `visible(g, a)` (no `side`, or the side of the hero's race: `RaceDef.faction`), `progress(g, a): { done, of, crit? }` (pure; the window uses it.
    `level`, `gold`, `quests`, `exalted` count;
    `mount` and `tabard` are 0/1;
    `explore`, `lore` (the predicate of the « all the zone's quests » line: `zoneProgress`), `boss` (the instance's name added when the list spans several), `exaltedWith`, `rares` (one line per rare of `zoneRares`, done exactly when the collection is) and `meta` list their items;
    `rare` is 0/1 with a line per zone), `complete`, `earn(g, a, silent)` (the stamp;
    unless silent a gold chat line `<hero> a accompli le haut fait [<title>] !` with mark `ach` and `of` the id, so the offline report keeps it as a highlight, and the `achievement` event;
    touches `achievements` and `save`;
    then the metas that list it), `checkAch(g, kind, at?)` (earns what the counter just completed;
    `at`, a zone or faction id, restricts the list criteria to it).
    Hooks: `level` in `gainXP` (on a level), `gold` at the coin sites, `quests` and `lore` in `questDone`, `mount` in `buyMount`, `tabard` in `buyTabard` and `wearTabard`, `explore` at a discovery, `boss` at the boss kills, `exalted` and `exaltedWith` in `gainReputation` (a new Exalté), `rare` and `rares` in `rareKilled` (the first kill of a rare of the zone).
    `initAchievements(g)` ends the `Game` constructor: it grants quietly (stamp 0, no line, no event) everything a save already meets, all kinds, metas last; a new hero gets nothing.
    For the window: `visibleAch(g, cat?, sub?)`, `seriesShown(g, list)` (an `after` series shows what is earned plus the next one), `achPoints(g)`, `recentAch(g, n)` (by stamp, ties by earn order, newest first), `achCounts(g, cat?, sub?)`, `isEarned`, `earnedAt`.
  - **The clock** (`Game.clock`, 0 until told; the sim never reads the wall clock; it is the wall-clock stamp for dates, unrelated to the minimap's in-game clock, `sim/text.ts` `clockStr`, read from `game.time`): the `clock { now }` command (journaled; exempt from the Town window's reset like `guildAway`) sets it.
    `ui/app.ts` sends it at boot and every 60 s; headless runs send none, so the stamps are 0 (the window shows « — »).
    The first `clock` with `now > 0` dates every earned achievement still at stamp 0 (the retroactive grants of `initAchievements`, as WoW dated 3.0's the day they were awarded; `touch('achievements', 'save')` only if one changed; a stamp already set stays).
    The offline catch-up takes `since` (`CatchUpOptions`: the wall-clock ms the absence began, the save's `savedAt` at boot or the hide time on a return to a hidden tab) and sends `clock` with `since + played` before each 60 s slice of `playCatchUp`, so what is earned meanwhile is dated within the absence;
    the `ach` lines fill the report's « Moments forts » (six at most).
  - The event stream gains `achievement { id }` and `discover { zone, area }`, the change flags `achievements`, the chat mark `ach`; `fingerprint()` covers the four saved fields and the `explore` stream.
- **Balance numbers** are all in `config.ts` (their reasons in `docs/design/balance.md`), which assembles one file per top-level section, `config/<key>.ts`, the genre's tables in `config/scale.ts`.
  A new section is a new `config/<key>.ts` plus two lines in `config.ts` (the import and the key), both in alphabetical position.
  Flavor text (barks) and names are in `base.json`.
