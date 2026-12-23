/*
 * The balance report's measuring kit: the simulations the blocks (blocks.ts) are made of, each cut into a body that plays
 * ONE seed (`zoneSeed`, `dungeonSeed`, ...: what a worker thread runs as a unit, measures.ts) and an aggregation that puts
 * the seeds back together in seed order (`zoneAgg`, `dungeonAgg`, ...: the means, sums and extrapolations the report
 * prints), and the text helpers the blocks write with. Everything the args decide is in the Ctx, built the same way in
 * every worker, so a unit's result doesn't depend on the thread or the order.
 *
 * A seed's raw is plain data (numbers, arrays, objects, Maps): it crosses a thread. The cross-seed counters of the
 * loops this was cut from (`meals`, `restTicks`, `onlineSum`, `won`...) are fields of the seed, summed by the aggregation.
 */
import { startZoneFor } from '../../src/content/index.ts';
import type { Content, DungeonDef, ProfessionId, RaidDef, RecipeDef, SpellDef, ZoneDef } from '../../src/content/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { autopilot as pilotTick, fingerprint, simulate as pilotRun, spendBuild, type PilotOptions } from '../../src/sim/headless.ts';
import { beginCatchUp, catchUp, endCatchUp, playCatchUp } from '../../src/sim/offline.ts';
import { canPlay, classRoles, enemyClasses, otherSide, playableClasses, racesFor, racesOfSide, soloStyle } from '../../src/sim/hero.ts';
import { questEntry, questsLeft } from '../../src/sim/quests.ts';
import { rollPvp, type PvpEnemy } from '../../src/sim/pvp.ts';
import { bestSlot, dualWields, fitScore, fitSlots, isUpgrade, makeItem, wants, type GearQuality } from '../../src/sim/items.ts';
import { instantiate } from '../../src/sim/loot-table.ts';
import { buffSuits } from '../../src/sim/buffs.ts';
import { guildLean, guildStep, initPresence, MAX_PLACES, offlineMembers, renownRank, rosterSize } from '../../src/sim/guild.ts';
import { calendarClock, draftEvent, planEvent, signCount } from '../../src/sim/calendar.ts';
import { fullGreenGs, questOpensAt, recommendedGs, underRecommended } from '../../src/sim/levels.ts';
import { generateGear, gearScoreOf, memberStanding, parK, refreshGs } from '../../src/sim/mate-gear.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { areaOf, avoidChance, mayAvoid } from '../../src/sim/combat/area.ts';
import { createRun, startFight, type Incident } from '../../src/sim/run.ts';
import { extraSeats, isLocked } from '../../src/sim/queue.ts';
import { defaultSave, isJunk, ME, newSave, worth } from '../../src/sim/player.ts';
import { Rng } from '../../src/sim/rng.ts';
import { repairBill } from '../../src/sim/forge.ts';
import { soloPull } from '../../src/sim/road.ts';
import { buildParty, enemyUnits, foeId } from '../../src/sim/combat-party.ts';
import type { PvpSide } from '../../src/content/types.ts';
import { rollTeams } from '../../src/sim/bg/roster.ts';
import { creatureUnitOf, fightCost, newFight, ttk as estimateTtk, type CombatRecord, type Fight, type RecordKind, type Unit } from '../../src/sim/combat/index.ts';
import { repRank } from '../../src/sim/rep.ts';
import { killHonor, rankOfRp, settleRp, weekResult } from '../../src/sim/honor.ts';
import { statOf } from '../../src/sim/stats.ts';
import { hasDurability, itemRepairCost, xpToLevel } from '../../src/sim/scale.ts';
import { clamp, money } from '../../src/sim/text.ts';
import { isGoodTrait, KEPT_TRAITS, SLOTS, TRAITS, type ClassId, type GuildMember, type InvitePolicy, type Item, type Mate, type Player, type Quality, type Role, type RollPolicy, type SlotKey, type Trait } from '../../src/sim/types.ts';
import { handBot } from './hand-bot.ts';
import { eligibleMobs, encounterWeight, rareMobs, suggestZone, typicalFoe } from '../../src/sim/zone.ts';
import { noTravel, walkTally, type TravelTally } from '../../src/sim/zone/walk.ts';
import { gameSet, gameWish, ownedOf } from '../../src/sim/sets.ts';
import { factionOfZone } from '../../src/sim/reputation.ts';
import { runChance, wishedIn } from '../../src/sim/wishlist.ts';
import { doorBlock } from '../../src/sim/attunement.ts';
import { gameWeek, raidReadiness, raidRec, raidSeats } from '../../src/sim/raid.ts';
import { strangerClasses } from '../../src/sim/raid-comp.ts';
import { collectionOf, isRareRank, respawnMs, zoneRares } from '../../src/sim/rares.ts';
import { DEFAULTS } from './options.ts';
import { dressForRaid } from './tier-gear.ts';
import { wearRankGear } from './rank-gear.ts';
import { enchantedContent } from './tier-enchants.ts';

export const MIN = 60_000;

/** The options as strings (`--seeds 12` is `{ seeds: '12' }`), missing ones taking the defaults (options.ts). */
export type Args = Record<string, string | undefined>;

/** What the args decide, and what the content decides from them: every unit and every block reads it. */
export interface Ctx {
  content: Content;
  /** Every option as a string, the defaults filled in (the sandbox reads its own from here). */
  args: Record<string, string>;
  seeds: number;
  zoneMin: number;
  djMin: number;
  /** The per-zone table's hero level (held to each zone's band), null for each zone's middle level. */
  atLevel: number | null;
  /** Zone ids the per-zone table keeps, null for all. */
  only: string[] | null;
  climbSeeds: number;
  /** Hours of game time without a level after which a climb seed stops as stuck (--stuckH); 0: never (the cap, CLIMB_CAP_H). */
  stuckH: number;
  gearLevels: number[];
  /** The combat block's hero levels, and the fights a class plays at each. */
  combatLevels: number[];
  combatSeeds: number;
  /** The builds block's hero levels. */
  buildLevels: number[];
  /** The second dungeon block's hero level, 0 for none. */
  djHigh: number;
  classLevel: number;
  guildHours: number;
  setOn: boolean;
  setHours: number;
  setCap: number;
  plateauOn: boolean;
  plateauHours: number;
  plateauSeeds: number;
  repHours: number;
  raidOn: boolean;
  raidWeeks: number;
  raidWeekMs: number;
  /** The measured raid: the one asked, else the 40-man of 8 to 10 bosses with the most of them, else the first. */
  raid: RaidDef | null;
  raresOn: boolean;
  raresHours: number;
  mealLevels: number[];
  mealsMin: number;
  offlineOn: boolean;
  offSpecOn: boolean;
  profOn: boolean;
  profMin: number;
  bagsOn: boolean;
  bagsMin: number;
  pvpOn: boolean;
  honorOn: boolean;
  bgOn: boolean;
  pvpSeeds: number;
  bossesOn: boolean;
  bossSeeds: number;
  /** The raid measures' gear: 'tier' (each raid's guild in the epics of the raids before it) or 'blues' (dungeon blues everywhere). */
  raidGear: 'tier' | 'flat' | 'blues';
  /** The PvP rank the set and raid blocks' level-60 hero is dressed at (0: none; tools/balance/rank-gear.ts). */
  rank: number;
  /** The routes block: runs of each dungeon's route and of each raid's (0: none). */
  routeRuns: number;
  routeRaidRuns: number;
  tagMin: number;
  /** The reputation block: its farms' hours, the seeds and the weeks of its raid arms. */
  reputationOn: boolean;
  repFarmHours: number;
  craftSeeds: number;
  craftWeeks: number;
  /** The race comparison happens in one zone, so only the racial traits differ. */
  homeZone: string;
  /** The races are compared on a class every race can play (the warrior), so only their traits differ. */
  everyRaceClass: ClassId;
}

/**
 * The talents of the report's heroes (--build): the variant of their class's builds they follow. A hero made at a level holds its points
 * at once (`heroGame`), and the pilot spends the next ones along it as the levels come. Set by makeCtx, in this process or in a worker's.
 */
let BUILD = 0;

/** A game of the report: its hero holds the points of their build for their level before anything reads them. */
export function heroGame(o: ConstructorParameters<typeof Game>[0]): Game {
  const g = new Game(o);
  spendBuild(g, BUILD);
  return g;
}

const autopilot = (g: Game, o: PilotOptions = {}): void => pilotTick(g, { build: BUILD, ...o });
const simulate = (g: Game, ms: number, o: PilotOptions = {}): void => void pilotRun(g, ms, { build: BUILD, ...o });

/** The Ctx of a set of args over a content. */
export function makeCtx(content: Content, args: Args): Ctx {
  const a: Record<string, string | undefined> = { ...DEFAULTS };
  for (const [k, v] of Object.entries(args)) if (v !== undefined) a[k] = v;
  BUILD = Math.max(0, Math.round(Number(a.build ?? 0)) || 0);
  // The walks of the run (#285), set on the one CONFIG of this process (each worker thread makes its own Ctx): the way home.
  const walk = CONFIG.zone.walk as { home: string };
  if (a.walkHome === 'inn' || a.walkHome === 'vendor' || a.walkHome === 'vendor+hearth') walk.home = a.walkHome;
  const raidId = a.raidId || undefined;
  const raid: RaidDef | null = (() => {
    const all = content.raids;
    if (raidId) return all.find((r) => r.id === raidId) ?? null;
    return [...all].filter((r) => r.size === 40 && r.bosses.length >= 8 && r.bosses.length <= 10).sort((x, y) => y.bosses.length - x.bosses.length)[0] ?? all[0] ?? null;
  })();
  const setHours = Math.max(1, Number(a.setHours));
  return {
    content,
    args: Object.fromEntries(Object.entries(a).filter(([, v]) => v !== undefined)) as Record<string, string>,
    seeds: Number(a.seeds),
    zoneMin: Number(a.zone),
    djMin: Number(a.dungeon),
    atLevel: a.level ? Number(a.level) : null,
    only: a.only ? a.only.split(',').map((x) => x.trim()) : null,
    climbSeeds: Number(a.climb),
    stuckH: Math.max(0, Number(a.stuckH) || 0),
    gearLevels: (a.gear ?? '').split(',').map(Number).filter((l) => l > 0),
    combatLevels: (a.combat ?? '').split(',').map(Number).filter((l) => l > 0 && l <= CONFIG.levels.max),
    combatSeeds: Math.max(1, Number(a.combatSeeds)),
    buildLevels: (a.builds ?? '').split(',').map(Number).filter((l) => l >= 10 && l <= CONFIG.levels.max),
    djHigh: Number(a.dungeonLevel),
    classLevel: Number(a.classLevel),
    guildHours: Number(a.guildHours),
    setOn: a.set !== '0',
    setHours,
    setCap: Math.max(setHours, Number(a.setCap)),
    plateauOn: a.plateau !== '0',
    plateauHours: Math.max(11, Number(a.plateauHours)),
    plateauSeeds: Math.max(1, Number(a.plateauSeeds)),
    repHours: Number(a.rep),
    raidOn: a.raid !== '0',
    raidWeeks: Math.max(1, Number(a.raidWeeks)),
    raidWeekMs: Math.max(0.5, Number(a.raidWeekH)) * 60 * MIN,
    raid,
    raresOn: a.rares !== '0',
    raresHours: Math.max(0.5, Number(a.raresHours)),
    mealLevels: (a.meals ?? '').split(',').map(Number).filter((l) => l > 0 && l <= CONFIG.levels.max),
    mealsMin: Number(a.mealsMin),
    offlineOn: a.offline !== '0',
    offSpecOn: a.offSpec !== '0',
    profOn: a.professions !== '0',
    profMin: Math.max(1, Number(a.profMin)),
    bagsOn: a.bags !== '0',
    bagsMin: Math.max(1, Number(a.bagsMin)),
    pvpOn: a.pvp !== '0',
    honorOn: a.honor !== '0',
    bgOn: a.bg !== '0',
    pvpSeeds: Math.max(1, Number(a.pvpSeeds)),
    bossesOn: a.bosses !== '0',
    bossSeeds: Math.max(1, Number(a.bossSeeds)),
    raidGear: a.raidGear === 'blues' || a.raidGear === 'flat' ? a.raidGear : 'tier',
    rank: Math.min(14, Math.max(0, Math.round(Number(a.rank)) || 0)),
    routeRuns: Math.max(0, Math.round(Number(a.routes)) || 0),
    routeRaidRuns: Math.max(0, Math.round(Number(a.routeRaidRuns)) || 0),
    tagMin: Math.max(1, Number(a.tagMin)),
    reputationOn: a.reputation !== '0',
    repFarmHours: Math.max(0.5, Number(a.repFarmHours)),
    craftSeeds: Math.max(1, Number(a.craftSeeds)),
    craftWeeks: Math.max(1, Number(a.craftWeeks)),
    homeZone: startZoneFor(content, content.hero.defaultRace),
    everyRaceClass: playableClasses(content).find((cl) => content.races.every((r) => canPlay(content, r.id, cl))) ?? content.hero.defaultClass,
  };
}

/**
 * The brackets of hero levels the climb reports by [from, to]. They are the report's own cut: the game sets no pace
 * (CONFIG.scale.climb only drives the guild members' own climb), so nothing here is a target.
 */
export const BRACKETS: ReadonlyArray<readonly [from: number, to: number]> = [[1, 10], [11, 20], [21, 30], [31, 40], [41, 50], [51, 60]];
export const MAX = CONFIG.levels.max;

/**
 * Classic's pace, the one reference the climb is read against (only this report reads it; the game has no pace to hit).
 * « /played » to level 60 in Classic, from community figures (no official data): Icy Veins' Classic leveling guide
 * (icy-veins.com/wow-classic/leveling-guide), Wowhead's leveling basics (wowhead.com/classic/cn/guide/classic-wow-leveling-basics-tips-and-tricks)
 * and Blizzard forum threads (us.forums.blizzard.com/en/wow/t/how-long-from-30-60/960810). 4-5 days played for the most
 * efficient players, 6-8 days on average, 10-14 days for a new player; level 42-44 is about halfway by time. No source gives
 * the pace band by band, so the report compares the total and the halfway level only.
 */
export const CLASSIC_REF = {
  /** Hours played from 1 to 60: [low, high] for the most efficient players, the average player and a new player. */
  efficientH: [100, 120],
  averageH: [145, 190],
  newPlayerH: [240, 336],
  /** The level reached at half the climb's hours. */
  halfwayLevel: [42, 44],
} as const;

/** What a Ctx computed once (a doll, a zone) keeps for the units that follow in the same thread. */
const memos = new WeakMap<Ctx, Map<string, unknown>>();
export function memo<T>(c: Ctx, key: string, make: () => T): T {
  let m = memos.get(c);
  if (!m) memos.set(c, (m = new Map()));
  if (!m.has(key)) m.set(key, make());
  return m.get(key) as T;
}

/* ---------- text and numbers ---------- */

export const levels = (g: Game, l0: number, x0: number) => g.player.level - l0 + (g.player.xp - x0);
/** XP points from level 1 to where the hero is. */
export const totalXp = (level: number, xp: number) => {
  let sum = xp * xpToLevel(level);
  for (let l = 1; l < level; l++) sum += xpToLevel(l);
  return sum;
};
/** Copper per hour, as coins. */
export const perHour = (copper: number) => `${money(Math.round(copper))}/h`;
export const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
export const pct = (v: number) => `${(v * 100).toFixed(1)} %`;
export const range = (xs: number[], f: (v: number) => string) => `${f(avg(xs))}  (${f(Math.min(...xs))} – ${f(Math.max(...xs))})`;
export const n = (v: number) => v.toFixed(1);
/** Minutes per level, from XP points per minute at that level. */
export const minPerLevel = (level: number, pts: number) => xpToLevel(level) / Math.max(1, pts);

/** « 24.1 % (13.1 + 11.0) »: supplies and repairs, as shares of the gold earned. */
export const sinksText = (r: { share: number; repShare: number; sinks: number }) => `${pct(r.sinks)} (${(r.share * 100).toFixed(1)} + ${(r.repShare * 100).toFixed(1)})`;

/* ---------- the heroes ---------- */

/** A race that can play the class (the genre's pairs): the default one when it can, else the first that can. */
export const raceFor = (c: Ctx, cls: ClassId): string => (canPlay(c.content, c.content.hero.defaultRace, cls) ? c.content.hero.defaultRace : (racesFor(c.content, cls)[0]?.id ?? c.content.hero.defaultRace));

export const heroSave = (c: Ctx, cls: ClassId, race: string, zone?: string) => {
  // A hero made here at level 1 knows the class's start only; a saved level above 1 is taught the ranks of its level (player.ts knownSpells).
  // The simulated climb pays the rest at the class trainer like a player (the night's errands: trainer.ts autoTrain) and counts it (ClimbSeed sinks).
  const s = { ...newSave(c.content, { name: c.content.hero.defaultName, cls, race }), spells: null };
  return zone ? { ...s, zone } : s;
};

/**
 * What happened on the road, from the chat: deaths, quests given up, outings cut short for lack of supplies,
 * loot left behind by a full bag, outings cut short by a full bag (« Rentrer quand le sac est plein »).
 */
export interface Tally {
  deaths: number;
  /** The fights the hero got away from (#573). */
  retreats: number;
  failed: number;
  out: number;
  left: number;
  full: number;
}
export const TALLY: Array<[keyof Tally, RegExp]> = [['deaths', /^Tu es mort/], ['retreats', /^Tu t’échappes/], ['failed', /^Tu renonces à la quête/], ['out', /^Plus de provisions/], ['left', /^Sac plein : tu laisses/], ['full', /^Sac plein : .*pour rentrer/]];

/** What the junk waiting in the bag will fetch at the inn (a run's window may end before it). */
export const junk = (g: Game): number => g.player.bag.reduce((s, it) => s + (isJunk(g, it) ? worth(it) : 0), 0);
/**
 * The gold, plus the junk for the innkeeper, less the Forge's bill still to pay (at the hero's price, by their
 * reputation's rank): the repairs count as spent when the wear happens, so a window that ends before the night's repair
 * still pays for them.
 */
export const wealth = (g: Game): number => g.player.gold + junk(g) - repairBill(g);
/**
 * What a death (or a wipe) adds to the Forge's bill on whole gear: each worn item that wears loses CONFIG.wear.death of its
 * points (at least 1), at Classic's price (scale.ts itemRepairCost, before the reputation's discount).
 */
export const deathPrice = (g: Game): number =>
  SLOTS.reduce((s, k) => {
    const it = g.player.equipment[k];
    return s + (it && hasDurability(it) ? itemRepairCost(g.content, { ...it, dur: it.maxDur! - Math.max(1, Math.trunc(it.maxDur! * CONFIG.wear.death)) }) : 0);
  }, 0);
export function tally(g: Game, t: Tally): void {
  for (const e of g.takeEvents()) {
    if (e.type !== 'chat' || typeof e.segs[0] !== 'string') continue;
    for (const [k, re] of TALLY) if (re.test(e.segs[0])) t[k]++;
  }
}

/**
 * A hero who comes to a zone at `level` has done its quests under it, as on a climb: the quest list starts at the
 * first one still worth all its XP (its level within CONFIG.scale.xp.questFull of the hero's). A hero dropped in
 * at the list's start would do quests worth 40 % or less in a wide zone (The Barrens at 18): the climb never does.
 */
export const questsDone = (z: ZoneDef, level: number): number[] => {
  const i = z.quests.findIndex((q) => (q.level ?? level) >= level - CONFIG.scale.xp.questFull);
  return (i > 0 ? z.quests.slice(0, i) : []).map(questEntry).filter((e) => e > 0).sort((a, b) => a - b);
};

/**
 * A full doll for a class: one item of `quality` and `level` per slot, made with makeItem from the base's item bases
 * (drawn until one the class's default spec wants fits the slot, fitSlots), a two-hander when the class has one (the heavier
 * hands), rings and trinkets twice. A slot no base of the class fits (a druid's ranged) stays empty.
 */
export function makeDoll(c: Ctx, cls: ClassId, level: number, quality: GearQuality, seed = 7, role: Role = soloStyle(classRoles(c.content, cls))): Player['equipment'] {
  const content = c.content;
  const rng = new Rng(seed);
  const src = { minLevel: level, maxLevel: level, itemSuffixes: ['du test'] };
  const spec = content.classes[cls].hero!.specs[role];
  const twoHand = content.itemBases.some((b) => b.use.includes(cls) && b.slot === 'weapon' && b.hand === 'two');
  const doll: Partial<Record<SlotKey, Item>> = {};
  for (const slot of SLOTS) {
    if (slot === 'offhand' && twoHand) continue;
    for (let k = 0; k < 5000; k++) {
      const it = makeItem(rng, content, quality, src, spec);
      if (!wants(it, content, cls, role, level) || !fitSlots(it, content, cls, CONFIG.levels.max).includes(slot)) continue;
      if (slot === 'weapon' && twoHand !== (it.hand === 'two')) continue;
      doll[slot] = it;
      break;
    }
  }
  // Before Dual Wield is learned the off hand's blade comes off; it is still drawn, so the other slots keep the same items.
  if (!dualWields(content, cls, level) && doll.offhand?.slot === 'weapon') delete doll.offhand;
  return doll;
}

/** A new hero can't queue yet: the dungeon runs take the default hero at level 18 (the figures in docs/design/balance.md), in a zone of that level. */
export const DJ_LEVEL = 18;
/** The mastery of the skilled guild of the raid block: the usual guild (the names' bell) is at 50 on average. */
export const RAID_SKILLED = 75;
/** The mastery of the noob guild of the raid block, beside the skilled one. */
export const RAID_NOOB = 30;
/** The mastery of the skilled guild the bosses and routes blocks play each raid with, beside the average one (50), in the same tier gear. */
export const SKILLED_GUILD = 80;
export function veteranSave(c: Ctx, level = DJ_LEVEL) {
  const s = { ...defaultSave(c.content), level };
  const z = suggestZone(heroGame({ seed: 0, content: c.content, save: s }));
  return { ...s, zone: z.id, questsDone: questsDone(z, level) };
}

/**
 * The dungeon blocks queue as DPS: the hero's spec is DPS too (the Druide's default spec heals), so the seat is on-spec
 * and the gear is valued for it.
 */
export function dpsSpec(g: Game): void {
  if (g.player.role === 'dps' || !g.hero.roles.includes('dps')) return;
  g.player.role = 'dps';
  g.refreshHero();
}

/** The dungeon hero in a full doll of `q` of their level (greens: about what a dungeon of that level recommends), made for DPS. */
export const veteranDoll = (c: Ctx, level: number, q: GearQuality) => {
  const doll = makeDoll(c, c.content.hero.defaultClass, level, q, 7, 'dps');
  return () => ({ ...veteranSave(c, level), equipment: JSON.parse(JSON.stringify(doll)) as Player['equipment'] });
};
export const veteranGreen = (c: Ctx, level = DJ_LEVEL) => veteranDoll(c, level, 'green');

/**
 * A member as the guild has them: gear generated for their level at the share `k` of a full green doll's score (the par
 * stranger's of their level by default, which is where the curve keeps a member), their score derived from it.
 */
export function guildMemberAt(content: Content, base: Omit<GuildMember, 'gs' | 'gear'>, k: number = parK(base.level)): GuildMember {
  const m: GuildMember = { ...base, gs: 0, gear: generateGear(content, base, k) };
  refreshGs(content, m);
  return m;
}

/**
 * A member whose real gear score is `score` (within a few points): the gear share found by bisection, the gear being made
 * from their name and so the same every time. For the blocks that set a guild "at 0.9-1.1 × the recommended gear".
 */
export function guildMemberScoring(content: Content, base: Omit<GuildMember, 'gs' | 'gear'>, score: number): GuildMember {
  let lo = 0.3;
  let hi = 2;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    if (gearScoreOf(content, base, generateGear(content, base, mid)) < score) lo = mid;
    else hi = mid;
  }
  return guildMemberAt(content, base, hi);
}

/**
 * The guild-run comparison's guild: founded, four places, and four members of the roles the hero's queue leaves (a
 * tank, a healer, two DPS), at the hero's level and the par stranger's gear (on the members' curve), without traits, always online.
 */
export function fullGuild(g: Game): void {
  const p = g.player;
  p.guild.founded = true;
  p.guild.places = MAX_PLACES;
  const rng = new Rng(77);
  for (const role of ['tank', 'heal', 'dps', 'dps'] as const) {
    const m = newMember(g, rng, role, true);
    p.guild.members.push(guildMemberAt(g.content, { name: m.name, cls: m.cls, race: m.race, gender: m.gender, role, level: p.level, loyalty: 60, xp: 0, traits: [], online: true, nextToggle: 1e12, dkp: 0, pace: 1 }));
  }
}
/** The members always online and free (no session ends, no dungeon of their own): the comparison's guild as it was. */
export const keepOnline = (g: Game): void => {
  for (const m of g.members) {
    m.online = true;
    m.nextToggle = 1e12;
    delete m.busy;
  }
};

/* ---------- the zone ---------- */

export interface ZoneRun {
  hero?: { cls: ClassId; race: string; zone?: string };
  /** Steps of an outing, and the supplies restocked each night (CONFIG defaults otherwise). */
  steps?: number;
  restock?: number;
  pilot?: PilotOptions;
  /** A whole save instead of a new hero. */
  save?: ReturnType<typeof defaultSave>;
  /** The hero wears exactly this (auto-equip off, so the drops don't change it). */
  doll?: Player['equipment'];
  /** Minutes of game time a seed (--zone by default). */
  minutes?: number;
}

/** One seed of a zone run: rates per minute, the road's events, the gold and what it went on. */
export interface ZoneSeed {
  rate: number;
  points: number;
  size: number;
  tally: Tally;
  gross: number;
  spent: number;
  repairs: number;
  fightGold: number;
  /** Meals taken, and the ticks the group sat at them. */
  meals: number;
  restTicks: number;
}

/** Without a hero, the base's default one (the druid). One seed of it. */
export function zoneSeed(c: Ctx, policy: InvitePolicy, run: ZoneRun, s: number): ZoneSeed {
  const content = c.content;
  const mins = run.minutes ?? c.zoneMin;
  let meals = 0;
  let restTicks = 0;
  const save = run.save ? { ...run.save } : run.hero ? heroSave(c, run.hero.cls, run.hero.race, run.hero.zone) : defaultSave(content);
  if (run.restock != null) {
    // (The potions keep the hero's own restock: the sweep is about the meals.)
    save.restock = { ...save.restock, food: run.restock, drink: run.restock };
    save.supplies = { ...save.restock };
  }
  const g = heroGame({ seed: s, content, save });
  g.settings.invitePolicy = policy;
  if (run.doll) {
    // A fresh copy of the items for each seed: the fights wear them in place, and a shared doll carried one seed's wear to the next (issue #33).
    g.player.equipment = JSON.parse(JSON.stringify(run.doll)) as Player['equipment'];
    g.player.autoEquip = false;
  }
  const l0 = g.player.level;
  const x0 = g.player.xp;
  const g0 = wealth(g);
  const bill0 = repairBill(g);
  let groupTicks = 0;
  let ticks = 0;
  const t: Tally = { deaths: 0, retreats: 0, failed: 0, out: 0, left: 0, full: 0 };
  const step = 1000;
  const pilot: PilotOptions = { acceptInvites: policy !== 'none', ...run.pilot };
  // What an ordinary fight pays (coins and loot for the innkeeper), measured as it ends: not a quest's, a rare's or an
  // elite's. Its coins and drops wait in the loot window (sim/loot-window.ts): the gain is taken once it closes.
  let fights = 0;
  let fightCopper = 0;
  let before = 0;
  let looting = false;
  for (let ms = 0; ms < mins * MIN; ms += step) {
    for (let k = 0; k < step / CONFIG.tickMs; k++) {
      autopilot(g, pilot);
      const z = g.zone;
      const ending = z.phase === 'die' && z.fight && !z.fight.obj && !z.fight.rareNode && !z.fight.elite ? z.fight : null;
      if (ending) before = g.player.gold + junk(g);
      const was = z.phase;
      g.step();
      if (ending && z.phase === 'loot') looting = true;
      else if ((ending && z.phase !== 'die') || (looting && z.phase !== 'loot')) {
        looting = false;
        fights++;
        fightCopper += g.player.gold + junk(g) - before;
      }
      // The meals: how many, and how long the group sits.
      if (z.phase === 'rest') {
        restTicks++;
        if (was !== 'rest') meals++;
      }
    }
    tally(g, t);
    groupTicks += g.group.length;
    ticks++;
  }
  // The repairs this window cost: what the Forge was paid, and the bill still to pay (wealth counts it as spent).
  const rep = g.zone.repaired + repairBill(g) - bill0;
  return {
    rate: levels(g, l0, x0) / mins,
    points: (totalXp(g.player.level, g.player.xp) - totalXp(l0, x0)) / mins,
    size: groupTicks / ticks,
    tally: t,
    // (The bags the night bought, issue #27, are spent gold too: added back, they are no sink of the supplies and repairs share.)
    gross: wealth(g) - g0 + g.zone.spent + g.zone.bagsSpent + rep,
    spent: g.zone.spent,
    repairs: rep,
    fightGold: fightCopper / Math.max(1, fights),
    meals,
    restTicks,
  };
}

/** The seeds of a zone run together. Rates per minute; road events per 10 min; gold earned per hour. */
export function zoneAgg(seeds: ZoneSeed[], mins: number) {
  const rates = seeds.map((x) => x.rate);
  const points = seeds.map((x) => x.points);
  const sizes = seeds.map((x) => x.size);
  const gross = seeds.map((x) => x.gross);
  const spent = seeds.map((x) => x.spent);
  const repairs = seeds.map((x) => x.repairs);
  const fightGold = seeds.map((x) => x.fightGold);
  const meals = sum(seeds.map((x) => x.meals));
  const restTicks = sum(seeds.map((x) => x.restTicks));
  const per10 = (k: keyof Tally) => (avg(seeds.map((x) => x.tally[k])) * 10) / mins;
  return {
    rates,
    points,
    sizes,
    gross,
    spent,
    repairs,
    deaths: per10('deaths'),
    retreats: per10('retreats'),
    failed: per10('failed'),
    out: per10('out'),
    left: per10('left'),
    full: per10('full'),
    /** Shares of the gold earned spent on supplies, on repairs, and both. */
    share: avg(spent) / Math.max(1, avg(gross)),
    repShare: avg(repairs) / Math.max(1, avg(gross)),
    sinks: (avg(spent) + avg(repairs)) / Math.max(1, avg(gross)),
    /** Copper of repairs per 10 minutes. */
    repairs10: (avg(repairs) * 10) / mins,
    /** What an ordinary fight pays, in copper. */
    fightGold: avg(fightGold),
    goldH: avg(gross) / (mins / 60),
    /** Copper on supplies an hour; a meal's length (game seconds, to full life and mana) and meals per 10 min. */
    spentH: avg(spent) / (mins / 60),
    mealS: (restTicks * CONFIG.tickMs) / 1000 / Math.max(1, meals),
    meals10: (meals * 10) / (seeds.length * mins),
  };
}
export type ZoneResult = ReturnType<typeof zoneAgg>;

