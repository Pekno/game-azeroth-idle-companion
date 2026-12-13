# The game loop: Game, time and randomness

Part of the simulation's docs (docs/sim.md).

- **`Game`** (`game.ts`) owns all state:

  - `content`
    The base and the world, validated once (`Content`, required in `GameInit`): every def the sim reads
  - `player`
    Saved progression: hero `name`/`race`/`gender`/`cls`, level, xp, gold, rep, bag, the `bags` worn beside the backpack (`CONFIG.bags.slots`, `bags.ts`), equipment (17 slots, each item with its durability `dur`) and `guild` (`founded`, `tier`, `places`, `members`: the recruits of the guild-to-be before the charter, no `friends` list since #77;
    members carry their `level`, `xp`, `gs`, `traits`, and get runtime `online`/`nextToggle`), companion (a member), `deserterMs`, `zone` (zone id), `questsDone` and `questsGiven` (quests done and given up, by quest entry), the road's options and `autoRepair`, the `wishlist` (item ids), the zones' factions' points (`reputations`), the `tabards` bought and the one worn (`tabard`), the inert `potions` and `factionItems` (goods since removed), and the `mount` (0, 1, 2);
    the rares killed (`rares`, by monster id), the time before each killed rare is back (`rareDown`, game ms: the save's form of the runtime `Player.rareBack`, a game time) and the zones whose collection is complete (`collections`)
  - `hero`
    `HeroKit` built from the player (`hero.ts`; `refreshHero()` rebuilds it after `player.role` changes): race def (with its racials' texts), class hero def, queueable `roles`, the spec `role` (`Player.role`; the default is `soloStyle`: the damage role, every class's, with that tree's suggested build; tank or heal is a free pick at creation and at the trainer) and the solo `style` (= the spec), `gender`, and `clsName` / `raceName` as they read for that gender
  - `settings`
    The player's options, `player.settings` (saved): `autoAccept`, `rollPolicy` (`manual` / `fair` / `aggressive`, the `autoRoll` flag before), `invitePolicy` (« Invitations sur la route » : `manual` / `all` / `support` / `none`), `recruitPolicy` (« Recrutement » : `manual` / `good` / `all`, who joins the guild (the guild-to-be before the charter) without a click), `innShop`, `autoTravel`, `wishFirst` (« Préférer ma liste de souhaits »), `lootPolicy` (« Ramassage » : `all` / `keep` / `manual`, the loot window's rule) (`DEFAULT_SETTINGS` in `types.ts`);
    every one of them is set in the Aventure window (A), the contextual spots keeping a copy
  - `combat`
    The combat log for the screen (`sim/combat-log.ts`): `logOn` (`GameInit.combatLog`, main.ts only), the ring of records `log` with its `seq`, the last fight's `fightMeters` and the `names` of the units
  - `mode`
    `'zone'` or `'dungeon'`
  - `zone`, `group`
    Zone state machine `wait` / `come` / `fight` / `die` / `loot` / `rest` / `dead` / `fallen` / `travel` / `inn` / `event`, with the outing `track`, `outing` (its current step) and `task` (the quest in hand); the zone group (`group[0]` is the hero).
    `g.zoneDef()` is the current zone of the world
  - `queue`
    `queue` / `wait` / `prop` / `go` (null when not queued)
  - `run`
    Dungeon run `arrive` / `move` / `fight` / `dead` / `ghost` / `rez` / `wait` / `loot` / `done` / `over`, with its own `rng` and map layout (`layoutOf(dj, seed)`: the dungeon's stored one, copied;
    `seed` paints the map's cosmetic noise), its fight (`RunFight`: the engine's `Fight`, its units and its records, see « The dungeon fight »), the tries on the node (`att`), `gaveUp`, the members' damage and healing (`meters`), its incident budget (`incidents`), the hero's costly Needs (`abuses`), and the group's bonus (`prime`);
    a raid's run has `raid` (`RaidRun`, `raid.ts`: its other seats, readiness, lockout, loot), and `mates` is then the hero's group of five
  - `rolls`
    Active loot rolls
  - `loot`
    The loot window open (`LootPile`, `sim/loot-window.ts`: its `rows`, coins and items, its `t` out of `dur`), at a corpse, a road chest or a dungeon's pack or boss; null otherwise
- **Where the zone loop works** (`ZoneState.decide`, `ZoneState.lastPlan`): with « Voyager automatiquement vers la meilleure zone » on, `autoTravel` asks the planner (`zone/plan.ts`, `docs/sim/plan.md`) only when `decide` is set (a new outing, a hand-in, a level, a giver with nothing to do, the outing's end; not on landing), once, and sends the hero to the zone it names. The plan is kept in `lastPlan` for the trace. The planner reads the log and the content and draws no stream.
- **Time:** `advance(ms)` runs fixed `CONFIG.tickMs` (20 ms) ticks of game time; the UI passes real dt × speed (×1 or ×2, the game's top speed; the debug hook takes any).
  Delays use `game.after(ms, fn)` (game time), never `setTimeout`.
- **Randomness:** only `Rng` (mulberry32).
  Streams: `game.rng.zone/queue/guild/loot/explore/gather/wear/pvp/rez/social/craft/dummy/world/rivals` (`loot` forked fourth, `explore` after it, `gather`, `wear`, `pvp`, `rez`, `social`, `craft`, `dummy`, `world` (the other players killing rares, `rares.ts`) and `rivals` (the other guilds' poaching, #25) last, so the others keep their seeds;
  `dummy` draws the Town's training dummy fights and nothing else;
  `social` (2026-11-06) draws the guild's applicants and a contact's answer, nothing else;
  a fight's avoid rolls come from `Rng.branch(salt)`, a stream derived from the fight's state without advancing it;
  `pvp` draws the PvP steps of the road (`sim/pvp.ts`) and each PvP fight's own fork, nothing else, and is in the `fingerprint`;
  `explore` draws the subzones discovered and nothing else;
  `gather` draws a node's uses and the professions' skill-ups, nothing else, and not at all for a hero with no profession;
  it rolls zone drops, whose draw count varies with the loot tables), plus `run.rng` per dungeon (seeded from the queue stream).
  Cosmetic randomness in `render/` uses `fxRng` and never touches sim streams.
