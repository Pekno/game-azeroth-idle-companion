/*
 * The measures: the report's expensive computations, cut into units a worker thread runs one at a time. A measure id
 * names a computation and its parameters (`zone:class:Mage`, `dj:18:fair`, `climb:plain`...; the blocks' `needs` list
 * them); `resolveMeasure` turns an id into its unit keys (usually one per seed), the function that plays one unit and the
 * one that puts the units' raws back together in key order. Nothing that is a function crosses a thread: a measure's
 * hooks (the guild's set-up, the members kept online) are named in its params and resolved here, in the worker.
 */
import type { GearQuality } from '../../src/sim/items.ts';
import type { InvitePolicy, RollPolicy, Trait } from '../../src/sim/types.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { instantiate } from '../../src/sim/loot-table.ts';
import { simulateWith, type SimResult } from '../dungeon-routes/simulate.ts';
import {
  CLASS_LENGTHS, DJ_LEVEL, handHero, GEAR_LENGTHS, OFFSPEC_ARMS,
  bossAgg, bossSeed, classGearHero, CLIMB_CAP_H, climbAgg, climbSeed, dungeonAgg, dungeonSeed, gearHero, guildFarmAgg, guildFarmSeed, guildGearAgg, guildGearSeed, makeDoll, mealHero, RAID_SKILLED, RAID_NOOB, SKILLED_GUILD, memo, offSpecAgg, offSpecSeed, offlineAgg, offlineFresh, offlineGuild, offlineRunSeed, offlineSeed, offlineSeriesSeed,
  combatCell, craftSolo, GATHER_CLIMB, raidCraftOpts, repFarmAgg, repFarmSeed, REP_FARM_ARMS, RAID_CRAFT_ARMS, pvpEvenAgg, pvpEvenSeed, pvpGankerAgg, pvpGankerSeed, honorAgg, honorSeed, bgAgg, bgSeed, avSeed, AV_LIGHT_SEEDS, AV_FULL_SEEDS, BG_GUILDS, type BgGuildKind, bgSwapAgg, bgSwapSeed, BG_SEEDS, BG_DJ_MIN, BG_SWAP_SEEDS, WSG_ID, HONOR_ARMS, HONOR_SEEDS, raceFor, raidSeed, raresAgg, raresSeed, PROF_ROWS, profAgg, profSeed, repAgg, repSeed, restockFor, plateauAgg, plateauSeed, setAgg, setSeed, traitRank, veteranSave, veteranGreen, zoneAgg, zoneAtAgg, zoneAtSeed, zoneSeed, sandboxAgg, sandboxSeed,
  calendarNight, type RaidCraftArm, type RepFarmSeed, type BossFight, type ClimbSeed, type Ctx, type GuildFarmSeed, type GuildGearSeed, type PlateauSeed, type BgSeed, type BgSwapSeed, type PvpEvenSeed, type PvpGankerSeed, type HonorArm, type HonorSeed, type DungeonHero, type DungeonRun, type DungeonSeed, type OfflineSeed, type OffSpecSeed, type RaresSeed, type RepSeed, type SetSeed, type TraitRank, type ProfSeed, type ZoneAtSeed, type ZoneRun, type ZoneSeed,
} from './lib.ts';

/** A measure resolved for a Ctx: its units, how to play one, and how to put the units' raws together. */
export interface Resolved {
  /** The unit keys, in the order their raws come back to `agg` (and to the blocks). */
  keys: string[];
  run(key: string): unknown;
  agg(raws: unknown[]): unknown;
}

/** The raws of the measures a block needs, by measure id, each in its units' key order. */
export type Raws = Record<string, unknown[]>;

/** « 1 … N »: the seeds of a measure. */
export const seedKeys = (c: Ctx, count = c.seeds): string[] => Array.from({ length: count }, (_, i) => String(i + 1));

/** The heroes of the outing-length rows. */
export const STEP_HEROES = ['default', 'mage', 'invite'] as const;

/**
 * The bags block's rows: no bag slots (CONFIG.bags.slots 0, the game before the bags), the bags looted on the road only,
 * every slot worn with the vendor's 10-cell bag; then none and worn again with « Rentrer quand le sac est plein » (`…Home`).
 * The hero: BAGS_LEVEL in greens, solo, BAGS_STEPS-step outings.
 */