/* ---------- watching the fights ---------- */

/**
 * The spells of a content that strike with an area (an effect carrying a shape: SpellEffectDef.area), by id: what the watch counts as
 * an area cast. Made once a content.
 */
const areaSpells = (c: Ctx): Map<number, SpellDef> =>
  memo(c, 'areaSpells', () => new Map(Object.values(c.content.spells).filter((sp) => sp.effects.some((e) => 'area' in e && e.area)).map((sp) => [sp.id, sp])));

/** The spells whose effects put a fear on someone (an aura of the kind `fear`), by id. */
const fearSpells = (c: Ctx): Set<number> =>
  memo(c, 'fearSpells', () => new Set(Object.values(c.content.spells).filter((sp) => sp.effects.some((e) => e.kind === 'aura' && e.aura === 'fear')).map((sp) => sp.id)));

/** The records that are a spell landing on someone (or missing them), as opposed to a swing or a heal. */
const LANDED: ReadonlySet<RecordKind> = new Set<RecordKind>(['hit', 'crit', 'miss', 'dodge', 'parry', 'block', 'glance', 'crush', 'resist', 'gain', 'periodic']);

/** What a watch counted of the fights it saw (the engine's records, read each tick: the game's `combatLog` on). */
export interface FightTally {
  /** People (the hero and the mates) fallen. */
  deaths: number;
  /** Area spells of creatures: the people they reached who could have moved out (alive, free, not the caster's victim, the spell avoidable), and those who did. */
  eligible: number;
  avoided: number;
  /** Fights that ended in a wipe, those of a boss by its index in the raid (a raid's), and those within FEAR_MS of a fear landing on the party. */
  wipes: number;
  bossWipes: Record<number, number>;
  nearFear: number;
}

/** « Within 10 s of a fear landing »: the raid block's fear wipes. */
export const FEAR_MS = 10_000;

const newTally = (): FightTally => ({ deaths: 0, eligible: 0, avoided: 0, wipes: 0, bossWipes: {}, nearFear: 0 });

/**
 * Reads the records of the dungeon or raid fight under way, once a tick (call it after every tick: the engine's ring holds
 * `CONFIG.combat.logMax` of them). `on` also sees each record with its fight (the bosses block's casts). The game must be made with
 * `combatLog: true`, or the fights keep no records.
 */
export class FightWatch {
  readonly tally: FightTally = newTally();
  private readonly seen = new WeakMap<object, { seq: number; fearAt: number; over: boolean }>();

  private readonly c: Ctx;
  private readonly on?: (_f: Fight, r: CombatRecord, caster: Unit | undefined) => void;

  constructor(c: Ctx, on?: (_f: Fight, r: CombatRecord, caster: Unit | undefined) => void) {
    this.c = c;
    this.on = on;
  }

  /** Reads what the run's fight has recorded since the last call. */
  drain(g: Game): void {
    const rf = g.run?.fight;
    if (!rf) return;
    const f = rf.combat;
    let st = this.seen.get(f);
    if (!st) this.seen.set(f, (st = { seq: 0, fearAt: -Infinity, over: false }));
    const fresh = Math.min(f.seq - st.seq, f.log.length);
    st.seq = f.seq;
    const T = this.tally;
    const area = areaSpells(this.c);
    const fears = fearSpells(this.c);
    for (let i = f.log.length - fresh; i < f.log.length; i++) {
      const r = f.log[i];
      const caster = f.units.get(r.by);
      this.on?.(f, r, caster);
      const to = f.units.get(r.to);
      const person = to?.side === 'party' && (to.kind === 'hero' || to.kind === 'mate');
      if (r.kind === 'fall' && person) T.deaths++;
      if (caster?.kind !== 'mob' || !person) continue;
      if (r.kind === 'gain' && fears.has(r.spell)) st.fearAt = r.t;
      const sp = area.get(r.spell);
      if (!sp) continue;
      if (r.kind === 'avoid') {
        T.avoided++;
        T.eligible++;
      } else if (LANDED.has(r.kind) && to && mayAvoid(f, caster, to)) {
        const e = sp.effects.find((x) => 'area' in x && x.area);
        const a = e ? areaOf(caster, e) : undefined;
        if (a && avoidChance(f, caster, sp, a, to, r.kind === 'periodic') !== null) T.eligible++;
      }
    }
    // (A fight the run gives up on at CONFIG.dungeon.maxFightMs is a wipe too, though the engine's `over` never said so: run.ts runStep.)
    const lost = f.over === 'wipe' || (!f.over && rf.t >= (g.run?.raid ? CONFIG.raid.maxFightMs : CONFIG.dungeon.maxFightMs));
    if ((f.over || lost) && !st.over) {
      st.over = true;
      if (lost) {
        T.wipes++;
        // (A raid encounter fought together: the wipe is on each of its bosses.)
        for (const nd of rf.encounter?.nodes ?? [rf.node]) if (nd.t === 'boss' && nd.ref !== undefined) T.bossWipes[nd.ref] = (T.bossWipes[nd.ref] ?? 0) + 1;
        if (f.now - st.fearAt <= FEAR_MS) T.nearFear++;
      }
    }
  }
}

/* ---------- the dungeons ---------- */

/** What one dungeon gave over the seeds: completed runs, their wipes, minutes and XP. */
export interface DungeonLine {
  runs: number;
  wipes: number;
  minutes: number;
  xp: number;
}

/**
 * How a dungeon block plays: its length, the pilot's recruiting and buying at the registrar, a set-up and a per-second hook
 * (named, as the run crosses a thread: `fullGuild` and `keepOnline`).
 */
export interface DungeonRun {
  minutes?: number;
  /** Recruit every eligible stranger (the recruits of the guild-to-be, then members). Default on. */
  recruit?: boolean;
  /** Buy the charter, the places and the tiers as soon as the pilot can (headless `guild` option). Default on. */
  guild?: boolean;
  /** Once the game is made (a guild of four, say). */
  setup?: 'fullGuild' | 'bgGuild';
  /** The kind of the `bgGuild` set-up (the battleground rows' guild of 20). */
  guildKind?: BgGuildKind;
  /** After every simulated second (keep the members online, say). */
  each?: 'keepOnline';
  /** The seat the hero queues in (the sandbox's role: the hero's spec is whatever the save says); without it the block queues as DPS, spec included. */
  seat?: Role;
  /** Every stranger plays at this mastery (the skill bands), and/or carries exactly these tags (a tag's probe): PilotOptions `strangerMastery`, `strangerTraits`. */
  mastery?: number;
  traits?: Trait[];
  /** The guild's renown block: the pilot invites the applicants and the contacts the renown admits, and sends the lowest member to the trainer (PilotOptions `invitations`, `train`). */
  renown?: boolean;
  /** A bot that clicks (hand-bot.ts) plays the hero's interrupt and emergency lines by hand, every `HAND_STEP_TICKS` ticks (the `hand` arm of the dungeons block, issue #483). */
  hand?: boolean;
}

/** The ticks between two looks of the hand bot (CONFIG.tickMs × 5 = 100 ms of game time). */
export const HAND_STEP_TICKS = 5;

/**
 * The hand arm's hero (issue #483): the Voleur at DJ_LEVEL, the starter kit, queued as DPS like the block's. The block's default Druide has
 * no interrupt and no emergency line at 18 (its Wild Growth line holds neither), so a bot measures nothing on it; a Voleur has Kick and
 * Evasion from level 18 (the lowest level of any class with both: the Paladin has Blessing of Protection and no interrupt, the Chaman an Earth Shock and no emergency,
 * the Mage's Counterspell comes at 24 and holds no emergency line). The `fair` twin (`dj:18:rogue`) plays the same hero and seeds with no click.
 */
export const HAND_CLASS: ClassId = 'Voleur';
export const handHero = (c: Ctx): DungeonHero => ({
  level: DJ_LEVEL,
  make: () => {
    const s = { ...heroSave(c, HAND_CLASS, raceFor(c, HAND_CLASS)), level: DJ_LEVEL };
    const z = suggestZone(heroGame({ seed: 0, content: c.content, save: s }));
    return { ...s, zone: z.id, questsDone: questsDone(z, DJ_LEVEL) } as ReturnType<typeof veteranSave>;
  },
});

/** The hero the dungeon block queues: level, and the doll's quality (none: the starter kit). */
export interface DungeonHero {
  level: number;
  doll?: GearQuality;
  /** A whole hero instead (the sandbox's): made in the thread that plays it. */
  make?: () => ReturnType<typeof veteranSave>;
}
export const heroFor = (c: Ctx, h: DungeonHero): (() => ReturnType<typeof veteranSave>) =>
  h.make ?? memo(c, `hero:${h.level}:${h.doll ?? ''}`, () => (h.doll ? veteranDoll(c, h.level, h.doll) : () => veteranSave(c, h.level)));

/** The registrar's milestones the dungeon block watches: the charter, the places, the tiers. */
export const MILESTONES = ['charter', 'place 2', 'place 3', 'place 4', 'tier 20', 'tier 30', 'tier 40'] as const;
export type Milestone = (typeof MILESTONES)[number];
function milestonesOf(p: Player): Set<Milestone> {
  const out = new Set<Milestone>();
  if (p.guild.founded) out.add('charter');
  for (let k = 2; k <= p.guild.places; k++) out.add(`place ${k}` as Milestone);
  for (let t = 1; t <= p.guild.tier; t++) out.add(`tier ${CONFIG.guild.tiers[t].size}` as Milestone);
  return out;
}

const VOTE = /a lancé un vote pour t’exclure/;
const LEFT = /^\S+ (a quitté la guilde|ne signera pas ta charte)\.$/;

/** A run that ended: its dungeon, the class in its tank and healer seats at the end (null: an empty seat), and whether the group gave up. */
export type EndedRun = { dungeon: string; tank: ClassId | null; heal: ClassId | null; gaveUp: boolean };
/** Runs that ended, and how many of them were given up. */
export type GaveUpTally = { runs: number; gaveUp: number };

const byKey = <K extends string>(m: Map<K, GaveUpTally>): Map<K, GaveUpTally> => new Map([...m].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));

/** The give-ups by the class in the tank seat, the one in the healer seat and the dungeon; an empty seat is not counted; the maps are sorted by key. */
export function gaveUpBy(runs: readonly EndedRun[]): { tank: Map<ClassId, GaveUpTally>; heal: Map<ClassId, GaveUpTally>; dungeon: Map<string, GaveUpTally> } {
  const tank = new Map<ClassId, GaveUpTally>();
  const heal = new Map<ClassId, GaveUpTally>();
  const dungeon = new Map<string, GaveUpTally>();
  const add = <K extends string>(m: Map<K, GaveUpTally>, k: K | null, r: EndedRun) => {
    if (k === null) return;
    const t = m.get(k) ?? { runs: 0, gaveUp: 0 };
    t.runs++;
    if (r.gaveUp) t.gaveUp++;
    m.set(k, t);
  };
  for (const r of runs) {
    add(tank, r.tank, r);
    add(heal, r.heal, r);
    add(dungeon, r.dungeon, r);
  }
  return { tank: byKey(tank), heal: byKey(heal), dungeon: byKey(dungeon) };
}

/** One seed of a dungeon block: the per-seed numbers, and the per-run lists the aggregation pools in seed order. */
export interface DungeonSeed {
  runs: number;
  /** Wipes per run that ended (done, kicked or given up). */
  wipes: number;
  /** Battle rezzes landed per run that ended. */
  rezzes: number;
  /** The share of the runs that ended where the group gave up (CONFIG.dungeon.tries wipes on one node). */
  gaveUp: number;
  /** Per run that ended (done, kicked or given up): its dungeon, the class in its tank seat and in its healer seat at the end (a stranger who left has been replaced: the group that ended it, not the one that started), and whether the group gave up. */
  ended: EndedRun[];
  xp: number;
  points: number;
  gold: number;
  kicks: number;
  votes: number;
  guild: number;
  /** Per run: the repairs its wear added, its wipes' share, the wipes, the end chest. */
  runRepairs: number[];
  wipeRepairs: number[];
  wipeCount: number[];
  chests: number[];
  /** Per run that ended: the mean game seconds of a fight, and the hero's share of the group's damage dealt. */
  fightS: number[];
  heroShare: number[];
  /** Per run that ended (done or kicked): incidents played; per completed run: the prime (and its item), the end patience. */
  incidents: number[];
  /** Per run that ended: the kinds of the incidents it played (one entry a played incident). */
  incidentKinds: Incident[][];
  primes: number[];
  primeItems: number[];
  patience: number[];
  /** The reputation after the hour, the runs it took to reach Fiable and to fall to Douteux (NaN: never). */
  repEnd: number;
  toFiable: number;
  toExemplaire: number;
  toDouteux: number;
  /** Items the hero won (rolls, the prime, and gear picked up), by quality. */
  won: Record<Quality, number>;
  /** Each completed run, in order: its dungeon, wipes, minutes and XP (the aggregation folds them, as one loop did). */
  done: Array<{ id: string; wipes: number; minutes: number; xp: number }>;
  roster: { recruits: number; members: number; size: number; places: number; founded: boolean };
  /** Per run: the guild members in it. */
  guildIn: number[];
  /** The registrar's milestones that came during the seed (not the ones the hero started with), with the runs ended and the minutes. */
  reached: Partial<Record<Milestone, { runs: number; min: number }>>;
  /** At the end: each member's level less the hero's (the recruits of the guild-to-be included). */
  gaps: number[];
  /** Sampled each second: the online members, and those of them in a dungeon of their own. */
  onlineSum: number;
  busySum: number;
  /** The members who left (the recruits who would not sign the charter included). */
  left: number;
  /** The new people the hero met in the seed (Player.namesMet): each takes a unique name (sim/names.ts). */
  met: number;
  /** At the end: each member's average item level over their curve's target (mate-gear.ts memberStanding). */
  gearRatio: number[];
  /** Per run that ended: the people fallen in its fights, and the strangers who left it (the seats refilled). */
  deaths: number[];
  leavings: number[];
  /** The area spells of the run's creatures over the seed: the people they reached who could have moved out, and those who did (FightTally). */
  areaEligible: number;
  areaAvoided: number;
  /**
   * The guild's renown over the seed (the renown block, but read in every dungeon block): the points at the end, the hour each rank
   * (CONFIG.guild.renown.ranks, from the second) was reached (NaN: never), the applicants and the contacts invited into the guild, the
   * contacts kept (distinct people), the members sent to train.
   */
  renown: number;
  rankHour: number[];
  invitedApplicants: number;
  invitedContacts: number;
  contactsKept: number;
  trained: number;
  /** The guild's lean at the end of the run (guildLean: 0 all JcE, 1 all JcJ) and the mean of the applicants held after each renewal (renown run only). */
  lean: number;
  applicantsKept: number;
  /** The hand arm only: the bot's commands, and the ticks in a fight and under a glow (the glow's share of fight time). */
  hand?: { interrupts: number; emergencies: number; fightTicks: number; glowTicks: number };
}

/**
 * Random dungeons for `minutes` (DJ_MIN) with a roll policy (« Jets automatiques », fair by default): the runs, wipes,
 * XP and gold, the repairs, the items won, kicks and the votes against the hero, and per run the incidents played, the
 * group's bonus (« Prime du groupe ») and the patience at the end; the reputation after the hour, and how many runs it
 * took to reach Fiable (70) and Exemplaire (90) and to fall to Douteux (under 40), the runs a kick ended counted. The
 * pilot recruits and buys at the registrar (DungeonRun): the roster at the end (the recruits before the charter, members after it,
 * tier, places), the guild members in the runs, and when each registrar milestone came (the runs and the minutes). One seed.
 */
export function dungeonSeed(c: Ctx, hero: DungeonHero, policy: RollPolicy, o: DungeonRun, s: number): DungeonSeed {
  const content = c.content;
  const save = heroFor(c, hero);
  const minutes = o.minutes ?? c.djMin;
  const runRepairs: number[] = [];
  const wipeRepairs: number[] = [];
  const wipeCount: number[] = [];
  const chests: number[] = [];
  const fightS: number[] = [];
  const heroShare: number[] = [];
  const incidents: number[] = [];
  const incidentKinds: Incident[][] = [];
  const primes: number[] = [];
  const primeItems: number[] = [];
  const patience: number[] = [];
  const won: Record<Quality, number> = { gray: 0, white: 0, green: 0, blue: 0, purple: 0 };
  const done: DungeonSeed['done'] = [];
  const endedRuns: EndedRun[] = [];
  const guildIn: number[] = [];
  let onlineSum = 0;
  let busySum = 0;
  const g = heroGame({ seed: 1000 + s, content, save: save(), combatLog: true });
  const watch = new FightWatch(c);
  const deaths: number[] = [];
  const leavings: number[] = [];
  let deaths0 = 0;
  const crew = new Set<string>();
  const ranks = CONFIG.guild.renown.ranks;
  const rankHour: number[] = ranks.slice(1).map(() => NaN);
  const applicantsSeen = new Set<string>();
  const contactsSeen = new Set<string>();
  const everMember = new Set<string>();
  let invitedApplicants = 0;
  let invitedContacts = 0;
  const trainedSeen = new Set<string>();
  let keptSum = 0;
  let renewals = 0;
  let clock = g.player.guild.applicantsIn;
  const met0 = g.player.namesMet;
  g.settings.autoAccept = true;
  g.settings.invitePolicy = 'none';
  // The block queues as DPS: the hero's spec is DPS, so the seat is on-spec (the Druide's default spec heals).
  if (!o.seat) dpsSpec(g);
  if (o.setup === 'fullGuild') fullGuild(g);
  if (o.setup === 'bgGuild') bgGuild(g, o.guildKind ?? 'hybrid');
  const had = milestonesOf(g.player);
  const when = new Map<Milestone, { runs: number; min: number }>();
  const l0 = g.player.level;
  const x0 = g.player.xp;
  const g0 = wealth(g);
  let rz = 0;
  let w = 0;
  let k = 0;
  let v = 0;
  let ended = 0;
  let gaveUp = 0;
  let fiable = NaN;
  let exemplaire = NaN;
  let douteux = NaN;
  let wasRun: typeof g.run = null;
  let gone = 0;
  const hand = { interrupts: 0, emergencies: 0, fightTicks: 0, glowTicks: 0 };
  let handLook = 0;
  const pilot: PilotOptions = {
    queue: { roles: [o.seat ?? 'dps'], random: true, dungeons: [] }, recruit: o.recruit ?? true, rolls: policy, guild: o.guild ?? true,
    ...(o.mastery !== undefined ? { strangerMastery: o.mastery } : {}), ...(o.traits ? { strangerTraits: o.traits } : {}), ...(o.renown ? { invitations: true, train: true } : {}),
  };
  for (let t = 0; t < minutes * MIN; t += 1000) {
    for (let k = 0; k < 1000 / CONFIG.tickMs; k++) {
      simulate(g, CONFIG.tickMs, pilot);
      watch.drain(g);
      if (o.hand && handLook++ % HAND_STEP_TICKS === 0) {
        const h = handBot(g);
        hand.interrupts += h.interrupts;
        hand.emergencies += h.emergencies;
        if (h.inFight) hand.fightTicks++;
        if (h.glow) hand.glowTicks++;
      }
      if (o.renown) {
        // The clock resets upward when the applicants are renewed (the first time at once, applicantsIn starting at 0); read every tick,
        // before the pilot's invitations empty the list.
        const gd = g.player.guild;
        if (gd.applicantsIn > clock) {
          keptSum += gd.applicants.length;
          renewals++;
        }
        clock = gd.applicantsIn;
      }
    }
    if (o.each === 'keepOnline') keepOnline(g);
    if (o.renown) {
      const gd = g.player.guild;
      for (const x of gd.applicants) applicantsSeen.add(x.name);
      for (const x of gd.contacts) contactsSeen.add(x.name);
      for (const m of g.members) {
        if (everMember.has(m.name)) continue;
        everMember.add(m.name);
        if (applicantsSeen.has(m.name)) invitedApplicants++;
        else if (contactsSeen.has(m.name)) invitedContacts++;
      }
      for (const m of g.members) if (m.train) trainedSeen.add(m.name);
      const rk = ranks.indexOf(renownRank(g) as (typeof ranks)[number]);
      for (let q = 1; q <= rk; q++) if (Number.isNaN(rankHour[q - 1])) rankHour[q - 1] = (t + 1000) / 3_600_000;
    }
    for (const e of g.takeEvents()) {
      if (e.type !== 'chat' || typeof e.segs[0] !== 'string') continue;
      if (VOTE.test(e.segs[0])) v++;
      if (LEFT.test(e.segs[0])) gone++;
    }
    for (const m of g.members) {
      if (!m.online) continue;
      onlineSum++;
      if (m.busy) busySum++;
    }
    for (const m of milestonesOf(g.player)) if (!had.has(m) && !when.has(m)) when.set(m, { runs: ended, min: (t + 1000) / MIN });
    if (g.run && g.run !== wasRun) {
      wasRun = g.run;
      guildIn.push(g.run.mates.filter((m) => m.guild).length);
      deaths0 = watch.tally.deaths;
      crew.clear();
      for (const m of g.run.mates) if (!m.me) crew.add(m.name);
    }
    if (g.run) for (const m of g.run.mates) if (!m.me && !m.pet) crew.add(m.name);
    if (wasRun && (wasRun.summary || !g.run)) {
      deaths.push(watch.tally.deaths - deaths0);
      leavings.push(Math.max(0, crew.size - (wasRun.mates.filter((m) => !m.pet).length - 1)));
      w += wasRun.wipes;
      rz += wasRun.rezzes;
      ended++;
      if (wasRun.summary === 'kick') k++;
      if (wasRun.summary === 'gaveUp') gaveUp++;
      const seated = wasRun.mates.filter((m) => !m.pet);
      endedRuns.push({ dungeon: wasRun.dungeon.id, tank: seated.find((m) => m.role === 'tank')?.cls ?? null, heal: seated.find((m) => m.role === 'heal')?.cls ?? null, gaveUp: wasRun.summary === 'gaveUp' });
      runRepairs.push(wasRun.repairs);
      wipeRepairs.push(wasRun.wipeRepairs);
      wipeCount.push(wasRun.wipes);
      incidents.push(wasRun.incidents.filter((x) => x.played).length);
      incidentKinds.push(wasRun.incidents.filter((x) => x.played).map((x) => x.inc));
      if (wasRun.chest) chests.push(wasRun.chest);
      if (wasRun.fights > 0) {
        fightS.push(wasRun.fightMs / wasRun.fights / 1000);
        const me = wasRun.mates.find((m) => m.me);
        let all = 0;
        for (const m of wasRun.meters.values()) all += m.dealt;
        if (me && all > 0) heroShare.push((wasRun.meters.get(me.name)?.dealt ?? 0) / all);
      }
      for (const it of wasRun.won) won[it.quality]++;
      if (wasRun.summary === 'done') {
        primes.push(wasRun.prime ? 1 : 0);
        primeItems.push(wasRun.prime?.item ? 1 : 0);
        patience.push(wasRun.patience);
        done.push({ id: wasRun.dungeon.id, wipes: wasRun.wipes, minutes: wasRun.el / MIN, xp: wasRun.xp });
      }
      if (Number.isNaN(fiable) && g.player.rep >= 70) fiable = ended;
      if (Number.isNaN(exemplaire) && g.player.rep >= 90) exemplaire = ended;
      if (Number.isNaN(douteux) && g.player.rep < 40) douteux = ended;
      wasRun = g.run;
    }
  }
  const runs0 = save().runs;
  const p = g.player;
  const reached: DungeonSeed['reached'] = {};
  const stood = p.guild.members.map((m) => memberStanding(content, m)).filter((x) => x.target > 0);
  for (const m of MILESTONES) if (!had.has(m)) reached[m] = when.get(m) ?? { runs: NaN, min: NaN };
  return {
    runs: (g.player.runs - runs0) / (minutes / 60),
    wipes: w / Math.max(1, ended),
    rezzes: rz / Math.max(1, ended),
    gaveUp: gaveUp / Math.max(1, ended),
    xp: levels(g, l0, x0) / (minutes / 60),
    points: (totalXp(g.player.level, g.player.xp) - totalXp(l0, x0)) / (minutes / 60),
    gold: (wealth(g) - g0) / (minutes / 60),
    kicks: k,
    votes: v,
    guild: g.player.guild.members.length,
    runRepairs,
    wipeRepairs,
    wipeCount,
    chests,
    fightS,
    heroShare,
    incidents,
    incidentKinds,
    primes,
    primeItems,
    patience,
    repEnd: g.player.rep,
    toFiable: fiable,
    toExemplaire: exemplaire,
    toDouteux: douteux,
    won,
    done,
    ended: endedRuns,
    roster: { recruits: p.guild.founded ? 0 : p.guild.members.length, members: p.guild.founded ? p.guild.members.length : 0, size: rosterSize(g), places: p.guild.places, founded: p.guild.founded },
    guildIn,
    reached,
    gaps: p.guild.members.map((m) => m.level - p.level),
    onlineSum,
    busySum,
    left: gone,
    met: p.namesMet - met0,
    gearRatio: stood.map((x) => x.avg / x.target),
    deaths,
    leavings,
    areaEligible: watch.tally.eligible,
    areaAvoided: watch.tally.avoided,
    renown: g.player.guild.renown,
    rankHour,
    invitedApplicants,
    invitedContacts,
    contactsKept: contactsSeen.size,
    trained: trainedSeen.size,
    lean: guildLean(g),
    applicantsKept: renewals > 0 ? keptSum / renewals : 0,
    ...(o.hand ? { hand } : {}),
  };
}

/** The played incidents of the runs that ended (one list of kinds a run), as a mean per run, per kind. */
export function incidentKindsOf(runs: readonly (readonly Incident[])[]): Record<Incident, number> {
  const out: Record<Incident, number> = { leeroy: 0, gear: 0, afk: 0, dc: 0, patrol: 0 };
  for (const kinds of runs) for (const k of kinds) out[k]++;
  if (runs.length > 0) for (const k of Object.keys(out) as Incident[]) out[k] /= runs.length;
  return out;
}

/** The seeds of a dungeon block together (the same aggregates the one loop kept). */
export function dungeonAgg(seeds: DungeonSeed[], policy: RollPolicy, minutes: number) {
  const pool = (f: (x: DungeonSeed) => number[]) => seeds.flatMap(f);
  const col = <T>(f: (x: DungeonSeed) => T): T[] => seeds.map(f);
  const won: Record<Quality, number> = { gray: 0, white: 0, green: 0, blue: 0, purple: 0 };
  for (const x of seeds) for (const q of Object.keys(won) as Quality[]) won[q] += x.won[q];
  const byDungeon = new Map<string, DungeonLine>();
  for (const x of seeds) {
    for (const d of x.done) {
      const line = byDungeon.get(d.id) ?? { runs: 0, wipes: 0, minutes: 0, xp: 0 };
      line.runs++;
      line.wipes += d.wipes;
      line.minutes += d.minutes;
      line.xp += d.xp;
      byDungeon.set(d.id, line);
    }
  }
  const reached = Object.fromEntries(MILESTONES.map((m) => [m, [] as Array<{ runs: number; min: number }>])) as Record<Milestone, Array<{ runs: number; min: number }>>;
  for (const x of seeds) for (const m of MILESTONES) if (x.reached[m]) reached[m].push(x.reached[m]!);
  const hours = (seeds.length * minutes) / 60;
  const wonH = Object.fromEntries(Object.entries(won).map(([q, k]) => [q, k / hours])) as Record<Quality, number>;
  const onlineSum = sum(col((x) => x.onlineSum));
  const busySum = sum(col((x) => x.busySum));
  return {
    policy,
    runs: col((x) => x.runs),
    wipes: col((x) => x.wipes),
    rezzes: col((x) => x.rezzes),
    gaveUp: col((x) => x.gaveUp),
    xp: col((x) => x.xp),
    points: col((x) => x.points),
    gold: col((x) => x.gold),
    kicks: col((x) => x.kicks),
    votes: col((x) => x.votes),
    guild: col((x) => x.guild),
    repairs: avg(pool((x) => x.runRepairs)),
    wipeCost: sum(pool((x) => x.wipeRepairs)) / Math.max(1, sum(pool((x) => x.wipeCount))),
    chest: avg(pool((x) => x.chests)),
    fightS: avg(pool((x) => x.fightS)),
    heroShare: avg(pool((x) => x.heroShare)),
    won: wonH,
    byDungeon,
    incidents: avg(pool((x) => x.incidents)),
    incidentKinds: incidentKindsOf(seeds.flatMap((x) => x.incidentKinds)),
    prime: avg(pool((x) => x.primes)),
    primeItem: avg(pool((x) => x.primeItems)),
    patience: avg(pool((x) => x.patience)),
    repEnd: col((x) => x.repEnd),
    toFiable: col((x) => x.toFiable),
    toExemplaire: col((x) => x.toExemplaire),
    toDouteux: col((x) => x.toDouteux),
    roster: col((x) => x.roster),
    guildIn: avg(pool((x) => x.guildIn)),
    reached,
    minutes,
    /**
     * The guild's life (guild.ts): per seed at the end, each friend's and member's level less the hero's; sampled each
     * second, the online members and those of them in a dungeon of their own; per seed, the members who left.
     */
    gaps: col((x) => x.gaps),
    busyShare: busySum / Math.max(1, onlineSum),
    left: col((x) => x.left),
    /** New people met an hour of play (Player.namesMet), a seed: what the nickname pieces must last (docs/sim.md). */
    namesPerHour: col((x) => x.met / (minutes / 60)),
    /** The give-ups by the tank's class, the healer's class and the dungeon (the seats at the end of each run). */
    gaveUpBy: gaveUpBy(seeds.flatMap((x) => x.ended)),
    /** The members' average item level over their curve's target at the end, pooled over the seeds (1: on the curve). */
    gearRatio: pool((x) => x.gearRatio),
    /** The people fallen per run that ended, the strangers who left a run, and the share of the area spells' reach (people who could move out) they did. */
    deaths: avg(pool((x) => x.deaths)),
    leavings: avg(pool((x) => x.leavings)),
    deathsBy: col((x) => avg(x.deaths)),
    leavingsBy: col((x) => avg(x.leavings)),
    avoidRate: sum(col((x) => x.areaAvoided)) / Math.max(1, sum(col((x) => x.areaEligible))),
    areaReach: col((x) => x.areaEligible / (minutes / 60)),
    /** The renown block's: per seed, the points at the end per hour, when each rank came, the invitations and the contacts per hour, the trainings. */
    renownH: col((x) => x.renown / (minutes / 60)),
    rankHour: col((x) => x.rankHour),
    invitedApplicantsH: col((x) => x.invitedApplicants / (minutes / 60)),
    invitedContactsH: col((x) => x.invitedContacts / (minutes / 60)),
    contactsH: col((x) => x.contactsKept / (minutes / 60)),
    trainedH: col((x) => x.trained / (minutes / 60)),
    lean: col((x) => x.lean),
    applicantsKept: col((x) => x.applicantsKept),
    /** The hand arm's: the bot's commands per run that ended, and the share of the fight ticks an emergency line glowed (null for any other measure). */
    hand: seeds.some((x) => x.hand)
      ? (() => {
          const runsEnded = Math.max(1, pool((x) => x.deaths).length);
          const h = seeds.map((x) => x.hand ?? { interrupts: 0, emergencies: 0, fightTicks: 0, glowTicks: 0 });
          return {
            interruptsPerRun: sum(h.map((x) => x.interrupts)) / runsEnded,
            emergenciesPerRun: sum(h.map((x) => x.emergencies)) / runsEnded,
            glowShare: sum(h.map((x) => x.glowTicks)) / Math.max(1, sum(h.map((x) => x.fightTicks))),
          };
        })()
      : null,
  };
}
export type DungeonResult = ReturnType<typeof dungeonAgg>;

