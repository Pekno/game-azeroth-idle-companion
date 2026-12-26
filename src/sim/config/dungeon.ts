export const dungeon = {
  /**
   * A fight is the engine's (run.ts startFight): the group's units against the pack's or the boss's creatures. A pack
   * node is a cluster of the instance's spawns (a Deadmines node holds 36 of them) that the group clears, pull after pull
   * (the owner, issue #44, « we need to realy feel WoW Classic »): `pull.max` of its monsters at once (all of a pack the importer marked `whole`: an authored step's, issue #231), the kinds in proportion,
   * a breath (`pull.gapMs`) between two pulls of the node, until none is left; XP, loot, skins and reputation count the
   * monsters of each pull, as a raid's do (CONFIG.raid.pull). A fight the engine does not end in `maxFightMs` is a wipe (the
   * group gives out). `tries` wipes in a row on the same node and the group gives up (the run ends, no deserter; a won pull
   * starts the count again). Between two pulls the group drinks and bandages until everyone is at `restTo` percent (a break
   * only when someone is under it): the hero eats and drinks from their bag by a meal's rules (run.ts startRest), so a dungeon
   * costs supplies; a fallen member of a won fight is raised by a rez cast at the break (rez.ts), and comes back
   * from the entrance at `rezAt` percent when nobody can raise them.
   *
   * A hero who finds nothing to eat (or drink, for a caster) at a break is not prepared enough: `unprepared.rep` of finder
   * reputation, once a run (the owner, issue #29). The scale: a clear earns `clearRep` 0.8, a Need on an unusable item costs 8,
   * a kick 15 (loot.rep): coming unprepared costs a little more than a clear earns, never a Need's price. The other members
   * eat and drink from a stock of their own (Mate.stock: CONFIG.supplies.max of each at the best tier of their level, free, made full when
   * they join and at the inn), by the same rules as the hero (issue #16, the owner: « a non player should act as a player, with same
   * costs and no non player specific rules »).
   *
   * After a wipe (the owner, 2026-11-03; run.ts startRest, a raid's too) the group sits down before it tries again: everyone
   * stands at `rezAt` percent, life and mana, and nobody pulls until all are full. The hero eats and drinks from their bag,
   * by a meal's rules (zone.rest: their tier's rate, `natural` on top; the others from their own stock, the same way). The group's
   * healers first heal whoever is under the break's floor (`restTo`, 99.5 after a wipe), the lowest first, with their own
   * spells and their real mana (the owner, 2026-11-29, issue #52), then drink; with no healer, only the meal and `natural` are left.
   */
  tries: 3,
  /**
   * The optional bosses of the dungeons (issue #189, the owner: « yes skip optional bosses if multiple wipes on it, wipes on these
   * optional boss aren't counting towards failing the raid/dungeon »; the dungeons' list 2026-11-24): the bosses Classic summons
   * for a quest, which a group never has to fight. After `optionalTries` wipes on one the group walks past it, still up, and
   * those wipes never make it give up (run.ts wipe, as CONFIG.raid.optional). Lord Hel'nurath (Dire Maul West, the warlock's
   * mount quest), Kormok (Scholomance) and Lord Valthalak (Upper Blackrock Spire), the Tier 0.5 summons the world holds.
   */
  optional: ['npc:14506', 'npc:16118', 'npc:16042'] as readonly string[],
  optionalTries: 2,
  /**
   * The seats of a dungeon made for more than five (its `size`, today Upper Blackrock Spire's ten), by size: Classic's usual
   * composition of the ten, three tanks, three healers, four damage dealers (the owner, 2026-11-24, « Played with 10 », then « Upper Blackrock Spire's ten seat 3 tanks »). The finder
   * fills them all; the hero's own group of five is the first five (one tank, one healer, three damage dealers) and the rest are
   * the run's `others` (run.ts), who fight beside them as a raid's other seats do. A size missing here is played with five.
   */
  seats: { 10: { tank: 3, heal: 3, dps: 4 } } as Record<number, Record<'tank' | 'heal' | 'dps', number>>,
  rezAt: 50,
  restTo: 90,
  /**
   * (`cost`: the most the estimate prices a pack's fight at, in the tank's lives (combat/estimate.ts fightCost on the tank, the
   * healer's work not counted: a tank takes more than its life over a fight that a healer carries); a pull is cut to fewer of
   * the pack's monsters while it costs more, down to one, as a group pulls what it can hold. A real pack (`whole`, every
   * authored step's) is never cut: it comes whole, as in Classic.)
   */
  pull: { max: 3, cost: 1.5, gapMs: 4000 },
  unprepared: { rep: -2 },
  maxFightMs: 300000,
  /**
   * The incident budget: a run has one incident slot (one more for a hero of a bad reputation rank, CONFIG.rep), each
   * filled at this chance when the run starts (its own stream), on a fight of the route drawn then, and played on that
   * fight's first try: « un incident notable tous les 2 ou 3 runs ». Its kind is drawn with it, by today's rules: a
   * patrol anywhere, a leeroy before an uncleared pack, the under-geared tank and the AFK healer when the group has
   * them, a disconnection on a boss. Each is an event of the fight itself (run.ts startFight): a leeroy's next pack joins
   * at once, an AFK or a disconnected member acts never, the under-geared tank is `gear`, a patrol is `patrol`.
   */
  incidentPerRun: 0.45,
  incidents: {
    /** A leeroy runs ahead to the next pack for this long (the screens' run). */
    leeroy: { runMs: 6000 },
    /** The under-geared tank: his armor × armorK and his life × hpK. */
    gear: { armorK: 0.6, hpK: 0.8 },
    /**
     * A real patrol (the instance's `patrols`) joins after `afterMs` of the fight, when its path passes within `reach` yards of the fight.
     * `reach` is the importer's default step radius (CMaNGOS's assistance radius), not Classic's aggro radius; the world keeps each fight within
     * `dungeonMap.patrolScan` (30 yd), so tuning it up to there needs no re-import.
     */
    patrol: { afterMs: 6000, reach: 10 },
  },
  /** The end chest: the coins of `chest` elites of the dungeon's top level, × (1-2). */
  chest: 12,
  /**
   * Reputation for a dungeon cleared (the finder's own reputation, no racial): 3 at first, so a rank takes runs to earn. With the
   * group's bonus and the decay, a fair hero reaches Fiable in ≈ 11 runs and Exemplaire in ≈ 30 at 18.
   */
  clearRep: 0.8,
  clearLoyalty: 6,
  speed: { move: 20, ghost: 34 },
  timing: { firstArrival: 600, betweenArrivals: 300, afterArrivals: 900, rezMs: 900, summaryMs: 1500 },
  quitter: { replaceMs: 5000, waitMs: 5400 },
} as const;