export const BAG_ROWS = ['none', 'looted', 'worn', 'noneHome', 'wornHome'] as const;
export const BAGS_LEVEL = 29;
export const BAGS_STEPS = 30;
const WORN_CELLS = 10;

/** Plays `run` with the game's bag slots at 0, then puts them back (a worker plays one unit at a time). */
function withoutBags<T>(run: () => T): T {
  const bags = CONFIG.bags as { slots: number };
  const was = bags.slots;
  bags.slots = 0;
  try {
    return run();
  } finally {
    bags.slots = was;
  }
}

const cache = new WeakMap<Ctx, Map<string, Resolved>>();

/** The measure `id` for this Ctx (throws on an id it doesn't know). */
export function resolveMeasure(c: Ctx, id: string): Resolved {
  let m = cache.get(c);
  if (!m) cache.set(c, (m = new Map()));
  let r = m.get(id);
  if (!r) m.set(id, (r = build(c, id)));
  return r;
}

/** The units of the measure, `<measure> <key>` strings aside. */
export const unitKeys = (c: Ctx, id: string): string[] => resolveMeasure(c, id).keys;

/** Plays one unit. */
export const runUnit = (c: Ctx, id: string, key: string): unknown => resolveMeasure(c, id).run(key);

/** The measure's raws, put together. */
export const aggregate = <T>(c: Ctx, id: string, raws: Raws): T => {
  const r = raws[id];
  if (!r) throw new Error(`measure ${id} was not run for this block`);
  return resolveMeasure(c, id).agg(r) as T;
};

/** One seed per unit. */
function perSeed(c: Ctx, run: (seed: number) => unknown, agg: (raws: unknown[]) => unknown, count = c.seeds): Resolved {
  return { keys: seedKeys(c, count), run: (k) => run(Number(k)), agg };
}

/** A zone run whose seeds are units. `mins` is the run's minutes of game time. */
function zoneSeeds(c: Ctx, id: string, policy: InvitePolicy, make: () => ZoneRun, mins = c.zoneMin): Resolved {
  const run = () => memo(c, `zrun:${id}`, make);
  return perSeed(c, (s) => zoneSeed(c, policy, run(), s), (raws) => zoneAgg(raws as ZoneSeed[], mins));
}

/**
 * A chain of zone runs that start from the same doll, one row after the other. Each seed gets a fresh copy of the items
 * (zoneSeed), so no wear carries from a seed or a row to the next (issue #33). The doll is made at the unit, never kept:
 * the chain is the unit, so its result doesn't depend on what ran before it in the thread. Its raw is one list of seeds per row.
 */
function zoneChain(c: Ctx, rows: Array<() => ZoneRun>, makeDollFor: () => ZoneRun['doll'], mins = c.zoneMin): Resolved {
  return {
    keys: ['chain'],
    run: () => {
      const doll = makeDollFor();
      return rows.map((row) => {
        const run = { ...row(), doll };
        return seedKeys(c).map((k) => zoneSeed(c, 'none', run, Number(k)));
      });
    },
    agg: (raws) => (raws[0] as ZoneSeed[][]).map((seeds) => zoneAgg(seeds, mins)),
  };
}