/* ---------- the members' gear against the curve ---------- */

/** The long run of the members' gear: hours, and when it is looked at. */
export const GUILD_GEAR_HOURS = 100;
export const GUILD_GEAR_EVERY = 20;

/** One seed of the members' gear curve: at each checkpoint, the members' ratios of average item level to target and their levels. */
export interface GuildGearSeed {
  /** [checkpoint][member]. */
  ratio: number[][];
  level: number[][];
  /** The items found or won and worn (a change of gear) a member an hour. */
  changesH: number;
}

/**
 * The guild's own life for GUILD_GEAR_HOURS (guild.ts guildStep alone, everyone always online): six members from level 10 at the
 * par stranger's gear, three Mages at paces 0.6 / 1 / 1.4, a tank, a healer and a rogue at 1, their average item level over the
 * curve's target (CONFIG.guild.gear) every GUILD_GEAR_EVERY hours. One seed.
 */
export function guildGearSeed(c: Ctx, s: number): GuildGearSeed {
  const mk = (name: string, cls: ClassId, role: Role, pace: number): GuildMember =>
    guildMemberAt(c.content, { name: `${name}${s}`, cls, race: c.content.hero.defaultRace, gender: 'm', role, level: 10, loyalty: 80, xp: 0, traits: [], online: true, nextToggle: 1e12, dkp: 0, pace });
  const members = [mk('Lente', 'Mage', 'dps', 0.6), mk('Moyen', 'Mage', 'dps', 1), mk('Vive', 'Mage', 'dps', 1.4), mk('Bouclier', 'Guerrier', 'tank', 1), mk('Soigneur', 'Prêtre', 'heal', 1), mk('Lame', 'Voleur', 'dps', 1)];
  const d = defaultSave(c.content);
  const g = heroGame({ seed: 8000 + s, content: c.content, save: { ...d, companion: null, guild: { ...d.guild, founded: true, tier: CONFIG.guild.tiers.length - 1, members } } });
  const seen = new Map(g.members.map((m) => [m.name, JSON.stringify(m.gear)]));
  let changes = 0;
  const ratio: number[][] = [];
  const level: number[][] = [];
  const step = 1000;
  for (let t = step; t <= GUILD_GEAR_HOURS * 3_600_000; t += step) {
    g.time += step;
    guildStep(g, step);
    g.takeEvents();
    g.takeChanges();
    for (const m of g.members) {
      Object.assign(m, { online: true, nextToggle: 1e12 });
      const now = JSON.stringify(m.gear);
      if (now !== seen.get(m.name)) {
        changes++;
        seen.set(m.name, now);
      }
    }
    if (t % (GUILD_GEAR_EVERY * 3_600_000) === 0) {
      const st = g.members.map((m) => memberStanding(c.content, m));
      ratio.push(st.map((x) => x.avg / x.target));
      level.push(g.members.map((m) => m.level));
    }
  }
  return { ratio, level, changesH: changes / g.members.length / GUILD_GEAR_HOURS };
}

/** The seeds of the members' gear together: per checkpoint, the mean, lowest and highest ratio over the seeds' members, and their mean level. */
export function guildGearAgg(seeds: GuildGearSeed[]) {
  const checks = seeds[0]?.ratio.length ?? 0;
  const at = (k: number) => seeds.flatMap((x) => x.ratio[k]);
  return {
    hours: Array.from({ length: checks }, (_, k) => (k + 1) * GUILD_GEAR_EVERY),
    mean: Array.from({ length: checks }, (_, k) => avg(at(k))),
    min: Array.from({ length: checks }, (_, k) => Math.min(...at(k))),
    max: Array.from({ length: checks }, (_, k) => Math.max(...at(k))),
    level: Array.from({ length: checks }, (_, k) => avg(seeds.flatMap((x) => x.level[k]))),
    changesH: seeds.map((x) => x.changesH),
  };
}
export type GuildGearResult = ReturnType<typeof guildGearAgg>;

/* ---------- the guild farming its gear at 60 ---------- */

/** The farm's long run: hours, and when it is looked at. */
export const FARM_HOURS = 40;
export const FARM_EVERY = 10;

/** One seed of the level-60 guild's gear: at 0 h and each checkpoint, the members' mean gs and the share at the raid's recommended score. */
export interface GuildFarmSeed {
  /** [checkpoint], the first at 0 h. */
  gs: number[];
  atRec: number[];
  /** The items worn (a change of gear) a member an hour. */
  wornH: number;
}

/**
 * The level-60 guild's own life for FARM_HOURS (guild.ts guildStep alone, everyone always online): ten members of varied classes
 * (2 tanks, 2 healers, 6 damage dealers) at the par stranger's gear, their mean gs and the share at raidRec() every FARM_EVERY
 * hours, from 0 h. One seed.
 */
export function guildFarmSeed(c: Ctx, s: number): GuildFarmSeed {
  const roster: [string, ClassId, Role][] = [
    ['Rempart', 'Guerrier', 'tank'], ['Egide', 'Paladin', 'tank'],
    ['Soin', 'Prêtre', 'heal'], ['Source', 'Druide', 'heal'],
    ['Lame', 'Voleur', 'dps'], ['Fureur', 'Guerrier', 'dps'], ['Arcane', 'Mage', 'dps'], ['Ombre', 'Démoniste', 'dps'], ['Fleche', 'Chasseur', 'dps'], ['Tonnerre', 'Chaman', 'dps'],
  ];
  const members = roster.map(([name, cls, role]) =>
    guildMemberAt(c.content, { name: `${name}${s}`, cls, race: c.content.hero.defaultRace, gender: 'm', role, level: CONFIG.levels.max, loyalty: 80, xp: 0, traits: [], online: true, nextToggle: 1e12, dkp: 0, pace: 1 }));
  const d = defaultSave(c.content);
  const g = heroGame({ seed: 8000 + s, content: c.content, save: { ...d, companion: null, guild: { ...d.guild, founded: true, tier: CONFIG.guild.tiers.length - 1, members } } });
  const seen = new Map(g.members.map((m) => [m.name, JSON.stringify(m.gear)]));
  const rec = raidRec();
  const gs: number[] = [];
  const atRec: number[] = [];
  const look = () => {
    gs.push(avg(g.members.map((m) => m.gs)));
    atRec.push(g.members.filter((m) => m.gs >= rec).length / g.members.length);
  };
  look();
  let changes = 0;
  const step = 1000;
  for (let t = step; t <= FARM_HOURS * 3_600_000; t += step) {
    g.time += step;
    guildStep(g, step);
    g.takeEvents();
    g.takeChanges();
    for (const m of g.members) {
      Object.assign(m, { online: true, nextToggle: 1e12 });
      const now = JSON.stringify(m.gear);
      if (now !== seen.get(m.name)) {
        changes++;
        seen.set(m.name, now);
      }
    }
    if (t % (FARM_EVERY * 3_600_000) === 0) look();
  }
  return { gs, atRec, wornH: changes / g.members.length / FARM_HOURS };
}

/** The seeds of the farm together: per checkpoint (from 0 h), the mean gs and the mean share at raidRec(), and the items worn a member an hour a seed. */
export function guildFarmAgg(seeds: GuildFarmSeed[]) {
  const checks = seeds[0]?.gs.length ?? 0;
  return {
    hours: Array.from({ length: checks }, (_, k) => k * FARM_EVERY),
    gs: Array.from({ length: checks }, (_, k) => avg(seeds.map((x) => x.gs[k]))),
    atRec: Array.from({ length: checks }, (_, k) => avg(seeds.map((x) => x.atRec[k]))),
    rec: raidRec(),
    wornH: seeds.map((x) => x.wornH),
  };
}
export type GuildFarmResult = ReturnType<typeof guildFarmAgg>;

/**
 * « roster levels vs the hero: mean −1.2 (−4 … +3), 2.1 over · busy 24 % of the online members · left 0.3 a seed »: the
 * members' levels against the hero's at the end (all seeds pooled; « over »: a seed's count over the hero),
 * the share of the online members in a dungeon of their own (sampled each second), and the members who left.
 */
