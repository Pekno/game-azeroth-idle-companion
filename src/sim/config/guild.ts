import { tr } from '../../i18n/index.ts';
import type { Trait } from '../types.ts';

/**
 * The guild (Phase E: a money sink and a roster). Recruits are the future members, in the roster before the charter
 * (at most the first tier's size), bought at the Town's registrar for `charter.price` with `charter.signatures` of them to
 * sign it (Classic's 10 pa); founding keeps them as members. The roster holds `tiers[tier].size` members, the next tier bought there at its
 * price; `places` are the prices of the 2nd, 3rd and 4th place a member may take in a dungeon group (the companion
 * has the first). Every price at the hero's reputation rate (rep.ts pricedFor). With the hero (walking with them, in
 * their run), a member earns the XP of each kill and quest they share at their own level, Classic's rule (guild.ts
 * sharedXp: a monster gray to them gives nothing, a dungeon's XP split by the group's levels), and has no climb of
 * their own (`own`) meanwhile; the only cap is the game's (levels.max), so a member may end up over the hero, away
 * from them. They keep the gear and the level they had as strangers when they join, and wear real items from then on
 * (mate-gear.ts; MemberSave.gear): the Need rolls they win with the hero, the raid's loot, the drops of their own runs
 * and the road finds below (`gear`); their gear score is derived from what they wear.
 *
 * The guild lives without the hero (guild.ts guildStep; the owner, 2026-10-24). Presence: sessions of `toggleMs`, each
 * one online at onlineChance × the member's `pace` (MemberSave.pace, drawn in `pace` when they join), within
 * `onlineShare`; the companion at least `companionShare`, leaving the hero's zone group between two steps when they log
 * off and walking back in when they are on again. A member seated with the hero (the queue, the run, the raid) stays
 * online until it ends. Their loyalty drifts by the hero's rank (rep.ranks[].loyalty, per hour), a warning under
 * `warnBelowLoyalty` (once), and under `leaveBelowLoyalty` they leave at their next presence toggle or after a run.
 * At the level cap (`own.farm`) a run is a farming run: the leader takes up to `farm.mates` idle level-60 members (a full group of five)
 * to the 5-player dungeon whose boss tables hold the most upgrades for them (sim/guild-farm.ts), and each gear drop goes by a Need roll
 * among the members it upgrades. Below the cap the runs are as before (`mates`).
 *
 * Their own climb (`own`): every `own.xpTickMs` online away from the hero, `pace` / scale.climb's minutes at their
 * level of a level, so a member at pace 1 online `onlineChance` of the time climbs at ≈ 60 % of the target pace (the
 * companion, mostly with the hero, at the hero's own pace instead). Their own runs: an idle
 * member (online, not in a run, not seated, not walking with the hero) leads one every `own.everyMs` on average (a
 * guild timer divided by the idle count), with up to `own.mates` idle members of a level for the same dungeon, busy
 * for `own.runMs` (not queued for the hero's places; the raid night seats them anyway): ≈ (1 + mates) × runMs /
 * everyMs, ≈ 23 % of the online members busy at any time. A run's end rolls the dungeon's real boss tables (a drop goes to
 * a random seat of the five, a member there wears it when it is an upgrade; a purple is skipped: epics are the raid's).
 * In a group with the hero, a member fights at their own level (their unit is built from it) and the dungeon's XP is split by the group's levels
 * (WoW's rule, run.ts win: a 60 among 18s cuts it ≈ 32 %, then halves it, its monsters gray to them: levels.grayGroup,
 * −66 % in all); the queue seats the members closest to the hero's level
 * first, none under `levelBehind` levels below the hero in a random queue (the lowest dungeon's unlock level in a
 * list of dungeons), and none to a dungeon under their level (every monster gray to them: queue.ts outgrown).
 */