function zoneMeasure(c: Ctx, id: string, a: string[]): Resolved {
  switch (a[0]) {
    case 'solo':
      return zoneSeeds(c, id, 'none', () => ({}));
    case 'shop':
      return zoneSeeds(c, id, 'none', () => ({ pilot: { shop: 'close' } }));
    case 'grouped':
      return zoneSeeds(c, id, 'all', () => ({}));
    // The dungeon's hero in their zone, solo: the zone's XP per hour at that level, to weigh the dungeons' against.
    case 'dj': {
      const level = Number(a[1]);
      return zoneSeeds(c, id, 'none', () => ({ save: a[2] === 'green' ? veteranGreen(c, level)() : veteranSave(c, level) }));
    }
    case 'class':
      return zoneSeeds(c, id, 'none', () => ({ hero: { cls: a[1], race: raceFor(c, a[1]), zone: c.homeZone } }));
    case 'classHome':
      return zoneSeeds(c, id, 'none', () => ({ hero: { cls: a[1], race: raceFor(c, a[1]) } }));
    case 'race':
      return zoneSeeds(c, id, 'none', () => ({ hero: { cls: c.everyRaceClass, race: a[1], zone: c.homeZone } }));
    // Outing lengths, each with supplies for it (half a food per step).
    case 'length': {
      const steps = Number(a[2]);
      const [policy, hero] = ((): [InvitePolicy, ZoneRun['hero']] => {
        if (a[1] === 'mage') return ['none', { cls: 'Mage', race: raceFor(c, 'Mage') }];
        return [a[1] === 'invite' ? 'all' : 'none', undefined];
      })();
      return zoneSeeds(c, id, policy, () => ({ hero, steps, restock: restockFor(steps) }));
    }
    // By gear: a doll of one quality at a level, its three outing lengths one after the other.
    case 'gear': {
      const [level, cls, q] = [Number(a[1]), a[2], a[3] as GearQuality | 'empty'];
      const { save } = gearHero(c, level, cls);
      return zoneChain(
        c,
        GEAR_LENGTHS.map((steps) => () => ({ save, steps, restock: restockFor(steps) })),
        () => (q === 'empty' ? {} : makeDoll(c, cls, level, q)),
      );
    }
    case 'classGear': {
      const cls = a[1];
      const { save } = classGearHero(c, cls);
      return zoneChain(
        c,
        CLASS_LENGTHS.map((steps) => () => ({ save, steps, restock: restockFor(steps) })),
        () => makeDoll(c, cls, c.classLevel, 'green'),
      );
    }
    // Bags: a hero at BAGS_LEVEL in greens on long outings, without bag slots, with the bags looted, with every slot worn.
    case 'bags': {
      const row = a[1] as (typeof BAG_ROWS)[number];
      if (!BAG_ROWS.includes(row)) throw new Error(`unknown bags row ${a[1]}`);
      const sold = c.content.merchant.bags.find((b) => c.content.items[b.item]?.slots === WORN_CELLS);
      if (row.startsWith('worn') && !sold) throw new Error(`the vendor sells no ${WORN_CELLS}-cell bag`);
      const r = zoneSeeds(
        c,
        id,
        'none',
        () => {
          const save = veteranGreen(c, BAGS_LEVEL)();
          if (row.startsWith('worn')) save.bags = Array.from({ length: CONFIG.bags.slots }, () => instantiate(c.content, sold!.item)!);
          save.hearthWhenFull = row.endsWith('Home');
          return { save, steps: BAGS_STEPS, restock: restockFor(BAGS_STEPS), minutes: c.bagsMin };
        },
        c.bagsMin,
      );
      return row.startsWith('none') ? { ...r, run: (k) => withoutBags(() => r.run(k)) } : r;
    }
    // Meals: a hero at a level in greens, each food tier they can carry in turn on the same doll.
    case 'meal': {
      const level = Number(a[1]);
      const hero = mealHero(c, level);
      return zoneChain(
        c,
        hero.tiers.map((tier) => () => {
          const at = { ...hero.save.supplyLevel, food: tier.level, drink: hero.drinkAt(tier.level) };
          return { save: { ...hero.save, supplyLevel: { ...at }, supplyPick: { ...at } }, pilot: { shop: 'close' }, minutes: c.mealsMin };
        }),
        () => makeDoll(c, c.content.hero.defaultClass, level, 'green'),
        c.mealsMin,
      );
    }
    default:
      throw new Error(`unknown zone measure ${id}`);
  }
}

/** The hero and run of a `dj:<level>:<variant>` measure. */
export function djPlan(c: Ctx, level: number, variant: string): { hero: DungeonHero; policy: RollPolicy; run: DungeonRun } {
  // « <variant>-m30 »: the same block with every stranger at mastery 30 (the noob band), « -m75 » (the skilled band).
  const band = /^(.*)-m(\d+)$/.exec(variant);
  if (band) {
    const plan = djPlan(c, level, band[1]);
    return { ...plan, run: { ...plan.run, mastery: Number(band[2]) } };
  }
  const hero: DungeonHero = variant === 'green' ? { level, doll: 'green' } : variant === 'blue' ? { level, doll: 'blue' } : { level };
  switch (variant) {
    case 'fair':
    case 'green':
    case 'blue':
      return { hero, policy: 'fair', run: {} };
    case 'aggressive':
      return { hero, policy: 'aggressive', run: {} };
    // The hand arm and its twin (issue #483): a Voleur (the lowest level where a class holds an interrupt and an emergency line), played with no click, then by a bot that clicks.
    case 'rogue':
      return { hero: handHero(c), policy: 'fair', run: {} };
    case 'rogue-hand':
      return { hero: handHero(c), policy: 'fair', run: { hand: true } };
    // The guild run against the finder's strangers: nobody recruited, four online members of the right roles against no guild at all.
    case 'strangers':
      return { hero, policy: 'fair', run: { recruit: false, guild: false } };
    case 'guild':
      return { hero, policy: 'fair', run: { recruit: false, guild: false, setup: 'fullGuild', each: 'keepOnline' } };
    // The guild's economy over --guildHours: the pilot recruits and buys at the registrar as soon as it can.
    case 'economy':
      return { hero, policy: 'fair', run: { minutes: c.guildHours * 60 } };
    // The same hours with the pilot's recruiting and training on (the renown block): invites the applicants and the contacts, trains the lowest.
    case 'renown':
      return { hero, policy: 'fair', run: { minutes: c.guildHours * 60, renown: true } };
    default:
      throw new Error(`unknown dungeon variant ${variant}`);
  }
}