export function lifeText(r: DungeonResult): string {
  const all = r.gaps.flat();
  const sign = (v: number, d = 0) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(d)}`;
  const levels = all.length ? `mean ${sign(avg(all), 1)} (${sign(Math.min(...all))} … ${sign(Math.max(...all))}), ${n(avg(r.gaps.map((x) => x.filter((d) => d > 0).length)))} over` : 'nobody';
  return `roster levels vs the hero: ${levels} · busy ${pct(r.busyShare)} of the online members · left ${avg(r.left).toFixed(1)} a seed`;
}

/** « 1.9 recruits · 8.4 members of 10 (founded on 12/12 seeds) · 2.0 places »: the roster at the end. */
export function rosterText(r: DungeonResult): string {
  const R = r.roster;
  const founded = R.filter((x) => x.founded).length;
  return `${n(avg(R.map((x) => x.recruits)))} recruits · ${n(avg(R.map((x) => x.members)))} members of ${n(avg(R.map((x) => x.size)))} (founded on ${founded}/${R.length} seeds) · ${n(avg(R.map((x) => x.places)))} places · ${r.guildIn.toFixed(2)} guild members a run`;
}

/** « charter: 12/12 seeds, after 2.1 runs (13 min) »: when a registrar milestone came. */
export function milestoneText(r: DungeonResult, m: Milestone): string {
  const xs = r.reached[m];
  const got = xs.filter((x) => !Number.isNaN(x.runs));
  if (!xs.length) return `${m}: already`;
  return got.length ? `${m}: ${got.length}/${xs.length} seeds, after ${avg(got.map((x) => x.runs)).toFixed(1)} runs (${Math.round(avg(got.map((x) => x.min)))} min)` : `${m}: never in ${Math.round(r.minutes / 60)} h`;
}

/** « 9/12 seeds, after 4.3 runs » (NaN: the seed never got there). */
export const reachText = (xs: number[]) => {
  const got = xs.filter((x) => !Number.isNaN(x));
  return got.length ? `${got.length}/${xs.length} seeds, after ${avg(got).toFixed(1)} runs` : 'never';
};

/** The reputation after the hour, and its rank (and the ranks the seeds ended at). */
export const repText = (r: DungeonResult) =>
  `${CONFIG.player.startRep} → ${avg(r.repEnd).toFixed(1)} (${repRank(avg(r.repEnd)).name}; seeds: ${[...new Set(r.repEnd.map((x) => repRank(x).name))].join(', ')})`;

/** All the items won per hour (any quality but gray). */
export const itemsAll = (w: Record<Quality, number>) => w.white + w.green + w.blue + w.purple;

/** « 1.2 green, 0.4 blue » : items per hour by quality. */
export const itemsText = (w: Record<Quality, number>) => (['white', 'green', 'blue', 'purple'] as const).map((q) => `${w[q].toFixed(1)} ${q}`).join(', ');

/** The dungeons a random queue picks among at that level (unlocked, not too low), and what each gave. */
export function dungeonLines(c: Ctx, level: number, r: DungeonResult): string[] {
  const content = c.content;
  const probe = heroGame({ seed: 0, content, save: { ...defaultSave(content), level } });
  const open = content.dungeons.filter((d) => !isLocked(probe, d) && level <= d.maxLevel + CONFIG.queue.randomMaxMargin);
  return open.map((d) => {
    const l = r.byDungeon.get(d.id) ?? { runs: 0, wipes: 0, minutes: 0, xp: 0 };
    const fights = d.layout ? `${d.packs?.length ?? 0} packs, ${d.bosses.length} bosses` : `procedural, ${d.bosses.length} bosses`;
    const each = l.runs ? `${(l.wipes / l.runs).toFixed(2)} wipes/run, ${(l.minutes / l.runs).toFixed(1)} min/run, ${Math.round(l.xp / l.runs)} XP/run` : '—';
    return `    ${d.name.padEnd(36).slice(0, 36)} ${`${d.minLevel}-${d.maxLevel}`.padEnd(6)} ${fights.padEnd(22)} ${String(l.runs).padStart(4)} runs   ${each}`;
  });
}

/* ---------- the strangers' traits ---------- */

/** The tags of the mastery rework (the 17 new ones: every trait but the game's first nine), in the order of CONFIG.tags. */
export const NEW_TAGS: readonly Trait[] = TRAITS.filter((t) => !(['leeroy', 'afk', 'ninja', 'quitter', 'gear', 'pro', 'generous', 'steady', 'carry'] as readonly Trait[]).includes(t));

/** One rank of the traits table (traitRates). */
export interface TraitRank {
  rank: (typeof CONFIG.rep.ranks)[number];
  good: number;
  bad: number;
  each: Partial<Record<Trait, number>>;
}

/**
 * The strangers' traits at the hero's reputation rank `i` (CONFIG.rep.ranks[].goodTraits): `count` strangers drawn as the
 * finder does (a role of the queue's five at random), or as the road's adventurers (`zone`: a carry possible).
 */
export function traitRank(c: Ctx, zone: boolean, i: number, count = 20000): TraitRank {
  const roles: Role[] = zone ? [...CONFIG.zone.encounter.roles] : ['tank', 'heal', 'dps', 'dps', 'dps'];
  const rank = CONFIG.rep.ranks[i];
  const g = heroGame({ seed: 0, content: c.content, save: { ...defaultSave(c.content), level: DJ_LEVEL, rep: rank.min + 5 } });
  const rng = new Rng(4242);
  const each: Partial<Record<Trait, number>> = {};
  let good = 0;
  let bad = 0;
  for (let k = 0; k < count; k++) {
    const m = newMember(g, rng, rng.pick(roles), false, zone);
    for (const t of m.traits) each[t] = (each[t] ?? 0) + 1;
    if (m.traits.some(isGoodTrait)) good++;
    else if (m.traits.length) bad++;
  }
  return { rank, good: good / count, bad: bad / count, each: Object.fromEntries(Object.entries(each).map(([t, k]) => [t, k / count])) as Partial<Record<Trait, number>> };
}

/* ---------- each zone at its own level ---------- */

/** The level the per-zone table plays a zone at: `--level` held to the band, else the middle one. */
export const zoneLevel = (c: Ctx, z: ZoneDef): number => Math.min(CONFIG.levels.max, c.atLevel !== null ? clamp(c.atLevel, z.minLevel, z.maxLevel) : Math.round((z.minLevel + z.maxLevel) / 2));

/** One seed of a zone at its level: the rates, the gold, the drops, the quests' rewards and who was met. */
export interface ZoneAtSeed {
  rate: number;
  points: number;
  gold: number;
  spent: number;
  repaired: number;
  drops: Record<Quality, number>;
  quests: number;
  rewards: Record<Quality, number> & { food: number; drink: number };
  kills: Map<string, number>;
  fights: number;
  /** Ordinary fights against a rare (met while it is up, at its spawn share), and rare steps and quests against one. */
  rareFights: number;
  rareOther: number;
}

/**
 * A hero at the zone's middle level (or `--level`, held to the zone's band), solo: XP, gold, kept drops per hour,
 * and who they meet against the weights (CONFIG.levels.near included). One seed.
 */
export function zoneAtSeed(c: Ctx, z: ZoneDef, s: number): ZoneAtSeed {
  const content = c.content;
  const level = zoneLevel(c, z);
  const drops: Record<Quality, number> = { gray: 0, white: 0, green: 0, blue: 0, purple: 0 };
  const kills = new Map<string, number>();
  let fights = 0;
  let rareFights = 0;
  let rareOther = 0;
  const save = { ...heroSave(c, content.hero.defaultClass, content.hero.defaultRace, z.id), level, xp: 0, questsDone: questsDone(z, level) };
  const g = heroGame({ seed: s, content, save });
  g.settings.invitePolicy = 'none';
  const l0 = g.player.level;
  const g0 = wealth(g);
  const bill0 = repairBill(g);
  let last = g.zone.fight;
  for (let t = 0; t < c.zoneMin * MIN; t += CONFIG.tickMs) {
    g.step();
    // The items the hero kept (player.ts addBag's events: what the loot window gave them, a quest's
    // reward), counted as they come: the loot log keeps only its last 25.
    for (const e of g.takeEvents()) if (e.type === 'item') drops[e.item.quality]++;
    const f = g.zone.fight;
    if (f && f !== last && !f.elite && f.mob) {
      kills.set(f.mob.id, (kills.get(f.mob.id) ?? 0) + 1);
      fights++;
      if (isRareRank(f.rank) && !f.rareNode && !f.obj) rareFights++;
      else if (isRareRank(f.rank)) rareOther++;
    }
    last = f;
  }
  // Gold earned (what the supplies and the repairs cost added back), and the shares spent on them.
  const rep = g.zone.repaired + repairBill(g) - bill0;
  const earned = wealth(g) - g0 + g.zone.spent + g.zone.bagsSpent + rep;
  const rewards: ZoneAtSeed['rewards'] = { gray: 0, white: 0, green: 0, blue: 0, purple: 0, food: 0, drink: 0 };
  for (const q of Object.keys(drops) as Quality[]) rewards[q] += g.zone.rewards.items[q];
  rewards.food += g.zone.rewards.food;
  rewards.drink += g.zone.rewards.drink;
  return {
    rate: levels(g, l0, 0) / c.zoneMin,
    points: (totalXp(g.player.level, g.player.xp) - totalXp(l0, 0)) / c.zoneMin,
    gold: earned / (c.zoneMin / 60),
    spent: g.zone.spent / Math.max(1, earned),
    repaired: rep / Math.max(1, earned),
    drops,
    quests: g.zone.quests,
    rewards,
    kills,
    fights,
    rareFights,
    rareOther,
  };
}

/** The seeds of a zone at its level together. */
export function zoneAtAgg(c: Ctx, z: ZoneDef, seeds: ZoneAtSeed[]) {
  const level = zoneLevel(c, z);
  const drops: Record<Quality, number> = { gray: 0, white: 0, green: 0, blue: 0, purple: 0 };
  let quests = 0;
  const rewards: Record<Quality, number> & { food: number; drink: number } = { gray: 0, white: 0, green: 0, blue: 0, purple: 0, food: 0, drink: 0 };
  const kills = new Map<string, number>();
  let fights = 0;
  let rareFights = 0;
  let rareOther = 0;
  for (const x of seeds) {
    for (const q of Object.keys(drops) as Quality[]) drops[q] += x.drops[q];
    quests += x.quests;
    for (const q of Object.keys(rewards) as Array<keyof typeof rewards>) rewards[q] += x.rewards[q];
    for (const [id, k] of x.kills) kills.set(id, (kills.get(id) ?? 0) + k);
    fights += x.fights;
    rareFights += x.rareFights;
    rareOther += x.rareOther;
  }
  const hours = (seeds.length * c.zoneMin) / 60;
  const eligible = eligibleMobs(z, level, false);
  const total = eligible.reduce((s, m) => s + encounterWeight(m, level), 0);
  const met = eligible
    .map((m) => ({ name: m.name, seen: (kills.get(m.id) ?? 0) / Math.max(1, fights), want: encounterWeight(m, level) / total }))
    .sort((a, b) => b.want - a.want);
  const perH = <T extends Record<string, number>>(o: T): T => Object.fromEntries(Object.entries(o).map(([q, k]) => [q, k / hours])) as T;
  return {
    z,
    level,
    rates: seeds.map((x) => x.rate),
    points: seeds.map((x) => x.points),
    gold: seeds.map((x) => x.gold),
    spent: seeds.map((x) => x.spent),
    repaired: seeds.map((x) => x.repaired),
    drops: perH(drops),
    quests: quests / hours,
    rewards: perH(rewards),
    met,
    rareShare: rareFights / Math.max(1, fights),
    rareOther: rareOther / Math.max(1, fights),
  };
}
export type ZoneAtResult = ReturnType<typeof zoneAtAgg>;

/** The zones the per-zone table keeps (`--only`). */
export const tableZones = (c: Ctx): ZoneDef[] => c.content.zones.filter((z) => !c.only || c.only.includes(z.id));

/** The rare rule's effect on a 10-20 zone: the one with the most rares. */
export const lowRaresZone = (c: Ctx): ZoneDef | undefined => [...c.content.zones].filter((x) => x.minLevel >= 10 && x.maxLevel <= 20).sort((a, b) => zoneRares(b).length - zoneRares(a).length)[0];

/**
 * Minutes to climb each level from 1 to 60: XP points per minute measured in the zones (the zones measured at the
 * same level averaged), interpolated on level (the first and the last zone's rate beyond them), each level's XP over it.
 */
export function climbRates(zones: ZoneAtResult[]): { perLevel: number[]; minutes: number } {
  const byLevel = new Map<number, number[]>();
  for (const z of zones) byLevel.set(z.level, [...(byLevel.get(z.level) ?? []), avg(z.points)]);
  const k = [...byLevel].map(([l, pts]) => [l, avg(pts)] as [number, number]).sort((a, b) => a[0] - b[0]);
  const xpMin = (l: number) => {
    if (l <= k[0][0]) return k[0][1];
    for (let i = 1; i < k.length; i++) {
      if (l > k[i][0]) continue;
      const [l0, a] = k[i - 1];
      const [l1, b] = k[i];
      return a + ((b - a) * (l - l0)) / Math.max(1, l1 - l0);
    }
    return k[k.length - 1][1];
  };
  const perLevel: number[] = [];
  for (let l = 1; l < MAX; l++) perLevel[l] = xpToLevel(l) / Math.max(1, xpMin(l));
  return { perLevel, minutes: perLevel.reduce((s, v) => s + (v || 0), 0) };
}

/* ---------- the simulated climb ---------- */

/** One seed of the simulated climb. */
/** What walks add up to: how many, the yards of their paths (issue #286), the yards of the straight lines between their ends and the yards swum. */
export interface WalkSum {
  n: number;
  yd: number;
  straight: number;
  water: number;
  /** The quest trips' round-trip time (ms), summed; only the `trip` kind sets it. */
  ms?: number;
  /** The boats and zeppelins the trips rode (#306): how many, and their ms; only the `trip` kind sets them. */
  rides?: number;
  rideMs?: number;
  /** The ms waited at the docks for the transports (#307). */
  waitMs?: number;
}

export interface ClimbSeed {
  /** The minutes spent at each level it left, in order. */
  levelMin: Array<[level: number, minutes: number]>;
  reached: number;
  hours: number;
  /**
   * By bracket of ten levels (BRACKETS' rows): the gold earned (gross: the trainer's bill and the bags' price are added back), and what went on
   * supplies (the food, the drink and the potions: zone.spent), on repairs, at the class trainer and on bags (the night's automatic one included).
   */
  sinks: Array<{ earned: number; supplies: number; repairs: number; trainer: number; bags: number }>;
  /** The nights the Forge left a worn item unpaid (the town's `errands` event with `repairShort`): the broke hero, issue #66's softlock watched. */
  brokeNights: number;
  /** The money (gold, junk, less the Forge's bill) when each level came. */
  saved: Array<number | undefined>;
  /** The level the first mount was bought at (NaN: never). */
  bought: number;
  /** At the end: the members' levels (their own climb, guild.ts), when the pilot has any. */
  roster: number[];
  /** By bracket (BRACKETS' rows): what the road's enemy players cost and gave (CONFIG.pvp), and the minutes the hero spent in the bracket. */
  pvp: PvpBracket[];
  /** The hero's JcJ Maîtrise (CONFIG.mastery) at the end of the run. */
  pvpMastery: number;
  /** What the hero wore when each of DOLL_LEVELS came. */
  doll: Record<number, DollAt>;
  /** With professions: the skill of each when every tenth level came. */
  skills: Partial<Record<ProfessionId, Record<number, number>>>;
  /** By bracket (BRACKETS' rows): the nodes the hero gathered. */
  nodes: number[];
  /** The hero's side (the quests are a side's). */
  side: string;
  /** By bracket: the XP points that came from a quest's turn-in, from the zone's kills and other sources, and from a dungeon run. */
  xp: Array<{ quest: number; kill: number; dungeon: number }>;
  /** By bracket: quests completed, quests given up, the given-up ones by objective kind, the quests put off (no room in the bag, no gold for the cost, a skull), the hero's deaths (stat `deaths`, every fight) and retreats (stat `retreats`). */
  quests: Array<{ done: number; gaveUp: number; gaveUpBy: Record<string, number>; putOff: number; deaths: number; retreats: number; packFights: number; packDeaths: number; tripDeaths: number; tripGaveUp: number; trainTrips: number }>;
  /**
   * By bracket (the quest log, 2026-12-06): the seconds played in the zone, the sum of the log's size each of them (the average is sum / sec), its peak, the giver steps that did something, the quests handed in,
   * the kills that paid a quest and the kills that paid two or more.
   */
  log: Array<{ sec: number; sum: number; peak: number; hubs: number; handedIn: number; credited: number; shared: number }>;
  /** By bracket: the outings that ended (the way home began) and those of them that walked home, the Hearthstone being on its cooldown (v121). */
  homes: Array<{ outings: number; walks: number; hearths: number }>;
  /** By bracket, at the end of it: the zones of the bracket with a quest left that opened within it, and those quests. */
  left: Array<{ zones: number; quests: number } | undefined>;
  /** Dungeon runs finished, by bracket (the climb that queues). */
  runs: number[];
  /** By bracket: where the zone's time went (ms by use: `walk:<kind>`, `fight:quest`, `fight:grind`, `rest`, `event`, `cast`, `town`, `death`), the legs walked by kind (count, yards) and the trips home by reason (sim/zone/walk.ts WalkTally). */
  walks: Array<{ ms: Record<string, number>; legs: Record<string, WalkSum>; homes: Record<string, WalkSum>; zones: Record<string, { yd: number; water: number }>; ferry: { n: number; ms: number; waitMs: number }; travel: TravelTally }>;
  /** Stopped for want of a level in --stuckH hours (Ctx.stuckH), short of 60 and of the cap. */
  stuck: boolean;
  /** The total XP at the end (`totalXp`): what the seed earned, whatever stopped it. */
  xpEnd: number;
  /** The road moments (#482) raised over the climb, and the non-default picks played to the end of their node (the outings' `roads.n`). */
  roads: { raised: number; picked: number };
}

/** The levels the report looks at the hero's doll: the first dungeons, then along the climb. */
export const DOLL_LEVELS: readonly number[] = [10, 13, 16, 20, 30, 40, 50];

/** The doll at a level: the slots filled, the greens or better, the gear score against a full green doll's and the recommended. */
export interface DollAt {
  slots: number;
  greens: number;
  vsGreen: number;
  vsRec: number;
}

/** One bracket of a climb seed, for the pvp block: counts, and seconds of game time. */
export interface PvpBracket {
  min: number;
  fights: number;
  wins: number;
  deaths: number;
  hk: number;
  /** The honor those kills paid (the delta of `player.honor.points`; the climb sends no `week`, so it only grows). */
  honor: number;
  /** Seconds in a PvP fight (the walk to the step, the fight), and in the ghost run after a PvP death. */
  fightS: number;
  ghostS: number;
}

function dollAt(g: Game, level: number): DollAt {
  const worn = Object.values(g.player.equipment).filter((it) => !!it);
  const gs = g.gearScore();
  return {
    slots: worn.length,
    greens: worn.filter((it) => it!.quality === 'green' || it!.quality === 'blue' || it!.quality === 'purple').length,
    vsGreen: gs / fullGreenGs(level),
    vsRec: gs / recommendedGs(level),
  };
}

/** The hours of game time a climb may take before it is cut short (150 h before the quests played their objectives: the climb grows). */
export const CLIMB_CAP_H = 300;

/** The zones of the bracket that still have a quest the hero could have taken within it (questsLeft, opening at or below `to`). */
function questsLeftIn(g: Game, from: number, to: number): { zones: number; quests: number } {
  let zones = 0;
  let quests = 0;
  for (const z of g.content.zones) {
    if (z.maxLevel < from || z.minLevel > to) continue;
    const k = questsLeft(g, z).filter((q) => questOpensAt(q) <= to).length;
    if (k > 0) zones++;
    quests += k;
  }
  return { zones, quests };
}

/**
 * A new hero's whole climb, simulated: from level 1 in their race's start zone, solo, the « Voyager quand la zone
 * devient trop facile » option on, the bag's defaults, until 60 or `capH` hours of game time. Each seed takes the
 * next race (so every start zone and road is walked), with the base's default class when it can play it, else the
 * class every race plays. Minutes spent at each level. One seed. `opts.dungeons`: the climb that also queues for random dungeons.
 */
export function climbSeed(c: Ctx, s: number, capH = CLIMB_CAP_H, mounts = false, opts: { gather?: readonly ProfessionId[]; innShop?: boolean; dungeons?: boolean; moments?: 'well'; watch?: (g: Game) => void } = {}): ClimbSeed {
  const content = c.content;
  const gather = opts.gather ?? [];
  const skills: ClimbSeed['skills'] = Object.fromEntries(gather.map((p) => [p, {}]));
  const nodes = BRACKETS.map(() => 0);
  const sinks = BRACKETS.map(() => ({ earned: 0, supplies: 0, repairs: 0, trainer: 0, bags: 0 }));
  let brokeNights = 0;
  const pvp: PvpBracket[] = BRACKETS.map(() => ({ min: 0, fights: 0, wins: 0, deaths: 0, hk: 0, honor: 0, fightS: 0, ghostS: 0 }));
  const xp: ClimbSeed['xp'] = BRACKETS.map(() => ({ quest: 0, kill: 0, dungeon: 0 }));
  const quests: ClimbSeed['quests'] = BRACKETS.map(() => ({ done: 0, gaveUp: 0, gaveUpBy: {}, putOff: 0, deaths: 0, retreats: 0, packFights: 0, packDeaths: 0, tripDeaths: 0, tripGaveUp: 0, trainTrips: 0 }));
  const logs: ClimbSeed['log'] = BRACKETS.map(() => ({ sec: 0, sum: 0, peak: 0, hubs: 0, handedIn: 0, credited: 0, shared: 0 }));
  let tally = { hubs: 0, handedIn: 0, credited: 0, shared: 0 };
  const homes: ClimbSeed['homes'] = BRACKETS.map(() => ({ outings: 0, walks: 0, hearths: 0 }));
  const left: ClimbSeed['left'] = BRACKETS.map(() => undefined);
  const runs = BRACKETS.map(() => 0);
  const levelMin: ClimbSeed['levelMin'] = [];
  const doll: ClimbSeed['doll'] = {};
  // The pilot keeps back what the guild's first purchases want (the charter and the second place), as a hero would.
  // The climb that queues (`opts.dungeons`): the pilot's own finder rule, a queue for the hero's spec whenever they are idle in the zone and
  // none is open (headless.ts `queue`), from the level the first random dungeon unlocks (isLocked), with the « fair » jets of a player who
  // keeps what they can use. They go on questing while it forms, and take every invitation the finder makes.
  // They don't queue on end, though (issue #45, the owner: « usually people do at least a dungeon once they are at range of the dungeon's level or
  // if they fall behind on their equipment's iLvl », most players mixing both): a run is owed each time the hero reaches a dungeon's minimum
  // level (`owed`, paid by any run finished), and whenever their gear score is under what their level recommends (levels.ts underRecommended,
  // the character window's red); else they quest.
  let lastObj = 'unknown';
  const pilot: PilotOptions = { travel: true, ...(opts.dungeons ? { rolls: 'fair' as const } : {}), ...(mounts ? { mounts: { reserve: CONFIG.guild.charter.price + CONFIG.guild.places[0] } } : {}), ...(gather.length ? { professions: [...gather] } : {}), ...(opts.moments ? { moments: opts.moments } : {}) };
  const bracket = (l: number) => Math.max(0, BRACKETS.findIndex(([a, b]) => l >= a && l <= b));
  const goal = MAX;
  const race = content.races[(s - 1) % content.races.length].id;
  const cls = canPlay(content, race, content.hero.defaultClass) ? content.hero.defaultClass : c.everyRaceClass;
  const g = heroGame({ seed: 500 + s, content, save: { ...heroSave(c, cls, race), ...(gather.length ? { professions: Object.fromEntries(gather.map((p) => [p, { skill: 1, max: CONFIG.professions.ranks[0].max }])) } : {}) } });
  g.settings.invitePolicy = 'none';
  const queue = opts.dungeons ? { roles: [g.hero.role], random: true, dungeons: [] } : null;
  let owed = 0;
  let seenPack: unknown = null;
  const inRange = new Set<string>();
  // The profession trainer is at the Town: a gatherer's pilot needs the shop open to rank up.
  if (opts.innShop) g.settings.innShop = true;
  let since = 0;
  let level = g.player.level;
  // The money as it goes: what the gold, the junk and the Forge's bill to come, the supplies and the repairs paid were.
  const money0 = () => ({ w: wealth(g), spent: g.zone.spent, bags: g.zone.bagsSpent, rep: g.zone.repaired + repairBill(g) });
  let m = money0();
  // The class trainer's bill: the price of every rank the hero knows (read again only when the list grows; the start costs nothing).
  const rankPrice = new Map((content.classSpells[g.player.cls]?.lines ?? []).flatMap((l) => l.ranks.map((r) => [r.id, r.price] as const)));
  let known = -1;
  let taught = 0;
  const trained = () => {
    if (g.player.spells.length !== known) {
      known = g.player.spells.length;
      taught = g.player.spells.reduce((t, id) => t + (rankPrice.get(id) ?? 0), 0);
    }
    return taught;
  };
  let t0 = trained();
  const saved: number[] = [];
  let bought = NaN;
  // A seed that gains no level in --stuckH hours stops there, stuck (issue #170): the slowest seed sets a run's length.
  const stuckMs = c.stuckH > 0 ? c.stuckH * 60 * MIN : Infinity;
  let levelAt = g.time;
  let xpAt = g.time;
  const idleMs = BRACKETS.map(() => 0);
  let stuck = false;
  const roads = { raised: 0, picked: 0 };
  while (g.player.level < goal && g.time < capH * 60 * MIN) {
    if (g.time - levelAt >= stuckMs) {
      stuck = true;
      break;
    }
    const bi = bracket(g.player.level);
    const b = sinks[bi];
    const pv = pvp[bi];
    const [f0, w0, d0, k0] = [statOf(g, 'pvpFights'), statOf(g, 'pvpWins'), statOf(g, 'pvpDeaths'), statOf(g, 'honorKills')];
    const hp0 = g.player.honor.points;
    if (queue) {
      for (const d of content.dungeons) {
        if (g.player.level >= d.minLevel && !inRange.has(d.id)) {
          inRange.add(d.id);
          owed++;
        }
      }
      const due = owed > 0 || underRecommended(g.gearScore(), g.player.level);
      pilot.queue = due && content.dungeons.some((d) => !isLocked(g, d)) ? queue : null;
    }
    // One second at a time: the time in a PvP fight, and in the ghost run a PvP death caused, is read off the phase.
    for (let k = 0; k < 5; k++) {
      const [q0, u0, r0, x0, inRun0] = [statOf(g, 'questsDone'), statOf(g, 'questsGivenUp'), statOf(g, 'dungeonsDone'), totalXp(g.player.level, g.player.xp), g.mode !== 'zone'];
      const [po0, h0, wh0, de0, tt0] = [statOf(g, 'questsPutOff'), statOf(g, 'hearths'), statOf(g, 'walksHome'), statOf(g, 'deaths'), statOf(g, 'trainTrips')];
      const rt0 = statOf(g, 'retreats');
      const f0 = g.zone.fight;
      simulate(g, 1000, pilot);
      opts.watch?.(g);
      if (totalXp(g.player.level, g.player.xp) > x0) xpAt = g.time;
      else if (g.time - xpAt > 20 * MIN) idleMs[bi] += 1000;
      // The XP of the second goes to the quest turned in during it, else to a dungeon run, else to the zone's kills (a kill and a turn-in
      // in the same second count as the quest's: a second is short against a quest's reward).
      const dx = totalXp(g.player.level, g.player.xp) - x0;
      const dq = statOf(g, 'questsDone') - q0;
      xp[bi][dq > 0 ? 'quest' : inRun0 || g.mode !== 'zone' ? 'dungeon' : 'kill'] += dx;
      quests[bi].done += dq;
      runs[bi] += statOf(g, 'dungeonsDone') - r0;
      owed = Math.max(0, owed - (statOf(g, 'dungeonsDone') - r0));
      const gave = statOf(g, 'questsGivenUp') - u0;
      if (gave > 0) {
        quests[bi].gaveUp += gave;
        quests[bi].gaveUpBy[lastObj] = (quests[bi].gaveUpBy[lastObj] ?? 0) + gave;
      }
      quests[bi].putOff += statOf(g, 'questsPutOff') - po0;
      quests[bi].trainTrips += statOf(g, 'trainTrips') - tt0;
      quests[bi].deaths += statOf(g, 'deaths') - de0;
      quests[bi].retreats += statOf(g, 'retreats') - rt0;
      // The packs (#499): read off the fight on the zone at the second's two ends (a pack's fight is seen once, by its object). The step is one simulated second: a pack fight that starts and ends inside one step is never counted, so the count is a floor (a pack's fight lasts several seconds).
      const f1 = g.zone.fight;
      const packOf = (f: typeof f1): boolean => (f?.pack?.length ?? 0) >= 2;
      if (f1 && f1 !== f0 && packOf(f1)) { quests[bi].packFights++; seenPack = f1; }
      else if (f0 && f0 !== f1 && packOf(f0) && seenPack !== f0) quests[bi].packFights++;
      if (statOf(g, 'deaths') > de0 && (packOf(f0) || packOf(f1))) quests[bi].packDeaths += statOf(g, 'deaths') - de0;
      // The way home of an outing: the stone cast (stat `hearths`) or the walk, the stone being on its cooldown (stat `walksHome`).
      const walked = statOf(g, 'walksHome') - wh0;
      homes[bi].walks += walked;
      homes[bi].hearths += statOf(g, 'hearths') - h0;
      homes[bi].outings += walked + (statOf(g, 'hearths') - h0);
      // The quest in hand: its main line's kind, the first goal that isn't a `bring` given by its giver (a quest with no other line is a « deliver »: go and see the ender).
      const task = g.zone.task;
      if (task) lastObj = task.plan.goals.find((x) => !(x.kind === 'bring' && x.via === 'given'))?.kind ?? 'deliver';
      const z = g.zone;
      // The quest log: its size each second in the zone, and what its tally gained (the zone's state is new after a flight: a lower count starts again).
      const lg = logs[bi];
      if (g.mode === 'zone') {
        lg.sec++;
        lg.sum += z.log.length;
        lg.peak = Math.max(lg.peak, z.log.length);
      }
      for (const key of ['hubs', 'handedIn', 'credited', 'shared'] as const) lg[key] += z.tally[key] >= tally[key] ? z.tally[key] - tally[key] : z.tally[key];
      tally = { ...z.tally };
      if (z.fight?.pvp && (z.phase === 'come' || z.phase === 'fight' || z.phase === 'die')) pv.fightS++;
      if (z.phase === 'dead' && z.fight?.pvp) pv.ghostS++;
    }
    pv.min += 5 / 60;
    pv.fights += statOf(g, 'pvpFights') - f0;
    pv.wins += statOf(g, 'pvpWins') - w0;
    pv.deaths += statOf(g, 'pvpDeaths') - d0;
    pv.hk += statOf(g, 'honorKills') - k0;
    pv.honor += g.player.honor.points - hp0;
    if (Number.isNaN(bought) && g.player.mount > 0) bought = g.player.level;
    for (const e of g.takeEvents()) {
      if (e.type === 'gather' && e.who === 'me' && e.prof !== 'skinning') nodes[bi]++;
      // A night at the Town where the Forge left a worn item unpaid (the hero was broke).
      else if (e.type === 'errands' && e.repairShort) brokeNights++;
      // The deaths on a trip's walk and the trips given up at the death cap (the sim's `tripFight` events).
      else if (e.type === 'tripFight') {
        if (e.died) quests[bi].tripDeaths++;
        if (e.gaveUp) quests[bi].tripGaveUp++;
      } else if (e.type === 'roadMoment') roads.raised++;
      else if (e.type === 'outingEnd') roads.picked += e.roads.n;
    }
    g.takeChanges();
    const now = money0();
    const sup = now.spent - m.spent;
    const rep = now.rep - m.rep;
    const bag = now.bags - m.bags;
    b.supplies += sup;
    b.repairs += rep;
    b.bags += bag;
    const trn = trained() - t0;
    b.trainer += trn;
    b.earned += now.w - m.w + sup + rep + trn + bag;
    t0 += trn;
    m = now;
    // Two levels in one slice (a big quest): the time goes to the first.
    for (; level < g.player.level; level++) {
      // Leaving a bracket: the quests it left behind.
      if (bracket(level + 1) !== bracket(level)) left[bracket(level)] = questsLeftIn(g, BRACKETS[bracket(level)][0], BRACKETS[bracket(level)][1]);
      levelMin.push([level, (g.time - since) / MIN]);
      since = g.time;
      levelAt = g.time;
      saved[level + 1] = now.w;
      if (DOLL_LEVELS.includes(level + 1)) doll[level + 1] = dollAt(g, level + 1);
      if ((level + 1) % 10 === 0) for (const p of gather) skills[p]![level + 1] = g.player.professions[p]?.skill ?? 0;
    }
  }
  // The bracket the climb ended in (60 reached, or the cap): its quests left too.
  const last = bracket(g.player.level);
  if (!left[last]) left[last] = questsLeftIn(g, BRACKETS[last][0], BRACKETS[last][1]);
  const walks: ClimbSeed['walks'] = BRACKETS.map(() => ({ ms: {}, legs: {}, homes: {}, zones: {}, ferry: { n: 0, ms: 0, waitMs: 0 }, travel: noTravel() }));
  walks.forEach((w, i) => (w.travel.idleMs = idleMs[i]));
  for (const [lv, t] of walkTally(g)) {
    const w = walks[bracket(lv)];
    for (const [k, v] of Object.entries(t.ms)) w.ms[k] = (w.ms[k] ?? 0) + v;
    for (const [k, v] of Object.entries(t.legs)) {
      const e = (w.legs[k] ??= { n: 0, yd: 0, straight: 0, water: 0 });
      e.n += v.n;
      e.yd += v.yd;
      e.straight += v.straight;
      e.water += v.water;
      if (v.ms) e.ms = (e.ms ?? 0) + v.ms;
      if (v.rides) e.rides = (e.rides ?? 0) + v.rides;
      if (v.rideMs) e.rideMs = (e.rideMs ?? 0) + v.rideMs;
      if (v.waitMs) e.waitMs = (e.waitMs ?? 0) + v.waitMs;
    }
    w.ferry.n += t.ferry.n;
    w.ferry.ms += t.ferry.ms;
    w.ferry.waitMs += t.ferry.waitMs;
    for (const k of Object.keys(w.travel) as Array<keyof TravelTally>) w.travel[k] += t.travel[k];
    for (const [k, v] of Object.entries(t.zones)) {
      const e = (w.zones[k] ??= { yd: 0, water: 0 });
      e.yd += v.yd;
      e.water += v.water;
    }
    for (const [k, v] of Object.entries(t.homes)) {
      const e = (w.homes[k] ??= { n: 0, yd: 0, straight: 0, water: 0 });
      e.n += v.n;
      e.yd += v.yd;
      e.straight += v.straight;
      e.water += v.water;
    }
  }
  return { levelMin, reached: g.player.level, hours: g.time / 60 / MIN, sinks, saved: Array.from(saved), bought, roster: g.members.map((x) => x.level), pvp, pvpMastery: g.player.pvpMastery, doll, skills, nodes, side: g.hero.race.faction, xp, quests, log: logs, homes, left, runs, walks, stuck, brokeNights, xpEnd: totalXp(g.player.level, g.player.xp), roads };
}

/**
 * The level a climb has reached when half its hours have gone (a fraction: 43.5 is half way through level 43), from the
 * minutes spent at each level (index = level; missing levels count for nothing). NaN for an empty climb.
 */
export function halfwayLevel(perLevel: ReadonlyArray<number | undefined>): number {
  const total = perLevel.reduce<number>((t, v) => t + (v && Number.isFinite(v) ? v : 0), 0);
  if (total <= 0) return NaN;
  let cum = 0;
  for (let l = 1; l < perLevel.length; l++) {
    const t = perLevel[l] && Number.isFinite(perLevel[l]) ? perLevel[l]! : 0;
    if (t > 0 && cum + t >= total / 2) return l + (total / 2 - cum) / t;
    cum += t;
  }
  return perLevel.length;
}

/**
 * The road moments' active margin of one seed (#530): the XP an hour of the arm that answers well over the plain arm's, minus 1. An arm at 60 earned
 * its XP in its own hours; one stopped short of it (the cap, or stuck: it would have earned nothing more) in the cap's. So two arms at 60 compare
 * their hours, two stopped short their XP. NaN when the plain arm earned nothing.
 */
export function momentsMargin(plain: { hours: number; reached: number; xpEnd: number }, well: { hours: number; reached: number; xpEnd: number }): number {
  const rate = (a: typeof plain): number => a.xpEnd / Math.max(1e-9, a.reached >= MAX ? a.hours : CLIMB_CAP_H);
  return plain.xpEnd > 0 ? rate(well) / rate(plain) - 1 : NaN;
}

/** The professions of the climb's gathering arm (`climb:gather`, the block `professions`). */
export const GATHER_CLIMB: readonly ProfessionId[] = ['mining', 'herbalism'];

/** The seeds of a simulated climb together. */
export function climbAgg(seeds: ClimbSeed[]) {
  const perLevel: number[][] = Array.from({ length: MAX }, () => []);
  const sinks = BRACKETS.map(() => ({ earned: 0, supplies: 0, repairs: 0, trainer: 0, bags: 0 }));
  for (const x of seeds) {
    for (const [l, mins] of x.levelMin) perLevel[l].push(mins);
    x.sinks.forEach((b, i) => {
      sinks[i].earned += b.earned;
      sinks[i].supplies += b.supplies;
      sinks[i].repairs += b.repairs;
      sinks[i].trainer += b.trainer;
      sinks[i].bags += b.bags;
    });
  }
  return {
    perLevel,
    reached: seeds.map((x) => x.reached),
    hours: seeds.map((x) => x.hours),
    sinks,
    savings: seeds.map((x) => x.saved),
    mountAt: seeds.map((x) => x.bought),
    roster: seeds.map((x) => x.roster),
    pvp: seeds.map((x) => x.pvp),
    pvpMastery: seeds.map((x) => x.pvpMastery),
    earned: seeds.map((x) => x.sinks.map((b) => b.earned)),
    skills: seeds.map((x) => x.skills),
    nodes: seeds.map((x) => x.nodes),
    levelMin: seeds.map((x) => x.levelMin),
    side: seeds.map((x) => x.side),
    xp: seeds.map((x) => x.xp),
    quests: seeds.map((x) => x.quests),
    log: seeds.map((x) => x.log),
    homes: seeds.map((x) => x.homes),
    left: seeds.map((x) => x.left),
    runs: seeds.map((x) => x.runs),
    walks: seeds.map((x) => x.walks),
    stuck: seeds.map((x) => x.stuck),
    xpEnd: seeds.map((x) => x.xpEnd),
    roads: seeds.map((x) => x.roads),
    brokeNights: seeds.map((x) => x.brokeNights),
    doll: Object.fromEntries(DOLL_LEVELS.map((l) => [l, seeds.flatMap((x) => (x.doll[l] ? [x.doll[l]] : []))])) as Record<number, DollAt[]>,
  };
}
export type ClimbResult = ReturnType<typeof climbAgg>;

/** The guild's purchases, cheapest first: the price, the total so far, and the level the savings reach it (each seed that did; empty: never). */
export function guildPriceRows(savings: Array<Array<number | undefined>>): Array<{ id: string; name: string; price: number; total: number; at: number[] }> {
  const G = CONFIG.guild;
  const buys: Array<[string, number]> = [['charter', G.charter.price] as [string, number]]
    .concat(G.places.map((p, i): [string, number] => [`place ${i + 2}`, p]))
    .concat(G.tiers.slice(1).map((t): [string, number] => [`tier ${t.size}`, t.price]))
    .sort((a, b) => a[1] - b[1]);
  let total = 0;
  return buys.map(([name, price]) => {
    total += price;
    const at = savings.map((s) => s.findIndex((w) => w != null && w >= total)).filter((l) => l > 0);
    return { id: name.replace(' ', '-'), name, price, total, at };
  });
}

/**
 * The guild's prices in the order a hero would buy them (the charter and the places and tiers by price), as running
 * totals, against the simulated climb's savings (a solo hero who buys nothing else): the level at which the money
 * first covers each, on average over the seeds that got there.
 */
export function guildPrices(savings: Array<Array<number | undefined>>): string[] {
  return guildPriceRows(savings).map(({ name, price, total, at }) => {
    return `${name} (${money(price)}, ${money(total)} in all): ${at.length ? `level ${n(avg(at))} (${at.length}/${savings.length} seeds)` : 'never'}`;
  });
}

/* ---------- the Dungeon Set ---------- */

/** What a set run measures against: the hero, the set and the pieces that drop somewhere. */
function setUp(c: Ctx) {
  const save = veteranGreen(c, CONFIG.levels.max);
  const probe = heroGame({ seed: 0, content: c.content, save: save() });
  // The runs play DPS (dpsSpec), and the Dungeon Set is the spec's: the druid DPS's, not the healer's.
  dpsSpec(probe);
  const set = gameSet(probe);
  if (!set) return null;
  // The whole wishlist object: the kept pieces that drop somewhere and every complement.
  const w = gameWish(probe);
  const sourced = [...w.kept.filter((p) => p.from.length).map((p) => p.item), ...w.extras.map((x) => x.item)];
  return { save, probe, set, sourced, goal: sourced.length };
}

/** One seed of the Dungeon Set block. */
export interface SetSeed {
  /** The pieces owned after each of the first setHours hours (a seed whose set was whole before an hour mark counts as whole there). */
  at: number[];
  /** The hours to the whole set, NaN when it isn't within the cap; the estimate carries on its last pieces' pace. */
  full: number;
  estimate: number;
  blues: number;
  bluesAll: number;
  hoursAll: number;
  runs: number;
  runHours: number;
  hits: number;
  /** Each completed run, in order: its dungeon, wipes, minutes and the set's pieces it gave. */
  done: Array<{ id: string; wipes: number; minutes: number; won: number }>;
}

/**
 * The Dungeon Set at the level cap: the default hero at 60 in a full green doll, random dungeons as DPS with the fair
 * policy, the pilot recruiting and buying at the registrar as the other blocks do; `wish`, the missing pieces on the
 * wishlist and « Préférer ma liste de souhaits » on (autopilot's wishSet). The goal is the hero's whole wishlist object
 * (sets.ts heroWish: the kept set pieces that drop somewhere and every complement). Each seed runs until it is whole or
 * setCap hours: the items owned after each of the first setHours hours, the hours to the
 * full wishlist (a seed that doesn't get there within the cap: its last pieces' pace carries on for the rest), the blues
 * won an hour over the first setHours hours, the runs an hour, the share of runs in a dungeon that drops a wished (or,
 * without the wishlist, a missing) piece, and per dungeon of the random queue at 60 its runs, wipes and the set's
 * pieces it drops. One seed (null when the world has no set).
 */
export function setSeed(c: Ctx, wish: boolean, s: number): SetSeed | null {
  const up = memo(c, 'setUp', () => setUp(c));
  if (!up) return null;
  const { save, sourced, goal } = up;
  const SET_H = c.setHours;
  const SET_CAP = c.setCap;
  const at: Array<number | undefined> = Array.from({ length: SET_H }, () => undefined);
  let blues = 0;
  let bluesAll = 0;
  let runs = 0;
  let hits = 0;
  const done: SetSeed['done'] = [];
  const g = heroGame({ seed: 3000 + s, content: c.content, save: save() });
  if (c.rank > 0) wearRankGear(g, c.rank);
  g.settings.autoAccept = true;
  g.settings.invitePolicy = 'none';
  dpsSpec(g);
  const owned = () => {
    const have = ownedOf(g.player, sourced);
    return sourced.filter((id) => have.has(id)).length;
  };
  const when: number[] = [];
  let wasRun: typeof g.run = null;
  let t = 0;
  for (; t < SET_CAP * 60 * MIN && owned() < goal; t += 1000) {
    simulate(g, 1000, { queue: { roles: ['dps'], random: true, dungeons: [] }, rolls: 'fair', recruit: true, guild: true, wishSet: wish });
    g.takeEvents();
    g.takeChanges();
    const h = (t + 1000) / 60 / MIN;
    for (let k = when.length; k < owned(); k++) when.push(h);
    if (g.run && g.run !== wasRun) {
      wasRun = g.run;
      // A dungeon that drops what the hero is after: a wished piece, or without the wishlist a missing one.
      const have = ownedOf(g.player, sourced);
      const after = wish ? wishedIn(g, g.run.dungeon).length > 0 : sourced.some((id) => !have.has(id) && runChance(c.content, g.run!.dungeon, id) > 0);
      if (h <= SET_H) {
        runs++;
        if (after) hits++;
      }
    }
    if (wasRun && (wasRun.summary || !g.run)) {
      if (wasRun.summary === 'done') {
        done.push({ id: wasRun.dungeon.id, wipes: wasRun.wipes, minutes: wasRun.el / MIN, won: wasRun.won.filter((it) => !!it.id && sourced.includes(it.id)).length });
      }
      const b = wasRun.won.filter((it) => it.quality === 'blue').length;
      if (h <= SET_H) blues += b;
      bluesAll += b;
      wasRun = g.run;
    }
    if (Number.isInteger(h) && h <= SET_H) at[h - 1] = owned();
  }
  const hours = t / 60 / MIN;
  let full = NaN;
  let estimate: number;
  if (owned() >= goal) {
    full = hours;
    estimate = hours;
  } else {
    // The pace of its last pieces (the last three at most), carried on over what is missing.
    const k = when.length;
    const span = Math.min(3, k);
    const pace = span >= 2 ? (when[k - 1] - when[k - span]) / (span - 1) : hours / Math.max(1, k);
    estimate = hours + (goal - k) * Math.max(pace, hours / Math.max(1, k));
  }
  // A seed whose set was whole before an hour mark counts as whole there.
  const end = owned();
  return { at: at.map((x) => x ?? end), full, estimate, blues, bluesAll, hoursAll: hours, runs, runHours: Math.min(SET_H, hours), hits, done };
}

/** The seeds of the Dungeon Set block together (null when the world has no set). */
export function setAgg(c: Ctx, seeds: Array<SetSeed | null>) {
  const up = memo(c, 'setUp', () => setUp(c));
  if (!up || seeds.some((x) => !x)) return null;
  const xs = seeds as SetSeed[];
  const { probe, set, goal } = up;
  let blues = 0;
  let bluesAll = 0;
  let hoursAll = 0;
  let runs = 0;
  let runHours = 0;
  let hits = 0;
  const byDungeon = new Map<string, { runs: number; wipes: number; minutes: number; won: number }>();
  for (const x of xs) {
    runHours += x.runHours;
    hoursAll += x.hoursAll;
    blues += x.blues;
    bluesAll += x.bluesAll;
    runs += x.runs;
    hits += x.hits;
    for (const d of x.done) {
      const line = byDungeon.get(d.id) ?? { runs: 0, wipes: 0, minutes: 0, won: 0 };
      line.runs++;
      line.wipes += d.wipes;
      line.minutes += d.minutes;
      line.won += d.won;
      byDungeon.set(d.id, line);
    }
  }
  const open = c.content.dungeons.filter((d) => !isLocked(probe, d) && CONFIG.levels.max <= d.maxLevel + CONFIG.queue.randomMaxMargin);
  const rows: Array<{ id: string; runs: number; wipes: number; minutes: number; won: number; pieces: number; perRun: number }> = [];
  const lines = open.map((d) => {
    const l = byDungeon.get(d.id) ?? { runs: 0, wipes: 0, minutes: 0, won: 0 };
    const own = set.pieces.filter((p) => runChance(c.content, d, p.item) > 0);
    const perRun = own.reduce((a, p) => a + runChance(c.content, d, p.item), 0);
    rows.push({ id: d.id, ...l, pieces: own.length, perRun });
    const each = l.runs ? `${(l.wipes / l.runs).toFixed(2)} wipes/run, ${(l.minutes / l.runs).toFixed(1)} min/run` : '—';
    return `    ${d.name.padEnd(36).slice(0, 36)} ${`${d.minLevel}-${d.maxLevel}`.padEnd(6)} ${String(l.runs).padStart(5)} runs   ${each.padEnd(32)} ${own.length} pieces (${perRun.toFixed(2)} a run) · ${l.won} won`;
  });
  return {
    set,
    goal,
    at: Array.from({ length: c.setHours }, (_, h) => xs.map((x) => x.at[h])),
    full: xs.map((x) => x.full),
    estimates: xs.map((x) => x.estimate),
    estimate: avg(xs.map((x) => x.estimate)),
    blues: blues / Math.max(1e-9, runHours),
    bluesAll: bluesAll / Math.max(1e-9, hoursAll),
    runsH: runs / Math.max(1e-9, runHours),
    hitShare: hits / Math.max(1, runs),
    lines,
    /** The same per dungeon, as numbers (the text lines are made from them). */
    rows,
  };
}
export type SetResult = NonNullable<ReturnType<typeof setAgg>>;

/* ---------- the level-60 plateau ---------- */

/** One seed of the plateau block. */
export interface PlateauSeed {
  gs0: number;
  gs10: number;
  gsEnd: number;
  hours: number;
  blues: number;
  purples: number;
  runs: number;
  wipes: number;
}

/**
 * The level-60 plateau: the default hero at 60 in a full green doll with 150 g, random dungeons as their own spec, the
 * weekly raid and the attunements, for plateauHours of game time. The hero goes back to Town (the hearthstone) after
 * every third finished run. The gear score at 0 h, 10 h and the end, the blues won, the purples the hero won (a dungeon's
 * loot, a raid's epics), the runs and their wipes.
 */
export function plateauSeed(c: Ctx, s: number): PlateauSeed {
  const doll = makeDoll(c, c.content.hero.defaultClass, CONFIG.levels.max, 'green', 7, 'dps');
  const save = { ...veteranSave(c, CONFIG.levels.max), equipment: JSON.parse(JSON.stringify(doll)) as Player['equipment'], gold: 15_000 };
  const g = heroGame({ seed: 4000 + s, content: c.content, save });
  g.settings.autoAccept = true;
  g.settings.invitePolicy = 'none';
  dpsSpec(g);
  const gs0 = g.gearScore();
  let gs10 = gs0;
  let blues = 0;
  let purples = 0;
  let runs = 0;
  let wipes = 0;
  let wasRun: typeof g.run = null;
  const counted = new WeakSet<object>(); // a run whose summary stays on the game over two checks is counted once
  const end = c.plateauHours * 60 * MIN;
  let t = 0;
  for (; t < end; t += 1000) {
    simulate(g, 1000, { queue: { roles: [g.hero.role], random: true, dungeons: [] }, rolls: 'fair', recruit: true, guild: true, raid: {}, attune: true });
    g.takeEvents();
    g.takeChanges();
    if (g.run && g.run !== wasRun) wasRun = g.run;
    if (wasRun && (wasRun.summary || !g.run) && !counted.has(wasRun)) {
      counted.add(wasRun);
      if (wasRun.summary === 'done' || wasRun.summary === 'gaveUp') {
        runs++;
        wipes += wasRun.wipes;
        if (runs % 3 === 0) g.dispatch({ type: 'hearth' });
      }
      blues += wasRun.won.filter((it) => it.quality === 'blue').length;
      purples += wasRun.raid ? wasRun.raid.epics.filter((e) => e.who === ME).length : wasRun.won.filter((it) => it.quality === 'purple').length;
    }
    if (wasRun && (wasRun.summary || !g.run)) wasRun = g.run;
    if (t + 1000 === 10 * 60 * MIN) gs10 = g.gearScore();
  }
  return { gs0, gs10, gsEnd: g.gearScore(), hours: t / 60 / MIN, blues, purples, runs, wipes };
}

/** The seeds of the plateau block together. */
export function plateauAgg(seeds: PlateauSeed[]) {
  const per = (f: (x: PlateauSeed) => number) => seeds.map(f);
  return {
    gs0: per((x) => x.gs0),
    gs10: per((x) => x.gs10),
    gsEnd: per((x) => x.gsEnd),
    bluesH: per((x) => x.blues / Math.max(1e-9, x.hours)),
    purplesWeek: per((x) => x.purples / Math.max(1e-9, x.hours * 60 * MIN / CONFIG.raid.weekMs)),
    runsH: per((x) => x.runs / Math.max(1e-9, x.hours)),
    wipesRun: per((x) => x.wipes / Math.max(1, x.runs)),
  };
}
export type PlateauResult = ReturnType<typeof plateauAgg>;

/* ---------- the zone reputation ---------- */

/** The reputation block's hero and zone: the one that suits them when it has a faction (else the highest one with a faction that holds 60). */
function repUp(c: Ctx) {
  const top = CONFIG.levels.max;
  const base = veteranGreen(c, top)();
  const probe = heroGame({ seed: 0, content: c.content, save: base });
  const holding = c.content.zones.filter((z) => factionOfZone(probe, z) && z.minLevel <= top && top <= z.maxLevel);
  const z = factionOfZone(probe) ? probe.zoneDef() : [...holding].sort((a, b) => b.quests.length - a.quests.length)[0];
  if (!z) return null;
  const f = factionOfZone(probe, z)!;
  return { z, f, save: { ...base, zone: z.id, questsDone: questsDone(z, top) } };
}

/** One seed of the reputation block. The faction's points each second are kept (the zero ones left out) so the aggregation adds them in order. */
export interface RepSeed {
  pts: number;
  gold: number;
  gross: number;
  quests: number;
  questGains: number[];
  killGains: number[];
}

/**
 * The zone reputation at the level cap: the default hero at 60 in a full doll of greens, solo, in the zone that suits them
 * when it has a faction (else the highest one with a faction that holds 60), repHours a seed: the faction's points an
 * hour (quests and kills), hence the hours to each rank, and the gold earned an hour (supplies and repairs counted as
 * spent) against the emissary's goods and the mounts. One seed (null when no zone has a faction).
 */
export function repSeed(c: Ctx, s: number): RepSeed | null {
  const up = memo(c, 'repUp', () => repUp(c));
  if (!up) return null;
  const { f, save } = up;
  const REP_H = c.repHours;
  const questGains: number[] = [];
  const killGains: number[] = [];
  const g = heroGame({ seed: 4000 + s, content: c.content, save: { ...save } });
  g.settings.invitePolicy = 'none';
  const w0 = wealth(g);
  const bill0 = repairBill(g);
  let lastQuests = 0;
  for (let t = 0; t < REP_H * 60 * MIN; t += 1000) {
    const before = g.player.reputations[f.id] ?? 0;
    const q0 = g.zone.quests;
    simulate(g, 1000, {});
    g.takeEvents();
    g.takeChanges();
    const gained = (g.player.reputations[f.id] ?? 0) - before;
    if (gained !== 0) (g.zone.quests > q0 ? questGains : killGains).push(gained);
    lastQuests = g.zone.quests;
  }
  return {
    pts: (g.player.reputations[f.id] ?? 0) / REP_H,
    // What was earned, net of the supplies and the repairs (wealth counts the Forge's bill still due as spent).
    gold: (wealth(g) - w0) / REP_H,
    gross: (wealth(g) - w0 + g.zone.spent + g.zone.bagsSpent + g.zone.repaired + repairBill(g) - bill0) / REP_H,
    quests: lastQuests / REP_H,
    questGains,
    killGains,
  };
}

/** The seeds of the reputation block together (null when no zone has a faction). */
export function repAgg(c: Ctx, seeds: Array<RepSeed | null>) {
  const up = memo(c, 'repUp', () => repUp(c));
  if (!up || seeds.some((x) => !x)) return null;
  const xs = seeds as RepSeed[];
  let questPts = 0;
  let killPts = 0;
  for (const x of xs) {
    for (const v of x.questGains) questPts += v;
    for (const v of x.killGains) killPts += v;
  }
  return { z: up.z, f: up.f, pts: xs.map((x) => x.pts), gold: xs.map((x) => x.gold), gross: xs.map((x) => x.gross), quests: xs.map((x) => x.quests), questShare: questPts / Math.max(1, questPts + killPts) };
}
export type RepResult = NonNullable<ReturnType<typeof repAgg>>;

/* ---------- the rares ---------- */

/** The rares block's zone: the one the reputation block uses (else the zone holding 60 with the most rares). */
function raresUp(c: Ctx) {
  const top = CONFIG.levels.max;
  const base = veteranGreen(c, top)();
  const probe = heroGame({ seed: 0, content: c.content, save: base });
  const holding = c.content.zones.filter((z) => z.minLevel <= top && top <= z.maxLevel);
  const repZone = factionOfZone(probe) ? probe.zoneDef() : [...holding.filter((z) => factionOfZone(probe, z))].sort((a, b) => b.quests.length - a.quests.length)[0];
  const z = repZone && zoneRares(repZone).length ? repZone : [...holding].sort((a, b) => zoneRares(b).length - zoneRares(a).length)[0];
  if (!z || !zoneRares(z).length) return null;
  const f = factionOfZone(probe, z);
  const steps = 30;
  const food = Math.ceil(steps / 2);
  const save = { ...base, zone: z.id, questsDone: questsDone(z, top), supplies: { ...base.supplies, food, drink: food }, restock: { ...base.restock, food, drink: food } };
  return { z, f, total: zoneRares(z).length, save, top };
}

/** One seed of the rares block. */
export interface RaresSeed {
  kills: { step: number; ordinary: number; quest: number };
  blues: number;
  outings: number;
  noneUp: number;
  rareNodes: number;
  fell: number;
  /** The rares found, the hours to the whole collection (NaN: not within the hours) and the estimate carried on at the last finds' pace. */
  got: number;
  full: number;
  estimate: number;
  gold: number;
  pts: number;
}

/**
 * The rares at the level cap (sim/rares.ts): the default hero at 60 in a full green doll, solo, 30-step outings (supplies
 * for them), in the zone the reputation block uses (else the zone holding 60 with the most rares), raresHours a seed:
 * the rares killed an hour on rare steps, in ordinary fights and on quests; the blues the hero got from them; the outings
 * that set off with no rare up (their far steps stay ordinary fights) and the rare steps whose rare fell before their
 * turn; the zone's collection and the hours to complete it (a seed that doesn't, extrapolated at the pace of its last
 * finds); the gold kept and the faction's points an hour. One seed (null when no zone has rares).
 */
export function raresSeed(c: Ctx, s: number): RaresSeed | null {
  const up = memo(c, 'raresUp', () => raresUp(c));
  if (!up) return null;
  const { z, f, total, save, top } = up;
  const RARES_H = c.raresHours;
  const kills = { step: 0, ordinary: 0, quest: 0 };
  let blues = 0;
  let outings = 0;
  let noneUp = 0;
  let rareNodes = 0;
  let fell = 0;
  const ticks = Math.round((RARES_H * 60 * MIN) / CONFIG.tickMs);
  const g = heroGame({ seed: 5000 + s, content: c.content, save: { ...save } });
  g.settings.invitePolicy = 'none';
  const w0 = wealth(g);
  const when: number[] = [];
  let fight = g.zone.fight;
  let cat: keyof typeof kills = 'ordinary';
  let track = g.zone.track;
  const seen = new Set<object>();
  const count = () => Object.values(g.player.rares).reduce((a, k) => a + k, 0);
  let last = count();
  let rarePile: number | null = null;
  for (let i = 0; i < ticks; i++) {
    autopilot(g, {});
    g.step();
    if (g.zone.track !== track) {
      track = g.zone.track;
      outings++;
      if (!rareMobs(z, top, g.player).length) noneUp++;
    }
    const zf = g.zone.fight;
    if (zf && zf !== fight) {
      fight = zf;
      const node = g.zone.track[g.zone.outing];
      if (node?.kind === 'rare' && !seen.has(node)) {
        seen.add(node);
        rareNodes++;
        if (!zf.rareNode) fell++;
      }
      if (isRareRank(zf.rank)) cat = zf.rareNode ? 'step' : zf.obj ? 'quest' : 'ordinary';
    }
    // A rare's drop waits in its loot window (sim/loot-window.ts): counted when the window closes (its rule takes it).
    if (rarePile !== null && g.loot?.id !== rarePile) {
      blues += g.lootLog.filter((e) => e.time === g.time && e.who === ME && e.item.quality === 'blue').length;
      rarePile = null;
    }
    const cnt = count();
    if (cnt > last) {
      kills[cat] += cnt - last;
      last = cnt;
      if (g.loot) rarePile = g.loot.id;
      else blues += g.lootLog.filter((e) => e.time === g.time && e.who === ME && e.item.quality === 'blue').length;
      const h = g.time / 60 / MIN;
      for (let k = when.length; k < collectionOf(g, z).got; k++) when.push(h);
    }
  }
  g.takeEvents();
  g.takeChanges();
  const k = when.length;
  let full = NaN;
  let estimate: number;
  if (k >= total) {
    full = when[total - 1];
    estimate = when[total - 1];
  } else {
    // The pace of its last finds (the last three at most), carried on over what is missing.
    const span = Math.min(3, k);
    const pace = span >= 2 ? (when[k - 1] - when[k - span]) / (span - 1) : RARES_H / Math.max(1, k);
    estimate = RARES_H + (total - k) * Math.max(pace, RARES_H / Math.max(1, k));
  }
  return { kills, blues, outings, noneUp, rareNodes, fell, got: k, full, estimate, gold: (wealth(g) - w0) / RARES_H, pts: f ? (g.player.reputations[f.id] ?? 0) / RARES_H : 0 };
}

/** The seeds of the rares block together (null when no zone has rares). */
export function raresAgg(c: Ctx, seeds: Array<RaresSeed | null>) {
  const up = memo(c, 'raresUp', () => raresUp(c));
  if (!up || seeds.some((x) => !x)) return null;
  const xs = seeds as RaresSeed[];
  const { z, f, total } = up;
  const kills = { step: 0, ordinary: 0, quest: 0 };
  let blues = 0;
  let outings = 0;
  let noneUp = 0;
  let rareNodes = 0;
  let fell = 0;
  for (const x of xs) {
    kills.step += x.kills.step;
    kills.ordinary += x.kills.ordinary;
    kills.quest += x.kills.quest;
    blues += x.blues;
    outings += x.outings;
    noneUp += x.noneUp;
    rareNodes += x.rareNodes;
    fell += x.fell;
  }
  const hours = xs.length * c.raresHours;
  // Rare steps an outing that set off with a rare up; those lost: every outing with none up, and the rares fallen before their turn.
  const each = rareNodes / Math.max(1, outings - noneUp);
  const lost = outings > noneUp ? (noneUp * each + fell) / Math.max(1e-9, outings * each) : 1;
  const timers = zoneRares(z).map(respawnMs).sort((a, b) => a - b);
  return {
    z,
    f,
    total,
    timers,
    kills: { step: kills.step / hours, ordinary: kills.ordinary / hours, quest: kills.quest / hours },
    blues: blues / hours,
    outings: outings / hours,
    noneUp: noneUp / Math.max(1, outings),
    each,
    fell: fell / Math.max(1, rareNodes),
    lost,
    got: xs.map((x) => x.got),
    full: xs.map((x) => x.full),
    estimates: xs.map((x) => x.estimate),
    gold: xs.map((x) => x.gold),
    pts: xs.map((x) => x.pts),
  };
}
export type RaresResult = NonNullable<ReturnType<typeof raresAgg>>;

/* ---------- the weekly raid ---------- */

/** One week of the raid block: what the attempt gave, and the roster as it opened. */
export interface RaidWeek {
  down: number;
  killed: number;
  wipes: number;
  rezzes: number;
  packWipes: number;
  epics: number;
  mine: number;
  dkp: number;
  minutes: number;
  score: number;
  strangers: number;
  cleared: boolean;
  /** The roster's average gear score as the week's raid opened. */
  gs: number;
  /** The bosses down (their indices in the raid), in the order they fell. */
  downIds: number[];
  /** The wipes on each boss of the week (its index in the raid → wipes), and the week's wipes within FEAR_MS of a fear landing on the raid. */
  bossWipes: Record<number, number>;
  nearFear: number;
}

/**
 * The raid block's game before the raid starts: the default hero at 60 in a full blue doll, a founded guild of 40 members (or half of it,
 * the other seats strangers) at the raid's recommended gear score x 0.9 ... 1.1, each at `mastery` when given (else their own, from the
 * name), always online. One seed. The guild is the game's balanced roster (issue #21, CONFIG.raid.comp): each role's classes come from
 * `strangerClasses` on an empty roster (the hero's class counted in their role), so a half guild's first half is what the game composes and its strangers complete it.
 */
export function raidGame(c: Ctx, half: boolean, rule: 'dkp' | 'master', s: number, mastery?: number, opts: RaidOpts = {}): Game {
  const top = CONFIG.levels.max;
  const save = memo(c, 'raidSave', () => veteranDoll(c, top, 'blue'));
  const need = raidSeats(40);
  const roles = (['tank', 'heal', 'dps'] as const).flatMap((r) => Array.from({ length: half ? Math.floor(need[r] / 2) : need[r] }, () => r));
  const g = heroGame({ seed: 6000 + s, content: c.raidGear === 'tier' ? enchantedContent(c.content) : c.content, save: save(), combatLog: true });
  const p = g.player;
  Object.assign(p.guild, { founded: true, tier: CONFIG.guild.tiers.length - 1, lootRule: rule });
  const rng = new Rng(600 + s);
  const taken = new Set<string>();
  const classes: Record<string, ClassId[] | null> = {};
  // (A 20-player raid's guild of 40 takes the 20's template: the roster of the raid it is measured on, not the 40's, whose classes the 20's seats would cut.)
  const comp = c.content.raids.find((r) => r.id === opts.raidId)?.size === 20 ? 20 : 40;
  for (const role of ['tank', 'heal', 'dps'] as const) {
    const seen = new Map<ClassId, number>(g.hero.role === role ? [[p.cls, 1]] : []);
    classes[role] = strangerClasses(c.content, p.race, comp, role, seen, roles.filter((r) => r === role).length);
  }
  // `roles` is already the half list and `strangerClasses` is prefix-stable, so the nth member of a role takes the nth class.
  const nth: Record<string, number> = {};
  for (const role of roles) {
    const m = newMember(g, rng, role, !opts.natural, false, taken, false, ((cls) => (cls ? { cls } : undefined))(classes[role]?.[nth[role] = (nth[role] ?? -1) + 1]));
    taken.add(m.name);
    // (`mastery` set: every member of the guild plays at that skill, the hero's own staying where it is; absent: each member's own, from the name.)
    const member = guildMemberScoring(g.content, { name: m.name, cls: m.cls, race: m.race, gender: m.gender, role, level: top, loyalty: 60, xp: 0, traits: opts.natural ? m.traits.filter((t) => KEPT_TRAITS.includes(t)) : [], dkp: 0, pace: opts.natural ? Math.round(rng.range(CONFIG.guild.pace.min, CONFIG.guild.pace.max) * 100) / 100 : 1, online: true, nextToggle: 1e12, ...(mastery !== undefined ? { mastery } : {}) }, raidRec() * (0.9 + 0.2 * rng.next()));
    // (A guild that progressed through the raids wears their loot: tools/balance/tier-gear.ts. Molten Core and the first tier: the blues as built.)
    p.guild.members.push(dressForRaid(g.content, member, c.raidGear === 'blues' ? undefined : opts.raidId, { bossId: opts.bossId, mode: c.raidGear === 'flat' ? 'flat' : 'tier' }));
  }
  g.settings.invitePolicy = 'none';
  // The raids' doors (Naxxramas: Honored with the Argent Dawn and the attunement bought) are open: the block measures the raids, not the hero's reputation.
  for (const [raidId, door] of Object.entries(CONFIG.reputation.attune)) {
    p.reputations[door.faction] = Math.max(p.reputations[door.faction] ?? 0, CONFIG.reputation.ranks.find((x) => x.id === door.rank)!.min);
    if (!p.attuned.includes(raidId)) p.attuned.push(raidId);
  }
  // The quest doors (Molten Core, Blackwing Lair, Onyxia: CONFIG.reputation.questDoors) are open too: the kills they ask are set.
  for (const door of Object.values(CONFIG.reputation.questDoors)) {
    for (const st of door[g.hero.race.faction].steps) {
      const at = g.content.dungeons.find((d) => d.id === st.inst)!.bosses.findIndex((b) => b.id === st.boss);
      const list = (p.bossKills[st.inst] ??= []);
      while (list.length <= at) list.push(0);
      list[at] = Math.max(1, list[at]);
    }
  }
  // (The reputation block's what-ifs: a test-only override of who wears what and carries what, applied once the guild stands. Absent: nothing moves.)
  opts.setup?.(g);
  if (opts.rank) wearRankGear(g, opts.rank);
  return g;
}

/** The raid block's test-only overrides (the reputation block): a few weeks instead of c.raidWeeks, the hero's pilot buffs, and a set-up that dresses or stocks the game. */
export interface RaidOpts {
  /** The PvP rank the hero is dressed at (the raid block's `--rank`; tools/balance/rank-gear.ts); absent or 0: nothing is called. */
  rank?: number;
  /** The raid the guild is dressed for (tier-gear.ts TIER_LOOT); absent: dungeon blues. */
  raidId?: string;
  /** A boss of that raid whose stage the guild wears (tier-gear.ts NAXX_WINGS: the bosses before it in its wing and the wings cleared before); absent: the raid's tier alone. */
  bossId?: string;
  /** The members keep the traits and the pace `newMember` drew (the calendar block: their budgets and presence are their own). */
  natural?: boolean;
  weeks?: number;
  buffs?: boolean;
  setup?: (g: Game) => void;
}

/**
 * The weekly raid at the cap: the default hero at 60 in a full blue doll (in the zone that suits them between the raid
 * nights), a founded guild of 40 members (4 tanks, 10 healers, 26 DPS, built as the finder's strangers, without traits,
 * at the raid's recommended gear score × 0.9 … 1.1, always online for the raid night) or half of it (`half`: 2, 5 and
 * 13, strangers in the other seats), raidWeeks weeks of raidWeekMs game time, the pilot starting the raid as soon as
 * it is unlocked (one attempt a week), fair calls, the guild's rule `rule`, every member at `mastery` when given (the skilled guild). Per week: the bosses down, the wipes (and on
 * packs), the epics given out (and the hero's), the DKP earned, the night's length, the readiness, whether it was cleared.
 * One seed.
 */
export function raidSeed(c: Ctx, raid: RaidDef, half: boolean, rule: 'dkp' | 'master', s: number, mastery?: number, opts: RaidOpts = {}): RaidWeek[] {
  const g = raidGame(c, half, rule, s, mastery, { ...opts, raidId: raid.id });
  // (A raid behind a door would be skipped by the pilot without a word: raidGame opens them, and this says so if one stays shut.)
  const door = doorBlock(g, raid.id);
  if (door) throw new Error(`the raid ${raid.id} stays shut for the raid block: ${door}`);
  const watch = new FightWatch(c);
  let fear0 = 0;
  const weeks: RaidWeek[] = [];
  let run: typeof g.run = null;
  let gs = 0;
  let packWipes = 0;
  const pilot: PilotOptions = { raid: { id: raid.id, weekMs: c.raidWeekMs }, rolls: 'fair', ...(opts.buffs ? { buffs: true } : {}) };
  for (let t = 0; t < (opts.weeks ?? c.raidWeeks) * c.raidWeekMs; t += 1000) {
    for (let k = 0; k < 1000 / CONFIG.tickMs; k++) {
      simulate(g, CONFIG.tickMs, pilot);
      watch.drain(g);
    }
    keepOnline(g);
    for (const e of g.takeEvents()) if (e.type === 'chat' && typeof e.segs[0] === 'string' && /^Le raid a été anéanti\.$/.test(e.segs[0])) packWipes++;
    g.takeChanges();
    if (g.run?.raid && g.run !== run) {
      run = g.run;
      gs = g.members.reduce((a, m) => a + m.gs, 0) / Math.max(1, g.members.length);
    }
    if (run && (run.summary || !g.run)) {
      const rr = run.raid!;
      weeks.push({
        down: rr.down.length, killed: rr.killed.length, wipes: run.wipes, rezzes: run.rezzes, packWipes, epics: rr.epics.length, mine: rr.epics.filter((e) => e.who === ME).length,
        dkp: rr.dkp, minutes: run.el / MIN, score: rr.readiness.score, strangers: rr.strangers, cleared: rr.ended === 'clear', gs, downIds: rr.down.slice(),
        bossWipes: { ...watch.tally.bossWipes }, nearFear: watch.tally.nearFear - fear0,
      });
      fear0 = watch.tally.nearFear;
      for (const k of Object.keys(watch.tally.bossWipes)) delete watch.tally.bossWipes[Number(k)];
      run = null;
      packWipes = 0;
    }
  }
  return weeks;
}

/* ---------- the bosses ---------- */

/** One fight of one boss in the bosses block: the outcome, the fight's length, what the boss cast and what its area spells reached. */
export interface BossFight {
  /** The boss's creature (`npc:<entry>`). */
  id: string;
  won: boolean;
  /** The fight's length in game seconds (to the win, the wipe or the cut-off). */
  s: number;
  /** The boss's casts (spell records of its own, auto-attacks apart), and those of its area spells. */
  casts: number;
  areaCasts: number;
  /** The people its area spells reached who could move out, and those who did (FightTally). */
  eligible: number;
  avoided: number;
  deaths: number;
}

/** A boss fight lasts at most this long (game minutes) before it counts as lost. */
const BOSS_CUTOFF_MIN = 12;

/**
 * The bosses of a dungeon or a raid, each fought once by a full group at the recommended gear and average skill (mastery 50): a dungeon's by
 * the default hero at the dungeon's top level in a full green doll of it (a DPS) with a tank, a healer and two DPS strangers at that level
 * (the dungeon blocks' group), a raid's by the raid block's full guild (40 members at 0.9 ... 1.1 x the recommended gear). The boss is pulled
 * where the route has it (startFight), no incident planned; its casts are read from the fight's records. One seed: every boss in turn.
 */
/**
 * A dungeon's group as the finder fills it, by hand: the hero (a damage dealer), a tank, a healer and two more strangers of the level
 * (mastery 50, no traits), and, for a dungeon made for more than five (Upper Blackrock Spire's ten), the other seats beside them. The run's `mates`
 * and `others`, ready for `createRun(g, d, seed, mates, false, null, others)`.
 */
export function dungeonGroup(g: Game, d: DungeonDef, level: number): { mates: Mate[]; others: Mate[] } {
  const strangers = (roles: readonly Role[]): Mate[] =>
    roles.map((role) => {
      const m = newMember(g, g.rng.queue, role, true);
      m.traits = [];
      m.level = level;
      m.mastery = 50;
      return m;
    });
  return { mates: [meMate(g, 'dps'), ...strangers(['tank', 'heal', 'dps', 'dps'])], others: strangers(extraSeats(d)) };
}

export function bossSeed(c: Ctx, inst: DungeonDef | RaidDef, raid: boolean, s: number, mastery = 50): BossFight[] {
  const content = c.content;
  const area = areaSpells(c);
  const out: BossFight[] = [];
  inst.bosses.forEach((boss, k) => {
    let g: Game;
    if (raid) {
      g = raidGame(c, false, 'dkp', 100 * s + k, mastery, { raidId: inst.id, bossId: boss.id });
      g.dispatch({ type: 'startRaid', raidId: inst.id, weekId: gameWeek(g.time, c.raidWeekMs) });
      if (!g.run) throw new Error(`the raid ${inst.id} did not start for the bosses block`);
    } else {
      const level = Math.min(CONFIG.levels.max, (inst as DungeonDef).maxLevel);
      const save = memo(c, `bossHero:${level}`, () => veteranDoll(c, level, 'green'));
      g = heroGame({ seed: 9000 + 100 * s + k, content, save: save(), combatLog: true });
      dpsSpec(g);
      const { mates, others } = dungeonGroup(g, inst as DungeonDef, level);
      g.run = createRun(g, inst as DungeonDef, 777 + s, mates, false, null, others);
      g.mode = 'dungeon';
    }
    const r = g.run!;
    r.incidents = [];
    let node = r.map.route.find((n) => n.t === 'boss' && n.ref === k);
    // A drawn boss not drawn this time (issue #233): its group's drawn one stands at the group's place; the block fights each of them there.
    const group = inst.draws?.find((gr) => gr.includes(k));
    if (!node && group) {
      node = r.map.route.find((n) => n.t === 'boss' && group.includes(n.ref as number));
      if (node) Object.assign(node, { ref: k, def: boss });
    }
    if (!node) throw new Error(`${inst.id} has no route node for its boss ${k}`);
    let casts = 0;
    let areaCasts = 0;
    const watch = new FightWatch(c, (_f, rec, caster) => {
      if (rec.kind !== 'cast' || rec.spell <= 0 || caster?.kind !== 'mob' || caster.creature?.id !== boss.id) return;
      casts++;
      if (area.has(rec.spell)) areaCasts++;
    });
    // (The group has walked to the boss: every member has arrived and taken their posture (a warrior's stance, a druid's bear form). Pulled at
    // once, the strangers would still be « unposed » (Game.unposed): a stranger tank fought with no stance, threat x1, until 2026-11-24.)
    g.unposed.clear();
    startFight(g, node);
    let ms = 0;
    // (Until the fight is over, or the run leaves it: it gives up on a fight at CONFIG.dungeon.maxFightMs (a raid's, CONFIG.raid.maxFightMs), a wipe with no `over`.)
    for (; ms < BOSS_CUTOFF_MIN * MIN && !r.fight?.combat.over && r.mode === 'fight'; ms += CONFIG.tickMs) {
      g.step();
      watch.drain(g);
      if (ms % 1000 === 0) {
        g.takeEvents();
        g.takeChanges();
      }
    }
    out.push({
      id: boss.id, won: r.fight?.combat.over === 'win', s: (r.fight?.combat.now ?? ms) / 1000, casts, areaCasts,
      eligible: watch.tally.eligible, avoided: watch.tally.avoided, deaths: watch.tally.deaths,
    });
  });
  return out;
}

/** The bosses block's seeds together: per instance, per boss, its fights (one per seed), in the world's order. */
export function bossAgg(c: Ctx, seeds: BossFight[][], keys: ReadonlyArray<{ inst: string; seed: number; skilled?: boolean }>) {
  const by = new Map<string, BossFight[][]>();
  const skilledBy = new Map<string, BossFight[][]>();
  seeds.forEach((fights, i) => {
    const map = keys[i].skilled ? skilledBy : by;
    const rows = map.get(keys[i].inst) ?? [];
    fights.forEach((f, k) => (rows[k] ??= []).push(f));
    map.set(keys[i].inst, rows);
  });
  return [...by.entries()].map(([inst, bosses]) => {
    const def = c.content.dungeons.find((d) => d.id === inst) ?? c.content.raids.find((r) => r.id === inst)!;
    // (`skilled`: a raid's boss fought by the skilled guild (SKILLED_GUILD), in the same gear; empty for a dungeon's.)
    return { inst: def, raid: c.content.raids.includes(def as RaidDef), bosses: def.bosses.map((b, k) => ({ boss: b, fights: bosses[k] ?? [], skilled: skilledBy.get(inst)?.[k] ?? [] })) };
  });
}
export type BossesResult = ReturnType<typeof bossAgg>;

/* ---------- off-spec ---------- */

/** The off-spec block's hero: a Priest at the dungeon level. */
export const OFFSPEC_CLASS: ClassId = 'Prêtre';

/** The off-spec block's three arms: the spec the hero plays and the seat they queue in. */
export const OFFSPEC_ARMS: ReadonlyArray<{ id: string; name: string; spec: Role; seat: Role }> = [
  { id: 'heal-heal', name: 'Sacré as healer (his spec)', spec: 'heal', seat: 'heal' },
  { id: 'dps-heal', name: 'Ombre as healer (off-spec)', spec: 'dps', seat: 'heal' },
  { id: 'dps-dps', name: 'Ombre as DPS (his spec)', spec: 'dps', seat: 'dps' },
];

/** One seed of an off-spec arm: per run that ended, wipes, kicks, inspections, and the runs an hour. */
export interface OffSpecSeed {
  wipes: number;
  kicks: number;
  inspected: number;
  per: number;
  gs: number;
}

/**
 * The off-spec block (sim/run.ts offSpec): a Priest at DJ_LEVEL in a full doll of greens for his spec, random dungeons for
 * DJ_MIN minutes over the seeds, queued as a healer in Sacré (on-spec), as a healer in Ombre (off-spec: the seat's score
 * x offSpec.gearK, no role bonus, offSpec.wipe, the inspection and the blame) and as DPS in Ombre (his own spec, for
 * reference). Per run that ended: wipes, kicks, and the inspections. One seed of an arm.
 */
export function offSpecSeed(c: Ctx, spec: Role, seat: Role, s: number): OffSpecSeed {
  const cls = OFFSPEC_CLASS;
  const race = raceFor(c, cls);
  const base = { ...heroSave(c, cls, race), level: DJ_LEVEL, role: spec, equipment: makeDoll(c, cls, DJ_LEVEL, 'green', 7, spec) };
  const z = suggestZone(heroGame({ seed: 0, content: c.content, save: base }));
  const g = heroGame({ seed: 3000 + s, content: c.content, save: { ...base, zone: z.id, questsDone: questsDone(z, DJ_LEVEL) } });
  g.settings.autoAccept = true;
  g.settings.invitePolicy = 'none';
  const gs = g.seatGearScore(seat);
  let ended = 0;
  let w = 0;
  let k = 0;
  let i = 0;
  let was: typeof g.run = null;
  for (let t = 0; t < c.djMin * MIN; t += 1000) {
    simulate(g, 1000, { queue: { roles: [seat], random: true, dungeons: [] }, recruit: false, guild: false, rolls: 'fair' });
    g.takeEvents();
    if (g.run && g.run !== was) was = g.run;
    if (was && (was.summary || !g.run)) {
      ended++;
      w += was.wipes;
      if (was.summary === 'kick') k++;
      if (was.inspected) i++;
      was = g.run;
    }
  }
  return { wipes: w / Math.max(1, ended), kicks: k / Math.max(1, ended), inspected: i / Math.max(1, ended), per: ended / (c.djMin / 60), gs };
}

/** The seeds of an off-spec arm together. */
export const offSpecAgg = (seeds: OffSpecSeed[]) => ({
  wipes: avg(seeds.map((x) => x.wipes)),
  kicks: avg(seeds.map((x) => x.kicks)),
  inspected: avg(seeds.map((x) => x.inspected)),
  runsH: avg(seeds.map((x) => x.per)),
  gs: seeds.length ? seeds[seeds.length - 1].gs : 0,
  wipesBy: seeds.map((x) => x.wipes),
  kicksBy: seeds.map((x) => x.kicks),
  inspectedBy: seeds.map((x) => x.inspected),
  runsHBy: seeds.map((x) => x.per),
});
export type OffSpecResult = ReturnType<typeof offSpecAgg>;

/* ---------- the offline catch-up ---------- */

export const OFFLINE_LEVEL = 29;
export type OfflineSide = { levels: number; xp: number; earned: number; supplies: number; repairs: number; deaths: number; quests: number; items: Record<Quality, number> };

/** The offline block's hero, zone and save. */
function offlineUp(c: Ctx) {
  const cls = c.content.hero.defaultClass;
  const base = { ...heroSave(c, cls, raceFor(c, cls)), level: OFFLINE_LEVEL, xp: 0, equipment: makeDoll(c, cls, OFFLINE_LEVEL, 'green') };
  const z = suggestZone(heroGame({ seed: 0, content: c.content, save: base }));
  const json = JSON.stringify({ ...base, zone: z.id, questsDone: questsDone(z, OFFLINE_LEVEL) });
  return { cls, z, fresh: () => JSON.parse(json) as ReturnType<typeof defaultSave> };
}

/** One seed of the offline block: the catch-up against the same seed played live. `ms` is the catch-up's own time. */
export interface OfflineSeed {
  away: OfflineSide;
  live: OfflineSide;
  same: boolean;
  ms: number;
}

/**
 * The offline catch-up (sim/offline.ts): the default hero at OFFLINE_LEVEL (29) in a full doll of greens, in the zone such a
 * hero is sent to (its quests under that level done), caught up for CONFIG.offline.capMs (8 h) on each seed, against the
 * same save and seed played live for as long with the zone's pilot: the same sim, so the same numbers (the report's,
 * from its before/after and its events, against the balance script's own count). One seed.
 */
export function offlineSeed(c: Ctx, s: number): OfflineSeed {
  const up = memo(c, 'offlineUp', () => offlineUp(c));
  const a = heroGame({ seed: s, content: c.content, save: up.fresh() });
  const t = performance.now();
  const r = catchUp(a, CONFIG.offline.capMs, { dungeonShare: 0 })!;
  const ms = performance.now() - t;
  const away: OfflineSide = { levels: levels(a, OFFLINE_LEVEL, 0), xp: r.xp, earned: r.gold.earned, supplies: r.gold.supplies, repairs: r.gold.repairs, deaths: r.deaths, quests: r.quests, items: r.items };
  // Live: the zone's pilot, a minute at a time, counted the balance script's way (deaths from the chat).
  const l = heroGame({ seed: s, content: c.content, save: up.fresh() });
  const g0 = l.player.gold;
  const t2: Tally = { deaths: 0, retreats: 0, failed: 0, out: 0, left: 0, full: 0 };
  const got: Record<Quality, number> = { gray: 0, white: 0, green: 0, blue: 0, purple: 0 };
  for (let m = 0; m < CONFIG.offline.capMs; m += MIN) {
    simulate(l, MIN, { acceptInvites: false });
    for (const e of l.takeEvents()) {
      if (e.type === 'item') got[e.item.quality]++;
      if (e.type !== 'chat' || typeof e.segs[0] !== 'string') continue;
      for (const [k, re] of TALLY) if (re.test(e.segs[0])) t2[k]++;
    }
  }
  const live: OfflineSide = { levels: levels(l, OFFLINE_LEVEL, 0), xp: Math.round(totalXp(l.player.level, l.player.xp) - totalXp(OFFLINE_LEVEL, 0)), earned: l.player.gold - g0 + l.zone.spent + l.zone.repaired, supplies: l.zone.spent, repairs: l.zone.repaired, deaths: t2.deaths, quests: l.zone.quests, items: got };
  return { away, live, same: fingerprint(a) === fingerprint(l), ms };
}

/** A new hero's 8 h: the throughput where the climb starts. Its ms. */
export function offlineFresh(c: Ctx, s: number): number {
  const g = heroGame({ seed: s, content: c.content, save: defaultSave(c.content) });
  const t1 = performance.now();
  catchUp(g, CONFIG.offline.capMs);
  return performance.now() - t1;
}

/** The guild meanwhile: members of 20 to the hero's level on the curve, the cap's hours. */
export function offlineGuild(c: Ctx) {
  const up = memo(c, 'offlineUp', () => offlineUp(c));
  const capH = CONFIG.offline.capMs / 3_600_000;
  const at = [OFFLINE_LEVEL - 9, OFFLINE_LEVEL - 4, OFFLINE_LEVEL - 1, OFFLINE_LEVEL].filter((l) => l >= 1);
  const members: GuildMember[] = at.map((level, i) => guildMemberAt(c.content, { name: `Membre${i + 1}`, cls: up.cls, race: c.content.hero.defaultRace, gender: 'm', role: 'dps', level, loyalty: 60, xp: 0, traits: [], online: true, nextToggle: 1e12, dkp: 0, pace: 1 }));
  const gg = heroGame({ seed: 1, content: c.content, save: { ...up.fresh(), companion: null, guild: { ...defaultSave(c.content).guild, founded: true, members } } });
  const was = gg.members.map((m) => ({ level: m.level, gs: m.gs / fullGreenGs(m.level) }));
  const gained = offlineMembers(gg, capH);
  const rows = gg.members.map((m, i) => `${was[i].level} → ${m.level} (gear ${was[i].gs.toFixed(2)} → ${(m.gs / fullGreenGs(m.level)).toFixed(2)})`);
  return { rows, gained, lowest: at[0] };
}

/** The offline block together: the seeds, the fresh hero's catch-ups' times and the guild. */
export function offlineAgg(c: Ctx, seeds: OfflineSeed[], fresh: number[], guild: ReturnType<typeof offlineGuild>) {
  const up = memo(c, 'offlineUp', () => offlineUp(c));
  const capH = CONFIG.offline.capMs / 3_600_000;
  const ms = seeds.reduce((a, x) => a + x.ms, 0);
  const t8 = fresh.reduce((a, x) => a + x, 0);
  return {
    z: up.z,
    away: seeds.map((x) => x.away),
    live: seeds.map((x) => x.live),
    same: seeds.filter((x) => x.same).length,
    rate: (seeds.length * capH) / (ms / 1000),
    fresh8h: (fresh.length * capH) / (t8 / 1000),
    rows: guild.rows,
    gained: guild.gained,
    capH,
    lowest: guild.lowest,
  };
}
export type OfflineResult = ReturnType<typeof offlineAgg>;

/* ---------- the offline catch-up's random dungeons (R4) ---------- */

/** The offline dungeons' cells: the levels of one absence, and the series' start. */
export const OFFRUN_LEVELS = [29, 45, 58] as const;
export const OFFSERIES_LEVEL = 41;
export const OFFSERIES_ABSENCES = 6;

/** One absence of a hero in greens: what it gave, with the share of dungeons and the roll policy. */
export interface OfflineRunSeed { levels: number; xp: number; net: number; gs0: number; gs1: number; runs: number; gaveUp: number; kicked: number; wipes: number; lapsed: number; deaths: number; ms: number }

/** One seed of an absence of CONFIG.offline.capMs at `level`, in greens, with the dungeon share `share` and the roll policy `rolls`. */
export function offlineRunSeed(c: Ctx, level: number, share: number, rolls: RollPolicy, s: number): OfflineRunSeed {
  const save = memo(c, `offrun:${level}`, () => JSON.stringify(veteranGreen(c, level)()));
  const g = heroGame({ seed: 900 + s, content: c.content, save: JSON.parse(save) });
  g.settings.rollPolicy = rolls;
  const gs0 = g.gearScore();
  const t = performance.now();
  const r = catchUp(g, CONFIG.offline.capMs, { dungeonShare: share })!;
  const ms = performance.now() - t;
  return { levels: levels(g, level, 0), xp: r.xp, net: r.gold.net, gs0, gs1: g.gearScore(), runs: r.dungeons.runs, gaveUp: r.dungeons.gaveUp, kicked: r.dungeons.kicked, wipes: r.dungeons.wipes, lapsed: r.dungeons.rollsLapsed, deaths: r.deaths, ms };
}

/** The "real rewards" of the audit's G2: a level, a gain of at least 0.5 % of the gear score, a mount. */
const REWARD_GS = 0.005;

/** Several absences one after the other: where the hero stands, the lowest net gold of an absence, the gaps between real rewards. */
export interface OfflineSeriesSeed { level: number; gs: number; lowestNet: number; nets: number[]; gaps: number[]; toCapH: number; runs: number; gaveUp: number; lapsed: number; ms: number }

/**
 * OFFSERIES_ABSENCES absences of 8 h from OFFSERIES_LEVEL in greens (travelling on by themselves, as the game's option does), one
 * after the other on the same game. The real rewards are read every game minute (a level, a gear score gain of REWARD_GS
 * over the last reward's, a mount), on the time axis of the absences put end to end, up to the level cap: the audit's G2 is the
 * climb's stretch, and what comes after the cap is the plateau. The gaps are between two of them, the first from the start and
 * the last up to the cap (or the end of the series when it isn't reached); `toCapH` is the hours of absence to the cap.
 */
export function offlineSeriesSeed(c: Ctx, share: number, rolls: RollPolicy, s: number): OfflineSeriesSeed {
  const save = memo(c, 'offseries', () => JSON.stringify(veteranGreen(c, OFFSERIES_LEVEL)()));
  const g = heroGame({ seed: 950 + s, content: c.content, save: JSON.parse(save) });
  g.settings.rollPolicy = rolls;
  g.settings.autoTravel = true;
  const at: number[] = [];
  let level = g.player.level;
  let gs = g.gearScore();
  let mount = g.player.mount;
  let offset = 0;
  let ms = 0;
  const nets: number[] = [];
  let runs = 0;
  let gaveUp = 0;
  let lapsed = 0;
  let capAt: number | null = null;
  for (let i = 0; i < OFFSERIES_ABSENCES; i++) {
    const t = performance.now();
    const run = beginCatchUp(g, CONFIG.offline.capMs, { dungeonShare: share });
    if (!run) break;
    while (!playCatchUp(run, MIN)) {
      if (capAt !== null) continue;
      const now = g.gearScore();
      if (g.player.level > level || now >= gs * (1 + REWARD_GS) || g.player.mount > mount) at.push(offset + run.played);
      if (g.player.level >= CONFIG.levels.max) capAt = offset + run.played;
      level = g.player.level;
      mount = g.player.mount;
      if (now >= gs * (1 + REWARD_GS)) gs = now;
    }
    const r = endCatchUp(run);
    ms += performance.now() - t;
    offset += run.total;
    nets.push(r.gold.net);
    runs += r.dungeons.runs;
    gaveUp += r.dungeons.gaveUp;
    lapsed += r.dungeons.rollsLapsed;
  }
  const edges = [0, ...at, capAt ?? offset];
  const gaps = edges.slice(1).map((x, i) => (x - edges[i]) / MIN).filter((x) => x > 0);
  return { level: g.player.level, gs: g.gearScore(), lowestNet: Math.min(...nets), nets, gaps, toCapH: (capAt ?? offset) / (60 * MIN), runs, gaveUp, lapsed, ms };
}

/* ---------- the by-gear heroes ---------- */

/** The classes the « by gear » block plays: the default hero (a damage dealer, its default spec) and the Mage (the most fragile). */
export const gearClasses = (c: Ctx): ClassId[] => [c.content.hero.defaultClass, ...(playableClasses(c.content).includes('Mage') && c.content.hero.defaultClass !== 'Mage' ? ['Mage'] : [])];
export const DOLLS: Array<GearQuality | 'empty'> = ['empty', 'white', 'green', 'blue', 'purple'];
export const GEAR_LENGTHS = [10, 20, 30];
export const CLASS_LENGTHS = [10, 30];
/** Outing lengths, each with supplies for it (half a food per step). */
export const LENGTHS = [5, 10, 15, 20, 30];
/** The restock of an outing of `steps`: half a food per step. */
export const restockFor = (steps: number) => Math.max(3, Math.ceil(steps / 2));

/**
 * By gear: the default hero and the Mage at each --gear level, in the zone a green-geared hero of that level is sent to
 * (suggestZone), its quests under that level done, wearing nothing, a full doll of whites, greens, blues or purples of
 * their level (auto-equip off): the hero's save, and the zone.
 */
export function gearHero(c: Ctx, level: number, cls: ClassId) {
  return memo(c, `gearHero:${level}:${cls}`, () => {
    const base = { ...heroSave(c, cls, raceFor(c, cls)), level, xp: 0 };
    const greens = makeDoll(c, cls, level, 'green');
    const z = suggestZone(heroGame({ seed: 0, content: c.content, save: { ...base, equipment: greens } }));
    return { z, save: { ...base, zone: z.id, questsDone: questsDone(z, level) } };
  });
}

/** What a doll of quality `q` gives the hero: gear score, gearK, and what a death costs at the Forge. */
export function gearProbe(c: Ctx, level: number, cls: ClassId, q: GearQuality | 'empty') {
  const { save } = gearHero(c, level, cls);
  const doll = q === 'empty' ? {} : makeDoll(c, cls, level, q);
  const probe = heroGame({ seed: 0, content: c.content, save });
  probe.player.equipment = { ...doll };
  return { gs: probe.gearScore(), k: probe.gearK(), death: deathPrice(probe) };
}

/**
 * The classes at --classLevel (29) in a full doll of greens of their level, all in the zone a green-geared default hero
 * of that level is sent to (its quests under that level done), so only the class differs.
 */
export function classGearZone(c: Ctx): ZoneDef | null {
  return memo(c, 'classGearZone', () =>
    c.classLevel > 0 ? suggestZone(heroGame({ seed: 0, content: c.content, save: { ...heroSave(c, c.content.hero.defaultClass, c.content.hero.defaultRace), level: c.classLevel, equipment: makeDoll(c, c.content.hero.defaultClass, c.classLevel, 'green') } })) : null,
  );
}
export function classGearHero(c: Ctx, cls: ClassId) {
  const z = classGearZone(c)!;
  return { z, save: { ...heroSave(c, cls, raceFor(c, cls)), level: c.classLevel, xp: 0, zone: z.id, questsDone: questsDone(z, c.classLevel) } };
}

/** The meals block's hero at a level: a full doll of greens of it, in the zone such a hero is sent to, the food tiers the level allows. */
export function mealHero(c: Ctx, level: number) {
  return memo(c, `mealHero:${level}`, () => {
    const cls = c.content.hero.defaultClass;
    const base = { ...heroSave(c, cls, raceFor(c, cls)), level, xp: 0 };
    const doll = makeDoll(c, cls, level, 'green');
    const z = suggestZone(heroGame({ seed: 0, content: c.content, save: { ...base, equipment: doll } }));
    const save = { ...base, zone: z.id, questsDone: questsDone(z, level) };
    const drinkAt = (lv: number) => (c.content.supplies.drink.filter((t) => t.level <= lv).sort((a, b) => b.level - a.level)[0] ?? c.content.supplies.drink[0]).level;
    const tiers = c.content.supplies.food.filter((t) => t.level <= level).sort((a, b) => a.level - b.level);
    return { z, save, doll, tiers, drinkAt };
  });
}

/* ---------- the combat block ---------- */

/** What one class at one level did in the engine against the zone's typical foe, over the seeds. */
export interface CombatCell {
  foe: string;
  foeLevel: number;
  pull: number;
  foeHp: number;
  heroHp: number;
  /** Per fight: seconds to kill (a lost fight counts the time it lasted), the life lost (share of the pool), the mana spent (share), the hero's damage per second. */
  ttk: number[];
  life: number[];
  mana: number[];
  dps: number[];
  wins: number;
  fights: number;
  /** The estimate's time to kill (s) and cost (share of life) for the same fight. */
  estTtk: number;
  estCost: number;
  /** Deaths per 10 minutes of zone play over the seeds, in the same doll. */
  deaths10: number[];
}

/**
 * A class at a level in a full doll of greens, in the zone a green-geared hero of that level is sent to, against that zone's
 * typical foe (zone.ts typicalFoe) at the pull its style makes (road.ts soloPull): `combatSeeds` fights on the engine, and a few
 * zone runs for the deaths an hour. One unit of the combat block.
 */
export function combatCell(c: Ctx, cls: ClassId, level: number, dollOverride?: Player['equipment'], as?: { role: Role; variant: number | null }): CombatCell {
  const { save } = gearHero(c, level, cls);
  const doll = dollOverride ?? makeDoll(c, cls, level, 'green', 7, as?.role);
  // (A cell of the builds block: the hero in that role, on that variant of its builds, or with no talent at all.)
  const g = as ? new Game({ seed: 1, content: c.content, save: { ...save, role: as.role, equipment: doll } }) : heroGame({ seed: 1, content: c.content, save: { ...save, equipment: doll } });
  if (as && as.variant !== null) spendBuild(g, as.variant);
  g.player.autoEquip = false;
  const { mob, level: foeLevel } = typicalFoe(g);
  const pull = soloPull(g);
  const cell: CombatCell = { foe: mob.name, foeLevel, pull, foeHp: 0, heroHp: 0, ttk: [], life: [], mana: [], dps: [], wins: 0, fights: c.combatSeeds, estTtk: 0, estCost: 0, deaths10: [] };
  const foesOf = () => Array.from({ length: pull }, (_, i) => creatureUnitOf(c.content, mob.id, foeLevel, { id: foeId(i), name: mob.name }));
  // The hero as the zone's fight has them (zone.ts: buildParty): with their talents, and their beast or their demon beside them.
  const partyOf = () => buildParty(g, null).party;
  for (let s = 1; s <= c.combatSeeds; s++) {
    const party = partyOf();
    const hero = party[0];
    const foes = foesOf();
    cell.heroHp = hero.stats.hpMax;
    cell.foeHp = foes[0].stats.hpMax;
    const f = newFight({ content: c.content, rng: new Rng(s), party, foes, log: false });
    const r = f.run(CONFIG.combat.maxMs);
    const secs = f.now / 1000;
    if (r === 'win') cell.wins++;
    cell.ttk.push(secs);
    cell.life.push(r === 'win' ? 1 - hero.hp / hero.stats.hpMax : 1);
    cell.mana.push(hero.manaMax > 0 ? 1 - hero.mana / hero.manaMax : 0);
    // (The side's damage: the hero's and their pet's.)
    cell.dps.push(party.reduce((n, u) => n + u.meter.dealt, 0) / Math.max(1, secs));
  }
  const p0 = partyOf();
  const foes0 = foesOf();
  cell.estTtk = estimateTtk(p0, foes0);
  cell.estCost = fightCost(p0, foes0, p0[0].id);
  // (The zone runs for the deaths an hour are the combat block's: a builds cell is its fights alone.)
  const runs = as ? 0 : Math.min(3, c.seeds);
  for (let s = 1; s <= runs; s++) cell.deaths10.push(zoneSeed(c, 'none', { save, doll }, s).tally.deaths * 10 / c.zoneMin);
  return cell;
}

/* ---------- the sandbox ---------- */

/** The sandbox's hero (tools/balance/sandbox.ts: the `sb.*` args): class, race, level, role, gear and the zone (`auto`: the one that suits them). */
export function sandboxHero(c: Ctx) {
  return memo(c, 'sandboxHero', () => {
    const A = c.args;
    const content = c.content;
    const cls = A['sb.cls'] || content.hero.defaultClass;
    const race = A['sb.race'] || content.hero.defaultRace;
    const level = Number(A['sb.level'] || 20);
    const role = (A['sb.role'] || undefined) as Role | undefined;
    const gear = (A['sb.gear'] || 'green') as GearQuality | 'none';
    const base = { ...heroSave(c, cls, race), level, xp: 0, ...(role ? { role } : {}) };
    const doll = gear === 'none' ? null : makeDoll(c, cls, level, gear, 7, role ?? soloStyle(classRoles(content, cls)));
    const z = A['sb.zone'] && A['sb.zone'] !== 'auto' ? content.zones.find((x) => x.id === A['sb.zone']) : suggestZone(heroGame({ seed: 0, content, save: doll ? { ...base, equipment: doll } : base }));
    if (!z) throw new Error(`unknown zone ${A['sb.zone']}`);
    return { cls, race, level, role, gear, doll, z, save: { ...base, zone: z.id, questsDone: questsDone(z, level) } };
  });
}

/** One seed of the sandbox: a zone run or a dungeon run of that hero. */
export function sandboxSeed(c: Ctx, s: number): { zone?: ZoneSeed; dj?: DungeonSeed } {
  const A = c.args;
  const h = sandboxHero(c);
  const minutes = Number(A['sb.minutes'] || 10);
  if (A['sb.mode'] === 'dungeon') {
    const make = () => ({ ...h.save, ...(h.doll ? { equipment: JSON.parse(JSON.stringify(h.doll)) as Player['equipment'] } : {}) });
    const seat = (h.role ?? 'dps') as Role;
    return { dj: dungeonSeed(c, { level: h.level, make }, (A['sb.rolls'] || 'fair') as RollPolicy, { minutes, seat }, s) };
  }
  const steps = A['sb.steps'] ? Number(A['sb.steps']) : undefined;
  const restock = A['sb.restock'] ? Number(A['sb.restock']) : undefined;
  const run: ZoneRun = { save: h.save, steps, restock, minutes, ...(h.doll ? { doll: JSON.parse(JSON.stringify(h.doll)) as Player['equipment'] } : {}) };
  return { zone: zoneSeed(c, (A['sb.invites'] || 'none') as InvitePolicy, run, s) };
}

/** The sandbox's seeds together. */
export function sandboxAgg(c: Ctx, raws: unknown[]) {
  const A = c.args;
  const minutes = Number(A['sb.minutes'] || 10);
  const xs = raws as Array<{ zone?: ZoneSeed; dj?: DungeonSeed }>;
  const h = sandboxHero(c);
  if (A['sb.mode'] === 'dungeon') return { hero: h, zone: null, dj: dungeonAgg(xs.map((x) => x.dj!), (A['sb.rolls'] || 'fair') as RollPolicy, minutes) };
  return { hero: h, zone: zoneAgg(xs.map((x) => x.zone!), minutes), dj: null };
}
export type SandboxResult = ReturnType<typeof sandboxAgg>;

/* ---------- the gathering professions ---------- */

/** The rows of the professions block: a hero with none, with mining + herbalism, with skinning + mining (two at most). */
export const PROF_ROWS: ReadonlyArray<{ id: string; name: string; profs: ProfessionId[] }> = [
  { id: 'none', name: 'none', profs: [] },
  { id: 'gather', name: 'mining + herbalism', profs: ['mining', 'herbalism'] },
  { id: 'skin', name: 'skinning + mining', profs: ['skinning', 'mining'] },
];

/** The professions block's hero: a human at Elwynn Forest (a Guerrier when the human can play it, else the default class). */
export function profHero(c: Ctx): { cls: ClassId; race: string; zone: ZoneDef } {
  const zone = c.content.zones.find((z) => z.name === 'Elwynn Forest') ?? c.content.zones.find((z) => z.id === c.homeZone)!;
  const race = c.content.races.some((r) => r.id === 'humain') ? 'humain' : c.content.hero.defaultRace;
  const cls: ClassId = canPlay(c.content, race, 'Guerrier') ? 'Guerrier' : c.content.hero.defaultClass;
  return { cls, race, zone };
}

/** One seed of a professions row: a new hero in the home zone, the row's professions known at skill 1 (rank 75). */
export interface ProfSeed {
  points: number;
  /** Gathers by who and by what (`node`: a vein or a plant, `skin`: a corpse). */
  hero: { node: number; skin: number };
  mate: { node: number; skin: number };
  /** The vendor value of the materials the piles held, in copper. */
  value: number;
  skill: Partial<Record<ProfessionId, number>>;
  /** The node steps of the tracks rolled, and the tracks. */
  nodeSteps: number;
  tracks: number;
  outings: number;
}

export function profSeed(c: Ctx, row: (typeof PROF_ROWS)[number], s: number): ProfSeed {
  const mins = c.profMin;
  const h = profHero(c);
  const save = { ...heroSave(c, h.cls, h.race, h.zone.id) };
  save.professions = Object.fromEntries(row.profs.map((p) => [p, { skill: 1, max: 75 }]));
  save.gold = Math.max(save.gold, 500);
  const g = heroGame({ seed: s, content: c.content, save });
  g.settings.invitePolicy = 'all';
  g.settings.innShop = true;
  const x0 = totalXp(g.player.level, g.player.xp);
  const r: ProfSeed = { points: 0, hero: { node: 0, skin: 0 }, mate: { node: 0, skin: 0 }, value: 0, skill: {}, nodeSteps: 0, tracks: 0, outings: 0 };
  const pilot: PilotOptions = { acceptInvites: true, ...(row.profs.length ? { professions: row.profs } : {}) };
  let track: unknown = null;
  let pile = -1;
  const ticks = Math.round((mins * MIN) / CONFIG.tickMs);
  for (let i = 0; i < ticks; i++) {
    autopilot(g, pilot);
    g.step();
    for (const e of g.takeEvents()) {
      if (e.type !== 'gather') continue;
      const kind = e.prof === 'skinning' ? 'skin' : 'node';
      (e.who === 'me' ? r.hero : r.mate)[kind] += e.uses;
    }
    if (g.zone.track !== track) {
      track = g.zone.track;
      r.tracks++;
      r.nodeSteps += g.zone.track.filter((n) => n.kind === 'node').length;
    }
    const l = g.loot;
    if (l && l.id !== pile) {
      pile = l.id;
      if (l.src === 'node' || l.src === 'skin') for (const w of l.rows) if (w.kind === 'item') r.value += w.it.price * w.count;
    }
  }
  g.takeChanges();
  r.points = (totalXp(g.player.level, g.player.xp) - x0) / mins;
  for (const p of row.profs) r.skill[p] = g.player.professions[p]?.skill ?? 0;
  r.outings = r.tracks;
  return r;
}

/** The seeds of a professions row together: per-seed arrays, rates per hour of game time. */
export function profAgg(raws: ProfSeed[], mins: number) {
  const h = mins / 60;
  const per = (f: (x: ProfSeed) => number) => raws.map((x) => f(x) / h);
  const skills: Partial<Record<ProfessionId, number[]>> = {};
  for (const x of raws) for (const [p, v] of Object.entries(x.skill)) (skills[p as ProfessionId] ??= []).push(v);
  return {
    points: raws.map((x) => x.points),
    nodesH: per((x) => x.hero.node),
    skinsH: per((x) => x.hero.skin),
    mateNodesH: per((x) => x.mate.node),
    mateSkinsH: per((x) => x.mate.skin),
    valueH: per((x) => x.value),
    nodeShare: raws.map((x) => x.nodeSteps / Math.max(1, x.tracks)),
    outingsH: per((x) => x.outings),
    skills,
  };
}
export type ProfResult = ReturnType<typeof profAgg>;

/* ---------- PvP on the road ---------- */

/** The hero levels of the pvp block's even fights, and of its gankers (20-50: the skull, L+10..14; 51-60: the capped, geared 60). */
export const PVP_EVEN_LEVELS = [20, 40, 60] as const;
export const PVP_GANKER_LEVELS = [20, 30, 40, 50, 55, 60] as const;

/** One PvP step played to its end on the sim's own path. */
export interface PvpPlay {
  /** `win`: the enemies fell; `flee`: they rode off after CONFIG.pvp.fleeMs; `death`: the group fell; `stall`: neither in 6 minutes. */
  result: 'win' | 'flee' | 'death' | 'stall';
  /** Seconds from the fight's start, and the hero's life left (share) when it ended. */
  s: number;
  hp: number;
}

const pvpDoll = (c: Ctx, cls: ClassId, level: number) => memo(c, `pvpDoll:${cls}:${level}`, () => makeDoll(c, cls, level, 'green'));

/** A hero of `cls` at `level` in a full doll of greens (for their solo style), a track whose step 3 is the given PvP step, played to its end. */
export function pvpPlay(c: Ctx, cls: ClassId, level: number, enemies: PvpEnemy[], seed: number, zone?: string): PvpPlay {
  const doll = pvpDoll(c, cls, level);
  const base = { ...heroSave(c, cls, raceFor(c, cls)), level, xp: 0, ...(zone ? { zone } : {}) };
  const g = heroGame({ seed, content: c.content, save: { ...base, equipment: JSON.parse(JSON.stringify(doll)) as Player['equipment'] } });
  g.settings.invitePolicy = 'none';
  g.player.autoEquip = false;
  g.takeEvents();
  const at = 3;
  g.zone.track = g.zone.track.map(() => ({ kind: 'fight' as const }));
  g.zone.task = null;
  g.zone.track[at] = { kind: 'pvp', pvp: enemies };
  g.zone.outing = at;
  let t0 = -1;
  let hp = 1;
  const limit = 6 * MIN;
  for (let t = 0; t < limit; t += CONFIG.tickMs) {
    g.step();
    const z = g.zone;
    const f = z.fight;
    if (f?.pvp && t0 < 0) t0 = t;
    if (f?.pvp && f.combat.party[0]) hp = f.combat.party[0].hp / Math.max(1, f.combat.party[0].stats.hpMax);
    const s = (t - Math.max(0, t0)) / 1000;
    if (z.phase === 'dead') return { result: 'death', s, hp: 0 };
    if (z.outing > at) return { result: f?.combat.over === 'win' ? 'win' : 'flee', s, hp };
  }
  return { result: 'stall', s: (limit - Math.max(0, t0)) / 1000, hp };
}

/** One seed of the even fights of a class at a level: against each class of the other side, one then two of them (the second's class drawn by the seed), at the hero's level, at CONFIG.pvp.gs. */
export interface PvpEvenSeed {
  one: { win: number; flee: number; death: number; s: number; hp: number; byClass: Record<string, number> };
  two: { win: number; flee: number; death: number; s: number; hp: number };
}

export function pvpEvenSeed(c: Ctx, cls: ClassId, level: number, s: number): PvpEvenSeed {
  const content = c.content;
  const race = raceFor(c, cls);
  const foes = enemyClasses(content, race, playableClasses(content));
  const side = racesOfSide(content, otherSide(content, race));
  const mk = (e: ClassId, i: number): PvpEnemy => {
    const rs = side.filter((r) => canPlay(content, r.id, e));
    return { name: `Ennemi${i}`, race: rs[(s + i) % rs.length].id, cls: e, gender: (s + i) % 2 ? 'f' : 'm', role: 'dps', level };
  };
  const tally = () => ({ win: 0, flee: 0, death: 0, s: 0, hp: 0 });
  const one = { ...tally(), byClass: {} as Record<string, number> };
  const two = tally();
  const add = (x: ReturnType<typeof tally>, r: PvpPlay) => {
    if (r.result === 'win') x.win++;
    else if (r.result === 'flee') x.flee++;
    else if (r.result === 'death') x.death++;
    x.s += r.s;
    x.hp += r.hp;
  };
  foes.forEach((e, k) => {
    const r1 = pvpPlay(c, cls, level, [mk(e, 0)], s);
    add(one, r1);
    one.byClass[e] = r1.result === 'win' ? 1 : 0;
    const e2 = foes[(k + s) % foes.length];
    add(two, pvpPlay(c, cls, level, [mk(e, 0), mk(e2, 1)], s));
  });
  const n = foes.length;
  for (const x of [one, two]) {
    x.win /= n;
    x.flee /= n;
    x.death /= n;
    x.s /= n;
    x.hp /= n;
  }
  return { one, two };
}

/** The even fights of a class at a level, the seeds together. */
export function pvpEvenAgg(raws: PvpEvenSeed[]) {
  const pick = (k: 'one' | 'two', f: 'win' | 'flee' | 'death' | 's' | 'hp') => raws.map((x) => x[k][f]);
  const byClass: Record<string, number> = {};
  for (const x of raws) for (const [e, v] of Object.entries(x.one.byClass)) byClass[e] = (byClass[e] ?? 0) + v / raws.length;
  return { win1: pick('one', 'win'), flee1: pick('one', 'flee'), death1: pick('one', 'death'), s1: pick('one', 's'), hp1: pick('one', 'hp'), win2: pick('two', 'win'), flee2: pick('two', 'flee'), death2: pick('two', 'death'), s2: pick('two', 's'), byClass };
}
export type PvpEvenResult = ReturnType<typeof pvpEvenAgg>;

/** One seed of the ganker at a hero level: the share of the classes (in a full green doll) whose hero fell to the ganker the road rolls (rollPvp in an enemy territory: his level, gear and class as the sim makes them). */
export interface PvpGankerSeed {
  death: number;
  win: number;
  s: number;
}

export function pvpGankerSeed(c: Ctx, level: number, s: number): PvpGankerSeed {
  const content = c.content;
  const classes = playableClasses(content);
  const r = { death: 0, win: 0, s: 0 };
  for (const cls of classes) {
    const race = raceFor(c, cls);
    const faction = content.races.find((x) => x.id === race)!.faction;
    const enemy = content.zones.find((z) => z.side && z.side !== faction);
    if (!enemy) throw new Error('no enemy-territory zone');
    const probe = heroGame({ seed: s, content, save: { ...heroSave(c, cls, race), level, xp: 0, zone: enemy.id } });
    const rng = new Rng(1000 * s + classes.indexOf(cls));
    let ganker: PvpEnemy | undefined;
    for (let i = 0; i < 500 && !ganker; i++) ganker = rollPvp(probe, rng).find((e) => e.ganker);
    if (!ganker) throw new Error('no ganker rolled');
    const p = pvpPlay(c, cls, level, [ganker], s, enemy.id);
    if (p.result === 'death') r.death++;
    else if (p.result === 'win') r.win++;
    r.s += p.s;
  }
  const n = classes.length;
  return { death: r.death / n, win: r.win / n, s: r.s / n };
}
export const pvpGankerAgg = (raws: PvpGankerSeed[]) => ({ death: raws.map((x) => x.death), win: raws.map((x) => x.win), s: raws.map((x) => x.s) });
export type PvpGankerResult = ReturnType<typeof pvpGankerAgg>;

/* ---------- the honor block: what the road pays a level 60 an hour, and the rank that makes after weeks ---------- */

/** The hours of play a seed of the honor block holds, and the hours a week of play is cut to (a week's honor is the hourly rate times them). */
export const HONOR_HOURS = 5;
export const HONOR_WEEK_HOURS = [2, 10] as const;
/** The weeks the rank is read at (a hero who plays the same hours every week, from no rank). */
export const HONOR_RANK_WEEKS = [4, 8, 12] as const;
export const HONOR_SEEDS = 6;

/** The two arms of the block: the highest-level contested zone, and the highest-level enemy-territory one (the hero's side is the default race's). */
export const HONOR_ARMS = ['contested', 'enemy'] as const;
export type HonorArm = (typeof HONOR_ARMS)[number];

export function honorZone(c: Ctx, arm: HonorArm): ZoneDef {
  const faction = c.content.races.find((r) => r.id === raceFor(c, c.content.hero.defaultClass))!.faction;
  const pool = c.content.zones.filter((z) => (arm === 'contested' ? !z.side : !!z.side && z.side !== faction));
  if (!pool.length) throw new Error(`no ${arm} zone`);
  return pool.reduce((a, z) => (z.maxLevel > a.maxLevel || (z.maxLevel === a.maxLevel && z.minLevel > a.minLevel) ? z : a));
}

/** One seed: a level 60 in the green doll `pvpPlay` builds plays HONOR_HOURS in the arm's zone with the pilot; what the road paid and what the kills were. */
export interface HonorSeed {
  hours: number;
  kills: number;
  honor: number;
}

export function honorSeed(c: Ctx, arm: HonorArm, s: number): HonorSeed {
  const cls = c.content.hero.defaultClass;
  const zone = honorZone(c, arm);
  const level = CONFIG.levels.max;
  const base = { ...heroSave(c, cls, raceFor(c, cls), zone.id), level, xp: 0, equipment: JSON.parse(JSON.stringify(pvpDoll(c, cls, level))) as Player['equipment'] };
  const g = heroGame({ seed: s, content: c.content, save: base });
  g.settings.invitePolicy = 'none';
  g.player.autoEquip = false;
  g.takeEvents();
  const k0 = statOf(g, 'honorKills');
  const h0 = g.player.honor.points;
  for (let t = 0; t < HONOR_HOURS * 60; t++) {
    pilotRun(g, MIN, { build: BUILD });
    g.takeEvents();
    g.takeChanges();
  }
  return { hours: HONOR_HOURS, kills: statOf(g, 'honorKills') - k0, honor: g.player.honor.points - h0 };
}

export function honorAgg(c: Ctx, raws: HonorSeed[]) {
  const side = c.content.races.find((r) => r.id === raceFor(c, c.content.hero.defaultClass))!.faction === 'horde' ? 'horde' : 'alliance';
  const per = (f: (x: HonorSeed) => number) => raws.map((x) => f(x) / x.hours);
  const weeks = HONOR_WEEK_HOURS.map((h) =>
    raws.map((x) => {
      const kills = Math.round((x.kills / x.hours) * h);
      const points = Math.round((x.honor / x.hours) * h);
      // A hero who plays these hours every week, from no rank: the settle of each week, week ids '1' to '12'.
      let rp = 0;
      let bracket = 0;
      const at: Record<number, number> = {};
      for (let w = 1; w <= Math.max(...HONOR_RANK_WEEKS); w++) {
        const r = weekResult(side, String(w), kills, points);
        if (w === 1) bracket = r.bracket;
        rp = settleRp(rp, r.earned);
        at[w] = rankOfRp(rp);
      }
      return { h, kills, bracket, at };
    }),
  );
  return { kill60: killHonor(60, 60, 0, 1), honorH: per((x) => x.honor), hkH: per((x) => x.kills), weeks };
}
export type HonorResult = ReturnType<typeof honorAgg>;

/* ---------- the reputation block: what earning a faction costs and what crafting buys ---------- */

/**
 * One way of farming a faction at the level cap: its zone, the dungeons queued for (none: the zone's fights), whether the hero mines (a
 * Mining skill of 300, for the Dark Iron Deposits) and hands in the turn-ins (the `turnIns` pilot option).
 */
export interface RepFarmArm {
  id: string;
  name: string;
  faction: string;
  zone: string;
  dungeons?: string[];
  mine?: boolean;
  turnIns: boolean;
  /** The faction's one-off quest points of the zone are in the hero's standing at the start (a hero who levelled there did them; the Thorium turn-ins ask 1 point to be offered). */
  quests?: boolean;
  /**
   * What a farmer of that faction has done before farming, the gates of its drops (the loot conditions, #168): quests rewarded (`done`:
   * Timbermaw Ally before the Deadwood Headdress Feathers, Winterfall Activity before the Winterfall Spirit Beads) and items carried
   * (`carry`: the Argent Dawn Commission, put in the bag; the hero's `dressCommission` wears it on the first tick where the loot asks for it, #34).
   */
  done?: string[];
  carry?: string[];
}

/** The Argent Dawn farmer: the commission's quest done, the commission in the bag (the Scourgestones drop only to its wearer: `dressCommission` puts it on, with `autoEquip` on, which these arms leave at its default). */
const ARGENT_GATES = { done: ['quest:5401'], carry: ['item:12846'] };

export const REP_FARM_ARMS: readonly RepFarmArm[] = [
  { id: 'thorium.fights', name: 'Thorium Brotherhood: the fights of Searing Gorge', faction: 'faction:59', zone: 'zone:51', turnIns: false, quests: true },
  { id: 'thorium.loop', name: 'Thorium Brotherhood: Searing Gorge, mining, turn-ins', faction: 'faction:59', zone: 'zone:51', mine: true, turnIns: true, quests: true },
  { id: 'argent.zone', name: 'Argent Dawn: Eastern Plaguelands, turn-ins', faction: 'faction:529', zone: 'zone:139', turnIns: true, ...ARGENT_GATES },
  { id: 'argent.dungeons', name: 'Argent Dawn: Scholomance and Stratholme, turn-ins', faction: 'faction:529', zone: 'zone:139', dungeons: ['dungeon:289', 'dungeon:329'], turnIns: true, ...ARGENT_GATES },
  { id: 'cenarion.zone', name: 'Cenarion Circle: Silithus, turn-ins', faction: 'faction:609', zone: 'zone:1377', turnIns: true },
  { id: 'timbermaw.zone', name: 'Timbermaw Hold: Felwood, turn-ins', faction: 'faction:576', zone: 'zone:361', turnIns: true, done: ['quest:8460', 'quest:8464'] },
];

/** The ranks the block reports hours to (Amical, Honoré, Révéré, Exalté): CONFIG.reputation.ranks from the second. */
export const REP_RANKS = CONFIG.reputation.ranks.slice(1);

/** One seed of a farm arm. `cross[i]`: the hour the i-th rank was reached (NaN: not within the hours). */
export interface RepFarmSeed {
  hours: number;
  /** The standing at the start and at the end. */
  start: number;
  /** The standing half way through the span (the rate of its second half carries a rank on: the first hours are the richest). */
  mid: number;
  pts: number;
  /** What the turn-ins gave, in points (the rest is the fights', the quests' and the dungeons'). */
  turnPts: number;
  cross: number[];
  /** What was handed in, by item name. */
  turned: Record<string, number>;
  /** Dungeon runs finished. */
  runs: number;
  /** The turn-ins the emissary took. */
  hands: number;
}

/** The one-off points the zone's quests give a faction. */
export const questRepOf = (z: ZoneDef, faction: string): number => z.quests.reduce((n, q) => n + (q.rep?.[faction] ?? 0), 0);

/** A level-60 hero in a full blue doll in the arm's zone (its quests of the levels under done), the arm's way of playing, `repFarmHours` hours of game time. */
export function repFarmSeed(c: Ctx, arm: RepFarmArm, s: number): RepFarmSeed {
  const top = CONFIG.levels.max;
  const zone = c.content.zones.find((z) => z.id === arm.zone);
  if (!zone) throw new Error(`unknown zone ${arm.zone}`);
  const base = memo(c, 'repFarmDoll', () => veteranDoll(c, top, 'blue'));
  const gates = (arm.done ?? []).map((id) => Number(id.slice(6)));
  const done = [...new Set([...questsDone(zone, top), ...gates])].sort((a, b) => a - b);
  const save = { ...base(), zone: zone.id, questsDone: done, ...(arm.mine ? { professions: { mining: { skill: 300, max: 300 } } } : {}) };
  const g = heroGame({ seed: 7000 + s, content: c.content, save });
  for (const id of arm.carry ?? []) {
    const it = instantiate(c.content, id);
    if (!it) throw new Error(`unknown item ${id}`);
    g.player.bag.push(it);
  }
  g.settings.invitePolicy = 'none';
  g.settings.innShop = true;
  if (arm.quests) g.player.reputations[arm.faction] = questRepOf(zone, arm.faction);
  if (arm.dungeons) dpsSpec(g);
  const pilot: PilotOptions = {
    rolls: 'fair',
    ...(arm.turnIns ? { turnIns: true } : {}),
    ...(arm.mine ? { professions: ['mining' as ProfessionId] } : {}),
    ...(arm.dungeons ? { queue: { roles: ['dps' as Role], random: false, dungeons: arm.dungeons } } : {}),
  };
  const hours = c.repFarmHours;
  const r: RepFarmSeed = { hours, start: g.player.reputations[arm.faction] ?? 0, mid: 0, pts: 0, turnPts: 0, cross: REP_RANKS.map(() => NaN), turned: {}, runs: 0, hands: 0 };
  const pts = () => g.player.reputations[arm.faction] ?? 0;
  const turnIns = new Map(c.content.turnIns.map((t) => [t.id, t]));
  let j = g.journal.length;
  for (let t = 0; t < hours * 60 * MIN; t += 1000) {
    for (let k = 0; k < 1000 / CONFIG.tickMs; k++) {
      const p0 = pts();
      autopilot(g, pilot);
      r.turnPts += pts() - p0;
      g.step(CONFIG.tickMs);
      for (; j < g.journal.length; j++) {
        const cmd = g.journal[j].cmd;
        if (cmd.type === 'backToZone') r.runs++;
        if (cmd.type !== 'turnIn') continue;
        const def = turnIns.get(cmd.id);
        if (!def) continue;
        r.hands++;
        for (const i of def.items) {
          const name = c.content.items[i.item]?.name ?? i.item;
          r.turned[name] = (r.turned[name] ?? 0) + i.count * cmd.n;
        }
      }
    }
    g.takeEvents();
    g.takeChanges();
    const now = pts();
    if (t + 1000 === Math.round(hours * 30 * MIN)) r.mid = now;
    REP_RANKS.forEach((rk, i) => {
      if (Number.isNaN(r.cross[i]) && now >= rk.min) r.cross[i] = (t + 1000) / (60 * MIN);
    });
  }
  r.pts = pts();
  return r;
}

/**
 * The seeds of an arm together: points an hour (all, turn-ins, the rest), and the hours to each rank per seed: the hour it was reached
 * when it was, else the seed's own rate carried on (`ext[i]`: how many seeds had to be extrapolated; a seed with no points has no hour, NaN).
 */
export function repFarmAgg(raws: RepFarmSeed[]) {
  const h = raws[0]?.hours ?? 1;
  const top = REP_RANKS[REP_RANKS.length - 1].min;
  // (The rates are those of the time it took to reach Exalted when a seed did: past it nothing is earned, and the span's average would only dilute them.)
  const T = raws.map((x) => (Number.isNaN(x.cross[REP_RANKS.length - 1]) ? h : x.cross[REP_RANKS.length - 1]));
  // (A rank not reached: the span, then what is left at the seed's own points an hour over the span's second half.)
  const hoursTo = REP_RANKS.map((rk, i) => raws.map((x) => (Number.isNaN(x.cross[i]) ? (x.pts > x.mid ? h + (rk.min - x.pts) / ((x.pts - x.mid) / (h / 2)) : NaN) : x.cross[i])));
  const ext = REP_RANKS.map((_, i) => raws.filter((x) => Number.isNaN(x.cross[i])).length);
  const turned: Record<string, number[]> = {};
  for (const x of raws) for (const k of Object.keys(x.turned)) turned[k] = raws.map((y, i) => (y.turned[k] ?? 0) / T[i]);
  const gained = (x: RepFarmSeed) => Math.min(x.pts, top) - x.start;
  return {
    hours: h,
    ptsH: raws.map((x, i) => gained(x) / T[i]),
    turnPtsH: raws.map((x, i) => x.turnPts / T[i]),
    otherPtsH: raws.map((x, i) => (gained(x) - x.turnPts) / T[i]),
    runsH: raws.map((x) => x.runs / h),
    handsH: raws.map((x, i) => x.hands / T[i]),
    hoursTo,
    ext,
    turned,
  };
}
export type RepFarmResult = ReturnType<typeof repFarmAgg>;

/* ---- the crafted pieces ---- */

/** The recipes' gear (an item with a slot): the craftable pieces of the world. */
export function craftablePieces(c: Ctx): Array<{ recipe: RecipeDef; item: Item }> {
  return memo(c, 'craftablePieces', () =>
    c.content.crafting.recipes.flatMap((r) => {
      const it = r.product ? c.content.items[r.product.item] : undefined;
      return it && it.slot && it.kind !== 'bag' && it.quality !== 'gray' ? [{ recipe: r, item: it }] : [];
    }),
  );
}

/**
 * A doll chosen the way the game would: the craftable pieces the class wants at the level, the best fit score (items.ts fitScore) first, each worn when the game's own
 * upgrade rule says it is one (items.ts isUpgrade: it beats what it would replace, in the slot bestSlot gives it), once each. Returns a copy of the doll and the slots changed.
 */
export function craftedDoll(c: Ctx, cls: ClassId, role: Role, level: number, base: Player['equipment']): { doll: Player['equipment']; swapped: SlotKey[] } {
  const doll: Player['equipment'] = JSON.parse(JSON.stringify(base)) as Player['equipment'];
  const who = { cls, level, role, equipment: doll };
  const swapped: SlotKey[] = [];
  const cands = craftablePieces(c)
    .map((x) => x.item)
    .filter((it) => (it.req ?? 0) <= level && wants(it, c.content, cls, role, level))
    .sort((a, b) => fitScore(b, c.content, cls, role, level) - fitScore(a, c.content, cls, role, level) || (a.id! < b.id! ? -1 : 1));
  const used = new Set<string>();
  for (const it of cands) {
    if (used.has(it.id!) || !isUpgrade(who, it, c.content)) continue;
    const at = bestSlot(who, it, c.content);
    const inst = at && instantiate(c.content, it.id!);
    if (!at || !inst) continue;
    doll[at.slot] = inst;
    used.add(it.id!);
    swapped.push(at.slot);
  }
  return { doll, swapped };
}

/**
 * A doll with the craftable pieces of the world slotted in for the class: per slot, the piece of the pool with the best `score` that the class wears
 * at the level and that beats what is worn by that score. Weapons keep their grip (a one-hander stays one, a two-hander leaves the off hand alone),
 * a piece is worn once. Returns a copy of the doll and the slots changed.
 */
export function slotDoll(c: Ctx, cls: ClassId, role: Role, level: number, base: Player['equipment'], score: (it: Item) => number, pool: Item[] = craftablePieces(c).map((x) => x.item)): { doll: Player['equipment']; swapped: SlotKey[] } {
  const doll: Player['equipment'] = JSON.parse(JSON.stringify(base)) as Player['equipment'];
  const swapped: SlotKey[] = [];
  const used = new Set<string>();
  for (const slot of SLOTS) {
    const worn = doll[slot];
    const cands = pool.filter((it) => {
      if (used.has(it.id!) || !wants(it, c.content, cls, role, level) || (it.req ?? 0) > level || !fitSlots(it, c.content, cls, level).includes(slot)) return false;
      if (slot === 'weapon' && worn && (worn.hand === 'two') !== (it.hand === 'two')) return false;
      if (slot === 'weapon' && !worn && it.hand === 'two') return false;
      if (slot === 'offhand' && doll.weapon?.hand === 'two') return false;
      return true;
    });
    const best = cands.sort((a, b) => score(b) - score(a) || (a.id! < b.id! ? -1 : 1))[0];
    if (!best || score(best) <= (worn ? score(worn) : 0)) continue;
    const it = instantiate(c.content, best.id!);
    if (!it) continue;
    doll[slot] = it;
    used.add(best.id!);
    swapped.push(slot);
  }
  return { doll, swapped };
}

/** One class at the cap in blue (the dungeon blues) or the same with the best craftable pieces slotted in: the combat block's cell, the slots changed and the gear score. */
export interface CraftSoloSeed {
  cell: CombatCell;
  swapped: SlotKey[];
  gs: number;
}

export function craftSolo(c: Ctx, cls: ClassId, crafted: boolean): CraftSoloSeed {
  const level = CONFIG.levels.max;
  const role = soloStyle(classRoles(c.content, cls));
  const blue = makeDoll(c, cls, level, 'blue');
  const { doll, swapped } = crafted ? craftedDoll(c, cls, role, level, blue) : { doll: blue, swapped: [] as SlotKey[] };
  const cell = combatCell(c, cls, level, doll);
  const probe = heroGame({ seed: 0, content: c.content, save: { ...gearHero(c, level, cls).save, equipment: doll } });
  return { cell, swapped, gs: probe.gearScore() };
}

/* ---- the raid with crafted resist gear, or consumables ---- */

/** The school each raid's walls are about (the resist sets the recipes make): Molten Core and Blackwing Lair fire, Temple of Ahn'Qiraj nature, Naxxramas frost. */
export const RAID_SCHOOL: Readonly<Record<string, 'fire' | 'nature' | 'frost'>> = { 'raid:409': 'fire', 'raid:469': 'fire', 'raid:531': 'nature', 'raid:533': 'frost' };

/**
 * The raid arms. In every arm the hero's doll is a blue one made for their seat (the raid block's is made for a DPS, and the default hero is a healing Druid).
 * `base`: nothing else changed; `best`: the hero in the craftable pieces best for their role (the game's upgrade rule: the game's rule is that the hero crafts alone);
 * `resist`: the hero in the craftable resist pieces of the raid's school; `guildBest` and `guildResist`: WHAT-IFS, the hero and every member the same; `buffs`: the hero's consumables.
 */
export const RAID_CRAFT_ARMS = ['base', 'best', 'resist', 'guildBest', 'guildResist', 'buffs'] as const;
export type RaidCraftArm = (typeof RAID_CRAFT_ARMS)[number];

/** A doll dressed in the craftable pieces that resist `school` the most (then the best fit), for a person of the class and seat. */
function resistDoll(c: Ctx, cls: ClassId, role: Role, level: number, base: Player['equipment'], school: 'fire' | 'nature' | 'frost'): Player['equipment'] {
  const res = (it: Item) => it.combat?.resist?.[school] ?? 0;
  const pool = craftablePieces(c).map((x) => x.item).filter((it) => res(it) > 0);
  return slotDoll(c, cls, role, level, base, (it) => res(it) * 1000 + fitScore(it, c.content, cls, role, level), pool).doll;
}

/** The options of a raid arm over a raid (the overrides are the tool's: the game's code does not change). */
export function raidCraftOpts(c: Ctx, raid: RaidDef, arm: RaidCraftArm): RaidOpts {
  const school = RAID_SCHOOL[raid.id];
  if (arm !== 'base' && arm !== 'buffs' && !school) throw new Error(`no resist school for ${raid.id}`);
  return {
    weeks: c.craftWeeks,
    ...(arm === 'buffs' ? { buffs: true } : {}),
    setup: (g) => {
      const p = g.player;
      // The hero's doll suits their seat, in every arm.
      p.equipment = makeDoll(c, p.cls, p.level, 'blue', 7, g.hero.role);
      if (arm === 'buffs') {
        // One of every consumable the hero's class and seat can use in a raid (the strongest of an exclusive group is the one drunk), in the bag, and the setting on.
        for (const [id, def] of Object.entries(g.content.buffs)) {
          const it = g.content.items[id];
          if (!it || (it.req ?? 0) > p.level || !buffSuits(g, def, g.hero.role, true)) continue;
          const copy = instantiate(g.content, id);
          if (copy) p.bag.push(copy);
        }
        p.autoBuffs = true;
      }
      const dress = (cls: ClassId, role: Role, level: number, worn: Player['equipment'], kind: 'best' | 'resist'): Player['equipment'] =>
        kind === 'best' ? craftedDoll(c, cls, role, level, worn).doll : resistDoll(c, cls, role, level, worn, school!);
      if (arm === 'best' || arm === 'resist' || arm === 'guildBest' || arm === 'guildResist') {
        const kind = arm === 'best' || arm === 'guildBest' ? 'best' : 'resist';
        p.equipment = dress(p.cls, g.hero.role, p.level, p.equipment, kind);
        if (arm === 'guildBest' || arm === 'guildResist') {
          for (const m of p.guild.members) {
            const worn = Object.fromEntries(Object.entries(m.gear ?? {}).flatMap(([slot, id]) => {
              const it = instantiate(g.content, id as string);
              return it ? [[slot, it]] : [];
            })) as Player['equipment'];
            const dressed = dress(m.cls, m.role, m.level, worn, kind);
            m.gear = Object.fromEntries(Object.entries(dressed).flatMap(([slot, it]) => (it?.id ? [[slot, it.id]] : []))) as GuildMember['gear'];
            refreshGs(g.content, m);
          }
        }
      }
      g.refreshHero();
    },
  };
}

/* ---- the cost of a crafted pre-raid kit, from the world alone ---- */

/** Where a material comes from in the game: `vendor` (the goods vendor), `farm` (a zone's creature, skin or vein), `crafted` (a kept recipe makes it), `disenchant`, `instance` (a dungeon's or a raid's loot only), `unknown`. */
export interface MaterialSource {
  kind: 'vendor' | 'farm' | 'crafted' | 'disenchant' | 'instance' | 'unknown';
  /** The place: the zone (the highest level one), the instances, the recipe. */
  where: string;
  /** A crafted material's cooldown in ms (Transmute: Arcanite). */
  cdMs?: number;
  /** Only an old zone (under level 50) gives it. */
  old?: boolean;
}

/** The item ids a loot table can drop, its references followed (quest-only rows left out). */
function tableItems(c: Content, id: string, out: Set<string>, seen = new Set<string>()): void {
  if (seen.has(id)) return;
  seen.add(id);
  const t = c.lootTables[id];
  if (!t) return;
  for (const r of [...(t.rows ?? []), ...(t.groups ?? []).flat()]) {
    if (r.ref) tableItems(c, r.ref, out, seen);
    else if (r.item && !r.quest) out.add(r.item);
  }
}

/** Every material's source, by item id (computed once). */
function sourcesOf(c: Ctx): (item: string) => MaterialSource {
  return memo(c, 'materialSources', () => {
    const content = c.content;
    const zone = new Map<string, { name: string; max: number }>();
    const inst = new Map<string, Set<string>>();
    const mark = (tables: string[], put: (item: string) => void): void => {
      const items = new Set<string>();
      for (const t of tables) tableItems(content, t, items);
      for (const i of items) put(i);
    };
    for (const z of content.zones) {
      mark([...z.mobs.flatMap((m) => [m.loot, ...(m.skin ? [m.skin] : [])]), ...z.nodes.map((n) => n.loot)], (i) => {
        const cur = zone.get(i);
        if (!cur || z.maxLevel > cur.max) zone.set(i, { name: z.name, max: z.maxLevel });
      });
    }
    for (const d of [...content.dungeons, ...content.raids]) {
      mark([...d.bosses.flatMap((b) => [b.loot, ...(b.skin ? [b.skin] : [])]), ...d.packs.flatMap((p) => p.mobs.flatMap((m) => [m.loot, ...(m.skin ? [m.skin] : [])]))], (i) => {
        if (!inst.has(i)) inst.set(i, new Set());
        inst.get(i)!.add(d.name);
      });
    }
    const vendor = new Set(content.merchant.reagents.map((x) => x.item));
    const deItems = new Set<string>();
    mark(Object.values(content.disenchant).map((d) => d.table), (i) => deItems.add(i));
    const opens = new Set<string>();
    const openedBy = new Map<string, string[]>();
    for (const [opener, table] of Object.entries(content.openables)) {
      const items = new Set<string>();
      tableItems(content, table, items);
      for (const i of items) {
        opens.add(i);
        openedBy.set(i, [...(openedBy.get(i) ?? []), opener]);
      }
    }
    const made = new Map<string, RecipeDef[]>();
    for (const r of content.crafting.recipes) if (r.product) made.set(r.product.item, [...(made.get(r.product.item) ?? []), r]);
    const memoSrc = new Map<string, MaterialSource>();
    const classify = (item: string, depth: number): MaterialSource => {
      const known = memoSrc.get(item);
      if (known) return known;
      let out: MaterialSource;
      const z = zone.get(item);
      if (vendor.has(item)) out = { kind: 'vendor', where: 'goods vendor' };
      else if (z) out = { kind: 'farm', where: z.name, old: z.max < 50 };
      else if (made.has(item) && depth < 6) {
        const options = made.get(item)!.map((r) => ({ r, subs: r.reagents.map((x) => classify(x.item, depth + 1)) }));
        const free = options.find((o) => o.subs.every((s) => s.kind !== 'instance' && s.kind !== 'unknown'));
        const pick = free ?? options[0];
        const bad = pick.subs.find((s) => s.kind === 'instance' || s.kind === 'unknown');
        out = bad ? { kind: bad.kind, where: `${pick.r.name} needs ${bad.where}` } : { kind: 'crafted', where: pick.r.name, ...(pick.r.cooldownMs ? { cdMs: pick.r.cooldownMs } : {}) };
      } else if (opens.has(item) && depth < 6 && openedBy.get(item)!.some((o) => ['vendor', 'farm'].includes(classify(o, depth + 1).kind))) {
        const o = openedBy.get(item)!.find((x) => ['vendor', 'farm'].includes(classify(x, depth + 1).kind))!;
        out = { kind: 'farm', where: `${content.items[o]?.name ?? o} (opened), ${classify(o, depth + 1).where}` };
      } else if (deItems.has(item) || opens.has(item)) out = { kind: 'disenchant', where: deItems.has(item) ? 'disenchanting' : 'opening' };
      else if (inst.has(item)) out = { kind: 'instance', where: [...inst.get(item)!].slice(0, 3).join(', ') };
      else out = { kind: 'unknown', where: '' };
      memoSrc.set(item, out);
      return out;
    };
    return (item: string) => classify(item, 0);
  });
}

/** How a recipe is bought: a price in copper, where (`how`), and the faction rank it asks (a game rank index 1..4, with the faction). */
export interface RecipeCost {
  how: 'start' | 'trainer' | 'faction' | 'vendor' | 'drop' | 'quest';
  gold: number;
  faction?: string;
  rank?: number;
}

export function recipeCost(c: Ctx, r: RecipeDef): RecipeCost {
  const options: RecipeCost[] = [];
  for (const [faction, goods] of Object.entries(c.content.factionGoods)) for (const g of goods) if (g.recipe === r.id) options.push({ how: 'faction', gold: g.price, faction, rank: g.rank - 3 });
  for (const m of c.content.merchant.recipes) if (m.recipe === r.id) options.push({ how: 'vendor', gold: m.price });
  const s = r.source;
  if (s.kind === 'start') options.push({ how: 'start', gold: 0 });
  else if (s.kind === 'trainer') options.push({ how: 'trainer', gold: s.cost });
  if (options.length) return options.sort((a, b) => a.gold - b.gold)[0];
  return { how: s.kind === 'item' ? 'drop' : 'quest', gold: 0 };
}

/** One armour type's pre-raid kit. */
export interface KitType {
  /** « cloth », « leather », « mail », « plate », « weapons ». */
  id: string;
  /** The craftable pieces of item level 58 or more, and those of the kit (the best one a slot). */
  pieces: number;
  kit: Array<{ slot: SlotKey; item: Item; recipe: RecipeDef; cost: RecipeCost }>;
  /** The kit's reagents by item id (units). */
  reagents: Map<string, number>;
  vendorGold: number;
  recipeGold: number;
  /** The kit's recipes by how they are had. */
  how: Record<RecipeCost['how'], number>;
  /** The highest rank needed per faction (a game rank index) and the gold of its recipes. */
  ranks: Map<string, number>;
  /** Specialization-gated pieces and the highest crafting skill asked. */
  spec: number;
  skill: number;
  /** Arcanite Bars in the kit and the game hours of Transmute cooldown they take (one at a time). */
  arcanite: number;
  arcaniteH: number;
  /** The kit's reagents that nothing in a normal loop gives (instance-only, disenchant, unknown). */
  unreachable: Array<{ item: string; units: number; source: MaterialSource }>;
}

export const KIT_TYPES = ['cloth', 'leather', 'mail', 'plate', 'weapons'] as const;
const KIT_ARMOUR: Record<string, string> = { cloth: 'Tissu', leather: 'Cuir', mail: 'Mailles', plate: 'Plaques' };
const KIT_QUALITY: Record<string, number> = { green: 1, blue: 2, purple: 3 };
/** A kit is made of pieces from this item level up. */
export const KIT_MIN_LEVEL = 58;

/** `best`: the best piece a slot; `farmable`: the best piece a slot among those whose reagents all come from a vendor, a zone or a kept recipe (nothing instance-only, disenchanted or unknown). */
export function kitOf(c: Ctx, id: (typeof KIT_TYPES)[number], mode: 'best' | 'farmable' = 'best'): KitType {
  return memo(c, `kit:${id}:${mode}`, () => {
    const src = sourcesOf(c);
    const all = craftablePieces(c).filter((x) => x.item.level >= KIT_MIN_LEVEL && (id === 'weapons' ? !(x.item.type && x.item.type in { Tissu: 1, Cuir: 1, Mailles: 1, Plaques: 1 }) && x.item.slot !== 'trinket' : x.item.type === KIT_ARMOUR[id]));
    const units = (r: RecipeDef) => r.reagents.reduce((n, x) => n + x.count, 0);
    const reachable = (r: RecipeDef) => r.reagents.every((x) => ['vendor', 'farm', 'crafted'].includes(src(x.item).kind));
    const pool = mode === 'best' ? all : all.filter((x) => reachable(x.recipe));
    const bySlot = new Map<SlotKey, (typeof all)[number]>();
    for (const x of pool) {
      const cur = bySlot.get(x.item.slot!);
      const better = (a: typeof x, b: typeof x) => (KIT_QUALITY[a.item.quality] ?? 0) - (KIT_QUALITY[b.item.quality] ?? 0) || a.item.level - b.item.level || units(b.recipe) - units(a.recipe);
      if (!cur || better(x, cur) > 0) bySlot.set(x.item.slot!, x);
    }
    const kit = [...bySlot.values()].map((x) => ({ slot: x.item.slot!, item: x.item, recipe: x.recipe, cost: recipeCost(c, x.recipe) }));
    const reagents = new Map<string, number>();
    for (const k of kit) for (const g of k.recipe.reagents) reagents.set(g.item, (reagents.get(g.item) ?? 0) + g.count);
    const lot = new Map(c.content.merchant.reagents.map((x) => [x.item, x.price / (x.count ?? 1)]));
    let vendorGold = 0;
    for (const [item, n] of reagents) vendorGold += (lot.get(item) ?? 0) * n;
    const how: KitType['how'] = { start: 0, trainer: 0, faction: 0, vendor: 0, drop: 0, quest: 0 };
    const ranks = new Map<string, number>();
    let recipeGold = 0;
    for (const k of kit) {
      how[k.cost.how]++;
      recipeGold += k.cost.gold;
      if (k.cost.faction) ranks.set(k.cost.faction, Math.max(ranks.get(k.cost.faction) ?? 0, k.cost.rank ?? 0));
    }
    const arcaniteId = [...reagents.keys()].find((i) => c.content.items[i]?.name === 'Arcanite Bar');
    const arcanite = arcaniteId ? reagents.get(arcaniteId)! : 0;
    const cd = arcaniteId ? (src(arcaniteId).cdMs ?? 0) : 0;
    const unreachable = [...reagents].flatMap(([item, n]) => {
      const s = src(item);
      return s.kind === 'instance' || s.kind === 'disenchant' || s.kind === 'unknown' ? [{ item, units: n, source: s }] : [];
    });
    return {
      id, pieces: all.length, kit, reagents, vendorGold, recipeGold, how, ranks,
      spec: kit.filter((k) => k.recipe.spec).length,
      skill: Math.max(0, ...kit.map((k) => k.recipe.skill)),
      arcanite, arcaniteH: (arcanite * cd) / (60 * MIN), unreachable,
    };
  });
}

/** A material's source (the kit report prints it). */
export const materialSource = (c: Ctx, item: string): MaterialSource => sourcesOf(c)(item);

/** The classes the crafted-gear block compares alone (a tank, a caster, a melee DPS), and the raids it plays (the ones whose walls are a resist school). */
export const CRAFT_SOLO_CLASSES: ClassId[] = ['Guerrier', 'Mage', 'Voleur'];
export const craftRaids = (c: Ctx): RaidDef[] => Object.keys(RAID_SCHOOL).flatMap((id) => c.content.raids.filter((r) => r.id === id));


/* ---------- the guild calendar's raid night ---------- */

/** One phase of the calendar's night: the members online and Molten Core's readiness, each sampled every 10 min over 3 game hours. */
export interface NightPhase { online: number[]; guild: number[]; strangers: number[]; score: number[] }

export interface CalendarNight {
  unplanned: NightPhase;
  planned: NightPhase;
  second: NightPhase;
  /** The signed-up count (signCount) of the week's first and second event, the second as it stands when its night opens. */
  signups: { first: number; second: number; secondPlanned: number; bg: number };
  /** One absent battleground night played by `catchUp` (a `bg` event alone in its week): the matches, the guild members seated a match, the honor an hour of its window, the CPU of the catch-up. */
  bgNight: { matches: number; seats: number; honorH: number; cpuMs: number };
  /** One raid night alone in its week, played away by `catchUp` and present (the hero launches it): the bosses down and the wipes of each, the CPU of the catch-up. */
  raidNight: { cpuMs: number; bossesAway: number; bossesLive: number; wipesAway: number; wipesLive: number };
}

/**
 * The calendar's raid night (`calendar` block): the raid block's guild of 40 at 60, but each member keeps the traits and the pace
 * they were drawn with and their own toggles (loyalty 60). Three games of the same seed and members: (a) 3 game hours with no event,
 * (b) the same inside a first event of the week, (c) inside a second event of the same week (the first one has passed by then).
 * Online and readiness are sampled every 10 min.
 */
export function calendarNight(c: Ctx, s: number): CalendarNight {
  const raid = c.content.raids.find((r) => r.name === 'Molten Core');
  if (!raid) throw new Error('the calendar block needs Molten Core');
  const K = CONFIG.calendar;
  const STEP = 20_000;
  const SAMPLE = 600_000;
  const day = 86_400_000;
  // Wednesday 2 December 2026 00:00 UTC (tz 0): the events fall on Wednesday and Thursday 21:00, one ISO week.
  const base = Date.UTC(2026, 11, 2);
  const wed = base + 21 * 3_600_000;
  const thu = wed + day;
  const phase = (g: Game, from: number | null): NightPhase => {
    const out: NightPhase = { online: [], guild: [], strangers: [], score: [] };
    for (let t = SAMPLE; t <= K.windowMs; t += SAMPLE) {
      for (let k = 0; k < SAMPLE / STEP; k++) guildStep(g, STEP);
      if (from !== null) g.dispatch({ type: 'clock', now: from + t });
      const r = raidReadiness(g, raid);
      out.online.push(g.members.filter((m) => m.online).length);
      out.guild.push(r.guild);
      out.strangers.push(r.strangers);
      out.score.push(r.score);
    }
    return out;
  };
  const make = (): Game => {
    const g = raidGame(c, false, 'dkp', s, undefined, { raidId: raid.id, natural: true });
    for (const m of g.members) m.loyalty = 60;
    g.dispatch({ type: 'clock', now: base });
    return g;
  };
  const planBoth = (g: Game): void => {
    if (!planEvent(g, { kind: 'raid', raidId: raid.id }, wed, 0, false) || !planEvent(g, { kind: 'raid', raidId: raid.id }, thu, 0, false)) throw new Error('the calendar block could not plan its events');
  };
  const unplanned = make();
  initPresence(unplanned);
  const a = phase(unplanned, null);

  const g1 = make();
  planBoth(g1);
  const first = g1.player.calendar.events[0];
  const second = g1.player.calendar.events[1];
  const secondPlanned = signCount(g1, draftEvent(g1, { kind: 'raid', raidId: raid.id }, thu, 0, false), [...g1.player.calendar.events.slice(0, 1), draftEvent(g1, { kind: 'raid', raidId: raid.id }, thu, 0, false)]);
  const start1 = first.at - K.leadMs;
  g1.dispatch({ type: 'clock', now: start1 });
  initPresence(g1);
  const b = phase(g1, start1);
  const signFirst = signCount(g1, first);

  const g2 = make();
  planBoth(g2);
  const start2 = second.at - K.leadMs;
  g2.dispatch({ type: 'clock', now: start2 });
  calendarClock(g2);
  initPresence(g2);
  const cc = phase(g2, start2);
  const e2 = g2.player.calendar.events.find((e) => e.at === thu)!;
  // A battleground night alone in its week: its sign-ups, then the night played away (the hero 5 min before the hour, the window and its overrun).
  const gb = make();
  const bgLead = 5 * 60_000;
  if (!planEvent(gb, { kind: 'bg', bg: BG_ID }, wed, 0, false)) throw new Error('the calendar block could not plan its battleground night');
  const signBg = signCount(gb, gb.player.calendar.events[0]!);
  const since = wed - bgLead;
  gb.dispatch({ type: 'clock', now: since });
  const t0 = performance.now();
  const run = beginCatchUp(gb, K.windowMs + 2 * bgLead, { since, dungeonShare: 0 });
  if (!run) throw new Error('the calendar block could not start its absence');
  const seen = new Set<object>();
  let seats = 0;
  for (let done = false; !done;) {
    done = playCatchUp(run, 60_000);
    const m = gb.match;
    if (m && !seen.has(m)) {
      seen.add(m);
      seats += m.players.filter((p) => p.guild && p.team === m.hero).length;
    }
  }
  const rep = endCatchUp(run);
  const cpuMs = performance.now() - t0;
  const res = rep.nights[0]?.result;
  const matches = res?.matches ?? 0;
  // A raid night alone in its week, away: the hero 5 min before the hour, the window and its overrun, the catch-up played to its end.
  const ga = make();
  if (!planEvent(ga, { kind: 'raid', raidId: raid.id }, wed, 0, false)) throw new Error('the calendar block could not plan its raid night');
  const sinceR = wed - bgLead;
  ga.dispatch({ type: 'clock', now: sinceR });
  const r0 = performance.now();
  const runR = beginCatchUp(ga, K.windowMs + 10 * 60_000, { since: sinceR, dungeonShare: 0 });
  if (!runR) throw new Error('the calendar block could not start its raid absence');
  while (!playCatchUp(runR, 60_000));
  const repR = endCatchUp(runR);
  const raidCpuMs = performance.now() - r0;
  const away = repR.nights.find((n) => n.kind === 'raid')?.result?.raid;
  // The same night present: the clock at the hour, the raid launched by hand, the pilot of the raid block played to the hero's return (at most 8 game hours).
  const gl = make();
  if (!planEvent(gl, { kind: 'raid', raidId: raid.id }, wed, 0, false)) throw new Error('the calendar block could not plan its raid night');
  gl.dispatch({ type: 'clock', now: wed });
  const weekId = gl.player.calendar.events[0]!.weekId;
  gl.dispatch({ type: 'startRaid', raidId: raid.id, weekId });
  const liveRun = gl.run;
  const live = liveRun?.raid;
  if (!liveRun || !live) throw new Error('the calendar block could not start its present raid night');
  const pilot: PilotOptions = { raid: { id: raid.id, weekMs: c.raidWeekMs }, rolls: 'fair' };
  for (let t = 0; gl.run && t < 8 * 3_600_000; t += CONFIG.tickMs) {
    simulate(gl, CONFIG.tickMs, pilot);
    if (t % 1000 === 0) { gl.takeEvents(); gl.takeChanges(); }
  }
  const wipesLive = liveRun.wipes;
  return {
    unplanned: a, planned: b, second: cc,
    signups: { first: signFirst, second: signCount(g2, e2), secondPlanned, bg: signBg },
    bgNight: { matches, seats: seen.size ? seats / seen.size : 0, honorH: res ? res.honor / (K.windowMs / 3_600_000) : 0, cpuMs },
    raidNight: { cpuMs: raidCpuMs, bossesAway: away?.down ?? 0, bossesLive: live.down.length, wipesAway: away?.wipes ?? 0, wipesLive },
  };
}

/* ---------- the battleground block: a hero's matches at Arathi Basin, and the side-swap check of `versus` ---------- */

/** The battlegrounds the blocks play (the ones with rules, sim/bg/rules.ts): Arathi Basin's, the block's default, and Warsong Gulch's. */
export const BG_ID = 'bg:3';
export const WSG_ID = 'bg:2';
/** Alterac Valley (#236): the rows' battleground, its level (the bracket's top), seeds a row (light, full) and the seat limits the full block compares. */
export const AV_ID = 'bg:1';
export const AV_LEVEL = 60;
export const AV_LIGHT_SEEDS = 2;
export const AV_FULL_SEEDS = 8;
export const AV_BOSS_SEATS = [10, 15, 20] as const;
/** The guilds the full block plays Alterac Valley with (#393): the JcJ one and the hybrid, both of `bgGuild`. */
export const AV_GUILD_KINDS = ['jcj', 'hybrid'] as const satisfies readonly BgGuildKind[];
/** Warsong Gulch's rows: the brackets' middle levels (10-19 included), the light block's levels and the Maîtrise rows (the low and the high one, at 60). */
export const WSG_LEVELS = [15, 25, 35, 45, 55, 60] as const;
export const WSG_LIGHT_LEVELS = [15, 60] as const;
export const WSG_MASTERIES = [20, 80] as const;
/** The middle level of each bracket (CONFIG.bg.brackets), the levels the block plays. */
export const BG_LEVELS = [25, 35, 45, 55, 60] as const;
/** The light block: its brackets, its seeds (one match each) and the classes it plays (the default one, a healer, a caster). */
export const BG_LIGHT_LEVELS = [25, 60] as const;
export const BG_SEEDS = 4;
/** The game minutes of a guild's dungeon seed: about the hours of the battleground guild rows' seeds. */
export const BG_DJ_MIN = 180;
export const BG_LIGHT_CLASSES = ['Druide', 'Prêtre', 'Mage'] as const;
/** The full block: matches a seed. */
export const BG_FULL_MATCHES = 2;
/** The side-swap check: the seeds, the group sizes and the levels (the party side's share of the wins, of the same two groups fought twice). */
export const BG_SWAP_SEEDS = 100;
export const BG_SWAP_SIZES = [3, 5] as const;
export const BG_SWAP_LEVELS = [25, 60] as const;
/** The game minutes of road a CPU comparison is made over. */
const BG_ROAD_MIN = 20;
/** A seed ends here whatever its matches (a safety: a match is ~20 game minutes, a queue 1-5). */
export const BG_CAP_H = 6;

/** What the CPU of a match is read against. */
export const BG_ROAD_NOTE = `${BG_ROAD_MIN} game minutes of the same hero's road`;

