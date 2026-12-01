import type { Trait } from '../types.ts';
import type { Quality } from './gear.ts';

export const loot = {
  /**
   * A dungeon's pack rolls one table per monster (each kind of the pack, n times: the importer's `mobs`), a boss its
   * own once (a CMaNGOS boss table already holds the boss's whole drop; a raid's too, 46 a clear when it rolled
   * twice): a slot item of `rollFrom` or better (a blue off trash, a piece of a Dungeon
   * Set) is rolled for like a boss's, the rest is picked up by a random member (the genre's group loot; a wished piece
   * would otherwise go to the hero one time in five).
   */
  pack: { rollFrom: 'blue' as Quality },
  /**
   * The loot window (« Butin », sim/loot-window.ts; the owner, 2026-10-24: WoW's looting moment): after a fight won or a
   * road chest, the group stands at the corpse for at most `ms` of game time while the coins and the hero's drops wait
   * to be clicked; then the player's rule (settings.lootPolicy) takes what is left, or leaves it. The walk to the next
   * step is skipped for the time stood (zone.ts lootDone): a fight costs `ms` − zone.pace.waitMs more when nobody clicks.
   * In a dungeon, the run's `loot` mode waits for it as it waits for the rolls.
   */
  window: { ms: 3000 },
  /** The loot history (« Butin » tab of the Aventure window): the last items won, from the zone's outings and the runs; the save keeps them. */
  logMax: 50,
  /** The item templates a member is remembered to have won with the hero (MemberSave.got: they don't want another), the latest kept. */
  gotMax: 100,
  rollMs: 15000,
  autoRollMs: 1800,
  fadeMs: 450,
  npc: {
    ninjaMs: [300, 800],
    needIfUsable: 0.75,
    needMs: [1200, 5700],
    greed: 0.7,
    otherMs: [1500, 6500],
  },
  patience: {
    start: 100,
    needUnusable: -40,
    /** −15 until the roll policies: an aggressive hero (Need on anything the class can use) was voted out of most runs. */
    needNotUpgrade: -10,
    needTooMany: -10,
    tooManyAt: 2,
    leaveToGreed: 5,
    leaveToPass: 8,
    voteBelow: 30,
    voteFailBonus: 6,
    kickNinjaBonus: 10,
  },
  /**
   * Reputation by roll: a Need on an item the class can't use, on a non-upgrade (−3 until the roll policies), leaving an
   * item to someone who needs it, being voted out. Fair play pays in patience (+5 / +8: the cohesion, the group's
   * bonus) and loyalty, not in reputation any more (+2 until the ranks: a fair hero went from 60 to 100 in two runs;
   * at +0.5 still in three): a dungeon cleared and the bonus are what earns a rank.
   */
  rep: { needUnusable: -8, needNotUpgrade: -0.5, fairPlay: 0, kicked: -15 },
  /**
   * The group's bonus (« Prime du groupe ») at the end chest, for a run whose patience ended at `patience` or more and
   * where the hero made no Need that cost patience: `rep` reputation (the finder's own, no racial), and at `chance` one
   * item for the hero alone: drawn from the pool of every boss of the dungeon (the items with a slot, green or better,
   * their tables can drop, each weighted by its expected drops a kill; never one the hero wears or carries or that fell
   * in the run; one the hero's class can use first), else a procedural item of the dungeon's top level, blue at `blue`
   * (`tries` bounds the draws of that fallback for one the class can use).
   */
  prime: { patience: 80, chance: 0.5, tries: 3, blue: 0.35, rep: 0.5 },
  /**
   * A patient group plays together (« Cohésion »): while the run's patience is at `at` or more, the party hits harder
   * (combat.mods.cohesion).
   */
  cohesion: { at: 80 },
  /**
   * A kick vote in a finder dungeon (sim/group-kick.ts; the owner, 2026-11-14, issue #145), the same rule whether the hero calls it
   * (« Exclure du groupe ») or the group calls it on the hero (patience under `patience.voteBelow`): the one who calls it votes
   * yes, each other member present (seat order, on the run's stream) votes yes at `reason` when a tag of CONFIG.guild.kick.freeTags
   * was seen on the target (the hero: the group's grievance is a Need on what their class can't use), else `none`; plus the
   * voter's own tags (`tags`), `follow` when the voter is on the caller's side (the hero's guild; another guild's own),
   * `defend` when on the target's, (patience − 50) / `patienceDiv` toward the hero's side (a group pleased with the hero follows
   * them, an annoyed one turns on them), (voter's mastery − target's) / `masteryDiv`; clamped to [`min`, `max`]. It passes with
   * `need` yes (the caller's included), or every member present when fewer are. A vote of the hero's that fails keeps the person
   * and blocks another on them for `againMs` of the run's time; `startMs` / `resolveMs` time the group's vote on the hero.
   */
  vote: {
    startMs: 900, resolveMs: 1800,
    reason: 0.9, none: 0.35,
    tags: { toxic: 0.25, mentor: -0.2, generous: -0.15 } as Readonly<Partial<Record<Trait, number>>>,
    follow: 0.3, defend: -0.5,
    patienceDiv: 200, masteryDiv: 200,
    min: 0.05, max: 0.98,
    need: 3,
    againMs: 60_000,
  },
  kickNinja: { voteMs: 1200, replaceMs: 3000 },
  /**
   * A member's loyalty: an item the hero took that they needed, one left to them; `kicked`, each guild member present when the group
   * votes the hero out; `kickedOut`, a member the hero puts out of a dungeon run or a raid (« Exclure du groupe », « Retirer du raid »;
   * −5, not the −10 of `kicked`: the owner, 2026-11-14, « as it could be abused »). Putting one out of the zone's group costs nothing.
   */
  loyalty: { tookNeeded: -12, leftNeeded: 3, kicked: -10, kickedOut: -5 },
  /** Delays before a chat reaction appears. */
  reactMs: { patience: 500, ninja: 700 },
} as const;
