import type { Trait } from '../types.ts';

/**
 * One tag's row of CONFIG.tags.rules: how the UI colours it (`tone`) and the levers it pulls, each read by the phase that gives
 * the tag its behaviour; a lever a tag does not pull is absent. `share`: the part of the population a name's hash gives it to
 * (absent: rolled as before, on a stream). Multipliers (`growth`, `find`, `gear`, `online`, `joinK`...) are 1 when absent; the
 * other numbers are points or percents as each comment says.
 */
export interface TagRule {
  tone: 'good' | 'bad' | 'mixed';
  share?: number;
  /** Points added to the mastery (masteryOf). */
  mastery?: number;
  /** × the mastery growth per boss fought; × the training's time and its gain. */
  growth?: number;
  trainTime?: number;
  trainGain?: number;
  /** The chance to leave a run after a wipe, or after losing a Need roll (a share of 1). */
  leaveOnWipe?: number;
  leaveOnLostNeed?: number;
  /** Points added to the patience at a wipe, and to the loyalty. */
  wipePatience?: number;
  wipeLoyalty?: number;
  /** Mastery points added to how they play (a tunnel vision's focus, a careful one's caution), and the avoidance's share/points. */
  play?: number;
  avoidK?: number;
  avoid?: number;
  /** × the gear they find/wear; × the road finds' rate. */
  gear?: number;
  find?: number;
  /** What a caller adds to the group's avoidance, and a mentor to its growth (×). */
  groupAvoid?: number;
  groupGrowth?: number;
  /** A loyal member's loyalty never drifts and they never leave. */
  noDrift?: true;
  neverLeaves?: true;
  /** A hopper: × the chance to join, the loyalty lost on a failed run, and the loyalty under which they leave. */
  joinK?: number;
  failLoyalty?: number;
  leaveBelow?: number;
  /** × their share of the time online. */
  online?: number;
  /** A casual stays through a wipe. */
  staysOnWipe?: true;
  /** A laggy one disconnects first; × their avoidance of the instant damage. */
  dcFirst?: true;
  instantAvoidK?: number;
  /** A greedy one Needs everything. */
  needAll?: true;
}

/**
 * The tags (the Trait ids) on a person: `max` on one person at most (the old ones count), `memberLeaveK` the share of a stranger's
 * chance to leave a run that a guild member keeps, `callersMax` the callers that count in one group. `lines`: a person has one
 * tag of a line at most. `rules`: one row per tag (TagRule), `tone` how the UI colours it, `share` the part of the population a
 * name's hash gives it to. Starting points, to be tuned.
 */
export const tags = {
  max: 3,
  memberLeaveK: 0.5,
  callersMax: 2,
  lines: {
    level: ['noob', 'pro'], style: ['tunnel', 'careful'], background: ['boosted', 'reroll'],
    temper: ['tryhard', 'slacker', 'ragequit', 'toxic'], presence: ['casual', 'nolife'], bond: ['loyal', 'hopper'],
    group: ['caller', 'mentor'], connection: ['steady', 'laggy'], loot: ['generous', 'greedy', 'ninja'],
  } as Readonly<Record<string, readonly Trait[]>>,
  rules: {
    noob:     { tone: 'bad',   share: 0.10, mastery: -20 },
    pro:      { tone: 'good',  mastery: 20 },
    tryhard:  { tone: 'mixed', share: 0.06, growth: 1.5, trainTime: 0.7, trainGain: 1.3, leaveOnWipe: 0.35 },
    slacker:  { tone: 'bad',   share: 0.08, growth: 0.6, trainTime: 1.5 },
    ragequit: { tone: 'bad',   share: 0.06, leaveOnLostNeed: 0.4 },
    toxic:    { tone: 'bad',   share: 0.04, wipePatience: -5, wipeLoyalty: -2 },
    tunnel:   { tone: 'mixed', share: 0.06, play: 8, avoidK: 0.5 },
    careful:  { tone: 'mixed', share: 0.06, play: -6, avoid: 15 },
    boosted:  { tone: 'bad',   share: 0.04, mastery: -15, gear: 1.2 },
    reroll:   { tone: 'good',  share: 0.04, mastery: 15, gear: 0.8, find: 1.5 },
    caller:   { tone: 'good',  share: 0.03, groupAvoid: 8 },
    mentor:   { tone: 'good',  share: 0.03, groupGrowth: 1.5 },
    loyal:    { tone: 'good',  share: 0.05, noDrift: true, neverLeaves: true },
    hopper:   { tone: 'mixed', share: 0.05, joinK: 1.5, failLoyalty: -8, leaveBelow: 25 },
    casual:   { tone: 'mixed', share: 0.08, online: 0.5, find: 0.6, staysOnWipe: true },
    nolife:   { tone: 'mixed', share: 0.04, online: 1.6, find: 1.4, growth: 1.3 },
    laggy:    { tone: 'bad',   share: 0.05, dcFirst: true, instantAvoidK: 0.5 },
    greedy:   { tone: 'bad',   share: 0.06, needAll: true },
    // A tank's, after a wipe's rest (run.ts restStep); a guild member's is memberLeaveK of it. The timings stay in CONFIG.dungeon.quitter.
    quitter:  { tone: 'bad',   leaveOnWipe: 0.55 },
    leeroy: { tone: 'bad' }, afk: { tone: 'bad' }, gear: { tone: 'bad' }, ninja: { tone: 'bad' },
    generous: { tone: 'good' }, steady: { tone: 'good' }, carry: { tone: 'good' },
  } satisfies Readonly<Record<Trait, TagRule>>,
} as const;