/** One match of the hero. */
export interface BgMatchRaw {
  won: boolean;
  /** Game minutes the match lasted (the preparation included). */
  lengthMin: number;
  /** His side's resources less the other's at the end. */
  margin: number;
  deaths: number;
  /** The guild members seated on his team when the match began. */
  guildIn: number;
  kills: number;
  /** The share of the match's seconds he was seated in a fight. */
  fightShare: number;
  stalemates: number;
  /** Flags his side captured and of its own flag returned (Warsong Gulch; 0 where the rules have none). */
  captures: number;
  returns: number;
  /** The match ended at `warsong.capMs`, and ended with no winner. */
  capped: boolean;
  draw: boolean;
  /** The guild's Renommée change over the match (`changeRenown`'s points at its end). */
  renown: number;
  /** CPU ms the match's ticks cost. */
  cpuMs: number;
  /** Alterac Valley (0 elsewhere): the Horde won it, the beaten side's marshals alive at its general's death, the fights begun at a general beyond the one that killed him (a side's wipes). */
  hordeWon: boolean;
  marshals: number;
  wipes: number;
  /** The match was still going when the seed's cap came (#537): no general had died, so it has no winner and no length; `bgAgg` counts it apart. */
  cut: boolean;
}

export interface BgSeed {
  matches: BgMatchRaw[];
  /** The seed's game hours. */
  hours: number;
  /** Honor an hour of game time, the queue and the road in between included. */
  honorH: number;
  /** The part of the honor an hour the captures paid (captures × `warsong.captureKills` kills' honor of his level). */
  captureHonorH: number;
  /** Marks of Honor gained an hour, the Marks held at the end (none are spent here). */
  marksH: number;
  /** Reputation points an hour with the hero's side's battleground factions. */
  repH: number;
  /** The guild's net Renommée an hour, over the same hours as `repH`. */
  renownH: number;
  /** CPU ms of 20 game minutes of the same hero's road. */
  roadCpuMs: number;
}

