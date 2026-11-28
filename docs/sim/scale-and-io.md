# The genre's numbers, inputs and outputs

Part of the simulation's docs (docs/sim.md).

- **The genre's numbers** (`scale.ts`, its anchors in `CONFIG.scale`, rounded from Classic's tables and interpolated by `curve`): what the screen shows reads as a lot or a little the way it does in Classic.
  The fights stay the sim's (percent of life); this is what they are worth in points.
  - **XP:** `xpToLevel(L)` is WoWWiki's formula (400 at 1, 209 800 at 59); `gainXP(g, points)` takes points and carries them across levels, while `player.xp` stays the fraction of the level (no save change; `xpPoints(p)` reads it back) and `g.xpLog` keeps fractions for « % niv/min ».
    Each level reached says the client's lines (« Tu as atteint le niveau N ! », the life and mana gained on the sheet, one line a base stat that went up: the sheet the character window shows, the talents' passives in it (`heroShown`, `shownSheet` in `player.ts`), before and after) and emits `levelUp` with those `gains` (`LevelGains`, for the UI's banner).
    **A kill is CMaNGOS's `XP::Gain`** (`mobXp(hero, mob, elite, k, instance)`): `BaseGain` (45 + 5 × the level at the same level, × (20 + gap) / 20 up to 4 levels above, × (zero difference + gap) / zero difference under, 0 when gray: `levels.ts xpFactor`), × 2 for an elite (× 2.5 inside an instance, `scale.xp.eliteDungeon`), × the creature's `ExperienceMultiplier` (`CreatureDef.xpK`, 0 for a creature that gives none);
    no bonus for a rare and none for the distance.
    In the zone `fightEnd` multiplies by the group's rate (`CONFIG.zone.xpGroupRate` by members standing: 1, 1, 1.166, 1.3, 1.4: `XP::xp_in_group_rate`) and splits by level (`xpSplit / members`);
    in a dungeon `run.ts win` sums the XP of every creature that fell (a pack's kinds × their counts, a boss, a leeroy's extra pack: each its own level's `mobXp` with its rank and `xpK`), then the same rate and split, halved when the group's top member sees the node gray;
    the members along earn theirs at their level (`sharedXp`).
    A quest pays the dump's XP × Classic's decay (`questLevelK`), rounded; at level 60 it pays its `moneyMax` (`RewMoneyMaxLevel`) in place of the XP, on top of its own money (`Player::RewardQuest`).
    No random-dungeon bonus.
  - **Life and mana:** `heroSheet(content, player)` (the world's tables, Classic's own: the class's base life and mana `content.classLevels[cls][level − 1]` (`player_classlevelstats`), the race and class's stats `content.raceStats[race][cls][level − 1]` (`player_levelstats`;
    a pair Classic lacks, an old save's, takes the first race that plays the class), the gear's stats: life = base + Stamina (1 a point up to 20, then 10), mana = base + Intellect (then 15);
    `hasMana(content, cls)` is « the class has no `hero.power` », so the druid keeps mana, the warrior and the rogue have none, and mana is null for them;
    an unequipped human warrior has 60 life at level 1, 449 at 20, 2 609 at 60;
    armor = the gear's + 2 per Agility);
    `mateLife` and `lifeOf(content, player, mate)` (in `mate-gear.ts`: a teammate's life is the real sheet of the items they wear, the fight unit's own);
    `mobLife(level, rank, mob)` (the monster's own `hp`, the dump's; without one, `life.mob` × `life.rank`: the dungeon side view's packs and bosses, which carry none).
  - **Money:** the monsters' own `gold` (the dump's), `eliteCoins` (`CONFIG.scale.coins`: `mob`, a humanoid's coins by level, × `elite`; the dungeons' end chest and the random dungeon's bonus count in them), `questMoney`, `chestCoins` (road chests), `itemRepairCost` (the Forge's bill: Classic's, from the client's DurabilityCosts and DurabilityQuality: see « Durability and the Forge »), `tierPrice`.
    A new hero starts with no money (`player.startGold` 0).
  - **Items:** `statBudget` is `item.statsPerLevel` × level × slot weight × the quality's gear factor (a level-60 chest: 17 points green, 27 blue, 40 purple).
- **Inputs:** every player action is a `Command` (`commands.ts`) sent with `game.dispatch()`, journaled with its tick.
  `replay(init, journal, ticks)` rebuilds a session; `simulate()` + `autopilot()` (`headless.ts`) run it without a screen.
  `autopilot`'s `guild` option buys at the registrar whenever its window is open: the charter as soon as it can, the next place as soon as it is affordable, the next tier once the roster is full; `recruit` skips the recruits a full list or roster would refuse.
  `quests` (`'wait'` by default: the giver's and the reward frames run out their time; `'now'`: `acceptQuest` / `completeQuest` the tick they open).
  `loot` (`'wait'` by default: the idle player, each window runs out its time under the rule; `'take'`: « Tout ramasser » the tick a window opens); `fingerprint` has the pile and the rule, and the Town's `shopDone` (the flight's errands).
- **Outputs:** `say()` emits chat events whose segments keep item references (no HTML in the sim);
  `emit()` sends other events (`teleport`, `enterDungeon`, `arrived`, `summary`, `travel` as a flight sets off (`setOff`), `arrivedZone` at its landing (or a trip done at once back from a dungeon), `death` when the hero falls in the zone (`fall()`: the group may go on), `item` for each item the hero gets in `addBag`, `errands` for each night's money at the Town, `questOffer` / `questTurnIn` when a quest frame opens…);
  `touch()` raises change flags (`party`, `pops`, `inventory`, `save`, `zone`, `loot` for the loot window…).
  The UI drains them with `takeEvents()` / `takeChanges()`.
  `say(text, tone, cat, mark, of)` marks a highlight (`ChatMark` in `events.ts`: the level reached, a faction's new rank (`of` its id), a collection or a zone's quests completed, a wished item got), which the offline catch-up's report collects.