function build(c: Ctx, id: string): Resolved {
  const a = id.split(':');
  const kind = a.shift()!;
  switch (kind) {
    case 'zone':
      return zoneMeasure(c, id, a);
    case 'dj': {
      const { hero, policy, run } = djPlan(c, Number(a[0]), a[1]);
      const minutes = run.minutes ?? c.djMin;
      return perSeed(c, (s) => dungeonSeed(c, hero, policy, run, s), (raws) => dungeonAgg(raws as DungeonSeed[], policy, minutes));
    }
    // The strangers' traits by the hero's rank, 20 000 each: one unit a rank.
    // One new tag's probe: random dungeons whose strangers all carry exactly that tag (« none »: no tag), recruiting nothing (traits:tag:<tag>).
    case 'traits': {
      if (a[0] === 'tag') {
        const tag = a[1] === 'none' ? [] : [a[1] as Trait];
        const run: DungeonRun = { minutes: c.tagMin, recruit: false, guild: false, traits: tag };
        const hero: DungeonHero = { level: DJ_LEVEL };
        return perSeed(c, (s) => dungeonSeed(c, hero, 'fair', run, s), (raws) => dungeonAgg(raws as DungeonSeed[], 'fair', c.tagMin));
      }
      const zone = a[0] === 'road';
      return { keys: CONFIG.rep.ranks.map((_, i) => String(i)), run: (k) => traitRank(c, zone, Number(k)), agg: (raws) => raws as TraitRank[] };
    }
    // The guild calendar's raid night, one seed a unit (calendarNight).
    case 'calendar':
      return perSeed(c, (s) => calendarNight(c, s), (raws) => raws);
    case 'set':
      return perSeed(c, (s) => setSeed(c, a[0] === 'wish', s), (raws) => setAgg(c, raws as Array<SetSeed | null>));
    case 'plateau':
      return perSeed(c, (s) => plateauSeed(c, s), (raws) => plateauAgg(raws as PlateauSeed[]), c.plateauSeeds);
    case 'rep':
      return perSeed(c, (s) => repSeed(c, s), (raws) => repAgg(c, raws as Array<RepSeed | null>));
    case 'rares':
      return perSeed(c, (s) => raresSeed(c, s), (raws) => raresAgg(c, raws as Array<RaresSeed | null>));
    case 'prof': {
      const row = PROF_ROWS.find((x) => x.id === a[0]);
      if (!row) throw new Error(`unknown professions row ${a[0]}`);
      return perSeed(c, (s) => profSeed(c, row, s), (raws) => profAgg(raws as ProfSeed[], c.profMin));
    }
    case 'zoneAt': {
      const z = c.content.zones.find((x) => x.id === a.join(':'));
      if (!z) throw new Error(`unknown zone ${a.join(':')}`);
      return perSeed(c, (s) => zoneAtSeed(c, z, s), (raws) => zoneAtAgg(c, z, raws as ZoneAtSeed[]));
    }
    // The members' gear against the curve over a long run, a seed a unit (guildGear).
    case 'guildFarm':
      return perSeed(c, (s) => guildFarmSeed(c, s), (raws) => guildFarmAgg(raws as GuildFarmSeed[]));
    case 'guildGear':
      return perSeed(c, (s) => guildGearSeed(c, s), (raws) => guildGearAgg(raws as GuildGearSeed[]));
    case 'climb':
      // `dungeons`: the plain climb that also queues for random dungeons; `moments`: the plain climb whose pilot answers the road moments well (#482); `gather`: Mining + Herbalism, ranking up at the Town; `shop`: its control, the same hero with no profession and the Town open.
      return perSeed(c, (s) => climbSeed(c, s, CLIMB_CAP_H, a[0] === 'mount', { gather: a[0] === 'gather' ? GATHER_CLIMB : [], innShop: a[0] === 'gather' || a[0] === 'shop', dungeons: a[0] === 'dungeons', ...(a[0] === 'moments' ? { moments: 'well' as const } : {}) }), (raws) => climbAgg(raws as ClimbSeed[]), c.climbSeeds);
    case 'raid': {
      const def = a[0] === 'all' ? c.content.raids.find((r) => r.id === a.slice(1).join(':')) : c.raid;
      if (!def) throw new Error(`unknown raid for ${id}`);
      const rule = a[0] === 'master' ? 'master' : 'dkp';
      return perSeed(c, (s) => raidSeed(c, def, a[0] === 'half', rule, s, a[0] === 'skilled' ? RAID_SKILLED : a[0] === 'noob' ? RAID_NOOB : undefined, c.rank > 0 ? { rank: c.rank } : {}), (raws) => raws);
    }
    case 'offline': {
      const seeds = seedKeys(c);
      const fresh = [1, 2, 3, 4];
      return {
        keys: [...seeds, ...fresh.map((f) => `f${f}`), 'guild'],
        run: (k) => (k === 'guild' ? offlineGuild(c) : k.startsWith('f') ? offlineFresh(c, Number(k.slice(1))) : offlineSeed(c, Number(k))),
        agg: (raws) => offlineAgg(c, raws.slice(0, seeds.length) as OfflineSeed[], raws.slice(seeds.length, seeds.length + fresh.length) as number[], raws[raws.length - 1] as ReturnType<typeof offlineGuild>),
      };
    }
    // The offline dungeons (R4): one absence at a level (offrun:<level>:<share>:<rolls>) and several one after the other from 41 (offseries:<share>:<rolls>), a seed a unit.
    case 'offrun':
      return perSeed(c, (s) => offlineRunSeed(c, Number(a[0]), Number(a[1]), a[2] as RollPolicy, s), (raws) => raws);
    case 'offseries':
      return perSeed(c, (s) => offlineSeriesSeed(c, Number(a[0]), a[1] as RollPolicy, s), (raws) => raws);
    case 'offspec': {
      const arm = OFFSPEC_ARMS.find((x) => x.id === a[0]);
      if (!arm) throw new Error(`unknown off-spec arm ${a[0]}`);
      return perSeed(c, (s) => offSpecSeed(c, arm.spec, arm.seat, s), (raws) => offSpecAgg(raws as OffSpecSeed[]));
    }
    // The combat block: one class at one level a unit (combat:<level>:<class>).
    case 'combat':
      return { keys: ['cell'], run: () => combatCell(c, a[1] as never, Number(a[0])), agg: (raws) => raws[0] };
    // The builds block: one class in one role on one variant at one level a unit (build:<level>:<class>:<role>:<variant>, « x » for no talent).
    case 'build':
      return { keys: ['cell'], run: () => combatCell(c, a[1] as never, Number(a[0]), undefined, { role: a[2] as never, variant: a[3] === 'x' ? null : Number(a[3]) }), agg: (raws) => raws[0] };
    // The pvp block: the even fights of a class at a level (pvp:even:<level>:<class>) and the ganker at a hero level (pvp:ganker:<level>), a seed a unit.
    case 'pvp': {
      if (a[0] === 'even') return perSeed(c, (s) => pvpEvenSeed(c, a[2] as never, Number(a[1]), s), (raws) => pvpEvenAgg(raws as PvpEvenSeed[]), c.pvpSeeds);
      if (a[0] === 'ganker') return perSeed(c, (s) => pvpGankerSeed(c, Number(a[1]), s), (raws) => pvpGankerAgg(raws as PvpGankerSeed[]), c.pvpSeeds);
      throw new Error(`unknown pvp measure ${id}`);
    }
    // The honor block: a level 60 on the road of an arm (honor:<arm>), a seed a unit.
    case 'honor': {
      if (!HONOR_ARMS.includes(a[0] as HonorArm)) throw new Error(`unknown honor arm ${a[0]}`);
      return perSeed(c, (s) => honorSeed(c, a[0] as HonorArm, s), (raws) => honorAgg(c, raws as HonorSeed[]), HONOR_SEEDS);
    }
    // The battleground block: a hero's matches (bg:<level>:<class>:<matches>, a seed a unit) and the side-swap check (bgswap:<size>:<level>).
    case 'bg':
      return perSeed(c, (s) => bgSeed(c, Number(a[0]), a[1] as never, Number(a[2]), s, undefined, undefined, a[3] as never), (raws) => bgAgg(raws as BgSeed[]), BG_SEEDS);
    // A bg guild's random dungeons at 60 (bgdj:<level>:<kind>), BG_DJ_MIN game minutes a seed, the finder's pick, queue and road included.
    case 'bgdj': {
      const gk = a[1] as BgGuildKind;
      if (!(gk in BG_GUILDS)) throw new Error(`unknown bg dungeon unit ${id}`);
      const level = Number(a[0]);
      return perSeed(c, (s) => dungeonSeed(c, { level, doll: 'green' }, 'fair', { minutes: BG_DJ_MIN, recruit: false, guild: false, setup: 'bgGuild', guildKind: gk, each: 'keepOnline' }, s), (raws) => dungeonAgg(raws as DungeonSeed[], 'fair', BG_DJ_MIN), BG_SEEDS);
    }
    // Warsong Gulch's rows: wsg:<level>:<class>:<matches>[:m<pvp Maîtrise>|:<kind>], the same seed on the other battleground.
    case 'wsg': {
      if (a[3] && !a[3].startsWith('m') && !(a[3] in BG_GUILDS)) throw new Error(`unknown Warsong unit ${id}`);
      const kind = a[3] && a[3] in BG_GUILDS ? (a[3] as BgGuildKind) : undefined;
      const mastery = a[3] && !kind ? Number(a[3].slice(1)) : undefined;
      return perSeed(c, (s) => bgSeed(c, Number(a[0]), a[1] as never, Number(a[2]), s, WSG_ID, mastery, kind), (raws) => bgAgg(raws as BgSeed[]), BG_SEEDS);
    }
    // Alterac Valley's rows: av:<class>:<matches>:<alliance|horde>[:seats<n>|:<kind>], the hero at 60 on bg:1; the light block 2 seeds, a `seats` row (the full block) 8.
    case 'av': {
      if (a[2] !== 'alliance' && a[2] !== 'horde') throw new Error(`unknown Alterac Valley unit ${id}`);
      if (a[3] && a[3] in BG_GUILDS) {
        const guild = a[3] as BgGuildKind;
        return perSeed(c, (s) => avSeed(c, a[0] as never, Number(a[1]), s, { horde: a[2] === 'horde', guild }), (raws) => bgAgg(raws as BgSeed[]), AV_FULL_SEEDS);
      }
      if (a[3] && !/^seats\d+$/.test(a[3])) throw new Error(`unknown Alterac Valley unit ${id}`);
      const seats = a[3] ? Number(a[3].replace('seats', '')) : undefined;
      return perSeed(c, (s) => avSeed(c, a[0] as never, Number(a[1]), s, { horde: a[2] === 'horde', bossSeats: seats }), (raws) => bgAgg(raws as BgSeed[]), seats === undefined ? AV_LIGHT_SEEDS : AV_FULL_SEEDS);
    }
    case 'bgswap':
      return perSeed(c, (s) => bgSwapSeed(c, Number(a[0]), Number(a[1]), s), (raws) => bgSwapAgg(raws as BgSwapSeed[]), BG_SWAP_SEEDS);
    // The bosses block: one fight of every boss, a unit an instance and a seed (« <instance id>|<seed> »).
    case 'bosses': {
      // (A raid's seeds are played twice: by the average guild (the key as it always was) and the skilled one, « <raid id>@80|<seed> ».)
      const keys = [...c.content.dungeons, ...c.content.raids].flatMap((d) => seedKeys(c, c.bossSeeds).map((s) => ({ inst: d.id, seed: Number(s), skilled: false })));
      keys.push(...c.content.raids.flatMap((d) => seedKeys(c, c.bossSeeds).map((s) => ({ inst: d.id, seed: Number(s), skilled: true }))));
      return {
        keys: keys.map((k) => `${k.inst}${k.skilled ? `@${SKILLED_GUILD}` : ''}|${k.seed}`),
        run: (k) => {
          const [at, seed] = [k.slice(0, k.lastIndexOf('|')), Number(k.slice(k.lastIndexOf('|') + 1))];
          const skilled = at.endsWith(`@${SKILLED_GUILD}`);
          const inst = skilled ? at.slice(0, -`@${SKILLED_GUILD}`.length) : at;
          const raid = c.content.raids.find((r) => r.id === inst);
          return bossSeed(c, raid ?? c.content.dungeons.find((d) => d.id === inst)!, !!raid, seed, skilled ? SKILLED_GUILD : 50);
        },
        agg: (raws) => bossAgg(c, raws as BossFight[][], keys),
      };
    }
    // The routes block: one run of an instance's route a unit (« <instance id>|<seed> »), its raws grouped by instance in world order.
    case 'routes': {
      const keys = [
        ...c.content.dungeons.flatMap((d) => seedKeys(c, c.routeRuns).map((s) => `${d.id}|${s}`)),
        ...c.content.raids.flatMap((d) => seedKeys(c, c.routeRaidRuns).map((s) => `${d.id}|${s}`)),
        // (The raids again with the skilled guild: « <raid id>@80|<seed> ».)
        ...c.content.raids.flatMap((d) => seedKeys(c, c.routeRaidRuns).map((s) => `${d.id}@${SKILLED_GUILD}|${s}`)),
      ];
      const instOf = (k: string) => k.slice(0, k.lastIndexOf('|'));
      const skilledSuffix = `@${SKILLED_GUILD}`;
      return {
        keys,
        run: (k) => {
          const at = instOf(k);
          const skilled = at.endsWith(skilledSuffix);
          const r = simulateWith(c, skilled ? at.slice(0, -skilledSuffix.length) : at, { runs: 1, seed: Number(k.slice(k.lastIndexOf('|') + 1)), ...(skilled ? { mastery: SKILLED_GUILD } : {}) });
          return skilled ? { ...r, mastery: SKILLED_GUILD } : r;
        },
        agg: (raws) => {
          const by = new Map<string, SimResult[]>();
          keys.forEach((k, i) => by.set(instOf(k), [...(by.get(instOf(k)) ?? []), raws[i] as SimResult]));
          return [...by.values()];
        },
      };
    }
    // The reputation block: a farm arm a seed (repfarm:<arm id>), a class at the cap in blue or crafted (craftsolo:<class>:<blue|crafted>), a raid arm a seed (craftraid:<arm>:<raid id>).
    case 'repfarm': {
      const arm = REP_FARM_ARMS.find((x) => x.id === a[0]);
      if (!arm) throw new Error(`unknown farm arm ${a[0]}`);
      return perSeed(c, (s) => repFarmSeed(c, arm, s), (raws) => repFarmAgg(raws as RepFarmSeed[]), c.craftSeeds);
    }
    case 'craftsolo':
      return { keys: ['cell'], run: () => craftSolo(c, a[0] as never, a[1] === 'crafted'), agg: (raws) => raws[0] };
    case 'craftraid': {
      const arm = a[0] as RaidCraftArm;
      const def = c.content.raids.find((r) => r.id === a.slice(1).join(':'));
      if (!RAID_CRAFT_ARMS.includes(arm) || !def) throw new Error(`unknown craft raid measure ${id}`);
      return perSeed(c, (s) => raidSeed(c, def, false, 'dkp', s, undefined, raidCraftOpts(c, def, arm)), (raws) => raws, c.craftSeeds);
    }
    case 'sandbox':
      return sandboxMeasure(c);
    default:
      throw new Error(`unknown measure ${id}`);
  }
}

/* ---------- the sandbox ---------- */

/** The sandbox's one measure (`sandbox`): its seeds are the units, what they play is in the args (sandbox.ts). */
function sandboxMeasure(c: Ctx): Resolved {
  const count = Number(c.args['sb.seeds'] ?? c.seeds);
  return perSeed(c, (s) => sandboxSeed(c, s), (raws) => sandboxAgg(c, raws), count);
}

/** Every measure id a Ctx's blocks could need is built on demand; this lists the kinds, for the guard test. */
export const MEASURE_KINDS = ['zone', 'dj', 'traits', 'calendar', 'set', 'plateau', 'rep', 'rares', 'zoneAt', 'climb', 'raid', 'offline', 'offrun', 'offseries', 'guildGear', 'guildFarm', 'offspec', 'prof', 'combat', 'build', 'pvp', 'honor', 'bg', 'av', 'bgdj', 'bgswap', 'bosses', 'routes', 'repfarm', 'craftsolo', 'craftraid', 'sandbox'] as const;