/** The kinds of guild the battleground rows play: its members' (JcE, JcJ) Maîtrise. */
export const BG_GUILDS = { jce: [90, 20], hybrid: [60, 60], jcj: [20, 90] } as const;
export type BgGuildKind = keyof typeof BG_GUILDS;

/** A founded guild of 20 members at the hero's level, in the hero's bracket, always online, of one kind's Maîtrise (the hero keeps his own). */
export function bgGuild(g: Game, kind: BgGuildKind): void {
  const [mastery, pvpMastery] = BG_GUILDS[kind];
  const p = g.player;
  p.guild.founded = true;
  p.guild.places = MAX_PLACES;
  const rng = new Rng(77);
  const roles = ['tank', 'heal', 'dps', 'dps', 'dps'] as const;
  for (let i = 0; i < 20; i++) {
    const role = roles[i % roles.length]!;
    const m = newMember(g, rng, role, true);
    p.guild.members.push(guildMemberAt(g.content, { name: m.name, cls: m.cls, race: m.race, gender: m.gender, role, level: p.level, loyalty: 60, xp: 0, traits: [], online: true, nextToggle: 1e12, dkp: 0, pace: 1, mastery, pvpMastery }));
  }
}

/** A road zone for a hero of `level`: the highest contested zone he can be in. */
function bgRoadZone(c: Ctx, level: number): ZoneDef {
  const pool = c.content.zones.filter((z) => !z.side && z.minLevel <= level && z.maxLevel >= level);
  const any = pool.length ? pool : c.content.zones.filter((z) => !z.side);
  return any.reduce((a, z) => (z.minLevel > a.minLevel ? z : a));
}