export const guild = {
  /** A guild's name, as the hero may type it and as the base's other guilds are. */
  nameMax: 24,
  /**
   * The world's other guilds (sim/rivals.ts): the share of the players met who already belong to one, by the hero's level as
   * they meet. Those are never recruited. Few at the start, where the first recruits are the way to the charter; most at 60.
   */
  rivals: { share: [[1, 0.15], [20, 0.3], [40, 0.45], [60, 0.65]] as ReadonlyArray<readonly [number, number]> },
  charter: { price: 1000, signatures: 5 },
  tiers: [
    { size: 10, price: 0 },
    { size: 20, price: 10_000 },
    { size: 30, price: 200_000 },
    { size: 40, price: 2_000_000 },
  ],
  places: [5_000, 100_000, 1_000_000],
  /**
   * The members' gear on their own (guild.ts roadFinds, mate-gear.ts findGear). The curve: a member's gear is measured by its
   * average level × quality over the slots they could fill (an empty one counts 0), against a target that reads as a `k` of
   * CONFIG.gear.mate: `ahead` × the par stranger's k at their level (mate-gear.ts parK), × the mix of their role, × their level
   * × a green's quality: a member who plays keeps up with a stranger of their level. Every `own.xpTickMs` online (with the hero
   * too: they play on their end), a member finds an item with a chance of `find.rate` × their pace × how far behind the target
   * they are (the shortfall over `find.full`, at most `find.boost` times): it stops once they are ahead, so nobody climbs past
   * the curve by idling and a member who levelled fast catches up. The item comes from the pool of their class, role and level
   * (never a purple: epics are the raid's), aimed at the target and at their weakest slot, and is worn only if it is an upgrade.
   * `say`: a blue or better is said in the guild's chat (`say.gapMs` of game time between two lines, guild-wide).
   */
  gear: { ahead: 1, find: { rate: 0.12, full: 0.12, boost: 3 }, say: { minQuality: 'blue' as const, gapMs: 90_000 } },
  onlineChance: 0.6,
  /** A session's length, online or off (1-3 min before the guild's life: a toggle every other step). */
  toggleMs: [120_000, 360_000],
  onlineShare: { min: 0.3, max: 0.9 },
  companionShare: 0.8,
  pace: { min: 0.6, max: 1.4 },
  levelBehind: 5,
  own: { everyMs: [7_200_000, 12_000_000], runMs: [720_000, 1_200_000], mates: 2, seats: 5, xpTickMs: 60_000, farm: { mates: 4 } },
  newMemberToggleMs: 90000,
  chatMs: [40000, 90000],
  firstChatMs: 45000,
  leaveBelowLoyalty: 10,
  warnBelowLoyalty: 25,
  joinLoyalty: { bonus: 15, min: 30, max: 90, fallback: 55 },
  defaultLoyalty: 55,
  /** clamp((rep - repPivot)/repDiv + (x - pivot)/div, min, max) */
  recruit: {
    repPivot: 30,
    repDiv: 60,
    min: 0.05,
    max: 0.95,
    dungeon: { pivot: 50, div: 200 },
    zone: { pivot: 40, div: 100 },
  },
  /**
   * While the player is away (sim/offline.ts catchUp, guild.ts offlineMembers): per hour of the absence played (capped
   * like it, CONFIG.offline.capMs), each member but the companion (who walks with the hero and shares their
   * kills and quests) gains `levelPerHour` of a level, up to the level cap (past the hero's, like their own climb), and plays the
   * hours' road finds (`gear.find`, a find a minute at their share of the time online, so they stay on the curve), quietly. Over the
   * 8 h cap: 4 levels. It comes on top of what the catch-up's own play gives them (it runs guildStep: their sessions, their own
   * climb, runs and finds, `own`).
   */
  offline: { levelPerHour: 0.5 },
  /**
   * The guild's renown (starting points): its points, `max` at most, paid per titularised member present (the hero included, the trials
   * not): `dungeonPer` each in a dungeon run with `dungeonSeats` or more of them, `raidBossPer` a raid boss and `raidClearPer` a raid cleared
   * (no floor), `bgWinPer` each in a battleground won with `bgSeats` of them beside the hero. No rounding: each gain is kept to the hundredth, the whole part is what the player reads
   * (guild.ts changeRenown). Less for a raid given up (`gaveUp`), lost (`raidLost`) and for a member
   * who leaves. `ranks`: the name of each, the points it begins at and the `mastery` of those who apply at it.
   * The guild's lean `s` (0 all JcE, 1 all JcJ; guild.ts guildLean) scales what it earns: a JcE gain (dungeon, raid) × min(1, 1 + `kind.floor` − s),
   * a JcJ gain (a battleground won, `bgWinPer`, with `bgSeats` titularised members on the team beside the hero) × min(1, `kind.floor` + s);
   * `kind.words` are the cuts of « JcE / hybride / JcJ ». The owner's picks of 2026-12-04 and 2026-12-13 (#367), invented, not Classic's;
   * `bgWinPer` 0.20 (#384, the rule re-run on 16 seeds, without rounding; 0.15 on #367) (a JcJ guild's battlegrounds against a JcE guild's dungeons, an hour of each).
   */
  renown: {
    max: 5000, dungeonPer: 2.5, dungeonSeats: 4, raidBossPer: 0.4, raidClearPer: 2, gaveUp: -3, raidLost: -10, memberLeft: -2,
    bgWinPer: 0.20, bgSeats: 4, kind: { floor: 0.5, words: [1 / 3, 2 / 3] },
    ranks: [
      { name: tr('Inconnue'), at: 0, mastery: 58 },
      { name: tr('Connue'), at: 100, mastery: 66 },
      { name: tr('Respectée'), at: 400, mastery: 75 },
      { name: tr('Réputée'), at: 1200, mastery: 88 },
      { name: tr('Illustre'), at: 3000, mastery: 100 },
    ],
  },
  /** The longest note the hero may leave on a member or a former member (Classic's 31). */
  noteMax: 31,
  /** The former members kept (Guild.former, newest first): `max`; when full the oldest goes. */
  former: { max: 10 },
  /** The guildless people kept as contacts: `max`. */
  contacts: { max: 30 },
  /** Applicants: at most `max` waiting, new ones every `everyMs` of game time, drawn among the contacts met in the last `window`. */
  applicants: { max: 3, everyMs: 90 * 60_000, window: 15 },
  /**
   * The trainer's training of a member: `ms` of game time, `gain` points × (100 − mastery) / 50, its `price` in copper =
   * base × k^((mastery − at) / per), and the trainings at once by guild tier (`slots`).
   */
  training: { ms: 45 * 60_000, gain: 4, price: { base: 10_000, at: 30, per: 20, k: 5 }, slots: [1, 2, 3, 4] },
  /** The loyalty a member loses by leaving a run. */
  leaveRunLoyalty: -5,
  /** How long a companion who left the road group for a tag stays out of it (issue #33); a design number, not Classic's. */
  roadSulkMs: 15 * 60_000,
  /**
   * The trial (guild.ts joinGuild, titularise): every recruit of a founded guild joins « à l'essai », a member in every way but that
   * a guild dungeon's renown counts only the titularised and that rejecting one is free. Titularising gives `promoteLoyalty` loyalty.
   */
  trial: { promoteLoyalty: 10 },
  /**
   * The evaluation (guild.ts toggleAudit, gainInsight): a member's mastery is hidden until the hero has played with them.
   * At most `slots` are evaluated at once; their `insight` (0..100) grows `roadPerMin` per minute of game time walking with the hero
   * in the zone, `dungeonBoss` / `raidBoss` per boss fought together (× `wipe` on a wipe), `pvpFight` per road PvP fight for the JcJ evaluation (× `wipe` on a loss; an invented number, like the bosses') and ends at 100 (the number is shown from
   * then on). The knowledge shows in steps: nothing, the word from `word`, a range of `rangeWidth` points from `range`, the number.
   */
  audit: { slots: 4, roadPerMin: 1.5, dungeonBoss: 10, raidBoss: 20, wipe: 0.5, pvpFight: 10, word: 25, range: 60, rangeWidth: 15 },
  /**
   * Excluding a titularised member costs renown (guild.ts kickCost): `base` × 2^floor(heat) points, `max` at most, the guild's heat
   * (Guild.kickHeat) +1 per exclusion and decaying by 1 per `decayMs` of game time. Free when one of the `freeTags` has been seen
   * on them (Classic kicked a ninja without drama).
   */
  kick: { base: 5, max: 40, decayMs: 12 * 3_600_000, freeTags: ['ninja', 'greedy', 'toxic', 'ragequit', 'quitter', 'afk', 'leeroy'] as readonly Trait[] },
} as const;