/**
 * One seed: a hero of `cls` at `level`, in the green doll the pvp block builds, plays with the pilot `{ bg }` until `n` matches ended; what each
 * match was from the events and the match; then 20 game minutes of the same hero's road (no queue) for the CPU to compare with.
 */
export function bgSeed(c: Ctx, level: number, cls: ClassId, n: number, s: number, bgId = BG_ID, pvpMastery?: number, guild?: BgGuildKind, race?: string, capH?: number): BgSeed {
  const zone = bgRoadZone(c, level);
  const make = (seed: number): Game => {
    const base = { ...heroSave(c, cls, race ?? raceFor(c, cls), zone.id), level, xp: 0, equipment: JSON.parse(JSON.stringify(pvpDoll(c, cls, level))) as Player['equipment'] };
    const g = heroGame({ seed, content: c.content, save: base });
    g.settings.invitePolicy = 'none';
    g.player.autoEquip = false;
    if (pvpMastery !== undefined) g.player.pvpMastery = pvpMastery;
    if (guild) bgGuild(g, guild);
    g.takeEvents();
    return g;
  };
  const g = make(s);
  const capMs = bgId === WSG_ID ? CONFIG.bg.warsong.capMs : Infinity;
  // A seed's own cap: n matches at the rules' cap and a queue each, never under the safety hours.
  const capT = capH !== undefined ? capH * 60 * MIN : Math.max(BG_CAP_H * 60 * MIN, n * (Math.min(capMs, 4 * 3600_000) + 15 * MIN));
  const matches: BgMatchRaw[] = [];
  const h0 = g.player.honor.points;
  const renown0 = g.player.guild.renown;
  let rn = renown0;
  const tick = CONFIG.tickMs;
  let cpu = 0;
  let sec = 0;
  let inFight = 0;
  let deaths = 0;
  let guildIn = 0;
  let k0 = statOf(g, 'honorKills');
  let last = { time: 0, stalemates: 0 };
  let heroSide = '';
  let captures = 0;
  let returns = 0;
  let generals = 0;
  let captureHonor = 0;
  let me: { state: string } | undefined;
  let t = 0;
  while (matches.length < n && t < capT) {
    const m = g.mode === 'bg' ? g.match : null;
    const t0 = performance.now();
    pilotRun(g, tick, { build: BUILD, bg: { id: bgId } });
    if (m || g.match) cpu += performance.now() - t0;
    t += tick;
    if (guild) keepOnline(g);
    if (g.match) {
      if (g.match !== m) {
        // A match began on this tick.
        me = g.match.players.find((p) => p.me);
        sec = 0;
        inFight = 0;
        deaths = 0;
        guildIn = g.match.players.filter((p) => p.guild && p.team === g.match!.hero).length;
        captures = 0;
        returns = 0;
        generals = 0;
        heroSide = g.match.hero;
        k0 = statOf(g, 'honorKills');
      }
      last = { time: g.match.time, stalemates: g.match.stalemates };
      if (Math.round(t / tick) % Math.round(1000 / tick) === 0) {
        sec++;
        if (me?.state === 'fight') inFight++;
      }
    }
    for (const e of g.takeEvents()) {
      if (e.type === 'bgDeath' && e.me) deaths++;
      if (e.type === 'bgCapture' && e.side === heroSide) {
        captures++;
        captureHonor += killHonor(g.player.level, g.player.level, 0, 1) * CONFIG.bg.warsong.captureKills;
      }
      if (e.type === 'bgGeneral') generals++;
      if (e.type === 'bgFlagReturned' && e.flag === heroSide) returns++;
      if (e.type === 'bgEnd') {
        matches.push({
          won: e.won,
          lengthMin: last.time / MIN,
          margin: e.score[0] - e.score[1],
          deaths,
          guildIn,
          kills: statOf(g, 'honorKills') - k0,
          fightShare: sec ? inFight / sec : 0,
          stalemates: last.stalemates,
          captures,
          returns,
          capped: last.time >= capMs,
          draw: !e.quit && e.score[0] === e.score[1] && !e.won,
          renown: g.player.guild.renown - rn,
          cpuMs: cpu,
          hordeWon: heroSide === 'horde' ? e.won : !e.won,
          marshals: e.view.av ? e.view.av.sides[e.won ? otherSide2(heroSide) : (heroSide as PvpSide)].marshals : 0,
          wipes: Math.max(0, generals - 1),
          cut: false,
        });
        rn = g.player.guild.renown;
        me = undefined;
        cpu = 0;
      }
    }
    g.takeChanges();
  }
  // A match still going at the cap is reported as cut there, not dropped (#537): Classic's rule ends it only when a general dies, so it can last hours.
  if (g.match && matches.length < n) {
    matches.push({ won: false, lengthMin: last.time / MIN, margin: 0, deaths, guildIn, kills: statOf(g, 'honorKills') - k0, fightShare: sec ? inFight / sec : 0, stalemates: last.stalemates, captures, returns, capped: false, draw: false, renown: g.player.guild.renown - rn, cpuMs: cpu, hordeWon: false, marshals: 0, wipes: Math.max(0, generals - 1), cut: true });
  }
  const honorH = (g.player.honor.points - h0) / Math.max(1 / 60, t / (60 * MIN));
  const hours = Math.max(1 / 60, t / (60 * MIN));
  const marks = c.content.pvp?.battlegrounds.find((b) => b.id === bgId)?.mark;
  const marksH = g.player.bag.reduce((a, it) => a + (marks && it.id === marks ? (it.count ?? 1) : 0), 0) / hours;
  const repH = Object.entries(g.player.reputations).reduce((a, [id, v]) => a + (c.content.pvp?.factions[id] ? v : 0), 0) / hours;
  const captureHonorH = captureHonor / hours;
  const renownH = (g.player.guild.renown - renown0) / hours;
  const road = make(s);
  const r0 = performance.now();
  pilotRun(road, BG_ROAD_MIN * MIN, { build: BUILD });
  const roadCpuMs = performance.now() - r0;
  return { matches, hours, honorH, captureHonorH, marksH, repH, renownH, roadCpuMs };
}

const otherSide2 = (s: string): PvpSide => (s === 'alliance' ? 'horde' : 'alliance');

const median = (xs: number[]): number => {
  const v = [...xs].sort((a, b) => a - b);
  return v.length ? v[Math.floor((v.length - 1) / 2)]! : 0;
};
const quantile = (xs: number[], q: number): number => {
  const v = [...xs].sort((a, b) => a - b);
  return v.length ? v[Math.min(v.length - 1, Math.floor(q * v.length))]! : 0;
};

/** The seeds put together: one number or list a metric. */
export function bgAgg(raws: BgSeed[]) {
  const cut = raws.flatMap((r) => r.matches).filter((m) => m.cut);
  // A match cut at the cap (#537) has no winner and no length: it is counted as `cut`, apart from every average over the matches that ended.
  const all = raws.flatMap((r) => r.matches).filter((m) => !m.cut);
  const per = (f: (m: BgMatchRaw) => number) => all.map(f);
  const lengths = per((m) => m.lengthMin);
  return {
    matches: all.length,
    cut: cut.length,
    cutMin: cut.map((m) => m.lengthMin),
    win: avg(per((m) => Number(m.won))),
    lengthMin: median(lengths),
    lengthP10: quantile(lengths, 0.1),
    lengthP90: quantile(lengths, 0.9),
    lengthOver30: avg(lengths.map((x) => Number(x > 30))),
    lengthOver60: avg(lengths.map((x) => Number(x > 60))),
    capped: avg(per((m) => Number(m.capped))),
    draw: avg(per((m) => Number(m.draw))),
    captures: per((m) => m.captures),
    returns: per((m) => m.returns),
    hours: raws.map((r) => r.hours),
    honorH: raws.map((r) => r.honorH),
    captureHonorH: raws.map((r) => r.captureHonorH),
    marksH: raws.map((r) => r.marksH),
    repH: raws.map((r) => r.repH),
    renownH: raws.map((r) => r.renownH),
    renownPaid: avg(per((m) => Number(m.renown > 0))),
    deaths: per((m) => m.deaths),
    guildIn: per((m) => m.guildIn),
    kills: per((m) => m.kills),
    fightShare: per((m) => m.fightShare),
    margin: per((m) => m.margin),
    cpuMs: per((m) => m.cpuMs),
    hordeWin: avg(per((m) => Number(m.hordeWon))),
    lengthMax: Math.max(0, ...lengths),
    marshals: per((m) => m.marshals),
    wipes: per((m) => m.wipes),
    cpuPerSec: per((m) => (m.lengthMin > 0 ? m.cpuMs / (m.lengthMin * 60) : 0)),
    stalemates: sum(per((m) => m.stalemates)),
    roadCpuMs: raws.map((r) => r.roadCpuMs),
  };
}
export type BgResult = ReturnType<typeof bgAgg>;

/** One seed of the side-swap check: the same two groups of `size` fought twice with the sides swapped (versus on); the party side's wins and the fights. */
export interface BgSwapSeed {
  wins: number;
  games: number;
  timeouts: number;
}

export function bgSwapSeed(c: Ctx, size: number, level: number, s: number): BgSwapSeed {
  const cls = c.content.hero.defaultClass;
  const def = c.content.pvp!.battlegrounds.find((b) => b.id === BG_ID)!;
  const g = heroGame({ seed: s, content: c.content, save: { ...heroSave(c, cls, raceFor(c, cls)), level, xp: 0 } });
  const [a, b] = rollTeams(g, new Rng(s), def);
  const group = (side: readonly PvpEnemy[]): PvpEnemy[] => {
    const heal = side.find((p) => p.role === 'heal')!;
    return [heal, ...side.filter((p) => p !== heal).slice(0, size - 1)];
  };
  const A = group(a.slice(1));
  const B = group(b);
  const play = (p: PvpEnemy[], f: PvpEnemy[], k: number): string =>
    newFight({ content: g.content, rng: new Rng(s * 7 + k), party: enemyUnits(g, p, { side: 'party', idOf: (i) => `p${i}` }), foes: enemyUnits(g, f), versus: true, minding: false }).run(600_000);
  const out = [play(A, B, 1), play(B, A, 2)];
  return { wins: out.filter((o) => o === 'win').length, games: 2, timeouts: out.filter((o) => o === 'timeout').length };
}
export const bgSwapAgg = (raws: BgSwapSeed[]) => ({ share: sum(raws.map((r) => r.wins)) / Math.max(1, sum(raws.map((r) => r.games))), timeouts: sum(raws.map((r) => r.timeouts)) });
export type BgSwapResult = ReturnType<typeof bgSwapAgg>;


/** Alterac Valley's seed: `bgSeed` on `bg:1`, the hero of the Horde when asked (its first race that plays the class), `av.bossSeats` set for the seed and put back. */
export function avSeed(c: Ctx, cls: ClassId, n: number, s: number, o: { horde?: boolean; bossSeats?: number; guild?: BgGuildKind; capH?: number } = {}): BgSeed {
  const race = o.horde ? (racesOfSide(c.content, 'horde').find((r) => canPlay(c.content, r.id, cls))?.id ?? raceFor(c, cls)) : undefined;
  const V = CONFIG.bg.av as { bossSeats: number };
  const old = V.bossSeats;
  if (o.bossSeats !== undefined) V.bossSeats = o.bossSeats;
  try {
    return bgSeed(c, AV_LEVEL, cls, n, s, AV_ID, undefined, o.guild, race, o.capH);
  } finally {
    V.bossSeats = old;
  }
}
