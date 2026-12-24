/*
 * The report's blocks, in the order it prints them. A block names the measures it needs (measures.ts: the per-seed units
 * the runner plays on its workers) and renders them: it puts the seeds back together in seed order and writes, through
 * `out`, the text lines the CLI prints, the numbers worth comparing between two runs (metrics, keyed so that they line
 * up: report.ts) and the curves.
 *
 * A new balance number goes in its block with `out.metric`; a new seed loop becomes a measure's units.
 */
import { CONFIG } from '../../src/sim/config.ts';
import { killHonor } from '../../src/sim/honor.ts';
import { expectedDrops } from '../../src/sim/loot-table.ts';
import { classRoles, playableClasses, soloStyle } from '../../src/sim/hero.ts';
import { buildCount } from '../../src/sim/talents.ts';
import { MAX_PLACES } from '../../src/sim/guild.ts';
import { recommendedGs } from '../../src/sim/levels.ts';
import { raidRec } from '../../src/sim/raid.ts';
import { NAXX_ID, NAXX_WINGS, stageLabel, stageNumbers, stageShare, tierLabel, TIER_SHARE } from './tier-gear.ts';
import { goodRank, tabardName } from '../../src/sim/reputation.ts';
import { collectionGold, zoneRares } from '../../src/sim/rares.ts';
import { durationText, money } from '../../src/sim/text.ts';
import { GOOD_TRAITS, type ClassId, type Role, type RollPolicy, type Trait } from '../../src/sim/types.ts';

import { startZoneFor } from '../../src/content/index.ts';
import type { EntityRef, GroupPart, Metric, Series } from './report.ts';
import { stats } from './report.ts';
import {
  CLASS_LENGTHS, DJ_LEVEL, HAND_CLASS, CLIMB_CAP_H, FEAR_MS, NEW_TAGS, RAID_NOOB, RAID_SKILLED, SKILLED_GUILD, DOLLS, FARM_HOURS, GUILD_GEAR_EVERY, GUILD_GEAR_HOURS, PROF_ROWS, PVP_EVEN_LEVELS, PVP_GANKER_LEVELS, profHero, GEAR_LENGTHS, LENGTHS, MILESTONES, OFFSPEC_ARMS, OFFLINE_LEVEL, BRACKETS, CLASSIC_REF,
  avg, sum, halfwayLevel, classGearHero, classGearZone, climbRates, dungeonLines, gearClasses, guildPriceRows, gearHero, gearProbe, heroGame, raidGame, guildPrices, itemsAll, itemsText, lifeText, lowRaresZone, makeDoll, mealHero, milestoneText, minPerLevel, n, pct, perHour, raceFor, range, reachText, repText, rosterText, sinksText, tableZones,
  momentsMargin, MAX, BG_CAP_H, type BossesResult, type CalendarNight, type ClimbResult, type CombatCell, type PvpBracket, type PvpEvenResult, type PvpGankerResult, type HonorResult, HONOR_ARMS, HONOR_RANK_WEEKS, HONOR_SEEDS, HONOR_HOURS, HONOR_WEEK_HOURS, honorZone, type Ctx, type DungeonResult, type GaveUpTally, type GuildFarmResult, type GuildGearResult, type OfflineResult, type OfflineSide, type OffSpecResult, type ProfResult, type RaidWeek, type RaresResult, type RepResult, type SetResult, type TraitRank, type ZoneAtResult, type ZoneResult,
  OFFRUN_LEVELS, OFFSERIES_ABSENCES, OFFSERIES_LEVEL, type OfflineRunSeed, type OfflineSeriesSeed,
  DOLL_LEVELS, CRAFT_SOLO_CLASSES, GATHER_CLIMB, questRepOf, KIT_MIN_LEVEL, KIT_TYPES, RAID_CRAFT_ARMS, RAID_SCHOOL, REP_FARM_ARMS, REP_RANKS, craftRaids, kitOf,
  type CraftSoloSeed, type RaidCraftArm, type RepFarmResult,
  AV_BOSS_SEATS, AV_FULL_SEEDS, AV_GUILD_KINDS, AV_LEVEL, AV_LIGHT_SEEDS, BG_DJ_MIN, BG_FULL_MATCHES, BG_GUILDS, type BgGuildKind, BG_LEVELS, WSG_LEVELS, WSG_LIGHT_LEVELS, WSG_MASTERIES, BG_LIGHT_CLASSES, BG_LIGHT_LEVELS, BG_ROAD_NOTE, BG_SWAP_LEVELS, BG_SWAP_SIZES, type BgResult, type BgSwapResult,
} from './lib.ts';
import type { PlateauResult } from './lib.ts';
import { aggregate, BAG_ROWS, BAGS_LEVEL, BAGS_STEPS, STEP_HEROES, type Raws } from './measures.ts';
import type { SimResult } from '../dungeon-routes/simulate.ts';

/** What a metric call may say beyond its number: its unit, its target, and where it sits (report.ts `Metric`). */
export interface MetricOpts {
  unit?: string;
  target?: number;
  noisy?: boolean;
  /** Its column in its row, or its short name in its category. */
  col?: string;
  /** One of the block's key numbers; a string is its tile's caption (« fastest class »). */
  headline?: boolean | string;
  /** Overrides the categories of the enclosing `group` scopes. */
  group?: GroupPart[];
  /** Overrides the row of the enclosing `row` scope. */
  row?: EntityRef;
}

/** What a block writes to: the report's text, and what is worth comparing in it. */
export interface Out {
  /** One line of the report, as the CLI prints it (a leading `\n` is a blank line before it). */
  line(text: string): void;
  /** A number: a per-seed array gives the mean with its spread and count (report.ts `stats`). */
  metric(key: string, label: string, value: number | readonly number[], o?: MetricOpts): void;
  series(s: Series): void;
  /** A category: the metrics written in `fn` sit in it (nestable: the outer ones come first). */
  group(part: GroupPart, fn: () => void): void;
  /** A row of the current category's table: the metrics written in `fn` are its columns. */
  row(ref: EntityRef, fn: () => void): void;
}

export interface BlockDef {
  id: string;
  title: string;
  /** The CLI options that shape it (options.ts). */
  flags: string[];
  /** The measures it needs (measures.ts ids), in the order they are worth running; none when its flag leaves it out. */
  needs(c: Ctx): string[];
  render(c: Ctx, raws: Raws, out: Out): void;
}

/** A collector for `Out`: the lines, metrics and series a render wrote. */
export function collector(onLine?: (text: string) => void) {
  const lines: string[] = [];
  const metrics: Metric[] = [];
  const series: Series[] = [];
  const path: GroupPart[] = [];
  let current: EntityRef | undefined;
  const out: Out = {
    line(text) {
      lines.push(text);
      onLine?.(text);
    },
    metric(key, label, value, o = {}) {
      const base = typeof value === 'number' ? { value } : stats(value);
      const group = o.group ?? (path.length ? [...path] : undefined);
      const row = o.row ?? current;
      metrics.push({
        key, label, ...(o.unit ? { unit: o.unit } : {}), ...base, ...(o.target !== undefined ? { target: o.target } : {}), ...(o.noisy ? { noisy: true } : {}),
        ...(group ? { group } : {}), ...(row ? { row } : {}), ...(o.col ? { col: o.col } : {}), ...(o.headline ? { headline: o.headline } : {}),
      });
    },
    series(s) {
      series.push(s);
    },
    group(part, fn) {
      path.push(part);
      try {
        fn();
      } finally {
        path.pop();
      }
    },
    row(ref, fn) {
      const before = current;
      current = ref;
      try {
        fn();
      } finally {
        current = before;
      }
    },
  };
  return { out, lines, metrics, series };
}

/** A key piece: lower case, no accents, anything else an underscore. */
export const slug = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

/** A class as a row or a category. */
const classRef = (id: ClassId, label?: string): EntityRef => ({ kind: 'class', id, ...(label ? { label } : {}) });
/** A row or category that is none of the game's things: a variant, a hero, a policy of the block. */
const otherRef = (id: string, label: string): EntityRef => ({ kind: 'other', id, label });
const raidRef = (c: Ctx, id: string): EntityRef => ({ kind: 'raid', id, label: c.content.raids.find((r) => r.id === id)?.name ?? id });
/** The standard deviation of the seeds (n − 1). */
const sdOf = (xs: readonly number[]): number => stats(xs).sd ?? 0;
const dungeonRef = (c: Ctx, id: string): EntityRef => ({ kind: 'dungeon', id, label: c.content.dungeons.find((d) => d.id === id)?.name ?? id });
/** The lowest and the highest of `xs` by `f` (what the headline tiles show), one when there is one. */
const extremes = <T>(xs: readonly T[], f: (x: T) => number): T[] => {
  const sorted = [...xs].sort((a, b) => f(a) - f(b));
  return sorted.length > 1 ? [sorted[0], sorted[sorted.length - 1]] : sorted;
};
/** The headline captions of the lowest and the highest of `xs` by `f`: « slowest class », « fastest class ». */
const extremeCaptions = <T>(xs: readonly T[], f: (x: T) => number, low: string, high: string): Map<T, string> => {
  const [lo, hi] = extremes(xs, f);
  const m = new Map<T, string>();
  if (lo !== undefined) m.set(lo, low);
  if (hi !== undefined) m.set(hi, high);
  return m;
};

const zoneName = (c: Ctx, id: string) => c.content.zones.find((z) => z.id === id)?.name ?? id;
const classes = (c: Ctx): ClassId[] => playableClasses(c.content);
/** The rows of the builds block: every class in each of its roles with no talent (variant null), then on each of that role's builds. */
const buildRows = (c: Ctx): Array<{ cls: ClassId; role: Role; variant: number | null }> =>
  classes(c).flatMap((cls) => classRoles(c.content, cls).flatMap((role) => [null, ...Array.from({ length: buildCount(c.content, cls, role) }, (_, v) => v)].map((variant) => ({ cls, role, variant }))));
const pctText = (share: number): string => `${Math.round(share * 100)} %`;

/**
 * The metrics of a zone run: `p.levelPerMin`, `p.xpMin`, `p.goldH` per seed, the shares and the road's events (their
 * columns name no subject: the enclosing category or row says it). `heads` lists the suffixes that are headlines.
 */
function zoneMetrics(out: Out, p: string, label: string, r: ZoneResult, mins: number, heads: readonly string[] = []): void {
  const h = (k: string) => heads.includes(k);
  out.metric(`${p}.levelPerMin`, `${label}: level per minute`, r.rates, { unit: 'level/min', col: 'level/min', headline: h('levelPerMin') });
  out.metric(`${p}.xpMin`, `${label}: XP per minute`, r.points, { unit: 'XP/min', col: 'XP/min', headline: h('xpMin') });
  out.metric(`${p}.goldH`, `${label}: gold earned per hour`, r.gross.map((g) => g / (mins / 60)), { unit: 'copper/h', col: 'gold/h', headline: h('goldH') });
  out.metric(`${p}.sinks`, `${label}: supplies + repairs, share of the gold earned`, r.sinks, { unit: 'share', col: 'sinks share', headline: h('sinks') });
  out.metric(`${p}.deaths10`, `${label}: deaths per 10 min`, r.deaths, { unit: '/10 min', col: 'deaths /10 min', headline: h('deaths10') });
  out.metric(`${p}.retreats10`, `${label}: retreats per 10 min`, r.retreats, { unit: '/10 min', col: 'retreats /10 min' });
}

const kindsText = (r: { incidentKinds: Record<string, number> }) => Object.entries(r.incidentKinds).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(' · ');

/** The metrics of a dungeon block (in the category of its gear); `heads` as for zoneMetrics. */
function djMetrics(out: Out, p: string, label: string, r: DungeonResult, heads: readonly string[] = []): void {
  const h = (k: string) => heads.includes(k);
  out.metric(`${p}.runsH`, `${label}: runs completed per hour`, r.runs, { unit: 'runs/h', col: 'runs/h', headline: h('runsH') });
  out.metric(`${p}.wipesPerRun`, `${label}: wipes per run`, r.wipes, { unit: 'wipes/run', col: 'wipes/run', headline: h('wipesPerRun') });
  out.metric(`${p}.rezPerRun`, `${label}: battle rezzes per run`, r.rezzes, { unit: 'rez/run', col: 'rez/run' });
  out.metric(`${p}.gaveUp`, `${label}: runs where the group gave up`, r.gaveUp, { unit: 'share', col: 'gave up', headline: h('gaveUp') });
  out.metric(`${p}.xpMin`, `${label}: XP per minute`, r.points.map((x) => x / 60), { unit: 'XP/min', col: 'XP/min', headline: h('xpMin') });
  out.metric(`${p}.levelsH`, `${label}: levels per hour`, r.xp, { unit: 'level/h', col: 'levels/h', headline: h('levelsH') });
  out.metric(`${p}.goldH`, `${label}: gold per hour, repairs counted as spent`, r.gold, { unit: 'copper/h', col: 'gold/h', headline: h('goldH') });
  out.metric(`${p}.fightS`, `${label}: seconds a fight lasts`, r.fightS, { unit: 's', col: 'fight (s)', headline: h('fightS') });
  out.metric(`${p}.heroShare`, `${label}: the hero's share of the group's damage`, r.heroShare, { unit: 'share', col: "hero's DPS share", headline: h('heroShare') });
  out.metric(`${p}.kicks`, `${label}: kicked from the group`, r.kicks, { col: 'kicked', headline: h('kicks') });
  out.metric(`${p}.votes`, `${label}: votes against the hero`, r.votes, { col: 'votes against', headline: h('votes') });
  out.metric(`${p}.incidents`, `${label}: incidents per run`, r.incidents, { col: 'incidents/run', headline: h('incidents') });
  for (const k of Object.keys(r.incidentKinds) as (keyof typeof r.incidentKinds)[]) out.metric(`${p}.incidents.${k}`, `${label}: ${k} incidents per run`, r.incidentKinds[k], { col: `${k} incidents/run` });
  out.metric(`${p}.prime`, `${label}: runs with the group's bonus`, r.prime, { unit: 'share', col: 'bonus runs', headline: h('prime') });
  out.metric(`${p}.patience`, `${label}: patience at the end`, r.patience, { col: 'patience', headline: h('patience') });
  out.metric(`${p}.repairsPerRun`, `${label}: repairs per run`, r.repairs, { unit: 'copper', col: 'repairs/run', headline: h('repairsPerRun') });
  out.metric(`${p}.wipeCost`, `${label}: a wipe's repairs`, r.wipeCost, { unit: 'copper', col: 'wipe cost', headline: h('wipeCost') });
  out.metric(`${p}.chest`, `${label}: the end chest`, r.chest, { unit: 'copper', col: 'end chest', headline: h('chest') });
  out.metric(`${p}.itemsH`, `${label}: items won per hour (not gray)`, itemsAll(r.won), { unit: 'items/h', col: 'items/h', headline: h('itemsH') });
  out.metric(`${p}.blueH`, `${label}: blue items won per hour`, r.won.blue, { unit: 'items/h', col: 'blues/h', headline: h('blueH') });
  out.metric(`${p}.repEnd`, `${label}: reputation at the end`, r.repEnd, { col: 'reputation', headline: h('repEnd') });
}

/**
 * The dungeon blocks' skill bands: the usual run (the strangers at 50 on average, the bell of the names) and the same run with every
 * stranger forced to mastery 30 and to 75 (the `-m30` and `-m75` variants, measures.ts djPlan). The deaths per run (the people fallen in
 * the fights), the strangers who left a run, and the avoid rate (the area spells' reach by people who could move out, those who did).
 */
const BAND_LOW = 30;
const BAND_HIGH = 75;
type Band = readonly [label: string, mastery: number, r: DungeonResult];

function bandLines(out: Out, label: string, bands: readonly Band[]): void {
  out.line(`  by skill band (${label}; the usual run's strangers are 50 on average): runs/h · wipes per run · deaths per run · strangers leaving a run · area spells avoided (of the people they reached who could move out)`);
  for (const [name, , r] of bands) {
    out.line(`    ${name.padEnd(18)} ${n(avg(r.runs))} runs/h · ${avg(r.wipes).toFixed(2)} wipes · ${r.deaths.toFixed(2)} deaths · ${r.leavings.toFixed(2)} leaving · avoided ${Number.isNaN(r.avoidRate) ? '–' : pct(r.avoidRate)}`);
  }
}

/** The bands' metrics (`<p>.band<mastery>.…`), in their own category; the usual run is band 50. */
function bandMetrics(out: Out, p: string, label: string, bands: readonly Band[]): void {
  out.group('By skill band', () => {
    for (const [name, m, r] of bands) {
      out.row(otherRef(`mastery${m}`, name), () => {
        out.metric(`${p}.band${m}.runsH`, `${label}, strangers at ${m}: runs per hour`, r.runs, { unit: 'runs/h', col: 'runs/h' });
        out.metric(`${p}.band${m}.wipesPerRun`, `${label}, strangers at ${m}: wipes per run`, r.wipes, { unit: 'wipes/run', col: 'wipes/run', headline: true });
        out.metric(`${p}.band${m}.deathsPerRun`, `${label}, strangers at ${m}: deaths per run`, r.deathsBy, { unit: 'deaths/run', col: 'deaths/run', headline: true });
        out.metric(`${p}.band${m}.leavings`, `${label}, strangers at ${m}: strangers leaving a run`, r.leavingsBy, { unit: 'leavings/run', col: 'leavings/run' });
        if (!Number.isNaN(r.avoidRate)) out.metric(`${p}.band${m}.avoidRate`, `${label}, strangers at ${m}: area spells avoided`, r.avoidRate, { unit: 'share', col: 'avoid rate', headline: true });
      });
    }
  });
}

/* ---------- the blocks ---------- */

/* ---------- the offline catch-up's random dungeons (R4) ---------- */

const SHARE = CONFIG.offline.dungeons.share;
/** One absence of 8 h: a level, a share and the roll policy (the zone-only cell has no roll to make). */
const OFFRUN_CELLS: ReadonlyArray<readonly [number, number, RollPolicy]> = OFFRUN_LEVELS.flatMap((l) => [[l, 0, 'manual'], [l, SHARE, 'manual'], [l, SHARE, 'fair']] as const);
/** Several absences from OFFSERIES_LEVEL: the share, the roll policy. */
const OFFSERIES_CELLS: ReadonlyArray<readonly [number, RollPolicy]> = [[0, 'fair'], [SHARE, 'fair'], [SHARE, 'manual']];
const offrunId = ([l, sh, r]: readonly [number, number, RollPolicy]): string => `offrun:${l}:${sh}:${r}`;
const offseriesId = ([sh, r]: readonly [number, RollPolicy]): string => `offseries:${sh}:${r}`;
const medianOf = (xs: readonly number[]): number => {
  if (!xs.length) return 0;
  const v = [...xs].sort((a, b) => a - b);
  return v.length % 2 ? v[(v.length - 1) / 2] : (v[v.length / 2 - 1] + v[v.length / 2]) / 2;
};
const cellTag = (sh: number, r: RollPolicy): string => (sh === 0 ? 'zone' : `${sh}.${r}`);

function offlineDungeons(c: Ctx, raws: Raws, out: Out): void {
  const hours = CONFIG.offline.capMs / 3_600_000;
  out.line(`
Offline dungeons (R4, share ${SHARE} of the absence): the default hero in greens, ${hours} h away, ${c.seeds} seeds; share 0 is the zone alone`);
  out.group('One absence', () => {
    for (const cell of OFFRUN_CELLS) {
      const [level, sh, rolls] = cell;
      const xs = aggregate<OfflineRunSeed[]>(c, offrunId(cell), raws);
      const tag = cellTag(sh, rolls);
      const label = `Level ${level}, ${sh === 0 ? 'zone only' : `share ${sh}, rolls ${rolls}`}`;
      const f = (k: (x: OfflineRunSeed) => number) => xs.map(k);
      out.line(
        `  ${label.padEnd(36)} ${n(avg(f((x) => x.levels)))} levels, ${Math.round(avg(f((x) => x.xp)))} XP, net ${money(Math.round(avg(f((x) => x.net))))}, gear score ${Math.round(avg(f((x) => x.gs0)))} -> ${Math.round(avg(f((x) => x.gs1)))}, ` +
          `${n(avg(f((x) => x.runs)))} runs (${n(avg(f((x) => x.gaveUp)))} given up, ${n(avg(f((x) => x.kicked)))} kicked, ${n(avg(f((x) => x.wipes)))} wipes), ${n(avg(f((x) => x.lapsed)))} rolls lapsed, ${n(avg(f((x) => x.deaths)))} deaths, ${Math.round(avg(f((x) => x.ms)))} ms`,
      );
      out.row(otherRef(`offrun.${level}.${tag}`, label), () => {
        const k = `offline.run.${level}.${tag}`;
        out.metric(`${k}.levels`, `${label}: levels`, f((x) => x.levels), { unit: 'levels', col: 'levels', headline: rolls === 'manual' && sh === SHARE });
        out.metric(`${k}.xp`, `${label}: XP`, f((x) => x.xp), { unit: 'XP', col: 'XP' });
        out.metric(`${k}.net`, `${label}: net gold`, f((x) => x.net), { unit: 'copper', col: 'net gold' });
        out.metric(`${k}.gsGain`, `${label}: gear score gained`, f((x) => x.gs1 - x.gs0), { unit: 'gear score', col: 'gear score gained' });
        out.metric(`${k}.runs`, `${label}: runs`, f((x) => x.runs), { col: 'runs' });
        out.metric(`${k}.gaveUp`, `${label}: runs given up`, f((x) => x.gaveUp), { col: 'given up' });
        out.metric(`${k}.lapsed`, `${label}: rolls lapsed`, f((x) => x.lapsed), { col: 'rolls lapsed' });
        out.metric(`${k}.ms`, `${label}: compute`, f((x) => x.ms), { unit: 'ms', noisy: true, col: 'compute (ms)' });
      });
    }
  });
  out.line(`  Several absences: ${OFFSERIES_ABSENCES} of ${hours} h from level ${OFFSERIES_LEVEL} in greens, travelling on by themselves; a real reward is a level, +0.5 % of the gear score or a mount (the audit's G2), the gaps read every minute, up to level 60`);
  out.group('Several absences', () => {
    for (const cell of OFFSERIES_CELLS) {
      const [sh, rolls] = cell;
      const xs = aggregate<OfflineSeriesSeed[]>(c, offseriesId(cell), raws);
      const tag = cellTag(sh, rolls);
      const label = sh === 0 ? 'Zone only' : `Share ${sh}, rolls ${rolls}`;
      const f = (k: (x: OfflineSeriesSeed) => number) => xs.map(k);
      const gap = f((x) => medianOf(x.gaps));
      out.line(`  ${label.padEnd(24)} level ${n(avg(f((x) => x.level)))}, gear score ${Math.round(avg(f((x) => x.gs)))}, lowest net ${money(Math.round(Math.min(...f((x) => x.lowestNet))))} (seeds: ${f((x) => Math.round(x.lowestNet / 10_000)).join(' ')} gold), level 60 after ${n(avg(f((x) => x.toCapH)))} h of absence, median gap between real rewards up to it ${n(avg(gap))} min (per seed: ${gap.map((v) => v.toFixed(0)).join(' ')}), ${n(avg(f((x) => x.runs)))} runs, ${n(avg(f((x) => x.gaveUp)))} given up, ${n(avg(f((x) => x.lapsed)))} rolls lapsed`);
      out.row(otherRef(`offseries.${tag}`, label), () => {
        const k = `offline.series.${tag}`;
        out.metric(`${k}.level`, `${label}: level reached`, f((x) => x.level), { unit: 'levels', col: 'level', headline: sh === SHARE && rolls === 'fair' });
        out.metric(`${k}.gs`, `${label}: gear score reached`, f((x) => x.gs), { unit: 'gear score', col: 'gear score', headline: sh === SHARE && rolls === 'fair' });
        out.metric(`${k}.lowestNet`, `${label}: lowest net gold of an absence`, f((x) => x.lowestNet), { unit: 'copper', col: 'lowest net gold' });
        out.metric(`${k}.gap`, `${label}: median gap between real rewards`, gap, { unit: 'min', col: 'median gap (min)', headline: sh === SHARE && rolls === 'fair' });
        out.metric(`${k}.toCapH`, `${label}: hours of absence to level 60`, f((x) => x.toCapH), { unit: 'h', col: 'hours to 60', headline: sh === SHARE && rolls === 'fair' });
        out.metric(`${k}.runs`, `${label}: runs`, f((x) => x.runs), { col: 'runs' });
        out.metric(`${k}.gaveUp`, `${label}: runs given up`, f((x) => x.gaveUp), { col: 'given up' });
        out.metric(`${k}.lapsed`, `${label}: rolls lapsed`, f((x) => x.lapsed), { col: 'rolls lapsed' });
      });
    }
  });
}

/**
 * The climb's numbers that a change to the 1→60 pace moves: the whole run (its hours, the level reached, the seeds stuck, the halfway
 * level, the mount's gain) and the zones' own rates by bracket (many fights a zone, no path). Everything else the block writes is read
 * band by band over its few seeds (`--climb`, 8: a race each), and a seed's path diverges at the first draw a change moves (the zones,
 * quests and dungeons it takes after), so those swing ±20-30 % with no cause: they are written `noisy`, information that never counts
 * as a move (#54, 2026-11-29: the batch gate stopped four times on the Alliance's 31-50 quest pace, and the batch with the suspected
 * member reverted read 2.50 quests an hour at 31-40, against main's 2.08 and the batch's 1.48).
 */
export const CLIMB_PACE = new Set(['climb.zonesH', 'climb.simH', 'climb.simReached', 'climb.stuck', 'climb.dungeons.stuck', 'climb.halfwayLevel.zones', 'climb.halfwayLevel.sim', 'climb.mount.hours', 'climb.mount.gain']);
export const climbPace = (key: string): boolean => CLIMB_PACE.has(key) || /^climb\.bracket\.\d+-\d+\.zones$/.test(key);

/** `out`, with every metric that is not the climb's pace written `noisy` (CLIMB_PACE). */
function paceOnly(out: Out): Out {
  return { ...out, metric: (key, label, value, o = {}) => out.metric(key, label, value, climbPace(key) ? o : { ...o, noisy: true }) };
}

/**
 * The quests of the simulated climbs, by bracket (the plain climb, and the one that also queues for dungeons): the share of the XP that
 * quest turn-ins gave, quests completed an hour, quests given up (and by objective kind), and per side the zones that still had quests
 * when the hero left the bracket. The dungeon climb adds the share of the XP from runs and the runs an hour.
 */
function climbQuests(out: Out, sim: ClimbResult, dj: ClimbResult | null): void {
  const arms: Array<[prefix: string, what: string, r: ClimbResult]> = [['climb', 'simulated climb', sim], ...(dj ? ([['climb.dungeons', 'simulated climb that queues for dungeons', dj]] as Array<[string, string, ClimbResult]>) : [])];
  for (const [p, what, r] of arms) {
    out.line(`Quests in the ${what}, by bracket: share of the XP from quests · quests an hour · given up · put off · deaths an hour · outings that walk home${dj && r === dj ? ' · share of the XP from dungeon runs · runs an hour' : ''}`);
    for (const [bi, [a, b]] of BRACKETS.entries()) {
      const hours = r.pvp.map((x) => x[bi].min / 60);
      const share = (pick: (x: ClimbResult['xp'][number][number]) => number) => r.xp.flatMap((x) => (x[bi].quest + x[bi].kill + x[bi].dungeon > 0 ? [pick(x[bi]) / (x[bi].quest + x[bi].kill + x[bi].dungeon)] : []));
      const questShare = share((x) => x.quest);
      const dungeonShare = share((x) => x.dungeon);
      const questsH = r.quests.flatMap((q, k) => (hours[k] > 0 ? [q[bi].done / hours[k]] : []));
      const runsH = r.runs.flatMap((x, k) => (hours[k] > 0 ? [x[bi] / hours[k]] : []));
      const gaveUp = r.quests.map((q) => q[bi].gaveUp);
      const kinds = [...new Set(r.quests.flatMap((q) => Object.keys(q[bi].gaveUpBy)))].sort();
      const walks = r.homes.flatMap((x) => (x[bi].outings > 0 ? [x[bi].walks / x[bi].outings] : []));
      const putOff = r.quests.map((q) => q[bi].putOff);
      const deathsH = r.quests.flatMap((q, k) => (hours[k] > 0 ? [q[bi].deaths / hours[k]] : []));
      const retreatsH = r.quests.flatMap((q, k) => (hours[k] > 0 ? [q[bi].retreats / hours[k]] : []));
      // The quest log: its average and peak size, the quests handed in per giver step that did something, the share of the kills that paid two or more quests.
      const logAvg = r.log.flatMap((l) => (l[bi].sec > 0 ? [l[bi].sum / l[bi].sec] : []));
      const logPeak = r.log.flatMap((l) => (l[bi].sec > 0 ? [l[bi].peak] : []));
      const handedPerHub = r.log.flatMap((l) => (l[bi].hubs > 0 ? [l[bi].handedIn / l[bi].hubs] : []));
      const sharedKills = r.log.flatMap((l) => (l[bi].credited > 0 ? [l[bi].shared / l[bi].credited] : []));
      out.line(`  ${`${a}-${b}`.padEnd(6)} ${questShare.length ? pct(avg(questShare)) : '—'} · ${questsH.length ? n(avg(questsH)) : '—'}/h · ${n(avg(gaveUp))} given up${kinds.length ? ` (${kinds.map((k) => `${k} ${n(avg(r.quests.map((q) => q[bi].gaveUpBy[k] ?? 0)))}`).join(', ')})` : ''} · ${n(avg(putOff))} put off · ${deathsH.length ? n(avg(deathsH)) : '—'} deaths/h · ${retreatsH.length ? n(avg(retreatsH)) : '—'} retreats/h (in packs ${(r.quests.flatMap((q, k) => (hours[k] > 0 ? [q[bi].packDeaths / hours[k]] : []))).length ? n(avg(r.quests.flatMap((q, k) => (hours[k] > 0 ? [q[bi].packDeaths / hours[k]] : [])))) : '—'}, ${r.quests.length ? n(avg(r.quests.flatMap((q, k) => (hours[k] > 0 ? [q[bi].packFights / hours[k]] : [])))) : '—'} pack fights/h) · ${walks.length ? pct(avg(walks)) : '—'} walk home · log ${logAvg.length ? n(avg(logAvg)) : '—'} (peak ${logPeak.length ? n(avg(logPeak)) : '—'}) · ${handedPerHub.length ? n(avg(handedPerHub)) : '—'} handed in a giver step · ${sharedKills.length ? pct(avg(sharedKills)) : '—'} of the paying kills pay 2+${r === dj ? ` · ${dungeonShare.length ? pct(avg(dungeonShare)) : '—'} · ${runsH.length ? n(avg(runsH)) : '—'}/h` : ''}`);
      out.group('Quests by bracket', () => out.row({ kind: 'level', id: `${a}-${b}`, label: `Levels ${a}-${b}` }, () => {
        const k = `${p}.bracket.${a}-${b}`;
        out.metric(`${k}.questXpShare`, `Levels ${a}-${b}: share of the XP that quests gave (${what})`, questShare.length ? questShare : NaN, { unit: 'share', col: 'XP from quests' });
        out.metric(`${k}.questsH`, `Levels ${a}-${b}: quests completed per hour (${what})`, questsH.length ? questsH : NaN, { unit: 'quests/h', col: 'quests/h' });
        out.metric(`${k}.gaveUp`, `Levels ${a}-${b}: quests given up (${what})`, gaveUp, { unit: 'quests', col: 'given up' });
        for (const kind of kinds) out.metric(`${k}.gaveUp.${kind}`, `Levels ${a}-${b}: quests given up, objective ${kind} (${what})`, r.quests.map((q) => q[bi].gaveUpBy[kind] ?? 0), { unit: 'quests', col: `given up: ${kind}` });
        out.metric(`${k}.putOff`, `Levels ${a}-${b}: quests put off, no room in the bag or no gold for their cost (${what})`, r.quests.map((q) => q[bi].putOff), { unit: 'quests', col: 'put off' });
        out.metric(`${k}.deathsH`, `Levels ${a}-${b}: the hero's deaths per hour, every fight (${what})`, deathsH.length ? deathsH : NaN, { unit: 'deaths/h', col: 'deaths/h' });
        out.metric(`${k}.retreatsH`, `Levels ${a}-${b}: the hero's retreats per hour (${what})`, retreatsH.length ? retreatsH : NaN, { unit: 'retreats/h', col: 'retreats/h' });
        // The packs (#499): the fights against two or more monsters that stand together, and the deaths in them, an hour.
        const packH = r.quests.flatMap((q, k) => (hours[k] > 0 ? [q[bi].packFights / hours[k]] : []));
        const packDeathsH = r.quests.flatMap((q, k) => (hours[k] > 0 ? [q[bi].packDeaths / hours[k]] : []));
        out.metric(`${k}.packFightsH`, `Levels ${a}-${b}: fights against a pack of 2 or more per hour (${what})`, packH.length ? packH : NaN, { unit: 'fights/h', col: 'pack fights/h' });
        out.metric(`${k}.packDeathsH`, `Levels ${a}-${b}: the hero's deaths per hour in a pack fight (${what})`, packDeathsH.length ? packDeathsH : NaN, { unit: 'deaths/h', col: 'pack deaths/h' });
        // A trip's pack (#499, #540): the deaths while a trip is held for a fight, an hour, and the trips given up at the death cap.
        const tripDeathsH = r.quests.flatMap((q, k) => (hours[k] > 0 ? [q[bi].tripDeaths / hours[k]] : []));
        out.metric(`${k}.tripDeathsH`, `Levels ${a}-${b}: the hero's deaths per hour in a fight on a trip's way (${what})`, tripDeathsH.length ? tripDeathsH : NaN, { unit: 'deaths/h', col: 'trip deaths/h' });
        out.metric(`${k}.tripGaveUp`, `Levels ${a}-${b}: trips given up at the death cap (${what})`, r.quests.map((q) => q[bi].tripGaveUp), { unit: 'trips', col: 'trips given up' });
        // The trips to the class trainer (#522): how many an hour; the hours they took are in `.plan.share.travel` and `.plan.share.inn`.
        const trainTripsH = r.quests.flatMap((q, k) => (hours[k] > 0 ? [q[bi].trainTrips / hours[k]] : []));
        out.metric(`${k}.trainTripsH`, `Levels ${a}-${b}: trips to the class trainer per hour (${what})`, trainTripsH.length ? trainTripsH : NaN, { unit: 'trips/h', col: 'trainer trips/h' });
        // The way home (v121): the share of the bracket's outings that ended on foot, the Hearthstone being on its hour's cooldown.
        out.metric(`${k}.walksHome`, `Levels ${a}-${b}: share of the outings that walked home, the Hearthstone on its cooldown (${what})`, walks.length ? walks : NaN, { unit: 'share', col: 'walk home' });
        // The quest log (2026-12-06): how full it is, what a giver step hands in, and the kills that pay several quests at once.
        out.metric(`${k}.logAvg`, `Levels ${a}-${b}: quests held in the log, average over the time in the zone (${what})`, logAvg.length ? logAvg : NaN, { unit: 'quests', col: 'log size' });
        out.metric(`${k}.logPeak`, `Levels ${a}-${b}: quests held in the log, peak (${what})`, logPeak.length ? logPeak : NaN, { unit: 'quests', col: 'log peak' });
        out.metric(`${k}.handedPerHub`, `Levels ${a}-${b}: quests handed in per giver step that did something (${what})`, handedPerHub.length ? handedPerHub : NaN, { unit: 'quests', col: 'handed in/giver step' });
        out.metric(`${k}.sharedKills`, `Levels ${a}-${b}: share of the kills that paid a quest that paid two or more (${what})`, sharedKills.length ? sharedKills : NaN, { unit: 'share', col: 'kills paying 2+ quests' });
        // The walks (issue #285, sim/zone/walk.ts): where the zone's time went by bracket, the yards of a walk by kind and the trips home by reason.
        const wk = r.walks.map((x) => x[bi]);
        const hOf = (w: ClimbResult['walks'][number][number], key: string): number => (w.ms[key] ?? 0) / 3_600_000;
        const totalH = wk.map((w) => Object.values(w.ms).reduce((a, v) => a + v, 0) / 3_600_000);
        for (const kind of ['giver', 'objective', 'handin', 'fight', 'home', 'ghost']) {
          out.metric(`${k}.walk.h.${kind}`, `Levels ${a}-${b}: hours of the zone's time walking, ${kind} (${what})`, wk.map((w) => hOf(w, `walk:${kind}`)), { unit: 'h', col: `walk h: ${kind}` });
          out.metric(`${k}.walk.yd.${kind}`, `Levels ${a}-${b}: yards of a ${kind} walk, average (${what})`, wk.flatMap((w) => (w.legs[kind]?.n ? [w.legs[kind].yd / w.legs[kind].n] : [])), { unit: 'yd', col: `yd/walk: ${kind}` });
        }
        // The zone changes played as routes (issue #339, step 2): how many, the minutes each took in all, the flights, boats and fares paid, and the heroes who could not pay and walked.
        const tv = (f: (t: (typeof wk)[number]['travel']) => number): number[] => wk.map((w) => f(w.travel));
        out.metric(`${k}.travel.n`, `Levels ${a}-${b}: zone changes, each a route played (${what})`, tv((t) => t.n), { unit: 'changes', col: 'zone changes' });
        out.metric(`${k}.travel.min`, `Levels ${a}-${b}: minutes of the zone changes' routes, as planned at take-off (${what})`, tv((t) => t.ms / 60_000), { unit: 'min', col: 'travel min' });
        out.metric(`${k}.travel.flights`, `Levels ${a}-${b}: flights taken in the zone changes (${what})`, tv((t) => t.flights), { unit: 'flights', col: 'flights' });
        out.metric(`${k}.travel.flight.min`, `Levels ${a}-${b}: minutes flown in the zone changes (${what})`, tv((t) => t.flightMs / 60_000), { unit: 'min', col: 'flight min' });
        out.metric(`${k}.travel.boats`, `Levels ${a}-${b}: boat and zeppelin rides in the zone changes (${what})`, tv((t) => t.boats), { unit: 'rides', col: 'travel boats' });
        out.metric(`${k}.travel.wait.min`, `Levels ${a}-${b}: minutes waited at the docks in the zone changes (${what})`, tv((t) => t.waitMs / 60_000), { unit: 'min', col: 'travel wait min' });
        out.metric(`${k}.travel.walk.min`, `Levels ${a}-${b}: minutes walked between zones in the zone changes (${what})`, tv((t) => t.walkMs / 60_000), { unit: 'min', col: 'travel walk min' });
        out.metric(`${k}.travel.fare`, `Levels ${a}-${b}: copper paid in fares to the flight masters (${what})`, tv((t) => t.fare), { unit: 'copper', col: 'fares' });
        out.metric(`${k}.travel.broke`, `Levels ${a}-${b}: zone changes that walked for want of the fare (${what})`, tv((t) => t.broke), { unit: 'changes', col: 'walked broke' });
        // The planner (#339, step 3): its decisions, the hours with no XP for 20 minutes (a hero standing where nothing pays), the hand-ins a zone change carried and the time shares of the zone's hours.
        out.metric(`${k}.plan.decisions`, `Levels ${a}-${b}: decisions of the planner (${what})`, tv((t) => t.decisions), { unit: 'decisions', col: 'decisions' });
        out.metric(`${k}.plan.idleH`, `Levels ${a}-${b}: hours with no XP for 20 minutes (${what})`, tv((t) => t.idleMs / 3_600_000), { unit: 'h', col: 'idle h' });
        out.metric(`${k}.plan.guard.deaths`, `Levels ${a}-${b}: outings ended by their deaths, the zone lost (the stall guard death.outingMax; ${what})`, tv((t) => t.guardDeaths), { unit: 'firings', col: 'guard deaths' });
        out.metric(`${k}.plan.guard.dry`, `Levels ${a}-${b}: zones lost for outings with no XP (the stall guard outing.dryMax; ${what})`, tv((t) => t.guardDry), { unit: 'firings', col: 'guard dry' });
        out.metric(`${k}.plan.guard.landing`, `Levels ${a}-${b}: landings that cleared the pending decision (the stall guard of the quay; ${what})`, tv((t) => t.guardLanding), { unit: 'firings', col: 'guard landing' });
        out.metric(`${k}.plan.putoff.met`, `Levels ${a}-${b}: met quests (done, waiting for their ender) put off by a full log (${what})`, tv((t) => t.putOffMet), { unit: 'quests', col: 'put off met' });
        out.metric(`${k}.plan.putoff.xp`, `Levels ${a}-${b}: XP of the met quests put off, at the hero's level then: earned and never paid (${what})`, tv((t) => t.putOffXp), { unit: 'xp', col: 'put off xp' });
        out.metric(`${k}.plan.travel.h`, `Levels ${a}-${b}: hours on the zone changes' routes (flights, boats, docks, walks between zones; ${what})`, wk.map((w) => hOf(w, 'travel')), { unit: 'h', col: 'travel h' });
        out.metric(`${k}.plan.hearths`, `Levels ${a}-${b}: hearthstone uses (${what})`, r.homes.map((x) => x[bi].hearths), { unit: 'uses', col: 'hearths' });
        out.metric(`${k}.plan.share.fight`, `Levels ${a}-${b}: share of the zone's time fighting, for a quest or not (${what})`, wk.flatMap((w, i) => (totalH[i] > 0 ? [(hOf(w, 'fight:quest') + hOf(w, 'fight:grind')) / totalH[i]] : [])), { unit: 'share', col: 'time fighting' });
        out.metric(`${k}.plan.share.travel`, `Levels ${a}-${b}: share of the zone's time on the zone changes' routes (${what})`, wk.flatMap((w, i) => (totalH[i] > 0 ? [hOf(w, 'travel') / totalH[i]] : [])), { unit: 'share', col: 'time travelling' });
        out.metric(`${k}.plan.share.inn`, `Levels ${a}-${b}: share of the zone's time at the inn (${what})`, wk.flatMap((w, i) => (totalH[i] > 0 ? [hOf(w, 'inn') / totalH[i]] : [])), { unit: 'share', col: 'time at the inn' });
        out.metric(`${k}.plan.handedPerChange`, `Levels ${a}-${b}: quests handed in per zone change (${what})`, wk.map((w, i) => (w.travel.n > 0 ? (r.quests[i]?.[bi]?.done ?? NaN) / w.travel.n : NaN)), { unit: 'quests', col: 'handed/change' });
        // The same-zone ferry (issue #24: Feralas' Feathermoon ferry, ridden by the walks' routes): its crossings and their minutes, as ridden (not swum).
        out.metric(`${k}.walk.ferry.n`, `Levels ${a}-${b}: ferry crossings of the walks inside a zone (${what})`, wk.map((w) => w.ferry.n), { unit: 'rides', col: 'ferry rides' });
        out.metric(`${k}.walk.ferry.min`, `Levels ${a}-${b}: minutes ridden on the ferry inside a zone (${what})`, wk.map((w) => w.ferry.ms / 60_000), { unit: 'min', col: 'ferry min' });
        out.metric(`${k}.walk.ferry.wait.min`, `Levels ${a}-${b}: minutes waited at the pier of the ferry inside a zone (${what})`, wk.map((w) => w.ferry.waitMs / 60_000), { unit: 'min', col: 'ferry wait min' });
        out.metric(`${k}.walk.share`, `Levels ${a}-${b}: share of the zone's time spent walking, every kind (${what})`, wk.flatMap((w, i) => (totalH[i] > 0 ? [Object.keys(w.ms).filter((x) => x.startsWith('walk:')).reduce((acc, x) => acc + hOf(w, x), 0) / totalH[i]] : [])), { unit: 'share', col: 'time walking' });
        out.metric(`${k}.walk.grindShare`, `Levels ${a}-${b}: share of the zone's time in fights that pay no quest, the grind (${what})`, wk.flatMap((w, i) => (totalH[i] > 0 ? [hOf(w, 'fight:grind') / totalH[i]] : [])), { unit: 'share', col: 'grind' });
        // The paths (issue #286): the yards walked over the yards of the straight lines between the walks' ends (the legs and the ways home), and the yards swum.
        const sums = (w: (typeof wk)[number]): { yd: number; straight: number; water: number } => {
          // (A vendor trip is a `home` leg already: its trip home is not added again.)
          const all = [...Object.values(w.legs), ...Object.entries(w.homes).filter(([why]) => why !== 'vendor').map(([, e]) => e)];
          return { yd: all.reduce((x, e) => x + e.yd, 0), straight: all.reduce((x, e) => x + e.straight, 0), water: all.reduce((x, e) => x + e.water, 0) };
        };
        out.metric(`${k}.walk.pathRatio`, `Levels ${a}-${b}: the yards walked over the straight lines between the ends of the walks (the paths of the walk grids, #286) (${what})`, wk.flatMap((w) => (sums(w).straight > 0 ? [sums(w).yd / sums(w).straight] : [])), { unit: 'x', col: 'path / straight' });
        out.metric(`${k}.walk.swum`, `Levels ${a}-${b}: yards swum (${what})`, wk.map((w) => sums(w).water), { unit: 'yd', col: 'yd swum' });
        // The yards swum by the zone the walk was in (issue #302), the zones that had any: where the water is crossed, to judge its cost (1.48 x land) later.
        for (const zone of [...new Set(wk.flatMap((w) => Object.keys(w.zones)))].sort()) {
          if (!wk.some((w) => (w.zones[zone]?.water ?? 0) > 0)) continue;
          out.metric(`${k}.walk.swum.zone.${zone}`, `Levels ${a}-${b}: yards swum in zone ${zone} (${what})`, wk.map((w) => w.zones[zone]?.water ?? 0), { unit: 'yd', col: `yd swum: ${zone}` });
        }
        const whys = [...new Set(wk.flatMap((w) => Object.keys(w.homes)))].sort();
        for (const why of whys) out.metric(`${k}.walk.home.${why}`, `Levels ${a}-${b}: trips home for this reason (${why}: end of the outing, out of provisions, vendor, flight...) (${what})`, wk.map((w) => w.homes[why]?.n ?? 0), { unit: 'trips', col: `home: ${why}` });
        if (r === dj) {
          out.metric(`${k}.dungeonXpShare`, `Levels ${a}-${b}: share of the XP that dungeon runs gave (${what})`, dungeonShare.length ? dungeonShare : NaN, { unit: 'share', col: 'XP from runs' });
          out.metric(`${k}.runsH`, `Levels ${a}-${b}: dungeon runs finished per hour (${what})`, runsH.length ? runsH : NaN, { unit: 'runs/h', col: 'runs/h' });
        }
      }));
    }
  }
  // What each side left behind: the zones of the bracket with a quest the hero could have taken within it, once they left it (the plain climb).
  for (const side of [...new Set(sim.side)].sort()) {
    const mine = sim.left.filter((_, k) => sim.side[k] === side);
    out.line(`Quests left behind (${side}, ${mine.length} seeds), by bracket: zones with quests left · quests left`);
    for (const [bi, [a, b]] of BRACKETS.entries()) {
      const at = mine.flatMap((l) => (l[bi] ? [l[bi]!] : []));
      if (!at.length) continue;
      out.line(`  ${`${a}-${b}`.padEnd(6)} ${n(avg(at.map((x) => x.zones)))} zones · ${n(avg(at.map((x) => x.quests)))} quests`);
      out.group(`Quests left behind (${side})`, () => out.row({ kind: 'level', id: `${a}-${b}`, label: `Levels ${a}-${b}` }, () => {
        out.metric(`climb.questsLeft.${side}.${a}-${b}.zones`, `Levels ${a}-${b}, ${side}: zones with quests left at the end of the bracket`, at.map((x) => x.zones), { unit: 'zones', col: 'zones with quests left' });
        out.metric(`climb.questsLeft.${side}.${a}-${b}.quests`, `Levels ${a}-${b}, ${side}: quests left at the end of the bracket`, at.map((x) => x.quests), { unit: 'quests', col: 'quests left' });
      }));
    }
  }
  if (dj) {
    out.group('The whole climb', () => {
      out.metric('climb.simDungeonsH', 'The simulated climb that queues for dungeons: hours of game time at ×1', dj.hours, { unit: 'h', col: 'simulated hours, with dungeons', headline: true });
      out.metric('climb.dungeons.simReached', 'The simulated climb that queues for dungeons: level reached', dj.reached, { unit: 'level', col: 'level reached, with dungeons' });
    });
    out.line(`A new hero's climb that also queues for random dungeons (${dj.hours.length} seeds): level ${range(dj.reached, n)} in ${range(dj.hours, n)} h of game time at ×1, against ${n(avg(sim.hours))} h without`);
  }
}

export const BLOCKS: BlockDef[] = [
  {
    id: 'zone',
    title: 'Zone, solo, a new hero',
    flags: ['seeds', 'zone'],
    needs: () => ['zone:solo', 'zone:shop'],
    render(c, raws, out) {
      const solo = aggregate<ZoneResult>(c, 'zone:solo', raws);
      const shopper = aggregate<ZoneResult>(c, 'zone:shop', raws);
      out.line(`Zone, solo, a new hero (level ${CONFIG.player.startLevel}, ${c.zoneMin} min, the inn's shop running out its timer)`);
      out.line(`  XP per minute      ${range(solo.rates, pct)} of a level · ${n(avg(solo.points))} XP`);
      out.line(`  leaving the shop at once: ${range(shopper.rates, pct)}`);
      out.line(`  supplies + repairs ${sinksText(solo)} of ${perHour(solo.goldH)} earned · per 10 min: ${solo.deaths.toFixed(1)} deaths, ${solo.failed.toFixed(1)} quests given up, ${solo.out.toFixed(1)} outings cut short, ${solo.left.toFixed(1)} loot left by a full bag, ${money(Math.round(solo.repairs10))} of repairs`);
      out.group('Solo, a new hero', () => {
        zoneMetrics(out, 'zone.solo', 'Solo, a new hero', solo, c.zoneMin, ['levelPerMin', 'xpMin', 'goldH', 'sinks']);
        out.metric('zone.solo.failed10', 'Solo: quests given up per 10 min', solo.failed, { unit: '/10 min', col: 'quests given up /10 min' });
        out.metric('zone.solo.out10', 'Solo: outings cut short per 10 min', solo.out, { unit: '/10 min', col: 'outings cut short /10 min' });
        out.metric('zone.solo.left10', 'Solo: loot left by a full bag per 10 min', solo.left, { unit: '/10 min', col: 'loot left /10 min' });
        out.metric('zone.solo.repairs10', 'Solo: copper of repairs per 10 min', solo.repairs10, { unit: 'copper/10 min', col: 'repairs /10 min' });
      });
      out.group('Leaving the shop at once', () => {
        out.metric('zone.shop.levelPerMin', 'Leaving the shop at once: level per minute', shopper.rates, { unit: 'level/min', col: 'level/min' });
        out.metric('zone.shop.xpMin', 'Leaving the shop at once: XP per minute', shopper.points, { unit: 'XP/min', col: 'XP/min' });
      });
    },
  },
  {
    id: 'zone-class',
    title: 'Zone, solo, by class',
    flags: ['seeds', 'zone'],
    needs: (c) => classes(c).flatMap((cls) => [`zone:class:${cls}`, `zone:classHome:${cls}`]),
    render(c, raws, out) {
      const content = c.content;
      /**
       * Classes compared in one zone (the default race's start zone), so only the class differs (and the race when the
       * default one can't play it: its trait, not its zone); then each in its race's own start zone, for the record.
       */
      const raceOf = (cls: ClassId) => aggregate<ZoneResult>(c, `zone:class:${cls}`, raws);
      const homeOf = (cls: ClassId) => aggregate<ZoneResult>(c, `zone:classHome:${cls}`, raws);
      out.line(`Zone, solo, by class, all in ${zoneName(c, c.homeZone)} (${content.races.find((r) => r.id === content.hero.defaultRace)?.name}, else the first race that can play it)   [solo style]; then in that race's start zone`);
      const druid = avg(classes(c).includes(content.hero.defaultClass) ? raceOf(content.hero.defaultClass).points : [1]);
      // The headlines: the default class's pace and the classes furthest from it.
      const ratio = (cls: ClassId) => avg(raceOf(cls).points) / druid;
      const heads = extremeCaptions(classes(c), ratio, 'slowest class', 'fastest class');
      heads.set(content.hero.defaultClass, 'default class');
      for (const cls of classes(c)) {
        const r = raceOf(cls);
        const home = homeOf(cls);
        const style = soloStyle(classRoles(content, cls));
        const own = startZoneFor(content, raceFor(c, cls));
        out.line(`  ${cls.padEnd(10)} ${style.padEnd(5)} ${range(r.rates, pct)} · ${n(avg(r.points))} XP/min (${pct(avg(r.points) / druid)} of the default class's) · in ${zoneName(c, own)}: ${pct(avg(home.rates))}`);
        const head = heads.get(cls);
        out.row(classRef(cls), () => {
          out.metric(`class.${cls}.levelPerMin`, `${cls}: level per minute`, r.rates, { unit: 'level/min', col: 'level/min' });
          out.metric(`class.${cls}.xpMin`, `${cls}: XP per minute`, r.points, { unit: 'XP/min', col: 'XP/min', headline: cls === content.hero.defaultClass && head });
          out.metric(`class.${cls}.vsDefault`, `${cls}: XP per minute against the default class's`, avg(r.points) / druid, { unit: 'ratio', col: 'vs default class', headline: cls !== content.hero.defaultClass && head });
          out.metric(`class.${cls}.homeLevelPerMin`, `${cls}: level per minute in its race's start zone`, home.rates, { unit: 'level/min', col: 'level/min at home' });
        });
      }
    },
  },
  {
    id: 'zone-race',
    title: 'Zone, solo, by race',
    flags: ['seeds', 'zone'],
    needs: (c) => c.content.races.map((r) => `zone:race:${r.id}`),
    render(c, raws, out) {
      out.line(`Zone, solo, ${c.everyRaceClass} by race, all in ${c.homeZone}   [racial trait]`);
      // The headlines: the slowest and the fastest race.
      const heads = extremeCaptions(c.content.races.map((r) => r.id), (id) => avg(aggregate<ZoneResult>(c, `zone:race:${id}`, raws).points), 'slowest race', 'fastest race');
      for (const r of c.content.races) {
        const z = aggregate<ZoneResult>(c, `zone:race:${r.id}`, raws);
        out.line(`  ${r.name.padEnd(10)} ${range(z.rates, pct)}`);
        out.row({ kind: 'race', id: r.id, label: r.name }, () => {
          out.metric(`race.${r.id}.levelPerMin`, `${r.name}: level per minute`, z.rates, { unit: 'level/min', col: 'level/min', headline: heads.get(r.id) });
          out.metric(`race.${r.id}.xpMin`, `${r.name}: XP per minute`, z.points, { unit: 'XP/min', col: 'XP/min', headline: heads.get(r.id) });
        });
      }
    },
  },
  {
    id: 'zone-grouped',
    title: 'Zone, accepting every invitation',
    flags: ['seeds', 'zone'],
    needs: () => ['zone:grouped', 'zone:solo'],
    render(c, raws, out) {
      const solo = aggregate<ZoneResult>(c, 'zone:solo', raws);
      const grouped = aggregate<ZoneResult>(c, 'zone:grouped', raws);
      out.line(`Zone, accepting every invitation (${c.zoneMin} min)`);
      out.line(`  XP per minute      ${range(grouped.rates, pct)} · ${n(avg(grouped.points))} XP (solo: ${n(avg(solo.points))})`);
      out.line(`  average group size ${range(grouped.sizes, n)}`);
      // Classic's Group Loot splits the coins and the corpses: what a group costs, against the deaths it saves.
      out.line(`  gold earned        ${perHour(grouped.goldH)} (solo: ${perHour(solo.goldH)}) · deaths per 10 min ${grouped.deaths.toFixed(1)} (solo: ${solo.deaths.toFixed(1)})`);
      zoneMetrics(out, 'zone.grouped', 'Accepting every invitation', grouped, c.zoneMin, ['xpMin']);
      out.metric('zone.grouped.groupSize', 'Accepting every invitation: average group size', grouped.sizes, { col: 'group size', headline: true });
    },
  },
  {
    id: 'outing-length',
    title: 'Zone, outing length',
    flags: ['seeds', 'zone'],
    needs: () => STEP_HEROES.flatMap((h) => LENGTHS.map((steps) => `zone:length:${h}:${steps}`)),
    render(c, raws, out) {
      const content = c.content;
      const names: Record<(typeof STEP_HEROES)[number], string> = { default: `${content.hero.defaultClass} solo`, mage: 'Mage solo', invite: `${content.hero.defaultClass}, every invitation` };
      out.line(`Zone, outing length (a new hero, ${c.zoneMin} min, restocking half a food per step): XP/min · per 10 min: deaths, quests given up, cut short, loot left by a full bag, repairs · gold earned, share on supplies + repairs`);
      const heroRef: Record<(typeof STEP_HEROES)[number], EntityRef> = {
        default: classRef(content.hero.defaultClass, names.default),
        mage: classRef('Mage', names.mage),
        invite: otherRef('invite', names.invite),
      };
      for (const h of STEP_HEROES) {
        out.line(`  ${names[h]}`);
        out.group(heroRef[h], () => {
          for (const steps of LENGTHS) {
            const r = aggregate<ZoneResult>(c, `zone:length:${h}:${steps}`, raws);
            out.line(`    ${String(steps).padStart(2)} steps  ${pct(avg(r.rates)).padStart(7)}   ${r.deaths.toFixed(1).padStart(4)} ${r.failed.toFixed(1).padStart(4)} ${r.out.toFixed(1).padStart(4)} ${r.left.toFixed(1).padStart(4)} ${money(Math.round(r.repairs10)).padStart(12)}   ${perHour(r.goldH).padStart(16)}  ${sinksText(r).padStart(20)}`);
            const p = `length.${h}.${steps}`;
            // The headlines: the two solo heroes at ten steps.
            const head = steps === 10 && h !== 'invite';
            out.row({ kind: 'steps', id: String(steps), label: `${steps} steps` }, () => {
              out.metric(`${p}.levelPerMin`, `${names[h]}, ${steps} steps: level per minute`, r.rates, { unit: 'level/min', col: 'level/min' });
              out.metric(`${p}.xpMin`, `${names[h]}, ${steps} steps: XP per minute`, r.points, { unit: 'XP/min', col: 'XP/min', headline: head });
              out.metric(`${p}.deaths10`, `${names[h]}, ${steps} steps: deaths per 10 min`, r.deaths, { unit: '/10 min', col: 'deaths /10 min', headline: head });
              out.metric(`${p}.sinks`, `${names[h]}, ${steps} steps: supplies + repairs, share of the gold earned`, r.sinks, { unit: 'share', col: 'sinks share' });
              out.metric(`${p}.goldH`, `${names[h]}, ${steps} steps: gold earned per hour`, r.gross.map((g) => g / (c.zoneMin / 60)), { unit: 'copper/h', col: 'gold/h' });
            });
          }
        });
      }
    },
  },
  {
    id: 'gear',
    title: 'Zone, by gear',
    flags: ['gear', 'seeds', 'zone'],
    needs: (c) => c.gearLevels.flatMap((level) => gearClasses(c).flatMap((cls) => DOLLS.map((q) => `zone:gear:${level}:${cls}:${q}`))),
    render(c, raws, out) {
      if (c.gearLevels.length) {
        out.line(`Zone, by gear (${c.zoneMin} min, auto-equip off): GS, gearK, what a death costs at the Forge (and how many ordinary fights' gold) · by outing length: deaths, XP (of a level) and repairs per 10 min · at 10 steps, supplies + repairs`);
      }
      for (const level of c.gearLevels) {
        for (const cls of gearClasses(c)) {
          const { z } = gearHero(c, level, cls);
          out.line(`  ${cls} at level ${level} in ${z.name} (${z.minLevel}-${z.maxLevel}), recommended gear score ${recommendedGs(level)}`);
          // The headlines: the first hero's naked and green rows.
          const first = level === c.gearLevels[0] && cls === gearClasses(c)[0];
          out.group(`Level ${level} · ${z.name}`, () => out.group(classRef(cls), () => {
          for (const q of DOLLS) {
            const probe = gearProbe(c, level, cls, q);
            const rs = aggregate<ZoneResult[]>(c, `zone:gear:${level}:${cls}:${q}`, raws);
            const rows = rs.map((r, i) => `${String(GEAR_LENGTHS[i]).padStart(2)}: ${r.deaths.toFixed(1).padStart(4)} ${pct(avg(r.rates) * 10).padStart(7)} ${money(Math.round(r.repairs10)).padStart(11)}`).join('   ');
            const ten = rs[GEAR_LENGTHS.indexOf(10)] ?? rs[0];
            const fights = probe.death / Math.max(1, ten.fightGold);
            out.line(`    ${q.padEnd(7)} GS ${String(probe.gs).padStart(4)} · ×${probe.k.toFixed(2)} · death ${money(probe.death).padStart(11)} (${fights.toFixed(1)} fights of ${money(Math.round(ten.fightGold))})   ${rows}   · sinks ${sinksText(ten)}`);
            const p = `gear.${level}.${cls}.${q}`;
            const label = `${cls} at ${level}, ${q}`;
            const head = first && (q === 'empty' || q === 'green');
            out.row(q === 'empty' ? { kind: 'quality', id: 'none', label: 'nothing' } : { kind: 'quality', id: q }, () => {
              out.metric(`${p}.gs`, `${label}: gear score`, probe.gs, { col: 'GS' });
              out.metric(`${p}.gearK`, `${label}: gearK`, probe.k, { col: 'gearK' });
              out.metric(`${p}.death`, `${label}: what a death costs at the Forge`, probe.death, { unit: 'copper', col: 'death cost' });
              out.metric(`${p}.sinks`, `${label}: supplies + repairs at 10 steps, share of the gold earned`, ten.sinks, { unit: 'share', col: 'sinks share @10' });
              rs.forEach((r, i) => {
                const at = GEAR_LENGTHS[i] === 10;
                out.metric(`${p}.deaths10.${GEAR_LENGTHS[i]}`, `${label}, ${GEAR_LENGTHS[i]} steps: deaths per 10 min`, r.deaths, { unit: '/10 min', col: `deaths @${GEAR_LENGTHS[i]}`, headline: head && at });
                out.metric(`${p}.xpMin.${GEAR_LENGTHS[i]}`, `${label}, ${GEAR_LENGTHS[i]} steps: XP per minute`, r.points, { unit: 'XP/min', col: `XP @${GEAR_LENGTHS[i]}`, headline: head && at && q === 'green' });
              });
            });
          }
          }));
        }
      }
    },
  },
  {
    id: 'class-gear',
    title: 'Zone, by class, in greens',
    flags: ['classLevel', 'seeds', 'zone'],
    needs: (c) => (c.classLevel > 0 ? classes(c).map((cls) => `zone:classGear:${cls}`) : []),
    render(c, raws, out) {
      const classZone = classGearZone(c);
      if (!classZone) return;
      const content = c.content;
      const all = classes(c).map((cls) => {
        const { save } = classGearHero(c, cls);
        const probe = heroGame({ seed: 0, content, save });
        probe.player.equipment = { ...makeDoll(c, cls, c.classLevel, 'green') };
        return { cls, style: soloStyle(classRoles(content, cls)), gs: probe.gearScore(), rows: aggregate<ZoneResult[]>(c, `zone:classGear:${cls}`, raws) };
      });
      const ref = all.find((x) => x.cls === content.hero.defaultClass) ?? all[0];
      const refXp = (i: number) => Math.max(1e-9, avg(ref.rows[i].points));
      out.line(`Zone, by class at level ${c.classLevel} in a full doll of greens of that level, all in ${classZone.name} (${classZone.minLevel}-${classZone.maxLevel}; ${c.zoneMin} min, auto-equip off)   [solo style]: GS · by outing length: XP (of a level) per 10 min and against the default class's, deaths per 10 min`);
      // The headlines: the default class's pace at the short outing and the classes furthest from it.
      const heads = extremeCaptions(all.map((x) => x.cls), (cls) => avg(all.find((x) => x.cls === cls)!.rows[0].points) / refXp(0), 'slowest class', 'fastest class');
      heads.set(ref.cls, 'default class');
      for (const x of all) {
        const rows = x.rows.map((r, i) => `${String(CLASS_LENGTHS[i]).padStart(2)} steps ${pct(avg(r.rates) * 10).padStart(7)} (${pct(avg(r.points) / refXp(i)).padStart(7)}) ${r.deaths.toFixed(1).padStart(4)} deaths`).join('   ');
        out.line(`  ${x.cls.padEnd(10)} ${x.style.padEnd(5)} GS ${String(x.gs).padStart(4)}   ${rows}`);
        out.row(classRef(x.cls), () => {
          out.metric(`classGear.${x.cls}.gs`, `${x.cls} in greens: gear score`, x.gs, { col: 'GS' });
          x.rows.forEach((r, i) => {
            const steps = CLASS_LENGTHS[i];
            const head = i === 0 ? heads.get(x.cls) : undefined;
            out.metric(`classGear.${x.cls}.xpMin.${steps}`, `${x.cls} in greens, ${steps} steps: XP per minute`, r.points, { unit: 'XP/min', col: `XP/min @${steps}`, headline: x.cls === ref.cls && head });
            out.metric(`classGear.${x.cls}.vsDefault.${steps}`, `${x.cls} in greens, ${steps} steps: XP against the default class's`, avg(r.points) / refXp(i), { unit: 'ratio', col: `vs default @${steps}`, headline: x.cls !== ref.cls && head });
            out.metric(`classGear.${x.cls}.deaths10.${steps}`, `${x.cls} in greens, ${steps} steps: deaths per 10 min`, r.deaths, { unit: '/10 min', col: `deaths @${steps}` });
          });
        });
      }
    },
  },
  {
    id: 'combat',
    title: 'The fight engine, by class and level',
    flags: ['combat', 'combatSeeds', 'seeds', 'zone'],
    needs: (c) => c.combatLevels.flatMap((level) => classes(c).map((cls) => `combat:${level}:${cls}`)),
    render(c, raws, out) {
      if (!c.combatLevels.length) return;
      out.line(`The fight engine by class: each class in a full doll of greens of its level, in the zone such a hero is sent to, against the zone's typical foe (a tank-style hero pulls ${CONFIG.combat.pull.tank}), ${c.combatSeeds} fights, solo: seconds to kill (the estimate beside), life lost and mana spent a fight, the hero's DPS · deaths per hour of zone play (${Math.min(3, c.seeds)} runs of ${c.zoneMin} min)`);
      for (const level of c.combatLevels) {
        const cells = classes(c).map((cls) => ({ cls, cell: aggregate<CombatCell>(c, `combat:${level}:${cls}`, raws) }));
        out.line(`  level ${level}`);
        out.group(`Level ${level}`, () => {
          for (const { cls, cell } of cells) {
            const p = `combat.${level}.${cls}`;
            out.line(`    ${cls.padEnd(10)} vs ${cell.pull} × ${cell.foe.slice(0, 22).padEnd(22)} (${cell.foeLevel}, ${String(Math.round(cell.foeHp)).padStart(5)} hp, you ${String(Math.round(cell.heroHp)).padStart(5)})  ${avg(cell.ttk).toFixed(1).padStart(5)} s (est ${cell.estTtk.toFixed(1)}) · life ${pct(avg(cell.life)).padStart(5)} · mana ${pct(avg(cell.mana)).padStart(5)} · ${n(avg(cell.dps)).padStart(5)} DPS · won ${pct(cell.wins / cell.fights).padStart(5)} · ${(avg(cell.deaths10) * 6).toFixed(1)} deaths/h`);
            out.row(classRef(cls), () => {
              out.metric(`${p}.ttk`, `${cls} at ${level}: seconds to kill the typical foe`, cell.ttk, { unit: 's', col: 'TTK (s)', headline: cls === c.content.hero.defaultClass && level === c.combatLevels[c.combatLevels.length - 1] && 'default class, top level' });
              out.metric(`${p}.estTtk`, `${cls} at ${level}: the estimate's time to kill`, cell.estTtk, { unit: 's', col: 'est. TTK (s)' });
              out.metric(`${p}.life`, `${cls} at ${level}: life lost a fight`, cell.life, { unit: 'share', col: 'life lost' });
              out.metric(`${p}.mana`, `${cls} at ${level}: mana spent a fight`, cell.mana, { unit: 'share', col: 'mana spent' });
              out.metric(`${p}.dps`, `${cls} at ${level}: damage per second`, cell.dps, { unit: 'DPS', col: 'DPS' });
              out.metric(`${p}.won`, `${cls} at ${level}: fights won`, cell.wins / cell.fights, { unit: 'share', col: 'won' });
              out.metric(`${p}.deathsH`, `${cls} at ${level}: deaths per hour of zone play`, cell.deaths10.map((d) => d * 6), { unit: '/h', col: 'deaths /h' });
            });
          }
        });
      }
      for (const cls of classes(c)) {
        const at = c.combatLevels.map((level) => aggregate<CombatCell>(c, `combat:${level}:${cls}`, raws));
        out.series({ key: `combat.ttk.${cls}`, label: `${cls}: seconds to kill the typical foe, by level`, unit: 's', xLabel: 'level', x: c.combatLevels, y: at.map((x) => avg(x.ttk)) });
        out.series({ key: `combat.life.${cls}`, label: `${cls}: life lost a fight, by level`, unit: 'share', xLabel: 'level', x: c.combatLevels, y: at.map((x) => avg(x.life)) });
      }
    },
  },
  {
    id: 'builds',
    title: 'The talent builds, by class, role and level',
    flags: ['builds', 'combatSeeds'],
    needs: (c) => c.buildLevels.flatMap((level) => buildRows(c).map((r) => `build:${level}:${r.cls}:${r.role}:${r.variant ?? 'x'}`)),
    render(c, raws, out) {
      if (!c.buildLevels.length) return;
      out.line(`The talent builds: every build of base.json (classes.<class>.hero.builds, by role), and the same hero with no talent (« none »), in a full doll of greens of the level and of the role, against the typical foe of the zone such a hero is sent to, ${c.combatSeeds} fights, solo with their beast or demon: seconds to kill, the side's DPS, life and mana lost a fight, fights won. A healer's or a tank's row is what they kill alone, not what they are for.`);
      for (const level of c.buildLevels) {
        out.line(`  level ${level}`);
        out.group(`Level ${level}`, () => {
          let gapMax = 0;
          for (const r of buildRows(c)) {
            const cell = aggregate<CombatCell>(c, `build:${level}:${r.cls}:${r.role}:${r.variant ?? 'x'}`, raws);
            const name = `${r.cls} ${r.role} ${r.variant === null ? 'none' : `build ${r.variant}`}`;
            const p = `builds.${level}.${r.cls}.${r.role}.${r.variant ?? 'none'}`;
            const estGap = cell.estTtk / Math.max(1e-9, avg(cell.ttk)) - 1;
            gapMax = Math.max(gapMax, Math.abs(estGap));
            out.line(`    ${name.padEnd(26)} ${avg(cell.ttk).toFixed(1).padStart(6)} s  est ${cell.estTtk.toFixed(1).padStart(5)} s (gap ${estGap >= 0 ? '+' : '-'}${Math.round(Math.abs(estGap) * 100)} %)  ${avg(cell.dps).toFixed(1).padStart(7)} dps  life ${pctText(avg(cell.life)).padStart(5)}  mana ${pctText(avg(cell.mana)).padStart(5)}  won ${Math.round((100 * cell.wins) / cell.fights)} %`);
            out.row(otherRef(`${r.cls}.${r.role}.${r.variant ?? 'none'}`, name), () => {
              out.metric(`${p}.ttk`, `${name} at ${level}: seconds to kill the typical foe`, cell.ttk, { unit: 's', col: 'TTK (s)' });
              out.metric(`${p}.estGap`, `${name} at ${level}: the estimate's time to kill against the engine's, minus 1`, estGap, { unit: 'share', col: 'est. gap' });
              out.metric(`${p}.dps`, `${name} at ${level}: damage per second of their side`, cell.dps, { unit: 'DPS', col: 'DPS' });
              out.metric(`${p}.life`, `${name} at ${level}: life lost a fight`, cell.life, { unit: 'share', col: 'life lost' });
              out.metric(`${p}.mana`, `${name} at ${level}: mana spent a fight`, cell.mana, { unit: 'share', col: 'mana spent' });
              out.metric(`${p}.won`, `${name} at ${level}: fights won`, cell.wins / cell.fights, { unit: 'share', col: 'won' });
            });
          }
          out.metric(`builds.${level}.estGapMax`, `Level ${level}: the largest estimate gap over the builds`, gapMax, { unit: 'share', col: 'worst est. gap', headline: level === c.buildLevels[c.buildLevels.length - 1] && 'worst estimate gap' });
        });
      }
    },
  },
  {
    id: 'meals',
    title: 'Meals by food tier',
    flags: ['meals', 'mealsMin', 'seeds'],
    needs: (c) => c.mealLevels.map((level) => `zone:meal:${level}`),
    render(c, raws, out) {
      if (!c.mealLevels.length) return;
      out.line(`Meals by food tier (${c.content.hero.defaultClass} in a full doll of greens of that level, solo, ${c.mealsMin} min, ${c.seeds} seeds, mealK ${CONFIG.zone.rest.mealK}; each tier carried and restocked in turn, the drink of the same level): a meal's length (to full life and mana) and meals per 10 min · XP per 10 min, of a level (against the best tier's) · copper on supplies an hour (its share of the gold earned)`);
      for (const level of c.mealLevels) {
        const { z, tiers } = mealHero(c, level);
        const rows = aggregate<ZoneResult[]>(c, `zone:meal:${level}`, raws);
        const best = rows[rows.length - 1];
        out.line(`  level ${level} in ${z.name} (${z.minLevel}-${z.maxLevel})`);
        out.group(`Level ${level} · ${z.name}`, () => rows.forEach((r, i) => {
          const tier = tiers[i];
          const name = `${tier.name} (${tier.level})`;
          // The headlines: the first level's best tier and its poorest.
          const head = level === c.mealLevels[0] && (i === rows.length - 1 || i === 0);
          out.line(`    ${name.padEnd(34).slice(0, 34)} meal ${r.mealS.toFixed(1).padStart(4)} s, ${r.meals10.toFixed(1).padStart(4)}/10 min · ${pct(avg(r.rates) * 10).padStart(7)} (${pct(avg(r.points) / Math.max(1e-9, avg(best.points))).padStart(7)}) · supplies ${perHour(r.spentH).padStart(16)} (${pct(r.share)} of ${perHour(r.goldH)})`);
          const p = `meals.${level}.${tier.level}`;
          out.row({ kind: 'food', id: String(tier.level), label: tier.name }, () => {
            out.metric(`${p}.mealS`, `Level ${level}, ${tier.name}: a meal's length`, r.mealS, { unit: 's', col: 'meal length' });
            out.metric(`${p}.xpMin`, `Level ${level}, ${tier.name}: XP per minute`, r.points, { unit: 'XP/min', col: 'XP/min', headline: head && i === rows.length - 1 && 'best tier' });
            out.metric(`${p}.vsBest`, `Level ${level}, ${tier.name}: XP against the best tier's`, avg(r.points) / Math.max(1e-9, avg(best.points)), { unit: 'ratio', col: 'vs best tier', headline: head && i === 0 && rows.length > 1 && 'poorest tier' });
            out.metric(`${p}.spentH`, `Level ${level}, ${tier.name}: copper on supplies an hour`, r.spentH, { unit: 'copper/h', col: 'supplies/h', headline: head && i === rows.length - 1 && 'best tier' });
          });
        }));
      }
    },
  },
  {
    id: 'dungeons',
    title: 'Random dungeons at level 18',
    flags: ['dungeon', 'seeds'],
    needs: () => [`dj:${DJ_LEVEL}:fair`, `zone:dj:${DJ_LEVEL}:start`, `dj:${DJ_LEVEL}:green`, `dj:${DJ_LEVEL}:fair-m${BAND_LOW}`, `dj:${DJ_LEVEL}:fair-m${BAND_HIGH}`, `dj:${DJ_LEVEL}:rogue`, `dj:${DJ_LEVEL}:rogue-hand`],
    render(c, raws, out) {
      const dj = aggregate<DungeonResult>(c, `dj:${DJ_LEVEL}:fair`, raws);
      const djZone = aggregate<ZoneResult>(c, `zone:dj:${DJ_LEVEL}:start`, raws);
      const djGreen = aggregate<DungeonResult>(c, `dj:${DJ_LEVEL}:green`, raws);
      out.line(`Random dungeons, DPS, auto rolls, level ${DJ_LEVEL} (${c.djMin} min)`);
      out.line(`  runs completed     ${range(dj.runs, n)}`);
      out.line(`  wipes per run      ${range(dj.wipes, (v) => v.toFixed(2))} · the group gave up in ${range(dj.gaveUp, pct)} of the runs (wipes per run that ended: done, kicked or given up)`);
      out.line(`  levels per hour    ${range(dj.xp, (v) => v.toFixed(2))} · ${n(avg(dj.points) / 60)} XP/min, ${pct(avg(dj.points) / 60 / Math.max(1, avg(djZone.points)))} of the zone's at that level (${n(avg(djZone.points))} XP/min)`);
      out.line(`  gold per hour      ${perHour(avg(dj.gold))}  (${perHour(Math.min(...dj.gold))} – ${perHour(Math.max(...dj.gold))}), repairs counted as spent`);
      out.line(`  repairs per run    ${money(Math.round(dj.repairs))} · a wipe ${money(Math.round(dj.wipeCost))} · the end chest ${money(Math.round(dj.chest))} (a wipe ${pct(dj.wipeCost / Math.max(1, dj.chest))} of it)`);
      out.line(`  items won per hour ${itemsText(dj.won)}`);
      out.line(`  kicked from group  ${range(dj.kicks, n)} · votes against the hero ${range(dj.votes, n)}`);
      out.line(`  incidents per run  ${dj.incidents.toFixed(2)} · group's bonus (prime) on ${pct(dj.prime)} of runs (its item on ${pct(dj.primeItem)}) · patience at the end ${dj.patience.toFixed(1)}`);
      out.line(`  incidents by kind  ${kindsText(dj)} (per run)`);
      out.line(`  reputation         ${repText(dj)} · Fiable: ${reachText(dj.toFiable)} · Exemplaire: ${reachText(dj.toExemplaire)}`);
      out.line(`  guild size at end  ${range(dj.guild, n)}`);
      out.line(`  in a full doll of greens of their level: ${n(avg(djGreen.runs))} runs, ${avg(djGreen.wipes).toFixed(2)} wipes per run, ${n(avg(djGreen.points) / 60)} XP/min (${pct(avg(djGreen.points) / 60 / Math.max(1, avg(djZone.points)))} of the zone's in starter gear), ${perHour(avg(djGreen.gold))}`);
      out.line(`    incidents per run ${djGreen.incidents.toFixed(2)} · prime on ${pct(djGreen.prime)} of runs (item ${pct(djGreen.primeItem)}) · patience at the end ${djGreen.patience.toFixed(1)} · reputation ${repText(djGreen)}`);
      out.line(`    repairs per run ${money(Math.round(djGreen.repairs))} · a wipe ${money(Math.round(djGreen.wipeCost))} · the end chest ${money(Math.round(djGreen.chest))} (a wipe ${pct(djGreen.wipeCost / Math.max(1, djGreen.chest))} of it) · items won per hour ${itemsText(djGreen.won)}`);
      out.line(`  by dungeon (the random queue's picks at ${DJ_LEVEL}, starter gear): band, fights, completed runs over the seeds, wipes, length and XP of a run`);
      for (const l of dungeonLines(c, DJ_LEVEL, dj)) out.line(l);
      const giveUps = (label: string, m: Map<string, GaveUpTally>, name: (k: string) => string): string => {
        const rows = [...m].sort(([, x], [, y]) => y.gaveUp / Math.max(1, y.runs) - x.gaveUp / Math.max(1, x.runs));
        return `  gave up by ${label} ${rows.map(([k, t]) => `${name(k)} ${pct(t.gaveUp / Math.max(1, t.runs))} (${t.runs} ${t.runs === 1 ? 'run' : 'runs'})`).join(' · ') || '—'}`;
      };
      out.line(giveUps("the tank's class  ", dj.gaveUpBy.tank, (k) => k));
      out.line(giveUps("the healer's class", dj.gaveUpBy.heal, (k) => k));
      out.line(giveUps('the dungeon      ', dj.gaveUpBy.dungeon, (k) => c.content.dungeons.find((d) => d.id === k)?.name ?? k));
      const lo = aggregate<DungeonResult>(c, `dj:${DJ_LEVEL}:fair-m${BAND_LOW}`, raws);
      const hi = aggregate<DungeonResult>(c, `dj:${DJ_LEVEL}:fair-m${BAND_HIGH}`, raws);
      const bands: Band[] = [[`noob (${BAND_LOW})`, BAND_LOW, lo], ['usual (50 on avg.)', 50, dj], [`skilled (${BAND_HIGH})`, BAND_HIGH, hi]];
      bandLines(out, `level ${DJ_LEVEL}, starter gear`, bands);
      // By hand (issue #483, informational): a Voleur (Kick and Evasion at 18; the block's Druide has neither) with no click, then with a bot that clicks at once.
      const twin = aggregate<DungeonResult>(c, `dj:${DJ_LEVEL}:rogue`, raws);
      const hand = aggregate<DungeonResult>(c, `dj:${DJ_LEVEL}:rogue-hand`, raws);
      const hh = hand.hand!;
      out.line(`  by hand (a bot that clicks at once: an upper bound; a ${HAND_CLASS} at ${DJ_LEVEL}, the only hero with an interrupt and an emergency line at that level; informational): with no click → by hand`);
      out.line(`    wipes per run ${avg(twin.wipes).toFixed(2)} → ${avg(hand.wipes).toFixed(2)} · people fallen per run ${twin.deaths.toFixed(2)} → ${hand.deaths.toFixed(2)} · ${n(avg(twin.points) / 60)} → ${n(avg(hand.points) / 60)} XP/min · gold ${perHour(avg(twin.gold))} → ${perHour(avg(hand.gold))}`);
      out.line(`    clicks per run: ${hh.interruptsPerRun.toFixed(1)} interrupts, ${hh.emergenciesPerRun.toFixed(1)} emergency casts · an emergency line glowed ${pct(hh.glowShare)} of the fight time`);
      out.group(`Level ${DJ_LEVEL}`, () => {
        bandMetrics(out, `dj.${DJ_LEVEL}`, `Level ${DJ_LEVEL}, starter gear`, bands);
        out.group('By hand (a bot that clicks at once)', () => {
          const lab = `Level ${DJ_LEVEL}, ${HAND_CLASS} by hand`;
          out.metric(`dj.${DJ_LEVEL}.hand.wipesPerRun`, `${lab}: wipes per run`, hand.wipes, { unit: 'wipes/run', col: 'wipes/run (by hand)' });
          out.metric(`dj.${DJ_LEVEL}.hand.deathsPerRun`, `${lab}: people fallen per run`, hand.deathsBy, { col: 'fallen/run (by hand)' });
          out.metric(`dj.${DJ_LEVEL}.hand.xpMin`, `${lab}: XP per minute`, hand.points.map((x) => x / 60), { unit: 'XP/min', col: 'XP/min (by hand)' });
          out.metric(`dj.${DJ_LEVEL}.hand.glowShare`, `${lab}: share of the fight time an emergency line glowed`, hh.glowShare, { unit: 'share', col: 'glow share' });
          out.metric(`dj.${DJ_LEVEL}.rogue.wipesPerRun`, `Level ${DJ_LEVEL}, ${HAND_CLASS} with no click: wipes per run`, twin.wipes, { unit: 'wipes/run', col: 'wipes/run (no click)' });
          out.metric(`dj.${DJ_LEVEL}.rogue.deathsPerRun`, `Level ${DJ_LEVEL}, ${HAND_CLASS} with no click: people fallen per run`, twin.deathsBy, { col: 'fallen/run (no click)' });
          out.metric(`dj.${DJ_LEVEL}.rogue.xpMin`, `Level ${DJ_LEVEL}, ${HAND_CLASS} with no click: XP per minute`, twin.points.map((x) => x / 60), { unit: 'XP/min', col: 'XP/min (no click)' });
        });
        out.group('Starter gear', () => djMetrics(out, `dj.${DJ_LEVEL}`, `Level ${DJ_LEVEL}, starter gear`, dj, ['runsH', 'wipesPerRun', 'xpMin', 'goldH']));
        out.group('Full greens', () => djMetrics(out, `dj.${DJ_LEVEL}.green`, `Level ${DJ_LEVEL}, greens`, djGreen));
        out.metric(`dj.${DJ_LEVEL}.zoneXpMin`, `Level ${DJ_LEVEL}: the zone's XP per minute at that level, solo`, djZone.points, { unit: 'XP/min', col: "zone's XP/min, solo" });
        out.group('Give-ups', () => {
          const prefix = `dj.${DJ_LEVEL}.gaveUpBy`;
          for (const [seat, col] of [['tank', 'tank'], ['heal', 'healer']] as const) {
            for (const [cls, t] of dj.gaveUpBy[seat]) {
              out.row(classRef(cls), () => {
                out.metric(`${prefix}.${seat}.${cls}`, `Level ${DJ_LEVEL}, ${cls} as the ${col}: runs given up`, t.gaveUp / Math.max(1, t.runs), { unit: 'share', col: `gave up (${col})` });
                out.metric(`${prefix}.${seat}.${cls}.runs`, `Level ${DJ_LEVEL}, ${cls} as the ${col}: runs that ended`, t.runs, { col: `runs (${col})` });
              });
            }
          }
          for (const [id, t] of dj.gaveUpBy.dungeon) {
            out.row(dungeonRef(c, id), () => {
              out.metric(`${prefix}.dungeon.${id}`, `${id}: runs given up`, t.gaveUp / Math.max(1, t.runs), { unit: 'share', col: 'gave up' });
              out.metric(`${prefix}.dungeon.${id}.runs`, `${id}: runs that ended`, t.runs, { col: 'runs' });
            });
          }
        });
        out.group('By dungeon', () => {
          for (const [id, l] of dj.byDungeon) {
            out.row(dungeonRef(c, id), () => {
              out.metric(`dj.${DJ_LEVEL}.byDungeon.${id}.runs`, `${id}: completed runs over the seeds`, l.runs, { col: 'runs' });
              out.metric(`dj.${DJ_LEVEL}.byDungeon.${id}.wipes`, `${id}: wipes per run`, l.wipes / Math.max(1, l.runs), { unit: 'wipes/run', col: 'wipes/run' });
              out.metric(`dj.${DJ_LEVEL}.byDungeon.${id}.min`, `${id}: minutes per run`, l.minutes / Math.max(1, l.runs), { unit: 'min', col: 'min/run' });
            });
          }
        });
      });
    },
  },
  {
    id: 'rolls',
    title: 'Roll policies',
    flags: ['dungeon', 'seeds'],
    needs: () => [`dj:${DJ_LEVEL}:fair`, `dj:${DJ_LEVEL}:aggressive`],
    render(c, raws, out) {
      const dj = aggregate<DungeonResult>(c, `dj:${DJ_LEVEL}:fair`, raws);
      const djAggressive = aggregate<DungeonResult>(c, `dj:${DJ_LEVEL}:aggressive`, raws);
      out.line(`Roll policies at level ${DJ_LEVEL}, starter gear (${c.djMin} min): items won per hour, kicks and votes against the hero, the group's bonus, gold; reputation`);
      for (const r of [dj, djAggressive]) {
        const more = r === dj ? '' : ` (${itemsAll(r.won) >= itemsAll(dj.won) ? '+' : ''}${pct(itemsAll(r.won) / Math.max(1e-9, itemsAll(dj.won)) - 1)} items)`;
        out.line(`  ${r.policy.padEnd(10)} ${n(avg(r.runs))} runs · items/h ${itemsText(r.won)} = ${itemsAll(r.won).toFixed(1)}${more} · kicks ${n(avg(r.kicks))}, votes ${n(avg(r.votes))} · prime ${pct(r.prime)} · ${perHour(avg(r.gold))} · members lost/h ${(avg(r.left) / (r.minutes / 60)).toFixed(2)}`);
        out.line(`             reputation ${repText(r)} · Douteux: ${reachText(r.toDouteux)} · Fiable: ${reachText(r.toFiable)}`);
        const p = `rolls.${r.policy}`;
        out.row({ kind: 'policy', id: r.policy }, () => {
          out.metric(`${p}.itemsH`, `${r.policy} rolls: items won per hour`, itemsAll(r.won), { unit: 'items/h', col: 'items/h', headline: true });
          out.metric(`${p}.runsH`, `${r.policy} rolls: runs per hour`, r.runs, { unit: 'runs/h', col: 'runs/h' });
          out.metric(`${p}.kicks`, `${r.policy} rolls: kicked from the group`, r.kicks, { col: 'kicked', headline: true });
          out.metric(`${p}.votes`, `${r.policy} rolls: votes against the hero`, r.votes, { col: 'votes against' });
          out.metric(`${p}.prime`, `${r.policy} rolls: runs with the group's bonus`, r.prime, { unit: 'share', col: 'bonus runs' });
          out.metric(`${p}.goldH`, `${r.policy} rolls: gold per hour`, r.gold, { unit: 'copper/h', col: 'gold/h' });
          out.metric(`${p}.membersLostH`, `${r.policy} rolls: members lost per hour`, r.left.map((x) => x / (r.minutes / 60)), { unit: '/h', col: 'members lost/h' });
          out.metric(`${p}.repEnd`, `${r.policy} rolls: reputation at the end`, r.repEnd, { col: 'reputation' });
        });
      }
    },
  },
  {
    id: 'guild',
    title: 'The guild at level 18',
    flags: ['dungeon', 'guildHours', 'seeds'],
    needs: (c) => [`dj:${DJ_LEVEL}:fair`, 'guildGear', 'guildFarm', ...(c.guildHours > 0 ? [`dj:${DJ_LEVEL}:economy`, `dj:${DJ_LEVEL}:renown`] : [])],
    render(c, raws, out) {
      const dj = aggregate<DungeonResult>(c, `dj:${DJ_LEVEL}:fair`, raws);
      const gg = aggregate<GuildGearResult>(c, 'guildGear', raws);
      const gf = aggregate<GuildFarmResult>(c, 'guildFarm', raws);
      out.line(`The guild at level ${DJ_LEVEL} (the pilot recruits every eligible stranger and buys at the registrar as soon as it can: the charter at ${money(CONFIG.guild.charter.price)} with ${CONFIG.guild.charter.signatures} recruits, the places at ${CONFIG.guild.places.map(money).join(' / ')}, the tiers ${CONFIG.guild.tiers.slice(1).map((t) => `${t.size} at ${money(t.price)}`).join(', ')} once the roster is full)`);
      out.line(`  after ${c.djMin} min      ${rosterText(dj)}`);
      out.line(`    ${MILESTONES.map((m) => milestoneText(dj, m)).filter((x) => !/never/.test(x)).join(' · ')}`);
      out.line(`    ${lifeText(dj)}`);
      const rosterMetrics = (p: string, label: string, r: DungeonResult) => {
        out.metric(`${p}.recruits`, `${label}: recruits (before the charter)`, r.roster.map((x) => x.recruits), { col: 'recruits' });
        out.metric(`${p}.members`, `${label}: members`, r.roster.map((x) => x.members), { col: 'members', headline: true });
        out.metric(`${p}.size`, `${label}: roster size`, r.roster.map((x) => x.size), { col: 'roster size', headline: true });
        out.metric(`${p}.places`, `${label}: places`, r.roster.map((x) => x.places), { col: 'places' });
        out.metric(`${p}.founded`, `${label}: seeds with the guild founded`, r.roster.filter((x) => x.founded).length / Math.max(1, r.roster.length), { unit: 'share', col: 'seeds founded' });
        out.metric(`${p}.guildIn`, `${label}: guild members a run`, r.guildIn, { col: 'guild members/run' });
        out.metric(`${p}.busy`, `${label}: share of the online members in a dungeon of their own`, r.busyShare, { unit: 'share', col: 'busy share' });
        out.metric(`${p}.left`, `${label}: members who left, a seed`, r.left, { col: 'left' });
      };
      out.group(`After ${c.djMin} min`, () => rosterMetrics('guild.min', `The guild after ${c.djMin} min`, dj));
      out.line(`  new people met        ${n(avg(dj.namesPerHour))} an hour of dungeons (Player.namesMet: each has a unique name, ${n(avg(dj.namesPerHour) * 24)} a day at ×1 running nonstop)`);
      out.line(`  members' gear         average item level over the curve's target (1 = on it), ${gg.mean.length} checkpoints of ${GUILD_GEAR_EVERY} h in ${GUILD_GEAR_HOURS} h from level 10 (mean · lowest · highest · mean level): ${gg.hours.map((h, k) => `${h} h ${gg.mean[k].toFixed(2)} · ${gg.min[k].toFixed(2)} · ${gg.max[k].toFixed(2)} · L${Math.round(gg.level[k])}`).join(' | ')}; ${n(avg(gg.changesH))} items worn a member an hour`);
      out.line(`  the guild farming at 60  ten members (2 tanks, 2 healers, 6 damage dealers) at the par stranger's gear, ${FARM_HOURS} h of their own runs, everyone online; mean gs · share at the raid's recommended ${gf.rec}: ${gf.hours.map((h, k) => `${h} h ${Math.round(gf.gs[k])} · ${(gf.atRec[k] * 100).toFixed(0)} %`).join(' | ')}; ${n(avg(gf.wornH))} items worn a member an hour`);
      out.group('Names and gear', () => {
        out.row(otherRef('names', 'People met'), () => out.metric('guild.namesPerHour', 'New people met an hour of dungeons', dj.namesPerHour, { unit: 'people/h', col: 'new people/h', headline: true }));
        out.row(otherRef('gearCurve', "The members' gear against the curve"), () => {
          gg.hours.forEach((h, k) => {
            out.metric(`guild.gear.ratio${h}h`, `Members' average item level over the curve's target at ${h} h`, gg.mean[k], { unit: 'ratio', col: `item level / target at ${h} h`, headline: k === gg.hours.length - 1 });
            out.metric(`guild.gear.min${h}h`, `Members' lowest item level over the target at ${h} h`, gg.min[k], { unit: 'ratio', col: `lowest at ${h} h` });
          });
          out.metric('guild.gear.changesH', 'Items worn a member an hour (finds, own runs)', gg.changesH, { unit: 'items/h', col: 'items worn/h' });
        });
        out.row(otherRef('farm', 'The guild farming at 60'), () => {
          gf.hours.forEach((h, k) => {
            out.metric(`guild.farm.gs${h}h`, `Members' mean gear score at ${h} h of farming`, gf.gs[k], { unit: 'gs', col: `gs at ${h} h`, headline: k === gf.hours.length - 1 });
            if (k > 0) out.metric(`guild.farm.atRec${h}h`, `Members at the raid's recommended score at ${h} h of farming`, gf.atRec[k], { unit: 'share', col: `at raid rec. at ${h} h` });
          });
          out.metric('guild.farm.wornH', 'Items worn a member an hour (the guild farming at 60)', gf.wornH, { unit: 'items/h', col: 'items worn/h' });
        });
      });
      if (c.guildHours > 0) {
        const eco = aggregate<DungeonResult>(c, `dj:${DJ_LEVEL}:economy`, raws);
        out.line(`  after ${c.guildHours} h        ${rosterText(eco)} · ${n(avg(eco.runs))} runs/h, ${avg(eco.wipes).toFixed(2)} wipes per run`);
        out.line(`    ${MILESTONES.map((m) => milestoneText(eco, m)).join(' · ')}`);
        out.line(`    ${lifeText(eco)}`);
        out.group(`After ${c.guildHours} h`, () => {
          rosterMetrics('guild.economy', `The guild after ${c.guildHours} h`, eco);
          out.metric('guild.economy.runsH', 'The guild economy: runs per hour', eco.runs, { unit: 'runs/h', col: 'runs/h' });
          out.metric('guild.economy.wipesPerRun', 'The guild economy: wipes per run', eco.wipes, { unit: 'wipes/run', col: 'wipes/run' });
          out.group('Milestones', () => {
            for (const m of MILESTONES) {
              const got = eco.reached[m].filter((x) => !Number.isNaN(x.runs));
              if (eco.reached[m].length) out.row(otherRef(slug(m), m), () => out.metric(`guild.economy.milestone.${slug(m)}.min`, `${m}: minutes when it came (seeds that got there)`, got.map((x) => x.min), { unit: 'min', col: 'minutes' }));
            }
          });
        });
      }
      if (c.guildHours > 0) {
        const rn = aggregate<DungeonResult>(c, `dj:${DJ_LEVEL}:renown`, raws);
        const ranks = CONFIG.guild.renown.ranks;
        const reached = (i: number) => rn.rankHour.map((x) => x[i]).filter((x) => !Number.isNaN(x));
        out.line(`  renown (ANOTHER run of the same ${c.guildHours} h with the pilot's recruiting and training ON, for this block only: it invites the applicants and the contacts the renown admits, and sends the lowest member to the trainer; the runs above leave both off)`);
        out.line(`    renown earned     ${n(avg(rn.renownH))} points an hour · ${ranks.slice(1).map((r, i) => `${r.name} (${r.at}): ${reached(i).length ? `${reached(i).length}/${rn.rankHour.length} seeds, after ${avg(reached(i)).toFixed(1)} h` : `never in ${c.guildHours} h`}`).join(' · ')}`);
        out.line(`    people            ${n(avg(rn.invitedApplicantsH))} applicants and ${n(avg(rn.invitedContactsH))} contacts invited an hour · ${n(avg(rn.contactsH))} contacts kept an hour · ${n(avg(rn.trainedH))} members sent to train an hour · ${rosterText(rn)}`);
        out.line(`    orientation       lean ${n(avg(rn.lean))} (0 JcE, 1 JcJ) · ${n(avg(rn.applicantsKept))} applicants held after a renewal`);
        out.group('Renown (recruiting and training on)', () => {
          out.row(otherRef('renown', 'Renown'), () => {
            out.metric('guild.renown.perHour', 'Renown earned an hour (recruiting and training on)', rn.renownH, { unit: 'points/h', col: 'renown/h', headline: true });
            out.metric('guild.renown.applicantsH', 'Applicants invited an hour', rn.invitedApplicantsH, { unit: '/h', col: 'applicants invited/h' });
            out.metric('guild.renown.invitedContactsH', 'Contacts invited an hour', rn.invitedContactsH, { unit: '/h', col: 'contacts invited/h' });
            out.metric('guild.renown.contactsH', 'Contacts kept an hour', rn.contactsH, { unit: '/h', col: 'contacts kept/h' });
            out.metric('guild.renown.trainedH', 'Members sent to train an hour', rn.trainedH, { unit: '/h', col: 'trained/h' });
            out.metric('guild.renown.lean', 'The guild\'s lean at the end (0 all JcE, 1 all JcJ)', rn.lean, { unit: 'share', col: 'lean' });
            out.metric('guild.renown.applicantsKept', 'Applicants held after each renewal (mean per seed)', rn.applicantsKept, { col: 'applicants held' });
            out.metric('guild.renown.members', 'The guild after the hours (recruiting and training on): members', rn.roster.map((x) => x.members), { col: 'members' });
          });
          ranks.slice(1).forEach((r, i) => {
            if (reached(i).length) out.row(otherRef(slug(r.name), `Rank ${r.name}`), () => out.metric(`guild.renown.rank.${slug(r.name)}.hour`, `The hour the guild reached ${r.name} (seeds that did)`, reached(i), { unit: 'h', col: 'hour reached' }));
          });
        });
      }
    },
  },
  {
    id: 'guild-run',
    title: 'A guild run against strangers',
    flags: ['dungeon', 'seeds'],
    needs: () => [`dj:${DJ_LEVEL}:strangers`, `dj:${DJ_LEVEL}:guild`],
    render(c, raws, out) {
      const djStrangers = aggregate<DungeonResult>(c, `dj:${DJ_LEVEL}:strangers`, raws);
      const djGuild = aggregate<DungeonResult>(c, `dj:${DJ_LEVEL}:guild`, raws);
      out.line(`  a guild run (${MAX_PLACES} places, four online members of the right roles, at their starting gear score) against the finder's strangers, nobody recruited:`);
      for (const [name, r] of [['strangers', djStrangers], ['guild', djGuild]] as const) {
        const items = itemsAll(r.won) / Math.max(1e-9, avg(r.runs));
        out.line(`    ${name.padEnd(10)} ${n(avg(r.runs))} runs/h · ${avg(r.wipes).toFixed(2)} wipes per run · ${r.incidents.toFixed(2)} incidents per run · items ${itemsAll(r.won).toFixed(1)}/h (${items.toFixed(2)} a run) · prime on ${pct(r.prime)} of runs · ${r.guildIn.toFixed(2)} guild members a run`);
        out.row(otherRef(name, name === 'guild' ? 'A guild run' : 'The finder\'s strangers'), () => {
          out.metric(`guildRun.${name}.runsH`, `Guild run, ${name}: runs per hour`, r.runs, { unit: 'runs/h', col: 'runs/h' });
          out.metric(`guildRun.${name}.wipesPerRun`, `Guild run, ${name}: wipes per run`, r.wipes, { unit: 'wipes/run', col: 'wipes/run', headline: true });
          out.metric(`guildRun.${name}.incidents`, `Guild run, ${name}: incidents per run`, r.incidents, { col: 'incidents/run' });
          out.metric(`guildRun.${name}.itemsH`, `Guild run, ${name}: items won per hour`, itemsAll(r.won), { unit: 'items/h', col: 'items/h' });
          out.metric(`guildRun.${name}.prime`, `Guild run, ${name}: runs with the group's bonus`, r.prime, { unit: 'share', col: 'bonus runs' });
          out.metric(`guildRun.${name}.guildIn`, `Guild run, ${name}: guild members a run`, r.guildIn, { col: 'guild members/run' });
        });
      }
      out.line(`    the guild run wipes ${pct(1 - avg(djGuild.wipes) / Math.max(1e-9, avg(djStrangers.wipes)))} less`);
      out.row(otherRef('cut', 'Guild run against strangers'), () => out.metric('guildRun.wipeCut', 'The guild run wipes less than the strangers', 1 - avg(djGuild.wipes) / Math.max(1e-9, avg(djStrangers.wipes)), { unit: 'share', col: 'wipes cut', headline: true }));
    },
  },
  {
    id: 'traits',
    title: "Strangers' traits by rank",
    flags: ['tagMin'],
    needs: () => ['traits:finder', 'traits:road', 'traits:tag:none', ...NEW_TAGS.map((t) => `traits:tag:${t}`)],
    render(c, raws, out) {
      const rates = aggregate<TraitRank[]>(c, 'traits:finder', raws);
      const ratesZone = aggregate<TraitRank[]>(c, 'traits:road', raws);
      const traitName = (t: Trait) => c.content.traits[t];
      out.line(`Strangers' traits by the hero's rank (20 000 each: the finder's, a role of the queue's five; on the road, a carry possible)`);
      for (const [i, r] of rates.entries()) {
        const goods = GOOD_TRAITS.filter((t) => t !== 'carry').map((t) => `${traitName(t)} ${pct(r.each[t] ?? 0)}`).join(', ');
        const bads = (['ninja', 'leeroy', 'gear', 'quitter', 'afk'] as const).map((t) => `${traitName(t)} ${pct(r.each[t] ?? 0)}`).join(', ');
        const z = ratesZone[i];
        out.line(`  ${r.rank.name.padEnd(14)} good ${pct(r.good).padStart(6)} (${goods}) · bad ${pct(r.bad).padStart(6)} (${bads}) · on the road: good ${pct(z.good)}, ${traitName('carry')} ${pct(z.each.carry ?? 0)}`);
        const p = `traits.${slug(r.rank.name)}`;
        // The headlines: the lowest and the highest rank's good and bad shares.
        const head = i === 0 ? 'lowest rank' : i === rates.length - 1 ? 'highest rank' : undefined;
        out.row({ kind: 'rank', id: r.rank.name }, () => {
          out.metric(`${p}.good`, `${r.rank.name}: strangers with a good trait (the finder's)`, r.good, { unit: 'share', col: 'good', headline: head });
          out.metric(`${p}.bad`, `${r.rank.name}: strangers with a bad trait (the finder's)`, r.bad, { unit: 'share', col: 'bad', headline: head });
          out.metric(`${p}.roadGood`, `${r.rank.name}: strangers with a good trait (on the road)`, z.good, { unit: 'share', col: 'good on the road' });
          out.metric(`${p}.roadCarry`, `${r.rank.name}: carries on the road`, z.each.carry ?? 0, { unit: 'share', col: 'carries on the road' });
          for (const t of [...GOOD_TRAITS, 'ninja', 'leeroy', 'gear', 'quitter', 'afk'] as const) out.metric(`${p}.each.${t}`, `${r.rank.name}: strangers with the ${traitName(t)} trait (the finder's)`, r.each[t] ?? 0, { unit: 'share', col: traitName(t) });
        });
      }
      // The 17 new tags: how many strangers carry each, and what it does to a run when every stranger carries it (the probe), against none.
      const none = aggregate<DungeonResult>(c, 'traits:tag:none', raws);
      out.line(`New tags (${NEW_TAGS.length}): the share of the finder's strangers at the lowest rank; then a random-dungeon run of ${c.tagMin} min at level ${DJ_LEVEL} whose strangers ALL carry that one tag (nobody recruited), against strangers without any: wipes per run, people fallen per run, strangers leaving a run`);
      out.line(`  ${'no tag'.padEnd(16)} ${' '.repeat(7)}             · wipes ${avg(none.wipes).toFixed(2)} · deaths ${none.deaths.toFixed(2)} · leaving ${none.leavings.toFixed(2)}`);
      out.group('New tags', () => {
        out.row(otherRef('none', "No tag (the probe's baseline)"), () => {
          out.metric('traits.tag.none.wipesPerRun', 'No tag: wipes per run', none.wipes, { unit: 'wipes/run', col: 'wipes/run' });
          out.metric('traits.tag.none.deathsPerRun', 'No tag: people fallen per run', none.deathsBy, { unit: 'deaths/run', col: 'deaths/run' });
          out.metric('traits.tag.none.leavings', 'No tag: strangers leaving a run', none.leavingsBy, { unit: 'leavings/run', col: 'leavings/run' });
        });
        for (const t of NEW_TAGS) {
          const r = aggregate<DungeonResult>(c, `traits:tag:${t}`, raws);
          const share = rates[0]?.each[t] ?? 0;
          const d = (v: number, base: number) => `${v >= base ? '+' : '−'}${Math.abs(v - base).toFixed(2)}`;
          out.line(`  ${traitName(t).padEnd(16)} ${pct(share).padStart(7)} of strangers · wipes ${avg(r.wipes).toFixed(2)} (${d(avg(r.wipes), avg(none.wipes))}) · deaths ${r.deaths.toFixed(2)} (${d(r.deaths, none.deaths)}) · leaving ${r.leavings.toFixed(2)} (${d(r.leavings, none.leavings)})`);
          out.row(otherRef(t, traitName(t)), () => {
            out.metric(`traits.tag.${t}.share`, `${traitName(t)}: strangers with the tag (the finder's, lowest rank)`, share, { unit: 'share', col: 'share' });
            out.metric(`traits.tag.${t}.wipesPerRun`, `${traitName(t)}: wipes per run when every stranger has it`, r.wipes, { unit: 'wipes/run', col: 'wipes/run' });
            out.metric(`traits.tag.${t}.deathsPerRun`, `${traitName(t)}: people fallen per run when every stranger has it`, r.deathsBy, { unit: 'deaths/run', col: 'deaths/run' });
            out.metric(`traits.tag.${t}.leavings`, `${traitName(t)}: strangers leaving a run when every stranger has it`, r.leavingsBy, { unit: 'leavings/run', col: 'leavings/run' });
          });
        }
      });
      out.series({ key: 'traits.goodByRank', label: "Strangers with a good trait, by the hero's rank (the finder's)", unit: 'share', xLabel: 'rank', x: rates.map((_, i) => i + 1), y: rates.map((r) => r.good) });
    },
  },
  {
    id: 'calendar',
    title: 'Raid night presence',
    flags: ['seeds'],
    needs: (c) => (c.content.raids.some((r) => r.name === 'Molten Core') ? ['calendar'] : []),
    render(c, raws, out) {
      if (!c.content.raids.some((r) => r.name === 'Molten Core')) return;
      const nights = aggregate<CalendarNight[]>(c, 'calendar', raws);
      const mean = (f: (n: CalendarNight) => number[]) => avg(nights.flatMap(f));
      out.line(`The guild calendar's raid night (Molten Core, the raid block's guild of 40 at ${CONFIG.levels.max}, each member with their own tags, pace and toggles, loyalty 60; ${nights.length} seeds, each sampled every 10 min over the ${CONFIG.calendar.windowMs / 3_600_000} h of a night): the members online and the raid's roster, with no event, inside a first event of the week and inside a second one`);
      for (const [key, name, f] of [['unplanned', 'no event', (n: CalendarNight) => n.unplanned], ['planned', 'first event', (n: CalendarNight) => n.planned], ['second', 'second event', (n: CalendarNight) => n.second]] as const) {
        const online = mean((n) => f(n).online), guild = mean((n) => f(n).guild), strangers = mean((n) => f(n).strangers), score = mean((n) => f(n).score);
        out.line(`  ${name.padEnd(13)} ${online.toFixed(1)} of 40 online · guild seats ${guild.toFixed(1)} · strangers ${strangers.toFixed(1)} · readiness ${pct(score)}`);
        out.row(otherRef(key, name), () => {
          out.metric(`calendar.${key}.online`, `Raid night, ${name}: guild members online`, online, { unit: 'members', col: 'online', headline: key === 'planned' });
          out.metric(`calendar.${key}.guild`, `Raid night, ${name}: guild seats of the raid`, guild, { unit: 'seats', col: 'guild seats' });
          out.metric(`calendar.${key}.strangers`, `Raid night, ${name}: strangers in the raid`, strangers, { unit: 'seats', col: 'strangers' });
          out.metric(`calendar.${key}.score`, `Raid night, ${name}: readiness score`, score, { unit: 'share', col: 'score' });
        });
      }
      const signBg = avg(nights.map((n) => n.signups.bg)), first = avg(nights.map((n) => n.signups.first)), second = avg(nights.map((n) => n.signups.second)), planned = avg(nights.map((n) => n.signups.secondPlanned));
      out.line(`  sign-ups (the raid's count: the hero and the signed-up members): a battleground night alone ${signBg.toFixed(1)} of 15 · first event ${first.toFixed(1)} · second event ${second.toFixed(1)} when its night opens (${planned.toFixed(1)} counted when it is planned, the first one still ahead)`);
      out.row(otherRef('signups', 'Sign-ups'), () => {
        out.metric('calendar.signups.first', 'Sign-ups of the week\'s first event', first, { unit: 'players', col: 'first event' });
        out.metric('calendar.signups.second', 'Sign-ups of the week\'s second event, when its night opens', second, { unit: 'players', col: 'second event' });
        out.metric('calendar.signups.secondPlanned', 'Sign-ups of the week\'s second event, as counted when it is planned', planned, { unit: 'players', col: 'second, planned' });
        out.metric('calendar.signups.bg', 'Sign-ups of a battleground night alone in its week (the hero and the signed-up members in his bracket)', signBg, { unit: 'players', col: 'bg night' });
      });
      const bgm = avg(nights.map((n) => n.bgNight.matches)), seats = avg(nights.map((n) => n.bgNight.seats)), honorH = avg(nights.map((n) => n.bgNight.honorH)), cpuMs = avg(nights.map((n) => n.bgNight.cpuMs));
      out.line(`  a battleground night played away (Arathi Basin, ${nights.length} seeds, one catch-up each): ${bgm.toFixed(1)} matches · ${seats.toFixed(1)} guild members a match on the hero's team · honor ${honorH.toFixed(0)} an hour · ${(cpuMs / 1000).toFixed(1)} s of CPU (the bar: ${CONFIG.calendar.awayBarMs / 1000} s)`);
      out.row(otherRef('bgNight', 'Battleground night'), () => {
        out.metric('calendar.bgNight.matches', 'Matches of an absent battleground night', bgm, { unit: 'matches', col: 'matches' });
        out.metric('calendar.bgNight.seats', 'Guild members a match on the hero\'s team, in an absent night', seats, { unit: 'seats', col: 'guild seats' });
        out.metric('calendar.bgNight.honorH', 'Honor an hour of an absent battleground night', honorH, { unit: 'honor/h', col: 'honor/h' });
        out.metric('calendar.bgNight.cpuMs', 'CPU of an absent battleground night\'s catch-up', cpuMs, { unit: 'ms', col: 'CPU', noisy: true });
      });
      const rn = (f: (n: CalendarNight['raidNight']) => number) => avg(nights.map((n) => f(n.raidNight)));
      const rCpu = rn((r) => r.cpuMs), bAway = rn((r) => r.bossesAway), bLive = rn((r) => r.bossesLive), wAway = rn((r) => r.wipesAway), wLive = rn((r) => r.wipesLive);
      out.line(`  a raid night played away (Molten Core, ${nights.length} seeds, one catch-up each) beside the same night present: bosses down ${bAway.toFixed(1)} away · ${bLive.toFixed(1)} present · wipes ${wAway.toFixed(1)} away · ${wLive.toFixed(1)} present · ${(rCpu / 1000).toFixed(1)} s of CPU away (the bar: ${CONFIG.calendar.awayBarMs / 1000} s)`);
      out.row(otherRef('raidNight', 'Raid night'), () => {
        out.metric('calendar.raidNight.cpuMs', `CPU of an absent raid night's catch-up (the bar: ${CONFIG.calendar.awayBarMs / 1000} s)`, rCpu, { unit: 'ms', col: 'CPU', noisy: true });
        out.metric('calendar.raidNight.bossesAway', 'Bosses down in an absent raid night', bAway, { unit: 'bosses', col: 'bosses away' });
        out.metric('calendar.raidNight.bossesLive', 'Bosses down in the same raid night, present', bLive, { unit: 'bosses', col: 'bosses present' });
        out.metric('calendar.raidNight.wipesAway', 'Wipes in an absent raid night', wAway, { unit: 'wipes', col: 'wipes away' });
        out.metric('calendar.raidNight.wipesLive', 'Wipes in the same raid night, present', wLive, { unit: 'wipes', col: 'wipes present' });
      });
    },
  },
  {
    id: 'dungeons-high',
    title: 'Random dungeons at the cap',
    flags: ['dungeonLevel', 'dungeon', 'seeds'],
    needs: (c) => (c.djHigh > 0 ? [`dj:${c.djHigh}:green`, `dj:${c.djHigh}:blue`, `zone:dj:${c.djHigh}:green`, `dj:${c.djHigh}:green-m${BAND_LOW}`, `dj:${c.djHigh}:green-m${BAND_HIGH}`] : []),
    render(c, raws, out) {
      if (c.djHigh <= 0) return;
      const H = c.djHigh;
      const djHigh = aggregate<DungeonResult>(c, `dj:${H}:green`, raws);
      const djHighBlue = aggregate<DungeonResult>(c, `dj:${H}:blue`, raws);
      const djHighZone = aggregate<ZoneResult>(c, `zone:dj:${H}:green`, raws);
      out.line(`Random dungeons at level ${H}, in a full doll of greens of that level (${c.djMin} min)`);
      out.line(`  runs completed     ${range(djHigh.runs, n)} · wipes per run ${range(djHigh.wipes, (v) => v.toFixed(2))} · gave up ${range(djHigh.gaveUp, pct)} · incidents per run ${djHigh.incidents.toFixed(2)} · ${rosterText(djHigh)}`);
      out.line(`  incidents by kind  ${kindsText(djHigh)} (per run)`);
      out.line(`  in a full doll of blues: ${n(avg(djHighBlue.runs))} runs, ${range(djHighBlue.wipes, (v) => v.toFixed(2))} wipes per run · items won per hour ${itemsText(djHighBlue.won)}`);
      const xpText = H >= CONFIG.levels.max ? `no XP at level ${H}` : `${n(avg(djHigh.points) / 60)} XP/min, ${pct(avg(djHigh.points) / 60 / Math.max(1, avg(djHighZone.points)))} of the zone's at that level (${n(avg(djHighZone.points))} XP/min)`;
      out.line(`  ${xpText} · gold ${perHour(avg(djHigh.gold))} (the zone: ${perHour(djHighZone.goldH)})`);
      out.line(`  repairs per run    ${money(Math.round(djHigh.repairs))} · the end chest ${money(Math.round(djHigh.chest))} · items won per hour ${itemsText(djHigh.won)}`);
      for (const l of dungeonLines(c, H, djHigh)) out.line(l);
      const loHigh = aggregate<DungeonResult>(c, `dj:${H}:green-m${BAND_LOW}`, raws);
      const hiHigh = aggregate<DungeonResult>(c, `dj:${H}:green-m${BAND_HIGH}`, raws);
      const bandsHigh: Band[] = [[`noob (${BAND_LOW})`, BAND_LOW, loHigh], ['usual (50 on avg.)', 50, djHigh], [`skilled (${BAND_HIGH})`, BAND_HIGH, hiHigh]];
      bandLines(out, `level ${H}, greens`, bandsHigh);
      out.group(`Level ${H}`, () => {
        out.group('Full greens', () => djMetrics(out, `dj.${H}.green`, `Level ${H}, greens`, djHigh, ['runsH', 'wipesPerRun', 'goldH', 'itemsH']));
        bandMetrics(out, `dj.${H}.green`, `Level ${H}, greens`, bandsHigh);
        out.group('Full blues', () => djMetrics(out, `dj.${H}.blue`, `Level ${H}, blues`, djHighBlue, ['wipesPerRun']));
        out.group('By dungeon', () => {
          for (const [id, l] of djHigh.byDungeon) {
            out.row(dungeonRef(c, id), () => {
              out.metric(`dj.${H}.byDungeon.${id}.runs`, `${id}: completed runs over the seeds (greens)`, l.runs, { col: 'runs' });
              out.metric(`dj.${H}.byDungeon.${id}.wipes`, `${id}: wipes per run (greens)`, l.wipes / Math.max(1, l.runs), { unit: 'wipes/run', col: 'wipes/run' });
              out.metric(`dj.${H}.byDungeon.${id}.min`, `${id}: minutes per run (greens)`, l.minutes / Math.max(1, l.runs), { unit: 'min', col: 'min/run' });
            });
          }
        });
        out.group('The zone, solo', () => {
          out.metric(`dj.${H}.zoneGoldH`, `Level ${H}: the zone's gold per hour, solo`, djHighZone.gross.map((g) => g / (c.zoneMin / 60)), { unit: 'copper/h', col: 'gold/h' });
          out.metric(`dj.${H}.zoneXpMin`, `Level ${H}: the zone's XP per minute, solo`, djHighZone.points, { unit: 'XP/min', col: 'XP/min' });
        });
      });
    },
  },
  {
    id: 'set',
    title: 'The Dungeon Set at the cap',
    flags: ['set', 'setHours', 'setCap', 'rank', 'seeds'],
    needs: (c) => (c.setOn ? ['set:wish', 'set:nowish'] : []),
    render(c, raws, out) {
      if (!c.setOn) return;
      const withW = aggregate<SetResult | null>(c, 'set:wish', raws);
      const without = aggregate<SetResult | null>(c, 'set:nowish', raws);
      if (!withW || !without) return;
      const S = withW.set;
      out.line(`The Dungeon Set at level ${CONFIG.levels.max} (${c.content.hero.defaultClass}: ${S.name}, ${S.pieces.length} pieces, ${withW.goal} with a source), a full doll of greens of that level${c.rank > 0 ? ` and the quartermaster's rank ${c.rank} gear on (--rank)` : ''}, random dungeons as DPS, fair rolls (${c.seeds} seeds, each until the set is whole or ${c.setCap} h):`);
      for (const [name, key, r] of [['with the wishlist', 'wish', withW], ['without it', 'nowish', without]] as const) {
        const over = r.at.map((xs, h) => `${h + 1} h ${n(avg(xs))}`).join(', ');
        const done = r.full.filter((x) => !Number.isNaN(x));
        const whole = done.length === r.full.length ? `${n(avg(done))} h (${n(Math.min(...done))} – ${n(Math.max(...done))})` : `≈ ${n(r.estimate)} h (${done.length}/${r.full.length} seeds whole within ${c.setCap} h${done.length ? `, in ${n(avg(done))} h` : ''}; the others extrapolated at their last pieces' pace)`;
        out.line(`  ${name.padEnd(18)} pieces owned after ${over} · ${withW.goal}/${S.pieces.length} in ${whole} · blues won ${n(r.blues)}/h over the first ${c.setHours} h (${n(r.bluesAll)}/h over the whole run) · ${n(r.runsH)} runs/h · ${pct(r.hitShare)} of runs in a dungeon that drops a ${name === 'without it' ? 'missing' : 'wished'} piece`);
        const p = `set.${key}`;
        out.group('The set', () => out.row(otherRef(key, key === 'wish' ? 'With the wishlist' : 'Without it'), () => {
          out.metric(`${p}.hours`, `Set ${name}: hours to the whole set (the seeds that fall short extrapolated)`, r.estimates, { unit: 'h', col: 'hours to the set', headline: true });
          out.metric(`${p}.bluesH`, `Set ${name}: blues won per hour over the first ${c.setHours} h`, r.blues, { unit: 'items/h', col: `blues/h (first ${c.setHours} h)` });
          out.metric(`${p}.bluesAllH`, `Set ${name}: blues won per hour over the whole run`, r.bluesAll, { unit: 'items/h', col: 'blues/h (whole run)' });
          out.metric(`${p}.runsH`, `Set ${name}: runs per hour`, r.runsH, { unit: 'runs/h', col: 'runs/h' });
          out.metric(`${p}.hitShare`, `Set ${name}: runs in a dungeon that drops a ${key === 'nowish' ? 'missing' : 'wished'} piece`, r.hitShare, { unit: 'share', col: 'runs with a drop' });
        }));
        out.series({ key: `set.${key}.piecesByHour`, label: `Set pieces owned, ${name}`, unit: 'pieces', xLabel: 'hour', x: r.at.map((_, h) => h + 1), y: r.at.map((xs) => avg(xs)) });
      }
      out.line(`  without the wishlist, the set takes ${(without.estimate / Math.max(1e-9, withW.estimate)).toFixed(2)}× as long`);
      out.metric('set.slowdown', 'Without the wishlist, the set takes this many times as long', without.estimate / Math.max(1e-9, withW.estimate), { unit: '×', col: 'slowdown', headline: true, group: ['The set'], row: otherRef('slowdown', 'Without the wishlist, against with it') });
      out.line(`  by dungeon (the random queue's picks at ${CONFIG.levels.max}, with the wishlist): band, completed runs over the seeds, wipes and minutes a run, its pieces of the set (and how many a run drops), pieces won there`);
      for (const l of withW.lines) out.line(l);
      out.group('By dungeon', () => {
        for (const d of withW.rows) {
          out.row(dungeonRef(c, d.id), () => {
            out.metric(`set.byDungeon.${d.id}.runs`, `${d.id}: completed runs over the seeds`, d.runs, { col: 'runs' });
            out.metric(`set.byDungeon.${d.id}.wipes`, `${d.id}: wipes per run`, d.wipes / Math.max(1, d.runs), { unit: 'wipes/run', col: 'wipes/run' });
            out.metric(`set.byDungeon.${d.id}.min`, `${d.id}: minutes per run`, d.minutes / Math.max(1, d.runs), { unit: 'min', col: 'min/run' });
            out.metric(`set.byDungeon.${d.id}.pieces`, `${d.id}: pieces of the set it drops`, d.pieces, { col: 'set pieces' });
            out.metric(`set.byDungeon.${d.id}.piecesRun`, `${d.id}: pieces of the set dropped a run`, d.perRun, { col: 'pieces/run' });
            out.metric(`set.byDungeon.${d.id}.won`, `${d.id}: pieces won there`, d.won, { col: 'pieces won' });
          });
        }
      });
    },
  },
  {
    id: 'plateau',
    title: 'The level-60 plateau',
    flags: ['plateau', 'plateauHours', 'plateauSeeds'],
    needs: (c) => (c.plateauOn ? ['plateau'] : []),
    render(c, raws, out) {
      if (!c.plateauOn) return;
      const r = aggregate<PlateauResult>(c, 'plateau', raws);
      out.line(`The level-60 plateau (${c.content.hero.defaultClass} in a full doll of greens with 150 g, random dungeons and the weekly raid as their own spec, ${c.plateauHours} h, ${c.plateauSeeds} seeds): gear score ${n(avg(r.gs0))} → ${n(avg(r.gs10))} after 10 h → ${n(avg(r.gsEnd))} · ${n(avg(r.bluesH))} blues/h · ${n(avg(r.purplesWeek))} purples/week · ${n(avg(r.runsH))} runs/h · ${n(avg(r.wipesRun))} wipes/run`);
      out.group('Plateau', () => {
        out.metric('plateau.gs0', 'Plateau: the hero\'s gear score at the start', r.gs0, { unit: 'GS', col: 'GS at 0 h' });
        out.metric('plateau.gs10', 'Plateau: the hero\'s gear score after 10 h', r.gs10, { unit: 'GS', col: 'GS at 10 h' });
        out.metric('plateau.gsEnd', `Plateau: the hero's gear score after ${c.plateauHours} h`, r.gsEnd, { unit: 'GS', col: 'GS at the end', headline: true });
        out.metric('plateau.bluesH', 'Plateau: blues won per hour', r.bluesH, { unit: 'items/h', col: 'blues/h' });
        out.metric('plateau.purplesWeek', 'Plateau: purples the hero won per week of game time', r.purplesWeek, { unit: 'items/week', col: 'purples/week' });
        out.metric('plateau.runsH', 'Plateau: runs per hour', r.runsH, { unit: 'runs/h', col: 'runs/h' });
        out.metric('plateau.wipesRun', 'Plateau: wipes per run', r.wipesRun, { unit: 'wipes/run', col: 'wipes/run' });
      });
    },
  },
  {
    id: 'rep',
    title: 'Zone reputation at the cap',
    flags: ['rep', 'seeds'],
    needs: (c) => (c.repHours > 0 ? ['rep'] : []),
    render(c, raws, out) {
      if (c.repHours <= 0) return;
      const r = aggregate<RepResult | null>(c, 'rep', raws);
      if (!r) return;
      const { z, f, pts, gold, gross, quests, questShare } = r;
      const MAXL = CONFIG.levels.max;
      const rate = avg(pts);
      const g60 = avg(gold);
      const hours = (p: number) => n(p / Math.max(1, rate));
      const ranks = CONFIG.reputation.ranks.slice(1).map((rk) => `${rk.name} ${hours(rk.min)} h`).join(' · ');
      out.line(`Zone reputation at level ${MAXL} (${c.content.hero.defaultClass} in a full doll of greens, solo, ${c.repHours} h, ${c.seeds} seeds): ${z.name} (${z.minLevel}-${z.maxLevel}), ${f.name}`);
      out.line(`  points per hour    ${range(pts, n)} (${pct(questShare)} from quests, ${n(avg(quests))} quests/h; the zone's quests give ${n(avg(z.quests.map((q) => q.rep?.[f.id] ?? 0)))} on average before the distance)`);
      out.line(`  hours to           ${ranks}`);
      const H = (copper: number) => `${n(copper / Math.max(1, g60))} h`;
      const R = CONFIG.reputation;
      const M = CONFIG.mount;
      const epic = M.price[1];
      const off = Math.round(epic * (1 - M.discount));
      out.line(`  gold per hour      ${perHour(g60)} kept (${perHour(avg(gross))} earned, less the supplies and repairs) · the emissary: ${tabardName(f)} ${money(R.prices.tabard)} at ${goodRank('tabard').name} (${H(R.prices.tabard)})`);
      out.line(`  the mounts         ${money(M.price[0])} at level ${M.level[0]} (${H(M.price[0])} of this gold) · the epic one ${money(epic)} at ${M.level[1]}: ${H(epic)} of the gold kept at ${MAXL}, ${money(off)} with an Exalté faction's discount: ${H(off)} (−${n((epic - off) / Math.max(1, g60))} h)`);
      // Written in the report's order, each in its category.
      const REP = ['Reputation'];
      out.metric('rep.pointsH', 'Zone reputation: points per hour', pts, { unit: 'points/h', col: 'points/h', headline: true, group: REP });
      out.metric('rep.goldH', 'Zone reputation: gold kept per hour', gold, { unit: 'copper/h', col: 'gold kept/h', headline: true, group: ['Gold'] });
      out.metric('rep.grossH', 'Zone reputation: gold earned per hour', gross, { unit: 'copper/h', col: 'gold earned/h', group: ['Gold'] });
      out.metric('rep.questsH', 'Zone reputation: quests per hour', quests, { unit: 'quests/h', col: 'quests/h', group: REP });
      out.metric('rep.questShare', 'Zone reputation: share of the points from quests', questShare, { unit: 'share', col: 'share from quests', group: REP });
      out.group('Hours to each rank', () => {
        for (const rk of CONFIG.reputation.ranks.slice(1)) out.row({ kind: 'rank', id: rk.name }, () => out.metric(`rep.hoursTo.${slug(rk.name)}`, `Zone reputation: hours to ${rk.name}`, rk.min / Math.max(1, rate), { unit: 'h', col: 'hours' }));
      });
      out.group('Mounts', () => out.metric('rep.hoursToEpicMount', 'Zone reputation: hours of the gold kept for the epic mount', epic / Math.max(1, g60), { unit: 'h', col: 'hours for the epic mount', headline: true }));
    },
  },
  {
    id: 'rares',
    title: 'Rares at the cap',
    flags: ['rares', 'raresHours', 'seeds'],
    needs: (c) => (c.raresOn ? ['rares', ...(lowRaresZone(c) ? [`zoneAt:${lowRaresZone(c)!.id}`] : []), ...(c.repHours > 0 ? ['rep'] : [])] : []),
    render(c, raws, out) {
      if (!c.raresOn) return;
      const R = aggregate<RaresResult | null>(c, 'rares', raws);
      const repRun = c.repHours > 0 ? aggregate<RepResult | null>(c, 'rep', raws) : null;
      const MAXL = CONFIG.levels.max;
      if (R) {
        const all = R.kills.step + R.kills.ordinary + R.kills.quest;
        const done = R.full.filter((x) => !Number.isNaN(x));
        const mid = R.timers[Math.floor(R.timers.length / 2)];
        out.line(
          `Rares at level ${MAXL} (${c.content.hero.defaultClass} in a full doll of greens, solo, ${c.raresHours} h, ${c.seeds} seeds): ${R.z.name} (${R.z.minLevel}-${R.z.maxLevel}), ${R.total} rares, respawn ${durationText(R.timers[0])} – ${durationText(R.timers[R.timers.length - 1])} (median ${durationText(mid)})`,
        );
        out.line(`  rares killed       ${all.toFixed(2)}/h (on rare steps ${R.kills.step.toFixed(2)}, in ordinary fights ${R.kills.ordinary.toFixed(2)}, on quests ${R.kills.quest.toFixed(2)}) · blues from them ${R.blues.toFixed(2)}/h`);
        out.line(`  rare steps         ${R.each.toFixed(2)} an outing that sets off with a rare up (${R.outings.toFixed(2)} outings/h) · ${pct(R.noneUp)} of outings set off with none up · ${pct(R.fell)} of rare steps saw their rare fall before their turn · ≈ ${pct(R.lost)} of the rare steps found none up`);
        const whole = done.length === R.full.length ? `${n(avg(done))} h (${n(Math.min(...done))} – ${n(Math.max(...done))})` : `≈ ${n(avg(R.estimates))} h (${done.length}/${R.full.length} seeds complete within ${c.raresHours} h${done.length ? `, in ${n(avg(done))} h` : ''}; the others extrapolated at their last finds' pace)`;
        out.line(`  the collection     ${range(R.got, (v) => v.toFixed(1))} of ${R.total} after ${c.raresHours} h · complete in ${whole} · its purse ${money(collectionGold(R.z))}${R.f ? ` and +${CONFIG.rare.collection.rep} réputation` : ''}`);
        const repLine = repRun && repRun.z.id === R.z.id ? ` (the reputation block's: ${perHour(avg(repRun.gold))}, ${n(avg(repRun.pts))} points/h)` : '';
        out.line(`  gold kept          ${perHour(avg(R.gold))} · ${R.f ? `${R.f.name} ${n(avg(R.pts))} points/h` : 'no faction'}${repLine}`);
        out.group('Kills', () => {
          out.metric('rares.killsH', 'Rares killed per hour', all, { unit: 'rares/h', col: 'rares/h', headline: true });
          out.metric('rares.stepKillsH', 'Rares killed per hour on rare steps', R.kills.step, { unit: 'rares/h', col: 'on rare steps' });
          out.metric('rares.ordinaryKillsH', 'Rares killed per hour in ordinary fights', R.kills.ordinary, { unit: 'rares/h', col: 'in ordinary fights' });
          out.metric('rares.questKillsH', 'Rares killed per hour on quests', R.kills.quest, { unit: 'rares/h', col: 'on quests' });
          out.metric('rares.bluesH', 'Blues from the rares per hour', R.blues, { unit: 'items/h', col: 'blues/h', headline: true });
        });
        out.group('Rare steps', () => {
          out.metric('rares.noneUp', 'Outings that set off with no rare up', R.noneUp, { unit: 'share', col: 'outings with none up' });
          out.metric('rares.lost', 'Rare steps that found none up', R.lost, { unit: 'share', col: 'steps with none up' });
        });
        out.group('Collection', () => {
          out.metric('rares.got', `Rares of the collection found after ${c.raresHours} h`, R.got, { col: `found after ${c.raresHours} h`, headline: true });
          out.metric('rares.hoursToComplete', 'Hours to complete the collection (the seeds that fall short extrapolated)', R.estimates, { unit: 'h', col: 'hours to complete', headline: true });
        });
        out.group('Gold and faction', () => {
          out.metric('rares.goldH', 'Gold kept per hour', R.gold, { unit: 'copper/h', col: 'gold kept/h' });
          out.metric('rares.pointsH', 'Faction points per hour', R.pts, { unit: 'points/h', col: 'points/h' });
        });
      }
      const low = lowRaresZone(c);
      if (low) {
        const L = aggregate<ZoneAtResult>(c, `zoneAt:${low.id}`, raws);
        out.line(`  the rare rule at ${L.z.name} (${L.z.minLevel}-${L.z.maxLevel}, ${zoneRares(L.z).length} rares) at level ${L.level}: ${n(avg(L.points))} XP/min (${pct(avg(L.rates))} of a level), rares ${pct(L.rareShare)} of its fights in ordinary fights (${pct(L.rareOther)} on rare steps and quests)`);
        out.group(`The rare rule at ${L.z.name}`, () => {
          out.metric('rares.low.xpMin', `The rare rule at ${L.z.name}: XP per minute`, L.points, { unit: 'XP/min', col: 'XP/min' });
          out.metric('rares.low.levelPerMin', `The rare rule at ${L.z.name}: level per minute`, L.rates, { unit: 'level/min', col: 'level/min' });
          out.metric('rares.low.rareShare', `The rare rule at ${L.z.name}: rares among its ordinary fights`, L.rareShare, { unit: 'share', col: 'rares among its fights' });
        });
      }
    },
  },
  {
    id: 'raid',
    title: 'Weekly raid at the cap',
    flags: ['raid', 'raidWeeks', 'raidWeekH', 'raidId', 'raidGear', 'rank', 'seeds'],
    needs: (c) => (c.raidOn && c.raid ? ['raid:full', 'raid:noob', 'raid:skilled', 'raid:half', 'raid:master', ...c.content.raids.filter((r) => r !== c.raid).map((r) => `raid:all:${r.id}`)] : []),
    render(c, raws, out) {
      if (!c.raidOn || !c.raid) return;
      const R = c.raid;
      const WEEKS = c.raidWeeks;
      const raidGroup: EntityRef = { kind: 'raid', id: R.id, label: R.name };
      const raidFull = aggregate<RaidWeek[][]>(c, 'raid:full', raws);
      const raidNoob = aggregate<RaidWeek[][]>(c, 'raid:noob', raws);
      const raidSkilled = aggregate<RaidWeek[][]>(c, 'raid:skilled', raws);
      const raidHalf = aggregate<RaidWeek[][]>(c, 'raid:half', raws);
      const raidMaster = aggregate<RaidWeek[][]>(c, 'raid:master', raws);
      /** A week's mean over the seeds (a seed that raided fewer weeks counts 0 for the missing ones). */
      const week = (ws: RaidWeek[][], f: (w: RaidWeek) => number) => Array.from({ length: WEEKS }, (_, k) => avg(ws.map((x) => (x[k] ? f(x[k]) : 0))));
      const row = (xs: number[], d = 1) => xs.map((x) => x.toFixed(d)).join(' ');
      const flat = (ws: RaidWeek[][]) => ws.flat();
      /** The first week each seed cleared it (all its bosses in one week), « – » for never in WEEKS. */
      const clearOf = (ws: RaidWeek[][]) => ws.map((x) => x.findIndex((w) => w.cleared) + 1);
      const clearText = (ws: RaidWeek[][]) => {
        const cl = clearOf(ws);
        const got = cl.filter((k) => k > 0);
        return got.length ? `cleared on week ${cl.map((k) => (k > 0 ? k : '–')).join(',')} (mean ${n(avg(got))} for the ${got.length}/${cl.length} seeds that did)` : `never cleared in ${WEEKS} weeks`;
      };
      const perSeed = (ws: RaidWeek[][], f: (w: RaidWeek) => number) => ws.map((x) => avg(x.map(f)));
      const metrics = (v: string, label: string, ws: RaidWeek[][], head = false) => {
        out.metric(`raid.${v}.bossesWeek`, `${label}: bosses down a week`, perSeed(ws, (w) => w.down), { unit: 'bosses/week', col: 'bosses/week', headline: head });
        out.metric(`raid.${v}.wipesWeek`, `${label}: wipes a week`, perSeed(ws, (w) => w.wipes), { unit: 'wipes/week', col: 'wipes/week' });
        out.metric(`raid.${v}.rezWeek`, `${label}: battle rezzes a week`, perSeed(ws, (w) => w.rezzes), { unit: 'rez/week', col: 'rez/week' });
        out.metric(`raid.${v}.epicsWeek`, `${label}: epics a week`, perSeed(ws, (w) => w.epics), { unit: 'epics/week', col: 'epics/week' });
        out.metric(`raid.${v}.clearWeek`, `${label}: the week it was first cleared (seeds that did)`, clearOf(ws).map((k) => (k > 0 ? k : NaN)), { unit: 'week', col: 'first clear (week)' });
      };
      const variant = (v: string): EntityRef => otherRef(v, { full: 'Full guild, DKP', noob: 'Noob guild, DKP', skilled: 'Skilled guild, DKP', half: 'Half guild, DKP', master: 'Full guild, master looter' }[v] ?? v);
      const entry = (b: number) => R.bosses[b].id.replace(/^npc:/, '');
      const line = (name: string, v: string, ws: RaidWeek[][]) => {
        const all = flat(ws);
        // The wipes on each boss of a week (mean over the seeds' weeks), and the share of all the wipes that came within 10 s of a fear landing on the raid.
        const perBoss = R.bosses.map((_, b) => avg(all.map((w) => w.bossWipes[b] ?? 0)));
        const fearShare = (xs: RaidWeek[]) => sum(xs.map((w) => w.nearFear)) / sum(xs.map((w) => w.wipes));
        const fearBy = ws.map((x) => fearShare(x));
        const mine = avg(all.map((w) => w.mine));
        out.line(`  ${name}`);
        out.line(`    bosses down a week  ${row(week(ws, (w) => w.down))} (mean ${n(avg(all.map((w) => w.down)))} of ${R.bosses.length}) · ${clearText(ws)}`);
        out.line(`    wipes a week        ${row(week(ws, (w) => w.wipes))} (mean ${n(avg(all.map((w) => w.wipes)))}, on packs ${n(avg(all.map((w) => w.packWipes)))}) · a night ${n(avg(all.map((w) => w.minutes)))} min`);
        out.line(`    epics a week        ${row(week(ws, (w) => w.epics))} (mean ${n(avg(all.map((w) => w.epics)))}, ${(avg(all.map((w) => w.epics)) / Math.max(1e-9, avg(all.map((w) => w.killed)))).toFixed(2)} a boss) · the hero's ${mine.toFixed(2)} a week (one every ${n(1 / Math.max(1e-9, mine))} weeks) · DKP earned ${n(avg(all.map((w) => w.dkp)))} a week`);
        out.line(`    roster gear score   ${row(week(ws, (w) => w.gs), 0)} (recommended ${raidRec()}) · readiness ${avg(all.map((w) => w.score)).toFixed(2)} · strangers ${n(avg(all.map((w) => w.strangers)))}`);
        out.line(`    wipes per boss      ${R.bosses.map((b, i) => `${b.name} ${perBoss[i].toFixed(2)}`).join(' · ')}`);
        out.line(`    fear wall           ${Number.isNaN(fearShare(all)) ? 'no wipe' : `${pct(fearShare(all))} of the wipes came within ${FEAR_MS / 1000} s of a fear landing on the raid`}`);
        out.group(raidGroup, () => out.row(variant(v), () => {
          metrics(v, name, ws, true);
          R.bosses.forEach((_, b) => out.metric(`raid.${v}.wipes.${entry(b)}`, `${name}: wipes a week on ${R.bosses[b].name}`, perSeed(ws, (w) => w.bossWipes[b] ?? 0), { unit: 'wipes/week', col: `wipes on ${R.bosses[b].name}` }));
          if (!fearBy.every(Number.isNaN)) out.metric(`raid.${v}.fearWipes`, `${name}: share of the wipes within ${FEAR_MS / 1000} s of a fear on the raid`, fearBy, { unit: 'share', col: 'fear wipes' });
          out.metric(`raid.${v}.mineWeek`, `${name}: the hero's epics a week`, perSeed(ws, (w) => w.mine), { unit: 'epics/week', col: "hero's epics/week" });
          out.metric(`raid.${v}.minutes`, `${name}: a night's length`, perSeed(ws, (w) => w.minutes), { unit: 'min', col: 'night (min)' });
        }));
        out.series({ key: `raid.${v}.bossesByWeek`, label: `Bosses down by week, ${name}`, unit: 'bosses', xLabel: 'week', x: Array.from({ length: WEEKS }, (_, k) => k + 1), y: week(ws, (w) => w.down) });
      };
      out.line(`Weekly raid at level ${CONFIG.levels.max}: ${R.name} (${R.size}, ${R.bosses.length} bosses), ${WEEKS} weeks of one attempt each (${n(c.raidWeekMs / 60 / 60_000)} h weeks of game time), the ${c.content.hero.defaultClass} in a full blue doll${c.rank > 0 ? ` and the quartermaster's rank ${c.rank} gear on (--rank)` : ''}, fair calls, ${c.seeds} seeds`);
      out.line(`  the guild's gear: ${tierLabel(c.content, c.raidGear !== 'blues' ? R.id : undefined, { share: c.raidGear === 'flat' ? TIER_SHARE : stageShare(c.content, R.id, undefined), enchanted: c.raidGear === 'tier' })}`);
      line('a full guild (40 members at 0.9-1.1 × the recommended gear, always online), DKP', 'full', raidFull);
      line(`a noob full guild (every member at mastery ${RAID_NOOB}), DKP`, 'noob', raidNoob);
      line(`a skilled full guild (every member at mastery ${RAID_SKILLED}), DKP`, 'skilled', raidSkilled);
      line('a half guild (20 members, the other seats strangers), DKP', 'half', raidHalf);
      const m = flat(raidMaster);
      out.line(`  a full guild, master looter: ${n(avg(m.map((w) => w.down)))} bosses a week, ${n(avg(m.map((w) => w.wipes)))} wipes, the hero's epics ${avg(m.map((w) => w.mine)).toFixed(2)} a week (fair: keeps what they want when it helps them most) · ${clearText(raidMaster)}`);
      out.group(raidGroup, () => out.row(variant('master'), () => {
        metrics('master', 'A full guild, master looter', raidMaster, true);
        out.metric('raid.master.mineWeek', "A full guild, master looter: the hero's epics a week", perSeed(raidMaster, (w) => w.mine), { unit: 'epics/week', col: "hero's epics/week" });
      }));
      out.series({ key: 'raid.master.bossesByWeek', label: 'Bosses down by week, a full guild, master looter', unit: 'bosses', xLabel: 'week', x: Array.from({ length: WEEKS }, (_, k) => k + 1), y: week(raidMaster, (w) => w.down) });
      for (const r of c.content.raids.filter((x) => x !== R)) {
        const weeks = aggregate<RaidWeek[][]>(c, `raid:all:${r.id}`, raws);
        const a = flat(weeks);
        out.line(`  ${r.name.padEnd(22)} (${r.size}, ${String(r.bosses.length).padStart(2)} bosses) a full guild: ${row(week(weeks, (w) => w.down))} bosses a week, ${n(avg(a.map((w) => w.wipes)))} wipes, ${n(avg(a.map((w) => w.epics)))} epics · ${clearText(weeks)}`);
        out.group('Every raid', () => out.row({ kind: 'raid', id: r.id, label: r.name }, () => metrics(`all.${r.id}`, `${r.name}, a full guild`, weeks)));
      }
    },
  },
  {
    id: 'bosses',
    title: 'Every boss of the world',
    flags: ['bosses', 'bossSeeds', 'raidGear'],
    needs: (c) => (c.bossesOn ? ['bosses'] : []),
    render(c, raws, out) {
      if (!c.bossesOn) return;
      const all = aggregate<BossesResult>(c, 'bosses', raws);
      const rate = (fs: Array<{ casts: number; s: number }>) => fs.map((f) => f.casts / Math.max(1e-9, f.s / 60));
      out.line(`Every boss of the world, ${c.bossSeeds} fights each at the recommended gear and average skill (mastery 50): a dungeon's by the default hero at its top level in a full green doll with a tank, a healer and two DPS strangers, a raid's by the raid block's full guild (and again by a skilled guild, every member at mastery ${SKILLED_GUILD}, the same ${c.bossSeeds} fights each: « skilled » on the boss's line), in the gear of a guild progressing through the raids (Molten Core, Onyxia, Zul'Gurub and Ruins of Ahn'Qiraj in dungeon blues; Blackwing Lair in Molten Core's and Onyxia's epics; Temple of Ahn'Qiraj in what Blackwing Lair, Zul'Gurub and Ruins of Ahn'Qiraj add; Naxxramas boss by boss: Temple of Ahn'Qiraj's epics plus the loot of the bosses before it in its wing and of the wings cleared before, the Arachnid and Plague Quarters first, then the Military, the Construct and the Frostwyrm Lair; the tier 3 tokens of the bosses killed before it turn into their class's pieces; the share of the slots in tier loot rises from 70 % entering a tier to 100 % at its last boss, boss by boss, and members at 60 are enchanted, unless --raidGear flat: tools/balance/tier-gear.ts). Casts a minute by the boss (its cast records), the share of the people its area spells reached who could move out and did, the fight's length, the wins.`);
      out.line("  (the world says only whether a boss is silent, an empty cast list: where a list comes from, the written file, the dump or EventAI, is in the importer's report, not in the world)");
      for (const { inst, raid, bosses } of all) {
        out.line(`  ${inst.name}${raid ? ' (raid)' : ''}`);
        if (raid && c.raidGear !== 'blues' && inst.id === NAXX_ID) {
          // The guild's gear at each boss's stage (one guild of the first seed at mastery 50; the gear does not depend on the mastery): casters' spell power, the others' attack power, the tanks' life.
          out.line(`    gear at each boss (${stageLabel(c.content, inst.id, undefined)}, plus the stage's loot; share of the slots in tier loot · casters' spell power · healers' spell power · other damage dealers' attack power · tanks' life, from the fight's units, no buff, one guild):`);
          for (const wing of NAXX_WINGS) {
            for (const kill of wing.kills) {
              const g = raidGame(c, false, 'dkp', 1, 50, { raidId: inst.id, bossId: kill[0] });
              const s = stageNumbers(g, g.player.guild.members);
              const name = kill.length > 1 ? 'the Four Horsemen' : (inst.bosses.find((b) => b.id === kill[0])?.name ?? kill[0]);
              out.line(`      ${wing.name.padEnd(16)} ${name.padEnd(22)} ${String(Math.round((c.raidGear === 'flat' ? TIER_SHARE : stageShare(c.content, inst.id, kill[0])) * 100)).padStart(3)} % · ${String(Math.round(s.casterSp)).padStart(4)} caster sp · ${String(Math.round(s.healerSp)).padStart(4)} healer sp · ${String(Math.round(s.ap)).padStart(4)} ap · ${String(Math.round(s.tankLife)).padStart(6)} life`);
            }
          }
        }
        out.group(raid ? ({ kind: 'raid', id: inst.id, label: inst.name } as EntityRef) : dungeonRef(c, inst.id), () => {
          for (const { boss, fights, skilled } of bosses) {
            const entry = boss.id.replace(/^npc:/, '');
            const cm = rate(fights);
            const av = fights.filter((f) => f.eligible > 0).map((f) => f.avoided / f.eligible);
            const silent = c.content.creatures[boss.id]?.casts?.length === 0;
            out.line(`    ${boss.name.padEnd(30).slice(0, 30)} ${n(avg(cm)).padStart(5)} casts/min${silent ? ' (silent)' : '         '} · area avoided ${av.length ? pct(avg(av)).padStart(7) : '      –'} · fight ${String(Math.round(avg(fights.map((f) => f.s)))).padStart(4)} s · won ${fights.filter((f) => f.won).length}/${fights.length}${skilled.length ? ` · skilled ${SKILLED_GUILD}: won ${skilled.filter((f) => f.won).length}/${skilled.length}, fight ${Math.round(avg(skilled.map((f) => f.s)))} s` : ''}`);
            out.row(otherRef(entry, boss.name), () => {
              out.metric(`bosses.${inst.id}.${entry}.castsMin`, `${boss.name}: casts a minute`, cm, { unit: 'casts/min', col: 'casts/min' });
              if (av.length) out.metric(`bosses.${inst.id}.${entry}.avoided`, `${boss.name}: area spells avoided`, av, { unit: 'share', col: 'avoided' });
              out.metric(`bosses.${inst.id}.${entry}.fightS`, `${boss.name}: the fight's length`, fights.map((f) => f.s), { unit: 's', col: 'fight (s)' });
              out.metric(`bosses.${inst.id}.${entry}.won`, `${boss.name}: fights won`, fights.map((f) => (f.won ? 1 : 0)), { unit: 'share', col: 'won' });
              if (skilled.length) {
                out.metric(`bosses.${inst.id}.${entry}.wonSkilled`, `${boss.name}: fights won by the skilled guild (mastery ${SKILLED_GUILD})`, skilled.map((f) => (f.won ? 1 : 0)), { unit: 'share', col: `won (${SKILLED_GUILD})` });
                out.metric(`bosses.${inst.id}.${entry}.fightSSkilled`, `${boss.name}: the skilled guild's fight length`, skilled.map((f) => f.s), { unit: 's', col: `fight (s) (${SKILLED_GUILD})` });
              }
            });
          }
        });
      }
    },
  },
  {
    id: 'routes',
    title: 'Every route, played',
    flags: ['routes', 'routeRaidRuns', 'raidGear'],
    needs: (c) => (c.routeRuns > 0 || c.routeRaidRuns > 0 ? ['routes'] : []),
    render(c, raws, out) {
      if (!(c.routeRuns > 0 || c.routeRaidRuns > 0)) return;
      const all = aggregate<SimResult[][]>(c, 'routes', raws);
      out.line(
        `Every route played as the workshop's « Simulate » plays it (tools/dungeon-routes/simulate.ts), one run a seed: ${c.routeRuns} runs of each dungeon at the middle of its levels by the default hero as DPS in a full green doll, a tank, a healer and two DPS strangers of the level (mastery 50, no tag, no incident), ${c.routeRaidRuns} of each raid by the raid block's guild of 40 (in dungeon blues for Molten Core, Onyxia, Zul'Gurub and Ruins of Ahn'Qiraj, in the epics of the raids before for Blackwing Lair, Temple of Ahn'Qiraj and Naxxramas, each raid's run wears the gear of its last boss's stage (100 % of the slots, enchanted), Naxxramas's everything the raid drops before Kel'Thuzad, a guild farming it in one night: tools/balance/tier-gear.ts), and again with a skilled guild (every member at mastery ${SKILLED_GUILD}, the same gear and seeds: « skilled » lines and the \`Skilled\` metrics). ` +
          'The runs cleared and given up, the wipes and the game minutes a run, and the stops where the groups wiped (wipes a run, the runs given up there, a fight there).',
      );
      const skilledOf = new Map(all.filter((r) => r[0].mastery !== undefined).map((r) => [r[0].id, r]));
      for (const runs of all.filter((r) => r[0].mastery === undefined)) {
        const { id, name, level } = runs[0];
        const raid = id.startsWith('raid:');
        const sk = skilledOf.get(id);
        const cleared = runs.map((r) => r.done);
        const gaveUp = runs.map((r) => r.gaveUp);
        const kicked = runs.map((r) => r.kicked);
        const wipes = runs.map((r) => r.wipes);
        const minutes = runs.map((r) => r.minutes);
        out.line(
          `  ${name}${raid ? ' (raid)' : ''}, level ${level}: ${sum(cleared)}/${runs.length} cleared, ${sum(gaveUp)} given up${sum(kicked) ? `, ${sum(kicked)} kicked` : ''} · ${avg(wipes).toFixed(1)} wipes and ${Math.round(avg(minutes))} min a run`,
        );
        if (sk) out.line(`    skilled ${SKILLED_GUILD}: ${sum(sk.map((r) => r.done))}/${sk.length} cleared, ${sum(sk.map((r) => r.gaveUp))} given up · ${avg(sk.map((r) => r.wipes)).toFixed(1)} wipes and ${Math.round(avg(sk.map((r) => r.minutes)))} min a run`);
        // A stop is its index in the route and its name (Blackrock Depths' Ring of Law draws its champion at the same index).
        const stops = new Map<string, { s: SimResult['stops'][number]; wipes: number[]; gaveUp: number[]; fights: number; fightMs: number }>();
        runs.forEach((r, k) => {
          for (const s of r.stops) {
            const key = `${s.i}-${slug(s.name)}`;
            const st = stops.get(key) ?? { s, wipes: new Array(runs.length).fill(0), gaveUp: new Array(runs.length).fill(0), fights: 0, fightMs: 0 };
            st.wipes[k] += s.wipes;
            st.gaveUp[k] += s.gaveUp;
            st.fights += s.fights;
            st.fightMs += s.fights * s.fightS * 1000;
            stops.set(key, st);
          }
        });
        const hard = [...stops.entries()].filter(([, st]) => sum(st.wipes) > 0).sort((a, b) => a[1].s.i - b[1].s.i);
        out.group(raid ? ({ kind: 'raid', id, label: name } as EntityRef) : dungeonRef(c, id), () => {
          out.metric(`routes.${id}.level`, `${name}: the group's level`, level, { unit: 'level', col: 'level' });
          out.metric(`routes.${id}.cleared`, `${name}: runs cleared`, cleared, { unit: 'share', col: 'cleared' });
          out.metric(`routes.${id}.gaveUp`, `${name}: runs given up`, gaveUp, { unit: 'share', col: 'given up' });
          out.metric(`routes.${id}.kicked`, `${name}: runs the hero was kicked from`, kicked, { unit: 'share', col: 'kicked' });
          out.metric(`routes.${id}.wipes`, `${name}: wipes a run`, wipes, { unit: 'wipes', col: 'wipes a run' });
          out.metric(`routes.${id}.minutes`, `${name}: game minutes a run`, minutes, { unit: 'min', col: 'min a run' });
          if (sk) {
            out.metric(`routes.${id}.clearedSkilled`, `${name}: runs cleared by the skilled guild (mastery ${SKILLED_GUILD})`, sk.map((r) => r.done), { unit: 'share', col: `cleared (${SKILLED_GUILD})` });
            out.metric(`routes.${id}.gaveUpSkilled`, `${name}: runs given up by the skilled guild`, sk.map((r) => r.gaveUp), { unit: 'share', col: `given up (${SKILLED_GUILD})` });
            out.metric(`routes.${id}.wipesSkilled`, `${name}: wipes a run of the skilled guild`, sk.map((r) => r.wipes), { unit: 'wipes', col: `wipes a run (${SKILLED_GUILD})` });
            out.metric(`routes.${id}.minutesSkilled`, `${name}: game minutes a run of the skilled guild`, sk.map((r) => r.minutes), { unit: 'min', col: `min a run (${SKILLED_GUILD})` });
          }
          for (const [key, st] of hard) {
            const { s } = st;
            const label = `${s.t === 'boss' ? 'Boss' : 'Pack'} ${s.name} (floor ${s.f + 1})`;
            const fightS = st.fights ? st.fightMs / st.fights / 1000 : 0;
            out.line(`    #${s.i} ${label}: ${avg(st.wipes).toFixed(2)} wipes a run, ${sum(st.gaveUp)} given up, ${Math.round(fightS)} s a fight`);
            // The row's id carries the stop's place, so a reader (the workshop) can find it on the map: stop:<i>:<t>:<floor>:<x>:<y>.
            out.row(otherRef(`stop:${s.i}:${s.t}:${s.f}:${s.x.toFixed(4)}:${s.y.toFixed(4)}`, label), () => {
              out.metric(`routes.${id}.stops.${key}.wipes`, `${name}, ${label}: wipes a run`, st.wipes, { unit: 'wipes', col: 'wipes a run' });
              out.metric(`routes.${id}.stops.${key}.gaveUp`, `${name}, ${label}: runs given up there`, st.gaveUp, { unit: 'share', col: 'given up' });
              out.metric(`routes.${id}.stops.${key}.fightS`, `${name}, ${label}: a fight's length`, Math.round(fightS * 10) / 10, { unit: 's', col: 'a fight (s)' });
            });
          }
        });
      }
    },
  },
  {
    id: 'offline',
    title: 'Offline catch-up',
    flags: ['offline', 'seeds'],
    needs: (c) => (c.offlineOn ? ['offline', ...OFFRUN_CELLS.map(offrunId), ...OFFSERIES_CELLS.map(offseriesId)] : []),
    render(c, raws, out) {
      if (!c.offlineOn) return;
      const o = aggregate<OfflineResult>(c, 'offline', raws);
      const side = (xs: OfflineSide[], kept: string) =>
        `${n(avg(xs.map((x) => x.levels)))} levels (${Math.round(avg(xs.map((x) => x.xp)))} XP), ${money(Math.round(avg(xs.map((x) => x.earned))))} earned (supplies ${money(Math.round(avg(xs.map((x) => x.supplies))))}, repairs ${money(Math.round(avg(xs.map((x) => x.repairs))))}), ` +
        `${avg(xs.map((x) => x.deaths)).toFixed(2)} deaths, ${n(avg(xs.map((x) => x.quests)))} quests, items ${kept} ${(['white', 'green', 'blue', 'purple'] as const).map((q) => `${avg(xs.map((x) => x.items[q])).toFixed(1)} ${q}`).join(', ')}`;
      out.line(`\nOffline catch-up (sim/offline.ts, capped at ${o.capH} h): the ${c.content.hero.defaultClass} at level ${OFFLINE_LEVEL} in a full doll of greens in ${o.z.name} (${o.z.minLevel}-${o.z.maxLevel}), ${c.seeds} seeds of ${o.capH} h`);
      out.line(`  caught up         ${side(o.away, 'kept')}`);
      out.line(`  played live       ${side(o.live, 'got')}`);
      out.line(`  the same sim      ${o.same}/${c.seeds} seeds end in the same state (the report keeps the items still worn or in the bag for the hero)`);
      out.line(`  throughput        ${n(o.rate)} h of game time a real second (an 8 h catch-up in ${((o.capH / o.rate) * 1000).toFixed(0)} ms) · a new hero's 8 h: ${n(o.fresh8h)} h/s`);
      out.line(`  the guild         ${o.capH} h away: ${o.gained} levels for ${o.rows.length} members of ${o.lowest} to ${OFFLINE_LEVEL} (the hero's ${OFFLINE_LEVEL}): ${o.rows.join(' · ')}`);
      out.group('Caught up and played live', () => {
        for (const [p, label, xs] of [['away', 'Caught up', o.away], ['live', 'Played live', o.live]] as const) {
          out.row(otherRef(p, label), () => {
            out.metric(`offline.${p}.levels`, `${label}: levels`, xs.map((x) => x.levels), { unit: 'levels', col: 'levels', headline: true });
            out.metric(`offline.${p}.xp`, `${label}: XP`, xs.map((x) => x.xp), { unit: 'XP', col: 'XP' });
            out.metric(`offline.${p}.earned`, `${label}: gold earned`, xs.map((x) => x.earned), { unit: 'copper', col: 'gold earned' });
            out.metric(`offline.${p}.deaths`, `${label}: deaths`, xs.map((x) => x.deaths), { col: 'deaths' });
            out.metric(`offline.${p}.quests`, `${label}: quests`, xs.map((x) => x.quests), { col: 'quests' });
          });
        }
        out.row(otherRef('both', 'Both'), () => out.metric('offline.same', 'Seeds that end in the same state, caught up and live', o.same, { unit: 'seeds', col: 'same end state (seeds)', headline: true }));
      });
      out.group('The guild meanwhile', () => out.row(otherRef('guild', 'The guild'), () => out.metric('offline.guildLevels', 'The guild meanwhile: levels gained', o.gained, { unit: 'levels', col: 'levels gained' })));
      out.group('Throughput', () => out.row(otherRef('speed', 'Catch-up speed'), () => {
        out.metric('offline.throughput', 'Throughput: hours of game time a real second', o.rate, { unit: 'h/s', noisy: true, col: 'h of game time/s', headline: true });
        out.metric('offline.catchUpMs', 'An 8 h catch-up', (o.capH / o.rate) * 1000, { unit: 'ms', noisy: true, col: '8 h catch-up (ms)', headline: true });
        out.metric('offline.fresh8h', "A new hero's 8 h: hours of game time a real second", o.fresh8h, { unit: 'h/s', noisy: true, col: "new hero's 8 h (h/s)", headline: true });
      }));
      offlineDungeons(c, raws, out);
    },
  },
  {
    id: 'zones',
    title: 'Each zone',
    flags: ['only', 'level', 'zone', 'seeds'],
    needs: (c) => tableZones(c).map((z) => `zoneAt:${z.id}`),
    render(c, raws, out) {
      const zones = tableZones(c).map((z) => aggregate<ZoneAtResult>(c, `zoneAt:${z.id}`, raws));
      const atWhat = c.atLevel !== null ? `level ${c.atLevel} (held to the zone's band)` : "the zone's middle level";
      out.line(`\nEach zone, solo ${c.content.hero.defaultClass} at ${atWhat}, its quests under that level done (${c.zoneMin} min): minutes per level, XP/min, gold earned per hour and the shares spent on supplies + repairs, items kept per hour, who you meet (seen vs weight)`);
      // The headlines: the slowest and the fastest zone (minutes per level), the best XP and the best gold.
      const headZone = new Map<string, Map<string, string>>();
      const mark = (z: ZoneAtResult | undefined, k: string, caption: string) => z && headZone.set(z.z.id, new Map([...(headZone.get(z.z.id) ?? []), [k, caption]]));
      const minOf = (x: ZoneAtResult) => minPerLevel(x.level, avg(x.points));
      for (const [x, caption] of extremeCaptions(zones, minOf, 'fastest zone', 'slowest zone')) mark(x, 'minPerLevel', caption);
      mark(extremes(zones, (x) => avg(x.points)).pop(), 'xpMin', 'most XP/min');
      mark(extremes(zones, (x) => avg(x.gold)).pop(), 'goldH', 'most gold/h');
      for (const { z, level, rates, points, gold, spent, repaired, drops, quests, rewards, met } of zones) {
        const items = (['white', 'green', 'blue', 'purple'] as const).filter((q) => drops[q] > 0).map((q) => `${drops[q].toFixed(1)} ${q}`).join(', ') || 'none';
        out.line(`  ${z.name.padEnd(24).slice(0, 24)} ${`${z.minLevel}-${z.maxLevel}`.padEnd(6)} @${String(level).padEnd(3)} ${n(minPerLevel(level, avg(points))).padStart(5)} min/lv ${n(avg(points)).padStart(6)} XP/min (${pct(avg(rates))})  ${perHour(avg(gold)).padStart(16)} ${pct(avg(spent)).padStart(6)} + ${pct(avg(repaired)).padStart(6)}  kept: ${items}`);
        // The quests' own rewards (Classic's), an hour: gear by quality, food and drink to the supplies.
        const got = (['white', 'green', 'blue', 'purple'] as const).filter((q) => rewards[q] > 0).map((q) => `${rewards[q].toFixed(1)} ${q}`);
        const fed = [rewards.food > 0 ? `${rewards.food.toFixed(1)} food` : '', rewards.drink > 0 ? `${rewards.drink.toFixed(1)} drink` : ''].filter(Boolean);
        out.line(`      quests ${quests.toFixed(1)}/h · their rewards ${[...got, ...fed].join(', ') || 'none'} an hour`);
        out.line(`      ${met.slice(0, 4).map((m) => `${m.name} ${pct(m.seen)} (${pct(m.want)})`).join(' · ')}${met.length > 4 ? ' · …' : ''}`);
        const p = `zones.${z.id}`;
        const heads = headZone.get(z.id) ?? new Map<string, string>();
        const bracket = level >= CONFIG.levels.max ? `${CONFIG.levels.max}` : level < 10 ? '1-9' : `${Math.floor(level / 10) * 10}-${Math.floor(level / 10) * 10 + 9}`;
        out.group(`Levels ${bracket}`, () => out.row({ kind: 'zone', id: z.id, label: z.name }, () => {
          out.metric(`${p}.minPerLevel`, `${z.name} @${level}: minutes per level`, points.map((x) => minPerLevel(level, x)), { unit: 'min', col: 'min/level', headline: heads.get('minPerLevel') });
          out.metric(`${p}.xpMin`, `${z.name} @${level}: XP per minute`, points, { unit: 'XP/min', col: 'XP/min', headline: heads.get('xpMin') });
          out.metric(`${p}.levelPerMin`, `${z.name} @${level}: level per minute`, rates, { unit: 'level/min', col: 'level %/min' });
          out.metric(`${p}.goldH`, `${z.name} @${level}: gold earned per hour`, gold, { unit: 'copper/h', col: 'gold/h', headline: heads.get('goldH') });
          out.metric(`${p}.questsH`, `${z.name} @${level}: quests per hour`, quests, { unit: 'quests/h', col: 'quests/h' });
          out.metric(`${p}.suppliesShare`, `${z.name} @${level}: share of the gold earned spent on supplies`, spent, { unit: 'share', col: 'supplies share' });
          out.metric(`${p}.repairsShare`, `${z.name} @${level}: share of the gold earned spent on repairs`, repaired, { unit: 'share', col: 'repairs share' });
          for (const q of ['white', 'green', 'blue', 'purple'] as const) out.metric(`${p}.items.${q}`, `${z.name} @${level}: ${q} items kept per hour`, drops[q], { unit: 'items/h', col: `${q}/h` });
        }));
      }
      // XP per minute by zone level (the zones measured at the same level averaged).
      const byLevel = new Map<number, number[]>();
      for (const z of zones) byLevel.set(z.level, [...(byLevel.get(z.level) ?? []), avg(z.points)]);
      const k = [...byLevel].map(([l, pts]) => [l, avg(pts)] as [number, number]).sort((a, b) => a[0] - b[0]);
      if (k.length) out.series({ key: 'zones.xpMinByLevel', label: 'XP per minute by zone level', unit: 'XP/min', xLabel: 'level', x: k.map((x) => x[0]), y: k.map((x) => x[1]) });
    },
  },
  {
    id: 'climb',
    title: 'Climbing from 1 to 60',
    flags: ['climb', 'only', 'level', 'zone', 'seeds', 'walkHome'],
    needs: (c) => (tableZones(c).length ? [...tableZones(c).map((z) => `zoneAt:${z.id}`), ...(c.climbSeeds > 0 ? ['climb:plain', 'climb:mount', 'climb:dungeons'] : [])] : []),
    render(c, raws, whole) {
      const out = paceOnly(whole);
      const zones = tableZones(c).map((z) => aggregate<ZoneAtResult>(c, `zoneAt:${z.id}`, raws));
      if (!zones.length) return;
      const sim = c.climbSeeds > 0 ? aggregate<ClimbResult>(c, 'climb:plain', raws) : null;
      const simMount = c.climbSeeds > 0 ? aggregate<ClimbResult>(c, 'climb:mount', raws) : null;
      const simDj = c.climbSeeds > 0 ? aggregate<ClimbResult>(c, 'climb:dungeons', raws) : null;
      const cl = climbRates(zones);
      const from = c.atLevel !== null ? ` (the zones measured at level ${c.atLevel})` : '';
      const MAXL = CONFIG.levels.max;
      out.line(`\nClimbing from level 1 to ${MAXL}, solo, at the zones' rates${from}: ≈ ${n(cl.minutes / 60)} h of game time at ×1 (${n(cl.minutes / 60 / 2)} h at ×2)`);
      out.group('The whole climb', () => out.metric('climb.zonesH', "The climb at the zones' rates, hours of game time at ×1", cl.minutes / 60, { unit: 'h', col: "hours at the zones' rates", headline: true }));
      const simPer = (l: number) => (sim && sim.perLevel[l].length ? avg(sim.perLevel[l]) : NaN);
      const simTotal = sim ? avg(sim.hours) : NaN;
      const djPer = (l: number) => (simDj && simDj.perLevel[l].length ? avg(simDj.perLevel[l]) : NaN);
      const perLevelOf = (lm: Array<[number, number]>) => lm.reduce<number[]>((acc, [l, m]) => ((acc[l] = (acc[l] ?? 0) + m), acc), []);
      if (sim) out.line(`A new hero's climb, simulated (${c.climbSeeds} seeds, a race each, solo, auto-travel): level ${range(sim.reached, n)} in ${range(sim.hours, n)} h of game time at ×1`);
      if (sim) {
        out.group('The whole climb', () => {
          out.metric('climb.simH', "A new hero's climb, simulated: hours of game time at ×1", sim.hours, { unit: 'h', col: 'simulated hours', headline: true });
          out.metric('climb.simReached', 'The simulated climb: level reached', sim.reached, { unit: 'level', col: 'level reached' });
          // Each seed on its own (the range alone hides which one is slow): its hours and its level, one metric each.
          sim.hours.forEach((h, i) => {
            out.metric(`climb.seed.${i + 1}.h`, `The simulated climb, seed ${i + 1}: hours of game time at ×1`, [h], { unit: 'h', col: `seed ${i + 1} hours` });
            out.metric(`climb.seed.${i + 1}.level`, `The simulated climb, seed ${i + 1}: level reached`, [sim.reached[i]], { unit: 'level', col: `seed ${i + 1} level` });
          });
          // The broke hero (issue #66's softlock): the nights the Forge left a worn item unpaid, per seed (the mean and the worst seed).
          out.metric('climb.brokeNights', 'The simulated climb: nights where the Forge left a worn item unpaid', sim.brokeNights, { unit: 'nights', col: 'broke nights' });
          // Only with --stuckH: without it a seed runs to the cap, and the report is as before the option (issue #170).
          if (c.stuckH > 0) {
            out.metric('climb.stuck', `The simulated climb: share of the seeds stopped as stuck (no level in ${c.stuckH} h)`, sim.stuck.map(Number), { unit: 'share', col: 'seeds stuck' });
            if (simDj) out.metric('climb.dungeons.stuck', `The simulated climb that queues for dungeons: share of the seeds stopped as stuck (no level in ${c.stuckH} h)`, simDj.stuck.map(Number), { unit: 'share', col: 'seeds stuck, with dungeons' });
          }
        });
        out.line(`  nights the Forge left a worn item unpaid: ${n(avg(sim.brokeNights))} a seed on average, ${Math.max(...sim.brokeNights)} at worst`);
        const stuckAt = (r: ClimbResult) => r.stuck.flatMap((s, i) => (s ? [`seed ${i + 1} at level ${r.reached[i]} after ${n(r.hours[i])} h`] : []));
        if (c.stuckH > 0 && [...stuckAt(sim), ...(simDj ? stuckAt(simDj) : [])].length) out.line(`  stopped as stuck (no level in ${c.stuckH} h): ${stuckAt(sim).join(', ') || 'none'}${simDj ? ` · with dungeons: ${stuckAt(simDj).join(', ') || 'none'}` : ''}`);
      }
      // The roster's own climb against the hero's, when the climb's pilot has recruits or members (the solo pilot recruits none).
      const climbRoster = sim?.roster.flat() ?? [];
      if (sim && climbRoster.length) out.line(`  the roster at the end: levels ${range(climbRoster, n)} against the hero's ${range(sim.reached, n)} (${sim.roster.filter((r) => r.length).length}/${sim.roster.length} seeds with a roster)`);
      if (sim) out.line(`  the guild's prices against its savings (buying nothing else): ${guildPrices(sim.savings).join(' · ')}`);
      if (sim && simMount) {
        const at = simMount.mountAt.filter((l) => !Number.isNaN(l));
        const M = CONFIG.mount;
        out.line(
          `  the mounts: the first (${money(M.price[0])}, level ${M.level[0]}) bought at level ${at.length ? `${n(avg(at))} (${n(Math.min(...at))} – ${n(Math.max(...at))}, ${at.length}/${simMount.mountAt.length} seeds)` : 'never'}, keeping ${money(CONFIG.guild.charter.price + CONFIG.guild.places[0])} back for the charter and the second place; ` +
            `the climb ${n(avg(simMount.hours))} h with it, ${n(avg(sim.hours))} h without (${pct(avg(simMount.hours) / Math.max(1e-9, avg(sim.hours)) - 1)}); the epic one (${money(M.price[1])}, level ${M.level[1]}) waits for the cap`,
        );
        out.group('The first mount', () => {
          out.metric('climb.mount.boughtAt', 'The first mount: level it was bought at (seeds that did)', at, { unit: 'level', col: 'bought at level' });
          out.metric('climb.mount.hours', 'The simulated climb with the first mount: hours', simMount.hours, { unit: 'h', col: 'climb hours with it' });
          out.metric('climb.mount.gain', 'The climb with the first mount against without', avg(simMount.hours) / Math.max(1e-9, avg(sim.hours)) - 1, { unit: 'share', col: 'climb time against without' });
        });
      }
      if (sim) {
        out.group('Guild prices', () => {
          for (const p of guildPriceRows(sim.savings)) {
            out.row(otherRef(p.id, p.name), () => {
              out.metric(`climb.guild.${p.id}.price`, `${p.name}: price`, p.price, { unit: 'copper', col: 'price (copper)' });
              out.metric(`climb.guild.${p.id}.total`, `${p.name}: price with the cheaper ones before it`, p.total, { unit: 'copper', col: 'in all (copper)' });
              out.metric(`climb.guild.${p.id}.level`, `${p.name}: level the savings reach it (seeds that did)`, p.at.length ? p.at : NaN, { unit: 'level', col: 'reached at level' });
              out.metric(`climb.guild.${p.id}.seeds`, `${p.name}: seeds that got there`, p.at.length / Math.max(1, sim.savings.length), { unit: 'share', col: 'seeds that got there' });
            });
          }
        });
      }
      out.line(`By bracket: minutes per level, zones' rates${sim ? ' · simulated climb · its gold on supplies + repairs' : ''}${simDj ? ' · simulated climb that queues for dungeons' : ''}`);
      for (const [bi, [a, b]] of BRACKETS.entries()) {
        const ls = Array.from({ length: Math.min(b, MAXL - 1) - a + 1 }, (_, i) => a + i);
        const zr = avg(ls.map((l) => cl.perLevel[l]));
        const sr = avg(ls.map(simPer));
        const dr = avg(ls.map(djPer));
        const sk = sim?.sinks[bi];
        const sinkCol = sk && sk.earned > 0 ? ` · ${sinksText({ share: sk.supplies / sk.earned, repShare: sk.repairs / sk.earned, sinks: (sk.supplies + sk.repairs) / sk.earned })} + ${(sk.trainer / sk.earned * 100).toFixed(1)} trainer + ${(sk.bags / sk.earned * 100).toFixed(1)} bags` : '';
        const simCol = sim ? ` · ${(Number.isNaN(sr) ? '—' : n(sr)).padStart(6)}${sinkCol}` : '';
        const djCol = simDj ? ` · ${(Number.isNaN(dr) ? '—' : n(dr)).padStart(6)}` : '';
        out.line(`  ${`${a}-${b}`.padEnd(6)} ${n(zr).padStart(6)}${simCol}${djCol}`);
        out.group('By bracket', () => out.row({ kind: 'level', id: `${a}-${b}`, label: `Levels ${a}-${b}` }, () => {
          out.metric(`climb.bracket.${a}-${b}.zones`, `Levels ${a}-${b}: minutes per level at the zones' rates`, zr, { unit: 'min/level', col: "zones' rate (min/level)" });
          if (sim) out.metric(`climb.bracket.${a}-${b}.sim`, `Levels ${a}-${b}: minutes per level, simulated climb`, sr, { unit: 'min/level', col: 'simulated (min/level)' });
          if (sim) {
            out.metric(`climb.bracket.${a}-${b}.goldH`, `Levels ${a}-${b}: gold earned per hour of game time, simulated climb`, sim.earned.map((e, k) => [e[bi], sim.pvp[k][bi].min / 60]).filter(([, h]) => h > 0).map(([g, h]) => g / h), { unit: 'copper/h', col: 'gold/h (simulated)' });
          }
          if (sk && sk.earned > 0) {
            // (The gold earned is gross: the trainer's bill is added back to the purse's gain.)
            out.metric(`climb.bracket.${a}-${b}.sinks`, `Levels ${a}-${b}: supplies + repairs, share of the gold earned (simulated climb)`, (sk.supplies + sk.repairs) / sk.earned, { unit: 'share', col: 'sinks share' });
            out.metric(`climb.bracket.${a}-${b}.sinks.food`, `Levels ${a}-${b}: food and drink, share of the gold earned (simulated climb)`, sk.supplies / sk.earned, { unit: 'share', col: 'food share' });
            out.metric(`climb.bracket.${a}-${b}.sinks.repairs`, `Levels ${a}-${b}: repairs, share of the gold earned (simulated climb)`, sk.repairs / sk.earned, { unit: 'share', col: 'repairs share' });
            out.metric(`climb.bracket.${a}-${b}.sinks.trainer`, `Levels ${a}-${b}: the class trainer's spells, share of the gold earned (simulated climb)`, sk.trainer / sk.earned, { unit: 'share', col: 'trainer share' });
            // (The bags the night buys by itself, « Acheter chaque nuit un plus grand sac », issue #27; the potions are in the supplies' share.)
            out.metric(`climb.bracket.${a}-${b}.sinks.bags`, `Levels ${a}-${b}: bags, share of the gold earned (simulated climb)`, sk.bags / sk.earned, { unit: 'share', col: 'bags share' });
          }
          if (simDj) out.metric(`climb.dungeons.bracket.${a}-${b}.sim`, `Levels ${a}-${b}: minutes per level, simulated climb that queues for dungeons`, dr, { unit: 'min/level', col: 'with dungeons (min/level)' });
        }));
      }
      // Levels 11-30 read together (a reading, no target: the economy follows Classic's numbers): what food, repairs and the trainer take of their gold.
      if (sim) {
        const [lo, hi] = [BRACKETS.findIndex(([a]) => a === 11), BRACKETS.findIndex(([, b]) => b === 30)];
        const mid = sim.sinks.slice(lo, hi + 1).reduce((t, x) => ({ earned: t.earned + x.earned, supplies: t.supplies + x.supplies, repairs: t.repairs + x.repairs, trainer: t.trainer + x.trainer }), { earned: 0, supplies: 0, repairs: 0, trainer: 0 });
        if (mid.earned > 0) {
          const sh = (v: number) => (v / mid.earned * 100).toFixed(1);
          out.line(`Levels 11-30, share of the gold earned: food ${sh(mid.supplies)} % + repairs ${sh(mid.repairs)} % + class trainer ${sh(mid.trainer)} % = ${sh(mid.supplies + mid.repairs + mid.trainer)} %`);
          out.group('Levels 11-30 spending', () => {
            out.metric('climb.sinks11-30.food', 'Levels 11-30: food and drink, share of the gold earned (simulated climb)', mid.supplies / mid.earned, { unit: 'share', col: 'food share' });
            out.metric('climb.sinks11-30.repairs', 'Levels 11-30: repairs, share of the gold earned (simulated climb)', mid.repairs / mid.earned, { unit: 'share', col: 'repairs share' });
            out.metric('climb.sinks11-30.trainer', "Levels 11-30: the class trainer's spells, share of the gold earned (simulated climb)", mid.trainer / mid.earned, { unit: 'share', col: 'trainer share' });
            out.metric('climb.sinks11-30.total', 'Levels 11-30: food + repairs + trainer, share of the gold earned (simulated climb)', (mid.supplies + mid.repairs + mid.trainer) / mid.earned, { unit: 'share', col: 'total share' });
          });
        }
      }
      // A seed whose climb ran out of its hours (CLIMB_CAP_H) stops short of 60.
      const simTop = sim ? Math.min(...sim.reached) : MAXL;
      out.line(`  1-${MAXL}   ${n(cl.minutes / 60).padStart(5)} h${sim ? ` · ${n(simTotal).padStart(5)} h${simTop < MAXL ? ` (1-${simTop} only: the ${CLIMB_CAP_H} h cap)` : ''}` : ''}${simDj ? ` · ${n(avg(simDj.hours)).padStart(5)} h${Math.min(...simDj.reached) < MAXL ? ` (1-${Math.min(...simDj.reached)} only)` : ''}` : ''}`);
      // Classic's reference (community figures, no official data; CLASSIC_REF): the total and the halfway level, nothing band by band.
      const ref = CLASSIC_REF;
      const halfZones = halfwayLevel(cl.perLevel);
      const halfSim = sim ? sim.levelMin.map((lm) => halfwayLevel(perLevelOf(lm))).filter((v) => !Number.isNaN(v)) : [];
      const halfDj = simDj ? simDj.levelMin.map((lm) => halfwayLevel(perLevelOf(lm))).filter((v) => !Number.isNaN(v)) : [];
      out.line(`Classic, /played to 60 (community figures): ${ref.efficientH[0]}-${ref.efficientH[1]} h for the most efficient players, ${ref.averageH[0]}-${ref.averageH[1]} h on average, ${ref.newPlayerH[0]}-${ref.newPlayerH[1]} h for a new player; level ${ref.halfwayLevel[0]}-${ref.halfwayLevel[1]} is about halfway by time`);
      out.line(`  halfway level (reached at half the hours): the zones' rates ${n(halfZones)}${halfSim.length ? ` · simulated ${range(halfSim, n)}` : ''}${halfDj.length ? ` · with dungeons ${range(halfDj, n)}` : ''}`);
      out.group('The whole climb', () => {
        out.metric('climb.halfwayLevel.zones', "The level reached at half the climb's hours, at the zones' rates (Classic: 42-44)", halfZones, { unit: 'level', col: "halfway level (zones' rates)" });
        if (halfSim.length) out.metric('climb.halfwayLevel.sim', "The level reached at half the climb's hours, simulated climb (Classic: 42-44)", halfSim, { unit: 'level', col: 'halfway level (simulated)', headline: true });
      });
      const levelsAxis = Array.from({ length: MAXL - 1 }, (_, i) => i + 1);
      // What the hero wears on the way: the first dungeons' gear, so a pace that outruns the drops shows.
      if (sim) {
        for (const l of DOLL_LEVELS) {
          const at = sim.doll[l] ?? [];
          if (!at.length) continue;
          out.line(`  worn at level ${l}: ${(avg(at.map((d) => d.slots))).toFixed(1)} slots, ${(avg(at.map((d) => d.greens))).toFixed(1)} greens or better, score ${(avg(at.map((d) => d.vsGreen))).toFixed(2)} of a full green doll, ${(avg(at.map((d) => d.vsRec))).toFixed(2)} of the recommended`);
          out.group('Worn on the way', () => out.row({ kind: 'level', id: String(l), label: `Level ${l}` }, () => {
            out.metric(`climb.doll.${l}.slots`, `Level ${l}: slots filled`, at.map((d) => d.slots), { unit: 'slots', col: 'slots' });
            out.metric(`climb.doll.${l}.greens`, `Level ${l}: greens or better worn`, at.map((d) => d.greens), { unit: 'items', col: 'greens+' });
            out.metric(`climb.doll.${l}.vsGreen`, `Level ${l}: score against a full green doll`, at.map((d) => d.vsGreen), { unit: 'share', col: 'vs green' });
            out.metric(`climb.doll.${l}.vsRec`, `Level ${l}: score against the recommended`, at.map((d) => d.vsRec), { unit: 'share', col: 'vs recommended' });
          }));
        }
      }
      out.series({ key: 'climb.perLevel.zones', label: "Minutes per level at the zones' rates", unit: 'min', xLabel: 'level', x: levelsAxis, y: levelsAxis.map((l) => cl.perLevel[l]) });
      if (sim) out.series({ key: 'climb.perLevel.sim', label: 'Minutes per level, simulated climb', unit: 'min', xLabel: 'level', x: levelsAxis, y: levelsAxis.map(simPer) });
      if (simDj) out.series({ key: 'climb.perLevel.simDungeons', label: 'Minutes per level, simulated climb that queues for dungeons', unit: 'min', xLabel: 'level', x: levelsAxis, y: levelsAxis.map(djPer) });
      if (sim) climbQuests(out, sim, simDj);
    },
  },
  {
    // The road moments' active margin (#482), apart from `climb` so the gate's climb keeps its cost: ask for it by name (`--blocks climb-moments`).
    id: 'climb-moments',
    title: 'Climbing from 1 to 60, road moments answered well',
    flags: ['climb', 'seeds'],
    needs: (c) => (c.climbSeeds > 0 ? ['climb:plain', 'climb:moments'] : []),
    render(c, raws, out) {
      if (c.climbSeeds <= 0) return;
      const sim = aggregate<ClimbResult>(c, 'climb:plain', raws);
      const simMoments = aggregate<ClimbResult>(c, 'climb:moments', raws);
      {
        // The same seeds, a race each: the XP an hour of one arm over the other's (#530).
        // The same margin in gold earned and in quests done (#562): `momentsMargin` with that total in the XP's place.
        const marginOf = (got: (r: ClimbResult, i: number) => number) => sim.hours.map((_, i) => momentsMargin({ hours: sim.hours[i]!, reached: sim.reached[i]!, xpEnd: got(sim, i) }, { hours: simMoments.hours[i]!, reached: simMoments.reached[i]!, xpEnd: got(simMoments, i) }));
        const margin = marginOf((r, i) => r.xpEnd[i]!);
        const goldMargin = marginOf((r, i) => r.earned[i]!.reduce((s, v) => s + v, 0));
        const questsMargin = marginOf((r, i) => r.quests[i]!.reduce((s, b) => s + b.done, 0));
        const short = sim.reached.filter((r, i) => r < MAX || simMoments.reached[i]! < MAX).length;
        // The moments raised an hour and the share of them answered with the non-default pick, per arm.
        const arm = (r: ClimbResult) => ({ raisedH: r.roads.map((x, i) => x.raised / Math.max(1e-9, r.hours[i]!)), picked: r.roads.map((x) => (x.raised > 0 ? x.picked / x.raised : 0)) });
        const [ap, aw] = [arm(sim), arm(simMoments)];
        out.group('Road moments', () => {
          out.metric('climb.moments.hours', 'The simulated climb whose pilot answers the road moments well: hours', simMoments.hours, { unit: 'h', col: 'climb hours, moments answered well' });
          out.metric('climb.moments.margin', 'Road moments: XP per hour of the pilot who answers well over the plain climb, minus 1 (an arm short of 60 is counted over the cap\'s hours)', margin, { unit: 'share', col: 'active margin' });
          out.metric('climb.moments.goldMargin', 'Road moments: gold earned per hour of the pilot who answers well over the plain climb, minus 1 (counted as the XP margin)', goldMargin, { unit: 'share', col: 'active margin, gold' });
          out.metric('climb.moments.questsMargin', 'Road moments: quests done per hour of the pilot who answers well over the plain climb, minus 1 (counted as the XP margin)', questsMargin, { unit: 'share', col: 'active margin, quests' });
          out.metric('climb.moments.plain.raisedH', 'Road moments raised an hour, the plain climb', ap.raisedH, { unit: 'moments/h', col: 'raised/h, plain' });
          out.metric('climb.moments.well.raisedH', 'Road moments raised an hour, the pilot who answers well', aw.raisedH, { unit: 'moments/h', col: 'raised/h, well' });
          out.metric('climb.moments.plain.picked', 'Share of the road moments answered with the non-default pick, the plain climb', ap.picked, { unit: 'share', col: 'picked, plain' });
          out.metric('climb.moments.well.picked', 'Share of the road moments answered with the non-default pick, the pilot who answers well', aw.picked, { unit: 'share', col: 'picked, well' });
        });
        out.line(`The road moments, answered well: ${range(simMoments.hours, n)} h against ${range(sim.hours, n)} h by default, an active margin of ${pct(avg(margin))} in XP, ${pct(avg(goldMargin))} in gold, ${pct(avg(questsMargin))} in quests an hour (the band is the owner's, #562); an arm stopped short of 60 on ${short}/${margin.length} seeds`);
        out.line(`  raised an hour: ${n(avg(ap.raisedH))} plain, ${n(avg(aw.raisedH))} well; non-default pick: ${pct(avg(ap.picked))} plain, ${pct(avg(aw.picked))} well`);
      }
    },
  },
  {
    id: 'offspec',
    title: 'Playing off-spec',
    flags: ['offSpec', 'dungeon', 'seeds'],
    needs: (c) => (c.offSpecOn ? OFFSPEC_ARMS.map((a) => `offspec:${a.id}`) : []),
    render(c, raws, out) {
      if (!c.offSpecOn) return;
      out.line(`\nPlaying off-spec (a Priest at level ${DJ_LEVEL} in a full doll of greens for his spec, random dungeons, ${c.djMin} min, ${c.seeds} seeds; offSpec: gear x${CONFIG.offSpec.gearK}, fight stats x${CONFIG.offSpec.statK}, inspected by each stranger at ${pct(CONFIG.offSpec.inspect.perRun)} a run at level 60 (mastery 50, x${CONFIG.offSpec.inspect.perPoint} a point) for ${CONFIG.offSpec.patience} patience, ${CONFIG.offSpec.wipePatience} a wipe): the seat's gear score, wipes and kicks a run, runs inspected, runs an hour`);
      for (const arm of OFFSPEC_ARMS) {
        const r = aggregate<OffSpecResult>(c, `offspec:${arm.id}`, raws);
        out.line(`  ${arm.name.padEnd(28)} GS ${String(r.gs).padStart(4)} · ${r.wipes.toFixed(2)} wipes · ${pct(r.kicks)} kicked · ${pct(r.inspected)} inspected · ${n(r.runsH)} runs/h`);
        const p = `offspec.${arm.id}`;
        out.row(otherRef(arm.id, arm.name), () => {
          out.metric(`${p}.wipes`, `${arm.name}: wipes a run`, r.wipesBy, { unit: 'wipes/run', col: 'wipes/run', headline: true });
          out.metric(`${p}.kicks`, `${arm.name}: runs ended by a kick`, r.kicksBy, { unit: 'share', col: 'kicked runs', headline: true });
          out.metric(`${p}.inspected`, `${arm.name}: runs inspected`, r.inspectedBy, { unit: 'share', col: 'inspected runs' });
          out.metric(`${p}.runsH`, `${arm.name}: runs an hour`, r.runsHBy, { unit: 'runs/h', col: 'runs/h' });
          out.metric(`${p}.gs`, `${arm.name}: the seat's gear score`, r.gs, { col: 'GS' });
        });
      }
    },
  },
  {
    id: 'professions',
    title: 'Gathering professions at the home zone',
    flags: ['professions', 'profMin', 'seeds'],
    needs: (c) => (c.profOn ? [...PROF_ROWS.map((r) => `prof:${r.id}`), ...(c.climbSeeds > 0 ? ['climb:gather', 'climb:shop'] : [])] : []),
    render(c, raws, out) {
      if (!c.profOn) return;
      const b0 = avg(aggregate<ProfResult>(c, 'prof:none', raws).points);
      out.line(`\nGathering professions (a new ${profHero(c).cls} at ${profHero(c).zone.name}, accepting every invite, ${c.profMin} min, ${c.seeds} seeds; node steps at the zone's real share, a gatherer's rolls at 1 per ${CONFIG.zone.outing.gatherer.perRoll} standing nodes they can gather, skill 1 of rank 75 at the start): XP a minute, nodes and skins an hour (the hero's, the partners'), the materials at vendor price, the skill reached`);
      for (const row of PROF_ROWS) {
        const R = aggregate<ProfResult>(c, `prof:${row.id}`, raws);
        const xp = avg(R.points);
        const parts = [`${xp.toFixed(0)} XP/min${row.id === 'none' ? '' : ` (${xp >= b0 ? '+' : '−'}${Math.abs((xp / b0 - 1) * 100).toFixed(0)} %)`}`, `${n(avg(R.nodeShare))} node steps a track`];
        if (row.profs.length) {
          parts.push(`${n(avg(R.nodesH))} nodes/h by the hero, ${n(avg(R.mateNodesH))} by partners`);
          if (row.profs.includes('skinning')) parts.push(`${n(avg(R.skinsH))} skins/h, ${n(avg(R.mateSkinsH))} by partners`);
          parts.push(`${money(Math.round(avg(R.valueH)))}/h of materials`);
          parts.push(row.profs.map((p) => `${p} 1 → ${n(avg(R.skills[p] ?? [0]))}`).join(', '));
        } else parts.push(`${n(avg(R.nodesH) + avg(R.skinsH))} gathered`);
        out.line(`  ${row.name.padEnd(20)} ${parts.join(', ')}`);
        const p = `professions.${row.id}`;
        out.row(otherRef(row.id, row.name), () => {
          out.metric(`${p}.xpMin`, `${row.name}: XP per minute`, R.points, { unit: 'xp/min', col: 'XP/min', headline: true });
          out.metric(`${p}.nodeShare`, `${row.name}: node steps per track`, R.nodeShare, { col: 'node steps/track' });
          if (!row.profs.length) return;
          out.metric(`${p}.nodesH`, `${row.name}: nodes gathered per hour by the hero`, R.nodesH, { unit: 'nodes/h', col: 'nodes/h', headline: row.id === 'gather' });
          out.metric(`${p}.mateNodesH`, `${row.name}: nodes gathered per hour by partners`, R.mateNodesH, { unit: 'nodes/h', col: 'partners nodes/h' });
          if (row.profs.includes('skinning')) out.metric(`${p}.skinsH`, `${row.name}: corpses skinned per hour`, R.skinsH, { unit: 'skins/h', col: 'skins/h', headline: true });
          out.metric(`${p}.valueH`, `${row.name}: vendor value of the materials gathered per hour`, R.valueH, { unit: 'copper/h', col: 'materials/h', headline: true });
          for (const prof of row.profs) out.metric(`${p}.skill.${prof}`, `${row.name}: ${prof} skill at the end`, R.skills[prof] ?? [0], { col: `${prof} skill` });
        });
      }
      if (c.climbSeeds <= 0) return;
      const G = aggregate<ClimbResult>(c, 'climb:gather', raws);
      const S = aggregate<ClimbResult>(c, 'climb:shop', raws);
      out.line(`\nThe simulated climb with ${GATHER_CLIMB.join(' + ')} (${c.climbSeeds} seeds, solo, auto-travel, the Town open each night to rank up): ${n(avg(G.hours))} h, against ${n(avg(S.hours))} h for the same hero with no profession`);
      out.group('The climb', () => {
        out.metric('professions.climb.hours', 'The climb with both gathering professions: hours of game time at ×1', G.hours, { unit: 'h', col: 'hours', headline: true });
        out.metric('professions.climb.control.hours', 'The same climb with no profession, the Town open each night: hours', S.hours, { unit: 'h', col: 'hours, no profession' });
        for (const prof of GATHER_CLIMB) {
          const at: string[] = [];
          for (let level = 10; level <= CONFIG.levels.max; level += 10) {
            const v = G.skills.flatMap((x) => (x[prof]?.[level] === undefined ? [] : [x[prof]![level]]));
            if (!v.length) continue;
            at.push(`${level}: ${n(avg(v))} (${Math.min(...v)}-${Math.max(...v)})`);
            out.metric(`professions.climb.skill.${prof}.${level}`, `The climb: ${prof} skill at level ${level}`, v, { col: `${prof} at ${level}` });
          }
          out.line(`  ${prof.padEnd(10)} skill when the level came: ${at.join(', ')}`);
        }
        const rates: string[] = [];
        BRACKETS.forEach(([a, b], bi) => {
          const v = G.nodes.map((x, k) => [x[bi], G.pvp[k][bi].min / 60]).filter(([, h]) => h > 0).map(([x, h]) => x / h);
          rates.push(`${a}-${b}: ${n(avg(v))}`);
          out.metric(`professions.climb.nodesH.${a}-${b}`, `The climb, levels ${a}-${b}: nodes gathered per hour by the hero`, v, { unit: 'nodes/h', col: 'nodes/h' });
        });
        out.line(`  nodes gathered an hour by bracket: ${rates.join(', ')}`);
      });
    },
  },
  {
    id: 'reputation',
    title: 'Reputation at 60, the crafted kit and what crafted gear does',
    flags: ['reputation', 'repFarmHours', 'craftSeeds', 'craftWeeks'],
    needs: (c) =>
      c.reputationOn
        ? [
            ...REP_FARM_ARMS.map((a) => `repfarm:${a.id}`),
            ...CRAFT_SOLO_CLASSES.flatMap((cls) => (['blue', 'crafted'] as const).map((arm) => `craftsolo:${cls}:${arm}`)),
            ...craftRaids(c).flatMap((r) => RAID_CRAFT_ARMS.map((arm) => `craftraid:${arm}:${r.id}`)),
          ]
        : [],
    render(c, raws, out) {
      if (!c.reputationOn) return;
      const hrs = (v: number) => (Number.isNaN(v) ? 'never' : v >= 100 ? v.toFixed(0) : v.toFixed(1));
      const ARM_LABEL: Record<RaidCraftArm, string> = { base: 'Blue doll for the seat', best: 'Crafted, best for role (hero)', resist: 'Resist gear (hero)', guildBest: 'What-if: crafted, best for role (everyone)', guildResist: 'What-if: resist gear (everyone)', buffs: 'Hero with consumables' };
      const factionName = (id: string) => c.content.reputations[id]?.name ?? id;

      /* --- 1. hours to each rank --- */
      out.line(`\nHours to each rank at level ${CONFIG.levels.max} (a hero in a full blue doll, quests of the zone's levels done and the gates of the faction's drops (Timbermaw Ally and Winterfall Activity done, the Argent Dawn Commission carried), innkeeper shopping on, ${c.repFarmHours} h of game time and ${c.craftSeeds} seeds an arm; the points are those earned in the span, a rank not reached in it is carried on at the seed's own points an hour over the span's second half and marked *, with the seeds that had to be; the Thorium arms start with the 1 050 points of the zone's quests, the others at 0, the one-off quest points of the zone (${[...new Set(REP_FARM_ARMS.map((a) => a.zone))].map((z) => c.content.zones.find((x) => x.id === z)!).map((z) => `${z.name} ${questRepOf(z, REP_FARM_ARMS.find((a) => a.zone === z.id)!.faction)}`).join(', ')}) not counted):`);
      for (const arm of REP_FARM_ARMS) {
        const r = aggregate<RepFarmResult>(c, `repfarm:${arm.id}`, raws);
        const cells = REP_RANKS.map((rk, i) => {
          const v = avg(r.hoursTo[i].filter((x) => !Number.isNaN(x)));
          return `${rk.name} ${r.hoursTo[i].every(Number.isNaN) ? 'never' : hrs(v)} h${r.ext[i] ? `*${r.ext[i]}/${r.hoursTo[i].length}` : ''}`;
        });
        out.line(`  ${arm.name}`);
        out.line(`      ${n(avg(r.ptsH))} points/h (turn-ins ${n(avg(r.turnPtsH))}, the rest ${n(avg(r.otherPtsH))}${arm.dungeons ? `, ${n(avg(r.runsH))} runs/h` : ''}) · ${cells.join(' · ')}`);
        const mats = Object.entries(r.turned).sort((x, y) => avg(y[1]) - avg(x[1]));
        if (mats.length) out.line(`      handed in an hour: ${mats.map(([name, v]) => `${n(avg(v))} ${name}`).join(', ')}`);
        const p = `reputation.farm.${arm.id}`;
        out.row(otherRef(arm.id, arm.name), () => {
          out.metric(`${p}.ptsH`, `${arm.name}: reputation points an hour`, r.ptsH, { unit: 'points/h', col: 'points/h', headline: arm.id === 'argent.zone' });
          out.metric(`${p}.turnPtsH`, `${arm.name}: of which the turn-ins'`, r.turnPtsH, { unit: 'points/h', col: 'turn-ins/h' });
          if (arm.dungeons) out.metric(`${p}.runsH`, `${arm.name}: dungeon runs an hour`, r.runsH, { unit: 'runs/h', col: 'runs/h' });
          REP_RANKS.forEach((rk, i) => out.metric(`${p}.hours.${rk.id}`, `${arm.name}: hours to ${rk.name} (extrapolated when ${r.ext[i]} of ${r.hoursTo[i].length} seeds had not reached it)`, r.hoursTo[i], { unit: 'h', col: rk.name, headline: rk.id === 'exalte' }));
        });
      }

      /* what feeds the Thorium turn-ins */
      const mc = c.content.raids.find((x) => x.name === 'Molten Core');
      const item = (name: string) => Object.entries(c.content.items).find(([, it]) => it.name === name)?.[0];
      if (mc) {
        const core = new Map<string, number>();
        const add = (table: string, k: number) => {
          for (const [id, v] of expectedDrops(c.content, table)) core.set(id, (core.get(id) ?? 0) + v * k);
        };
        for (const b of mc.bosses) add(b.loot, 1);
        for (const pk of mc.packs) for (const m of pk.mobs) add(m.loot, m.n);
        const fiery = core.get(item('Fiery Core') ?? '') ?? 0;
        const lava = core.get(item('Lava Core') ?? '') ?? 0;
        const perClear = fiery * 200 + lava * 200;
        out.line(`  Thorium turn-ins that the zone loop cannot feed: Fiery Core and Lava Core (200 points each) drop only in Molten Core (${n(fiery)} + ${n(lava)} expected in a whole clear: ${Math.round(perClear)} points if the hero kept all of them, which a raid's rolls do not give); Core Leather (150 points) has no source in the world's loot, as it is skinned in the instance; Dark Iron Residue and the Fiery Flux turn-ins stop at Friendly and Honored.`);
        out.row(otherRef('thorium.molten', 'Thorium: Molten Core cores'), () => out.metric('reputation.thorium.moltenPtsClear', 'Thorium points of a whole Molten Core clear if every core were the hero\'s', perClear, { unit: 'points', col: 'points/clear' }));
      }

      /* --- 2. the kit --- */
      out.line(`\nWhat a crafted pre-raid kit costs (the kept recipes at their real ranks, item level ${KIT_MIN_LEVEL}+, one piece a slot, the best by quality then level; reagents as the recipes ask, gold at the vendors' base prices; computed from the world, no run):`);
      for (const id of KIT_TYPES) {
        for (const mode of ['best', 'farmable'] as const) {
          const k = kitOf(c, id, mode);
          const top = [...k.reagents].sort((x, y) => y[1] - x[1]).slice(0, 7).map(([i, u]) => `${u} ${c.content.items[i]?.name ?? i}`);
          const ranks = [...k.ranks].map(([f, r]) => `${factionName(f)} ${CONFIG.reputation.ranks[r].name}`);
          out.line(`  ${id.padEnd(8)} ${mode === 'best' ? `${String(k.pieces).padStart(2)} craftable pieces; best kit` : '         farmable kit (no instance-only reagent)'}: ${k.kit.length} piece${k.kit.length === 1 ? '' : 's'} (${k.kit.map((x) => x.slot).join(', ')})`);
          out.line(`      recipes: ${k.how.start} at the start, ${k.how.trainer} trainer, ${k.how.faction} faction, ${k.how.vendor} vendor, ${k.how.drop} drop-only, ${k.how.quest} quest/teacher · ${money(k.recipeGold)} for the recipes, ${money(Math.round(k.vendorGold))} of vendor reagents · highest rank: ${ranks.length ? ranks.join(', ') : 'none'} · skill ${k.skill}${k.spec ? ` · ${k.spec} need a specialization` : ''}`);
          out.line(`      reagents (${[...k.reagents.values()].reduce((a, b) => a + b, 0)} units): ${top.join(', ')}`);
          if (k.arcanite) out.line(`      Arcanite Bars: ${k.arcanite}, ${k.arcaniteH.toFixed(0)} h of Transmute cooldown, one at a time`);
          if (k.unreachable.length) out.line(`      no farm in a normal loop: ${k.unreachable.map((u) => `${u.units} ${c.content.items[u.item]?.name ?? u.item} (${u.source.kind}: ${u.source.where || 'no source'})`).join('; ')}`);
          const p = `reputation.kit.${id}${mode === 'best' ? '' : '.farmable'}`;
          const tag = mode === 'best' ? id : `${id}, farmable`;
          out.row(otherRef(`kit.${id}.${mode}`, `Kit: ${tag}`), () => {
            if (mode === 'best') out.metric(`${p}.pieces`, `${tag}: craftable pieces of item level ${KIT_MIN_LEVEL}+`, k.pieces, { col: 'pieces' });
            out.metric(`${p}.kitPieces`, `${tag}: pieces of the kit (one a slot)`, k.kit.length, { col: 'kit pieces' });
            out.metric(`${p}.reagentUnits`, `${tag}: reagent units of the kit`, [...k.reagents.values()].reduce((a, b) => a + b, 0), { unit: 'units', col: 'reagent units' });
            out.metric(`${p}.vendorGold`, `${tag}: vendor-bought reagents`, Math.round(k.vendorGold), { unit: 'copper', col: 'vendor gold' });
            out.metric(`${p}.recipeGold`, `${tag}: the kit's recipes`, k.recipeGold, { unit: 'copper', col: 'recipe gold' });
            out.metric(`${p}.arcanite`, `${tag}: Arcanite Bars`, k.arcanite, { unit: 'bars', col: 'Arcanite' });
            out.metric(`${p}.arcaniteH`, `${tag}: game hours of Transmute cooldown for them`, k.arcaniteH, { unit: 'h', col: 'Arcanite h' });
            out.metric(`${p}.unreachable`, `${tag}: reagents with no farm in a normal loop`, k.unreachable.length, { unit: 'items', col: 'no farm' });
            for (const [f, r] of k.ranks) out.metric(`${p}.rank.${slug(factionName(f))}`, `${tag}: highest ${factionName(f)} rank asked (0 Neutre … 4 Exalté)`, r, { col: factionName(f) });
          });
        }
      }

      /* --- 3. what crafted gear does --- */
      out.line(`\nCrafted gear for a hero alone (level ${CONFIG.levels.max} in dungeon blues, against the zone's typical foe as the combat block fights it, ${c.combatSeeds} fights a cell; the crafted row slots in the craftable pieces best for the class's role, worn by the game's own upgrade rule):`);
      for (const cls of CRAFT_SOLO_CLASSES) {
        const blue = aggregate<CraftSoloSeed>(c, `craftsolo:${cls}:blue`, raws);
        const crafted = aggregate<CraftSoloSeed>(c, `craftsolo:${cls}:crafted`, raws);
        const line = (name: string, x: CraftSoloSeed) => `${name} GS ${x.gs} · ${n(avg(x.cell.dps))} dps · ${n(avg(x.cell.ttk))} s a fight · ${pct(avg(x.cell.life))} of life lost · ${x.cell.wins}/${x.cell.fights} won · ${n(avg(x.cell.deaths10))} deaths/10 min`;
        out.line(`  ${cls.padEnd(8)} ${line('blues  ', blue)}`);
        out.line(`  ${''.padEnd(8)} ${line('crafted', crafted)}  [${crafted.swapped.length} slots swapped: ${crafted.swapped.join(', ')}]`);
        for (const [arm, x] of [['blue', blue], ['crafted', crafted]] as const) {
          const p = `reputation.solo.${slug(cls)}.${arm}`;
          out.row(classRef(cls), () => {
            out.group(arm === 'blue' ? 'Dungeon blues' : 'With crafted pieces', () => {
              out.metric(`${p}.dps`, `${cls} (${arm}): damage per second`, x.cell.dps, { unit: 'dps', col: 'dps', headline: arm === 'crafted' });
              out.metric(`${p}.life`, `${cls} (${arm}): life lost per fight`, x.cell.life, { unit: 'share', col: 'life lost' });
              out.metric(`${p}.ttk`, `${cls} (${arm}): seconds a fight`, x.cell.ttk, { unit: 's', col: 'fight s' });
              out.metric(`${p}.deaths10`, `${cls} (${arm}): deaths per 10 minutes of zone play`, x.cell.deaths10, { unit: 'deaths/10 min', col: 'deaths/10 min' });
              out.metric(`${p}.gs`, `${cls} (${arm}): gear score`, x.gs, { col: 'GS' });
            });
          });
        }
      }

      out.line(`\nCrafted resist gear in the raids (the default hero in blues, a founded guild of 40 at 0.9 to 1.1 × the raid's recommended gear, ${c.craftWeeks} weeks of ${c.raidWeekMs / 3_600_000} h, ${c.craftSeeds} seeds; the same seeds in each arm): bosses down a week, wipes a week, the share of weeks cleared`);
      out.line(`  Every arm gives the hero a blue doll made for their seat (a healing Druid). base: nothing else · best: the hero in the craftable pieces best for their role, by the game's own upgrade rule (the game's rule: the hero crafts alone) · resist: the hero in the craftable resist pieces of the raid's school · guildBest / guildResist: WHAT-IFS, every member too · buffs: the hero carries one of each consumable that suits their seat and drinks them at the start`);
      for (const r of craftRaids(c)) {
        const school = RAID_SCHOOL[r.id];
        const by = (arm: RaidCraftArm) => aggregate<RaidWeek[][]>(c, `craftraid:${arm}:${r.id}`, raws);
        const down = (arm: RaidCraftArm) => by(arm).map((w) => avg(w.map((x) => x.down)));
        const wipes = (arm: RaidCraftArm) => by(arm).map((w) => avg(w.map((x) => x.wipes)));
        const clear = (arm: RaidCraftArm) => by(arm).map((w) => avg(w.map((x) => (x.cleared ? 1 : 0))));
        out.line(`  ${r.name} (${r.bosses.length} bosses, ${school} resist)`);
        for (const arm of RAID_CRAFT_ARMS) {
          const d = down(arm);
          const base = down('base');
          // (The same seeds in every arm: the difference is paired, seed by seed.)
          const diffs = d.map((v, i) => v - base[i]);
          const delta = avg(diffs);
          const se = sdOf(diffs) / Math.sqrt(Math.max(1, diffs.length));
          out.line(`      ${arm.padEnd(11)} ${n(avg(d))} bosses down (sd ${n(sdOf(d))}), ${n(avg(wipes(arm)))} wipes, ${pct(avg(clear(arm)))} cleared${arm === 'base' ? '' : ` · ${delta >= 0 ? '+' : '−'}${Math.abs(delta).toFixed(2)} vs base (paired, se ${se.toFixed(2)}: ${Math.abs(delta) > 2 * se ? 'beyond' : 'within'} the noise)`}`);
          const p = `reputation.raid.${slug(r.name)}.${arm}`;
          out.row(raidRef(c, r.id), () => {
            out.group( ARM_LABEL[arm], () => {
              out.metric(`${p}.down`, `${r.name} (${arm}): bosses down a week`, d, { unit: 'bosses/week', col: 'bosses/week', headline: arm === 'best' });
              out.metric(`${p}.wipes`, `${r.name} (${arm}): wipes a week`, wipes(arm), { unit: 'wipes/week', col: 'wipes/week' });
              out.metric(`${p}.cleared`, `${r.name} (${arm}): weeks cleared`, clear(arm), { unit: 'share', col: 'cleared' });
            });
          });
        }
      }
    },
  },
  {
    id: 'bags',
    title: 'Bags on long outings',
    flags: ['bags', 'bagsMin', 'seeds'],
    needs: (c) => (c.bagsOn ? BAG_ROWS.map((r) => `zone:bags:${r}`) : []),
    render(c, raws, out) {
      if (!c.bagsOn) return;
      const worn = `${CONFIG.bags.slots} bags of 10 worn`;
      const names: Record<(typeof BAG_ROWS)[number], string> = { none: 'No bag slots', looted: 'Bags looted', worn, noneHome: 'No bag slots, home when full', wornHome: `${worn}, home when full` };
      out.line(`\nBags (the ${c.content.hero.defaultClass} at level ${BAGS_LEVEL} in a full doll of greens, solo, ${BAGS_STEPS}-step outings, ${c.bagsMin} min, ${c.seeds} seeds; the last two with « Rentrer quand le sac est plein »): per 10 min, loot left by a full bag, outings cut short for a full bag and for supplies · XP/min · gold earned (the junk for the innkeeper counted), against the same row with no bag slots (the game before the bags)`);
      for (const row of BAG_ROWS) {
        const r = aggregate<ZoneResult>(c, `zone:bags:${row}`, raws);
        const base = row.startsWith('none') ? null : aggregate<ZoneResult>(c, `zone:bags:${row.endsWith('Home') ? 'noneHome' : 'none'}`, raws);
        const vs = (x: number, x0: number) => ` (${x >= x0 ? '+' : '−'}${Math.abs((x / Math.max(1, x0) - 1) * 100).toFixed(0)} %)`;
        const xp = avg(r.points);
        const g = avg(r.gross);
        out.line(
          `  ${names[row].padEnd(34)} ${r.left.toFixed(1).padStart(4)} left ${r.full.toFixed(1).padStart(4)} home full ${r.out.toFixed(1).padStart(4)} out   ` +
            `${xp.toFixed(0).padStart(5)} XP/min${base ? vs(xp, avg(base.points)) : ''}   ${perHour(r.goldH)}${base ? vs(g, avg(base.gross)) : ''}`,
        );
        const p = `bags.${row}`;
        out.row(otherRef(row, names[row]), () => {
          out.metric(`${p}.left10`, `${names[row]}: loot left by a full bag per 10 min`, r.left, { unit: '/10 min', col: 'loot left /10 min', headline: true });
          out.metric(`${p}.full10`, `${names[row]}: outings cut short by a full bag per 10 min`, r.full, { unit: '/10 min', col: 'home full /10 min', headline: row.endsWith('Home') });
          zoneMetrics(out, p, names[row], r, c.bagsMin, ['goldH', 'xpMin']);
        });
      }
    },
  },
  {
    id: 'pvp',
    title: 'PvP on the road',
    flags: ['pvp', 'pvpSeeds', 'climb'],
    needs: (c) => {
      if (!c.pvpOn) return [];
      const even = PVP_EVEN_LEVELS.flatMap((l) => classes(c).map((cls) => `pvp:even:${l}:${cls}`));
      const ganker = PVP_GANKER_LEVELS.map((l) => `pvp:ganker:${l}`);
      return [...even, ...ganker, ...(c.climbSeeds > 0 ? ['climb:plain'] : [])];
    },
    render(c, raws, out) {
      if (!c.pvpOn) return;
      const P = CONFIG.pvp;
      const cl = classes(c);
      const mean = (xs: readonly number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : NaN);
      const perSeedMean = (rs: number[][]) => rs[0].map((_, i) => mean(rs.map((r) => r[i])));
      out.line(`\nPvP on the road (CONFIG.pvp: the enemy players' gear ${pct(P.gs)} of a green doll's at their level, ganker gs ${P.ganker.gs} + ${P.ganker.gsPerMissing} a missing level; ${c.pvpSeeds} seeds, a hero in a full green doll for their default spec, the step played on the sim's own path)`);
      out.line(`Even fights, a hero against 1 then 2 enemy players of their level, every class of the other side in turn: win · fled · died · seconds · life left (1 enemy)`);
      for (const level of PVP_EVEN_LEVELS) {
        const rs = cl.map((cls) => aggregate<PvpEvenResult>(c, `pvp:even:${level}:${cls}`, raws));
        out.line(`  Level ${level}`);
        for (const [i, cls] of cl.entries()) {
          const r = rs[i];
          const worst = Object.entries(r.byClass).sort((x, y) => x[1] - y[1]).slice(0, 2).map(([e, w]) => `${e} ${pct(w)}`).join(', ');
          out.line(`    ${cls.padEnd(10)} 1v1 ${pct(avg(r.win1)).padStart(5)} · ${pct(avg(r.flee1)).padStart(4)} · ${pct(avg(r.death1)).padStart(5)} · ${n(avg(r.s1)).padStart(5)} s · ${pct(avg(r.hp1)).padStart(4)}   1v2 ${pct(avg(r.win2)).padStart(5)} · ${pct(avg(r.flee2)).padStart(4)} · ${pct(avg(r.death2)).padStart(5)}   (hardest: ${worst})`);
        }
        out.group(`Even fights, level ${level}`, () => {
          for (const [i, cls] of cl.entries()) {
            const r = rs[i];
            const p = `pvp.even.${level}.${cls}`;
            out.row(classRef(cls), () => {
              out.metric(`${p}.win1`, `${cls} at ${level}: wins against 1 player`, r.win1, { unit: 'share', col: '1v1 wins', target: 0.75 });
              out.metric(`${p}.win2`, `${cls} at ${level}: wins against 2 players`, r.win2, { unit: 'share', col: '1v2 wins' });
              out.metric(`${p}.death1`, `${cls} at ${level}: deaths against 1 player`, r.death1, { unit: 'share', col: '1v1 deaths' });
              out.metric(`${p}.flee1`, `${cls} at ${level}: stalemates (they ride off) against 1 player`, r.flee1, { unit: 'share', col: '1v1 fled' });
              out.metric(`${p}.s1`, `${cls} at ${level}: a 1v1's seconds`, r.s1, { unit: 's', col: '1v1 (s)' });
              out.metric(`${p}.hp1`, `${cls} at ${level}: life left after a 1v1`, r.hp1, { unit: 'share', col: '1v1 life left' });
            });
          }
          out.row(otherRef('all', 'All classes'), () => {
            const p = `pvp.even.${level}`;
            out.metric(`${p}.win1`, `Level ${level}: wins against 1 player, all classes`, perSeedMean(rs.map((r) => r.win1)), { unit: 'share', col: '1v1 wins', target: 0.75, headline: true });
            out.metric(`${p}.win2`, `Level ${level}: wins against 2 players, all classes`, perSeedMean(rs.map((r) => r.win2)), { unit: 'share', col: '1v2 wins', headline: true });
            out.metric(`${p}.death1`, `Level ${level}: deaths against 1 player, all classes`, perSeedMean(rs.map((r) => r.death1)), { unit: 'share', col: '1v1 deaths' });
            out.metric(`${p}.flee1`, `Level ${level}: stalemates against 1 player, all classes`, perSeedMean(rs.map((r) => r.flee1)), { unit: 'share', col: '1v1 fled' });
            out.metric(`${p}.s1`, `Level ${level}: a 1v1's seconds, all classes`, perSeedMean(rs.map((r) => r.s1)), { unit: 's', col: '1v1 (s)' });
          });
        });
      }

      out.line(`The ganker (rolled as the road rolls him: L+${P.ganker.levels[0]}..${P.ganker.levels[1]}, level 60 at most and his gear up for the missing levels): the hero's deaths, wins, seconds, every class in a full green doll`);
      const gk = PVP_GANKER_LEVELS.map((l) => ({ level: l, r: aggregate<PvpGankerResult>(c, `pvp:ganker:${l}`, raws) }));
      for (const { level, r } of gk) out.line(`  hero ${String(level).padEnd(3)} ${level <= 50 ? 'skull ' : 'capped'}  died ${pct(avg(r.death)).padStart(5)} · won ${pct(avg(r.win)).padStart(5)} · ${n(avg(r.s)).padStart(5)} s`);
      out.group('The ganker', () => {
        for (const { level, r } of gk) {
          out.row({ kind: 'level', id: String(level), label: `Hero level ${level}` }, () => {
            out.metric(`pvp.ganker.${level}.death`, `Level ${level}: the ganker kills the hero`, r.death, { unit: 'share', col: 'deaths' });
            out.metric(`pvp.ganker.${level}.win`, `Level ${level}: the hero kills the ganker`, r.win, { unit: 'share', col: 'wins' });
            out.metric(`pvp.ganker.${level}.s`, `Level ${level}: seconds to the end`, r.s, { unit: 's', col: 'seconds' });
          });
        }
        for (const [id, label, from, to] of [['20-50', 'Heroes 20-50 (the skull)', 0, 50], ['51-60', 'Heroes 51-60 (the capped, geared 60)', 51, 60]] as const) {
          const band = gk.filter((x) => x.level >= from && x.level <= to);
          out.row({ kind: 'level', id, label }, () => out.metric(`pvp.ganker.band.${id}.death`, `${label}: the ganker kills the hero`, perSeedMean(band.map((x) => x.r.death)), { unit: 'share', col: 'deaths', headline: true }));
        }
      });

      if (c.climbSeeds > 0) {
        const sim = aggregate<ClimbResult>(c, 'climb:plain', raws);
        out.line(`In the simulated climb (${c.climbSeeds} seeds, solo, auto-travel), by bracket: PvP steps an hour · won · deaths an hour · honorable kills an hour · share of the time in a PvP fight · in a ghost run after one`);
        const rate = (i: number, f: (x: PvpBracket) => number, per: (x: PvpBracket) => number): number[] => sim.pvp.filter((s) => s[i].min > 0).map((s) => f(s[i]) / Math.max(1e-9, per(s[i])));
        const hours = (x: PvpBracket) => x.min / 60;
        out.group('In the simulated climb', () => {
          for (const [i, [a, b]] of BRACKETS.entries()) {
            const sum = (f: (x: PvpBracket) => number) => sim.pvp.reduce((s, x) => s + f(x[i]), 0);
            const h = sum(hours);
            out.line(
              `  ${`${a}-${b}`.padEnd(6)} ${n(sum((x) => x.fights) / Math.max(1e-9, h)).padStart(5)} steps/h · ${pct(sum((x) => x.wins) / Math.max(1, sum((x) => x.fights))).padStart(5)} won · ${n(sum((x) => x.deaths) / Math.max(1e-9, h)).padStart(4)} deaths/h · ${n(sum((x) => x.hk) / Math.max(1e-9, h)).padStart(5)} HK/h · ${pct(sum((x) => x.fightS) / Math.max(1e-9, sum((x) => x.min * 60))).padStart(5)} · ${pct(sum((x) => x.ghostS) / Math.max(1e-9, sum((x) => x.min * 60))).padStart(5)}`,
            );
            out.row({ kind: 'level', id: `${a}-${b}`, label: `Levels ${a}-${b}` }, () => {
              const p = `pvp.climb.${a}-${b}`;
              out.metric(`${p}.stepsH`, `Levels ${a}-${b}: PvP steps an hour`, rate(i, (x) => x.fights, hours), { unit: 'steps/h', col: 'PvP steps/h', headline: true });
              out.metric(`${p}.winRate`, `Levels ${a}-${b}: PvP steps won (the survivors fleeing count)`, sim.pvp.filter((s) => s[i].fights > 0).map((s) => s[i].wins / s[i].fights), { unit: 'share', col: 'won' });
              out.metric(`${p}.deathsH`, `Levels ${a}-${b}: deaths to players an hour`, rate(i, (x) => x.deaths, hours), { unit: 'deaths/h', col: 'deaths/h', headline: true });
              out.metric(`${p}.hkH`, `Levels ${a}-${b}: honorable kills an hour`, rate(i, (x) => x.hk, hours), { unit: 'HK/h', col: 'HK/h' });
              out.metric(`${p}.honorH`, `Levels ${a}-${b}: honor an hour`, rate(i, (x) => x.honor, hours), { unit: 'honor/h', col: 'honor/h' });
              out.metric(`${p}.fightShare`, `Levels ${a}-${b}: share of the time in a PvP fight`, rate(i, (x) => x.fightS, (x) => x.min * 60), { unit: 'share', col: 'time in fights' });
              out.metric(`${p}.ghostShare`, `Levels ${a}-${b}: share of the time in a ghost run after a PvP death`, rate(i, (x) => x.ghostS, (x) => x.min * 60), { unit: 'share', col: 'time as a ghost' });
            });
          }
          const tot = (f: (x: PvpBracket) => number) => sim.pvp.map((s) => s.reduce((a, x) => a + f(x), 0));
          const time = tot((x) => x.min * 60);
          const share = (f: (x: PvpBracket) => number) => tot(f).map((v, k) => v / Math.max(1e-9, time[k]));
          out.line(`  whole climb: ${pct(avg(share((x) => x.fightS)))} of the time in a PvP fight, ${pct(avg(share((x) => x.ghostS)))} in a ghost run after one, ${n(avg(tot((x) => x.fights)))} PvP steps and ${n(avg(tot((x) => x.hk)))} honorable kills (${n(avg(tot((x) => x.honor)))} honor) a climb`);
          out.row(otherRef('all', 'The whole climb'), () => {
            out.metric('pvp.climb.fightShare', 'The climb: share of the time in a PvP fight', share((x) => x.fightS), { unit: 'share', col: 'time in fights', headline: true });
            out.metric('pvp.climb.ghostShare', 'The climb: share of the time in a ghost run after a PvP death', share((x) => x.ghostS), { unit: 'share', col: 'time as a ghost', headline: true });
            out.metric('pvp.climb.steps', 'The climb: PvP steps', tot((x) => x.fights), { col: 'PvP steps' });
            out.metric('pvp.climb.pvpMastery', 'The climb: the hero\'s JcJ Maîtrise at the end', sim.pvpMastery, { col: 'JcJ Maîtrise' });
            out.metric('pvp.climb.deaths', 'The climb: deaths to players', tot((x) => x.deaths), { col: 'deaths' });
            out.metric('pvp.climb.hk', 'The climb: honorable kills', tot((x) => x.hk), { col: 'honorable kills' });
            out.metric('pvp.climb.honor', 'The climb: honor paid', tot((x) => x.honor), { col: 'honor' });
          });
        });
      }
    },
  },
  {
    id: 'honor',
    title: 'Honor on the road',
    flags: ['honor'],
    needs: (c) => (c.honorOn ? HONOR_ARMS.map((a) => `honor:${a}`) : []),
    render(c, raws, out) {
      if (!c.honorOn) return;
      const label = { contested: 'the highest contested zone', enemy: 'the highest enemy-territory zone' } as const;
      out.line(`\nHonor on the road (a level ${CONFIG.levels.max} ${c.content.hero.defaultClass} in the green doll the pvp block builds, ${HONOR_HOURS} game hours with the pilot, ${HONOR_SEEDS} seeds; a week of 2 h or 10 h of that play, settled against the realm's curve (CONFIG.honor.realm) every week from no rank). A kill at 60 against a level 60 with no rank is ${n(killHonor(60, 60, 0, 1))} honor`);
      for (const arm of HONOR_ARMS) {
        const r = aggregate<HonorResult>(c, `honor:${arm}`, raws);
        out.line(`  ${label[arm]} (${honorZone(c, arm).name}): ${n(avg(r.honorH))} honor/h · ${n(avg(r.hkH))} honorable kills/h`);
        for (const [wi, h] of HONOR_WEEK_HOURS.entries()) {
          const w = r.weeks[wi];
          const m = (f: (x: (typeof w)[number]) => number) => avg(w.map(f));
          out.line(`    ${String(h).padStart(2)} h a week: ${n(m((x) => x.kills))} kills (15 needed) · bracket ${n(m((x) => x.bracket))} · rank after ${HONOR_RANK_WEEKS.map((k) => `${k} wk ${n(m((x) => x.at[k]!))}`).join(' · ')}`);
        }
        out.group(`Honor, ${label[arm]}`, () => {
          out.row(otherRef(arm, label[arm]), () => {
            const p = `honor.${arm}`;
            out.metric(`${p}.honorH`, `Honor an hour (${label[arm]})`, r.honorH, { unit: 'honor/h', col: 'honor/h', headline: true });
            out.metric(`${p}.hkH`, `Honorable kills an hour (${label[arm]})`, r.hkH, { unit: 'HK/h', col: 'HK/h' });
            for (const [wi, h] of HONOR_WEEK_HOURS.entries()) {
              const w = r.weeks[wi];
              out.metric(`${p}.w${h}.kills`, `Honorable kills in a ${h} h week (${label[arm]})`, w.map((x) => x.kills), { col: `${h} h: kills` });
              out.metric(`${p}.w${h}.bracket`, `Bracket of a ${h} h week (${label[arm]}; 0: under 15 kills)`, w.map((x) => x.bracket), { col: `${h} h: bracket` });
              for (const k of HONOR_RANK_WEEKS) out.metric(`${p}.w${h}.rank${k}`, `Rank after ${k} weeks of ${h} h (${label[arm]})`, w.map((x) => x.at[k]!), { col: `${h} h: rank ${k} wk` });
            }
          });
        });
      }
      out.row(otherRef('kill60', 'A kill at 60'), () => out.metric('honor.kill60', 'Honor of a level 60 killing a level 60 with no rank, alone', [killHonor(60, 60, 0, 1)], { unit: 'honor', col: 'kill at 60' }));
    },
  },
  {
    id: 'bg',
    title: 'Battlegrounds (Arathi Basin, Warsong Gulch, Alterac Valley)',
    flags: ['bg'],
    needs: (c) => (c.bgOn ? [...bgNeeds(BG_LIGHT_LEVELS, BG_LIGHT_CLASSES, 1), ...bgGuildNeeds(c), ...bgSwapNeeds(), ...wsgNeeds(c, WSG_LIGHT_LEVELS, BG_LIGHT_CLASSES, 1), ...wsgGuildNeeds(c), ...bgDjNeeds(), ...avNeeds(c, false)] : []),
    render(c, raws, out) {
      if (!c.bgOn) return;
      renderBg(c, raws, out, BG_LIGHT_LEVELS, BG_LIGHT_CLASSES, 1, true);
      renderBgGuilds(c, raws, out);
      renderWsg(c, raws, out, WSG_LIGHT_LEVELS, BG_LIGHT_CLASSES, 1);
      renderAv(c, raws, out, false);
    },
  },
  {
    id: 'bg-full',
    title: 'Battlegrounds (Arathi Basin), every bracket and class',
    flags: ['bg'],
    needs: (c) => (c.bgOn ? [...bgNeeds(BG_LEVELS, playableClasses(c.content), BG_FULL_MATCHES), ...wsgNeeds(c, WSG_LEVELS, playableClasses(c.content), BG_FULL_MATCHES), ...avNeeds(c, true), ...avGuildNeeds(c)] : []),
    render(c, raws, out) {
      if (!c.bgOn) return;
      renderBg(c, raws, out, BG_LEVELS, playableClasses(c.content), BG_FULL_MATCHES, false);
      renderWsg(c, raws, out, WSG_LEVELS, playableClasses(c.content), BG_FULL_MATCHES);
      renderAv(c, raws, out, true);
      renderAvGuilds(c, raws, out);
    },
  },
];

const bgNeeds = (levels: readonly number[], classes: readonly string[], matches: number): string[] => levels.flatMap((l) => classes.map((k) => `bg:${l}:${k}:${matches}`));
/** Warsong Gulch's needs: the levels × classes, and the default class at 60 with a low and a high pvp Maîtrise. */
const wsgNeeds = (c: Ctx, levels: readonly number[], classes: readonly string[], matches: number): string[] => [
  ...levels.flatMap((l) => classes.map((k) => `wsg:${l}:${k}:${matches}`)),
  ...WSG_MASTERIES.map((m) => `wsg:60:${c.content.hero.defaultClass}:${matches}:m${m}`),
];
/** The guild rows: the default class at 60 with a guild of each kind (JcE, hybrid, JcJ), BG_GUILD_MATCHES a seed. */
const BG_GUILD_MATCHES = 3;
const bgGuildNeeds = (c: Ctx): string[] => (Object.keys(BG_GUILDS) as BgGuildKind[]).map((k) => `bg:60:${c.content.hero.defaultClass}:${BG_GUILD_MATCHES}:${k}`);
/** The same guilds at Warsong Gulch. */
const wsgGuildNeeds = (c: Ctx): string[] => (Object.keys(BG_GUILDS) as BgGuildKind[]).map((k) => `wsg:60:${c.content.hero.defaultClass}:${BG_GUILD_MATCHES}:${k}`);
/** The same guilds chaining random dungeons at 60 (`bgdj:60:<kind>`, BG_DJ_MIN game minutes a seed). */
const bgDjNeeds = (): string[] => (Object.keys(BG_GUILDS) as BgGuildKind[]).map((k) => `bgdj:60:${k}`);
function renderBgGuilds(c: Ctx, raws: Raws, out: Out): void {
  out.line('\n  Arathi Basin with a guild of 20 at 60 (always online, the Maîtrise of its kind: JcE 90/20, hybrid 60/60, JcJ 20/90): the hero\'s side wins and holds as its players choose.');
  out.row(otherRef('bg.guild', 'Guild kinds'), () => {
    for (const kind of Object.keys(BG_GUILDS) as BgGuildKind[]) {
      const r = aggregate<BgResult>(c, `bg:60:${c.content.hero.defaultClass}:${BG_GUILD_MATCHES}:${kind}`, raws);
      out.line(`    ${kind}: won ${pct(r.win)} of ${r.matches} · margin ${n(avg(r.margin))} · ${n(r.lengthMin)} min · ${n(avg(r.repH))} rep/h · ${n(avg(r.renownH))} renown/h · paid in ${pct(r.renownPaid)}`);
      out.metric(`bg.guild.${kind}.win`, `Matches won with a ${kind} guild (60)`, r.win, { unit: '%', col: `${kind} won` });
      out.metric(`bg.guild.${kind}.margin`, `Resources margin with a ${kind} guild (60)`, r.margin, { col: `${kind} margin` });
      out.metric(`bg.guild.${kind}.repH`, `Battleground reputation an hour with a ${kind} guild (60)`, r.repH, { unit: 'rep/h', col: `${kind} rep/h` });
      out.metric(`bg.guild.${kind}.renownH`, `Guild Renommée an hour, queue and road included, with a ${kind} guild (60)`, r.renownH, { unit: 'points/h', col: `${kind} renown/h` });
    }
  });
  out.line('\n  Warsong Gulch with the same guild of 20 at 60:');
  out.row(otherRef('bg.wsg.guild', 'Guild kinds, Warsong Gulch'), () => {
    for (const kind of Object.keys(BG_GUILDS) as BgGuildKind[]) {
      const r = aggregate<BgResult>(c, `wsg:60:${c.content.hero.defaultClass}:${BG_GUILD_MATCHES}:${kind}`, raws);
      out.line(`    ${kind}: won ${pct(r.win)} of ${r.matches} · margin ${n(avg(r.margin))} · ${n(r.lengthMin)} min · ${n(avg(r.repH))} rep/h · ${n(avg(r.renownH))} renown/h · paid in ${pct(r.renownPaid)}`);
      out.metric(`bg.wsg.guild.${kind}.win`, `Warsong matches won with a ${kind} guild (60)`, r.win, { unit: '%', col: `${kind} won` });
      out.metric(`bg.wsg.guild.${kind}.repH`, `Warsong reputation an hour with a ${kind} guild (60)`, r.repH, { unit: 'rep/h', col: `${kind} rep/h` });
      out.metric(`bg.wsg.guild.${kind}.renownH`, `Guild Renommée an hour at Warsong, queue and road included, with a ${kind} guild (60)`, r.renownH, { unit: 'points/h', col: `${kind} renown/h` });
    }
  });
  renderBgDungeons(c, raws, out);
}
/** The same guilds of 20 at 60 in random dungeons (the finder's pick), beside the battlegrounds' rows: net Renommée an hour, queue and road included. */
function renderBgDungeons(c: Ctx, raws: Raws, out: Out): void {
  const kinds = Object.keys(BG_GUILDS) as BgGuildKind[];
  const results = kinds.map((k) => [k, aggregate<DungeonResult>(c, `bgdj:60:${k}`, raws)] as const);
  const picked = new Map<string, number>();
  for (const [, r] of results) for (const [id, l] of r.byDungeon) picked.set(id, (picked.get(id) ?? 0) + l.runs);
  const names = [...picked].map(([id, runs]) => `${c.content.dungeons.find((d) => d.id === id)?.name ?? id} (${runs})`).join(', ');
  const hours = kinds.map((k) => avg(aggregate<BgResult>(c, `bg:60:${c.content.hero.defaultClass}:${BG_GUILD_MATCHES}:${k}`, raws).hours));
  out.line(`\n  Random dungeons at 60 with the same guild of 20 (the finder's pick, ${BG_DJ_MIN} min a seed, queue and road included; the Arathi guild rows took ${n(avg(hours))} h a seed): ${names || 'none'}`);
  out.row(otherRef('bg.dungeon.guild', 'Guild kinds, dungeons'), () => {
    for (const [kind, r] of results) {
      const runs = [...r.byDungeon.values()].reduce((a, l) => a + l.runs, 0);
      const capped = r.renownH.filter((x) => (x * BG_DJ_MIN) / 60 >= CONFIG.guild.renown.max).length;
      const flags = (runs === 0 ? ' · no run' : '') + (runs === 0 && avg(r.renownH) !== 0 ? ' · renown moved without a run' : '');
      out.line(`    ${kind}: ${runs} runs · ${n(avg(r.renownH))} renown/h · ${n(r.guildIn)} guild members a run · gave up ${pct(avg(r.gaveUp))} · ${n(avg(r.roster.map((x) => x.members)))} members at the end · cap hit in ${capped}/${r.renownH.length} seeds${flags}`);
      out.metric(`bg.dungeon.guild.${kind}.renownH`, `Guild Renommée an hour in random dungeons at 60, queue and road included, with a ${kind} guild`, r.renownH, { unit: 'points/h', col: `${kind} renown/h` });
      out.metric(`bg.dungeon.guild.${kind}.runsH`, `Completed dungeon runs an hour at 60 with a ${kind} guild`, r.runs, { unit: 'runs/h', col: `${kind} runs` });
      out.metric(`bg.dungeon.guild.${kind}.guildIn`, `Guild members in the hero's group a run at 60 with a ${kind} guild`, r.guildIn, { col: `${kind} guild in` });
      out.metric(`bg.dungeon.guild.${kind}.gaveUp`, `Share of runs given up at 60 with a ${kind} guild`, r.gaveUp, { unit: 'share', col: `${kind} gave up` });
    }
  });
}
const bgSwapNeeds = (): string[] => BG_SWAP_SIZES.flatMap((z) => BG_SWAP_LEVELS.map((l) => `bgswap:${z}:${l}`));

/** The battleground blocks' text and metrics: by bracket (its middle level) and class, then the side-swap check. */
function renderBg(c: Ctx, raws: Raws, out: Out, levels: readonly number[], classes: readonly string[], matches: number, swap: boolean): void {
  out.line(`\nArathi Basin: a hero in the green doll the pvp block builds plays with the pilot, ${matches} match${matches > 1 ? 'es' : ''} a seed (the queue's wait, the match, the way back), against ${BG_ROAD_NOTE}. Honor an hour counts the queue and the road in between.`);
  let roadCpu = 0;
  let roadN = 0;
  let stalemates = 0;
  for (const level of levels) {
    for (const cls of classes) {
      const r = aggregate<BgResult>(c, `bg:${level}:${cls}:${matches}`, raws);
      const cpu = avg(r.cpuMs);
      const road = avg(r.roadCpuMs);
      roadCpu += road;
      roadN++;
      stalemates += r.stalemates;
      out.line(`  level ${level} ${cls}: won ${pct(r.win)} of ${r.matches} · ${n(r.lengthMin)} min (p10 ${n(r.lengthP10)}, p90 ${n(r.lengthP90)}) · margin ${n(avg(r.margin))} · deaths ${n(avg(r.deaths))} · kills ${n(avg(r.kills))} · in a fight ${pct(avg(r.fightShare))} · ${n(avg(r.honorH))} honor/h · ${n(cpu)} ms of CPU a match against ${n(road)} ms of 20 min of road`);
      out.group(`Level ${level}`, () => {
        out.row(classRef(cls as ClassId), () => {
          const p = `bg.${level}.${slug(cls)}`;
          out.metric(`${p}.win`, `Matches won (${cls}, ${level})`, r.win, { unit: '%', col: 'won', headline: level === 60 && cls === c.content.hero.defaultClass });
          out.metric(`${p}.lengthMin`, `Length of a match, median (${cls}, ${level})`, r.lengthMin, { unit: 'min', col: 'min' });
          out.metric(`${p}.lengthMin.p10`, `Length of a match, p10 (${cls}, ${level})`, r.lengthP10, { unit: 'min', col: 'p10' });
          out.metric(`${p}.lengthMin.p90`, `Length of a match, p90 (${cls}, ${level})`, r.lengthP90, { unit: 'min', col: 'p90' });
          out.metric(`${p}.honorH`, `Honor an hour, queue and road included (${cls}, ${level})`, r.honorH, { unit: 'honor/h', col: 'honor/h' });
          out.metric(`${p}.marksH`, `Marks of Honor an hour, queue and road included (${cls}, ${level})`, r.marksH, { unit: 'marks/h', col: 'marks/h' });
          out.metric(`${p}.repH`, `Battleground reputation an hour, queue and road included (${cls}, ${level})`, r.repH, { unit: 'rep/h', col: 'rep/h' });
          out.metric(`${p}.deaths`, `The hero's deaths a match (${cls}, ${level})`, r.deaths, { col: 'deaths' });
          out.metric(`${p}.kills`, `The hero's honorable kills a match (${cls}, ${level})`, r.kills, { col: 'kills' });
          out.metric(`${p}.fightShare`, `Share of the match seated in a fight (${cls}, ${level})`, r.fightShare, { col: 'in a fight' });
          out.metric(`${p}.margin`, `Resources of his side less the other's at the end (${cls}, ${level})`, r.margin, { col: 'margin' });
          out.metric(`${p}.cpuMs`, `CPU ms a match (${cls}, ${level})`, r.cpuMs, { unit: 'ms', col: 'CPU ms', noisy: true });
        });
      });
    }
  }
  out.row(otherRef('bg.cost', 'The cost'), () => {
    out.metric('bg.roadCpuMs', 'CPU ms of 20 game minutes of the same hero\'s road', roadN ? roadCpu / roadN : 0, { unit: 'ms', col: 'road CPU ms', noisy: true });
    out.metric('bg.stalemates', 'Fights broken off as a draw (all matches)', stalemates, { col: 'stalemates' });
  });
  if (!swap) return;
  out.line('  The side-swap check of `versus` (the same two groups fought twice, the sides swapped; the party side\'s share of the wins, 40-60 % at 5 a side, 38-62 % at 3):');
  out.row(otherRef('bg.swap', 'Side swap'), () => {
    for (const size of BG_SWAP_SIZES) {
      for (const level of BG_SWAP_LEVELS) {
        const r = aggregate<BgSwapResult>(c, `bgswap:${size}:${level}`, raws);
        out.line(`    ${size} against ${size} at ${level}: ${pct(r.share)}${r.timeouts ? ` (${r.timeouts} timeouts)` : ''}`);
        out.metric(`bg.swap.${size}v${size}@${level}`, `Party side's share of the wins, ${size} against ${size} at ${level}`, r.share, { unit: '%', col: `${size}v${size}@${level}` });
      }
    }
  });
}

/** Warsong Gulch's rows of the battleground blocks, under their own group: the same metrics as Arathi's, plus the flags and the length's tails. */
function renderWsg(c: Ctx, raws: Raws, out: Out, levels: readonly number[], classes: readonly string[], matches: number): void {
  out.line(`\nWarsong Gulch: the same hero and pilot, ${matches} match${matches > 1 ? 'es' : ''} a seed (the 2 h cap ends a match with the leader, or a draw). Honor an hour counts the queue and the road in between; « captures » is the part the flags paid.`);
  const rows: Array<{ level: number; cls: string; key: string; tag: string }> = levels.flatMap((level) => classes.map((cls) => ({ level, cls, key: `wsg:${level}:${cls}:${matches}`, tag: '' })));
  const dc = c.content.hero.defaultClass;
  for (const m of WSG_MASTERIES) rows.push({ level: 60, cls: dc, key: `wsg:60:${dc}:${matches}:m${m}`, tag: `.m${m}` });
  for (const { level, cls, key, tag } of rows) {
    out.group(`Warsong Gulch, level ${level}${tag ? `, pvp Maîtrise ${tag.slice(2)}` : ''}`, () => {
      const r = aggregate<BgResult>(c, key, raws);
      const label = `${cls}, ${level}${tag ? `, Maîtrise ${tag.slice(2)}` : ''}`;
      out.line(`  level ${level} ${cls}${tag ? ` (pvp Maîtrise ${tag.slice(2)})` : ''}: won ${pct(r.win)} of ${r.matches} · ${n(r.lengthMin)} min (p90 ${n(r.lengthP90)}) · past 30 min ${pct(r.lengthOver30)}, past 60 ${pct(r.lengthOver60)}, capped ${pct(r.capped)} · captures ${n(avg(r.captures))}, returns ${n(avg(r.returns))} · ${n(avg(r.honorH))} honor/h · ${n(avg(r.cpuMs))} ms of CPU a match`);
      out.row(classRef(cls as ClassId), () => {
        const p = `bg.wsg.${level}.${slug(cls)}${tag}`;
        out.metric(`${p}.win`, `Warsong matches won (${label})`, r.win, { unit: '%', col: 'won' });
        out.metric(`${p}.lengthMin`, `Length of a Warsong match, median (${label})`, r.lengthMin, { unit: 'min', col: 'min' });
        out.metric(`${p}.lengthMin.p90`, `Length of a Warsong match, p90 (${label})`, r.lengthP90, { unit: 'min', col: 'p90' });
        out.metric(`${p}.over30`, `Share of Warsong matches past 30 min (${label})`, r.lengthOver30, { unit: '%', col: '>30 min' });
        out.metric(`${p}.over60`, `Share of Warsong matches past 60 min (${label})`, r.lengthOver60, { unit: '%', col: '>60 min' });
        out.metric(`${p}.capped`, `Share of Warsong matches ended by the cap (${label})`, r.capped, { unit: '%', col: 'capped' });
        out.metric(`${p}.draw`, `Share of Warsong matches drawn (${label})`, r.draw, { unit: '%', col: 'draws' });
        out.metric(`${p}.captures`, `Flags his side captured a match (${label})`, r.captures, { col: 'captures' });
        out.metric(`${p}.returns`, `Flags of his side returned a match (${label})`, r.returns, { col: 'returns' });
        out.metric(`${p}.stalemates`, `Fights broken off as a draw (${label})`, r.stalemates, { col: 'stalemates' });
        out.metric(`${p}.honorH`, `Honor an hour, queue and road included (${label})`, r.honorH, { unit: 'honor/h', col: 'honor/h' });
        out.metric(`${p}.captureHonorH`, `The captures' part of the honor an hour (${label})`, r.captureHonorH, { unit: 'honor/h', col: 'captures honor/h' });
        out.metric(`${p}.marksH`, `Marks of Honor an hour (${label})`, r.marksH, { unit: 'marks/h', col: 'marks/h' });
        out.metric(`${p}.repH`, `Battleground reputation an hour (${label})`, r.repH, { unit: 'rep/h', col: 'rep/h' });
        out.metric(`${p}.cpuMs`, `CPU ms a Warsong match (${label})`, r.cpuMs, { unit: 'ms', col: 'CPU ms', noisy: true });
      });
    });
  }
}

/** Alterac Valley's units: the hero (the default class) at 60 on each side, one match a seed; the full block adds `av.bossSeats` 10 / 15 / 20 on 8 seeds. */
const avNeeds = (c: Ctx, full: boolean): string[] => {
  const cls = c.content.hero.defaultClass;
  const sides = ['alliance', 'horde'];
  return full ? AV_BOSS_SEATS.flatMap((k) => sides.map((side) => `av:${cls}:1:${side}:seats${k}`)) : sides.map((side) => `av:${cls}:1:${side}`);
};

/** The guild of 20's Alterac Valley units (#393): the default class at 60 on each side, a guild of each kind, one match a seed, the default boss seats. */
const avGuildNeeds = (c: Ctx): string[] => {
  const cls = c.content.hero.defaultClass;
  return AV_GUILD_KINDS.flatMap((k) => ['alliance', 'horde'].map((side) => `av:${cls}:1:${side}:${k}`));
};

/** Alterac Valley played by the guild of 20 the `bg` block builds: Renommée an hour beside the won share, the length and the guild members seated. */
function renderAvGuilds(c: Ctx, raws: Raws, out: Out): void {
  const cls = c.content.hero.defaultClass;
  out.line(`\n  Alterac Valley with the same guild of 20 at 60 (always online, the Maîtrise of its kind), the default boss seats, ${AV_FULL_SEEDS} seeds of one match a side; renown/h counts the queue and the road, like the Arathi Basin and Warsong Gulch guild rows:`);
  out.group('Alterac Valley, guild of 20', () => {
    for (const kind of AV_GUILD_KINDS) {
      const both: number[] = [];
      for (const side of ['alliance', 'horde'] as const) {
        const r = aggregate<BgResult>(c, `av:${cls}:1:${side}:${kind}`, raws);
        both.push(...r.renownH);
        const flags = (r.matches === 0 ? ' · no match' : '') + (r.win === 0 ? ' · no win' : '') + (r.cut ? ` · ${r.cut} cut at the cap` : '');
        const p = `bg.av.guild.${kind}.${side}`;
        out.line(`    ${kind} ${side}: won ${pct(r.win)} of ${r.matches} · median ${n(r.lengthMin)} min, longest ${n(r.lengthMax)} · ${n(avg(r.renownH))} renown/h · paid in ${pct(r.renownPaid)} · ${n(avg(r.guildIn))} guild members seated · ${n(avg(r.repH))} rep/h · ${n(avg(r.marksH))} marks/h${flags}`);
        out.row(otherRef(p, `Alterac Valley guild, ${kind}, ${side}`), () => {
          out.metric(`${p}.win`, `Alterac Valley matches won with a ${kind} guild (60, ${side} hero)`, r.win, { unit: '%', col: 'won' });
          out.metric(`${p}.cut`, `Alterac Valley matches still going at the seed's cap, with a ${kind} guild (${side} hero)`, r.cut, { unit: 'matches', col: 'cut at the cap' });
          out.metric(`${p}.lengthMin`, `Length of an Alterac Valley match, median, with a ${kind} guild (${side} hero)`, r.lengthMin, { unit: 'min', col: 'min' });
          out.metric(`${p}.renownH`, `Guild Renommée an hour at Alterac Valley, queue and road included, with a ${kind} guild (60, ${side} hero)`, r.renownH, { unit: 'points/h', col: 'renown/h' });
          out.metric(`${p}.renownPaid`, `Share of Alterac Valley matches that paid the guild Renommée, with a ${kind} guild (${side} hero)`, r.renownPaid, { unit: '%', col: 'paid in' });
          out.metric(`${p}.guildIn`, `Guild members seated on the hero's team a match at Alterac Valley, with a ${kind} guild (${side} hero)`, r.guildIn, { col: 'guild in' });
          out.metric(`${p}.repH`, `Alterac Valley reputation an hour with a ${kind} guild (${side} hero)`, r.repH, { unit: 'rep/h', col: 'rep/h' });
          out.metric(`${p}.marksH`, `Marks of Honor an hour at Alterac Valley with a ${kind} guild (${side} hero)`, r.marksH, { unit: 'marks/h', col: 'marks/h' });
        });
      }
      out.line(`    ${kind}, both sides: ${n(avg(both))} renown/h over ${both.length} seeds`);
      out.row(otherRef(`bg.av.guild.${kind}`, `Alterac Valley guild, ${kind}, both sides`), () => {
        out.metric(`bg.av.guild.${kind}.renownH`, `Guild Renommée an hour at Alterac Valley with a ${kind} guild (60, both sides' seeds)`, both, { unit: 'points/h', col: 'renown/h' });
      });
    }
  });
}

/**
 * Alterac Valley's rows (#236): the hero at 60 on each side, a match a seed. Length (median, longest), the hero's and the Horde's win rates, honor, reputation
 * and Marks an hour beside Arathi Basin's (the light block's level 60 row of the same class), the beaten general's marshals at his death, the attackers' wipes
 * at a general (the fights begun at one beyond the one that killed him), and the CPU a game second and of a calendar night against `calendar.awayBarMs`.
 */
function renderAv(c: Ctx, raws: Raws, out: Out, full: boolean): void {
  const cls = c.content.hero.defaultClass;
  const arms = full ? AV_BOSS_SEATS.map((k) => ({ key: `seats${k}`, tag: `.seats${k}`, label: `, boss seats ${k}` })) : [{ key: '', tag: '', label: '' }];
  out.line(`\nAlterac Valley: the ${cls} at ${AV_LEVEL} on each side, one match a seed, ${full ? AV_FULL_SEEDS : AV_LIGHT_SEEDS} seeds a row (no cap: a general's death ends it; a match still going at the seed's ${BG_CAP_H} h is counted as cut, apart from the wins and the lengths). A calendar night is ${CONFIG.calendar.windowMs / 3_600_000} h; its CPU is the match's per game second over that window, against the ${CONFIG.calendar.awayBarMs / 1000} s bar.`);
  const arathi = full || !(BG_LIGHT_CLASSES as readonly string[]).includes(cls) ? null : aggregate<BgResult>(c, `bg:60:${cls}:1`, raws);
  for (const arm of arms) {
    out.group(`Alterac Valley${arm.label}`, () => {
      for (const side of ['alliance', 'horde'] as const) {
        const r = aggregate<BgResult>(c, `av:${cls}:1:${side}${arm.key ? `:${arm.key}` : ''}`, raws);
        const cpuSec = avg(r.cpuPerSec);
        const night = (cpuSec * CONFIG.calendar.windowMs) / 1000;
        const p = `bg.av.${side}${arm.tag}`;
        out.line(`  ${cls} ${side}${arm.label}: won ${pct(r.win)} (the Horde ${pct(r.hordeWin)}) of ${r.matches}${r.cut ? ` (+${r.cut} cut at the cap)` : ''} · ${n(r.lengthMin)} min, longest ${n(r.lengthMax)} · ${n(avg(r.honorH))} honor/h, ${n(avg(r.repH))} rep/h, ${n(avg(r.marksH))} marks/h${arathi ? ` (Arathi Basin: ${n(avg(arathi.honorH))}, ${n(avg(arathi.repH))}, ${n(avg(arathi.marksH))})` : ''} · marshals at the general's death ${n(avg(r.marshals))} · wipes at a general ${n(avg(r.wipes))} · ${n(cpuSec)} ms of CPU a game second, a ${CONFIG.calendar.windowMs / 3_600_000} h night ${n(night / 1000)} s (the bar: ${CONFIG.calendar.awayBarMs / 1000} s)`);
        out.row(otherRef(p, `Alterac Valley, ${side}${arm.label}`), () => {
          out.metric(`${p}.win`, `Alterac Valley matches won (${side} hero${arm.label})`, r.win, { unit: '%', col: 'won' });
          out.metric(`${p}.cut`, `Alterac Valley matches still going at the seed's cap (${side} hero${arm.label})`, r.cut, { unit: 'matches', col: 'cut at the cap' });
          out.metric(`${p}.hordeWin`, `Alterac Valley matches the Horde won (${side} hero${arm.label})`, r.hordeWin, { unit: '%', col: 'Horde won' });
          out.metric(`${p}.lengthMin`, `Length of an Alterac Valley match, median (${side} hero${arm.label})`, r.lengthMin, { unit: 'min', col: 'min' });
          out.metric(`${p}.lengthMax`, `Length of an Alterac Valley match, longest (${side} hero${arm.label})`, r.lengthMax, { unit: 'min', col: 'longest' });
          out.metric(`${p}.honorH`, `Honor an hour, queue and road included (Alterac Valley, ${side} hero${arm.label})`, r.honorH, { unit: 'honor/h', col: 'honor/h' });
          out.metric(`${p}.repH`, `Battleground reputation an hour (Alterac Valley, ${side} hero${arm.label})`, r.repH, { unit: 'rep/h', col: 'rep/h' });
          out.metric(`${p}.marksH`, `Marks of Honor an hour (Alterac Valley, ${side} hero${arm.label})`, r.marksH, { unit: 'marks/h', col: 'marks/h' });
          out.metric(`${p}.marshals`, `The beaten general's marshals alive at his death (${side} hero${arm.label})`, r.marshals, { col: 'marshals' });
          out.metric(`${p}.wipes`, `Fights begun at a general beyond the one that killed him (${side} hero${arm.label})`, r.wipes, { col: 'wipes' });
          out.metric(`${p}.cpuPerSec`, `CPU ms a game second of an Alterac Valley match (${side} hero${arm.label})`, r.cpuPerSec, { unit: 'ms', col: 'CPU ms/s', noisy: true });
          out.metric(`${p}.nightCpuS`, `CPU seconds of a calendar night's Alterac Valley (${side} hero${arm.label}; the bar ${CONFIG.calendar.awayBarMs / 1000} s)`, night / 1000, { unit: 's', col: 'night CPU s', noisy: true });
        });
      }
    });
  }
}

/** The block ids, in print order. */
export const BLOCK_IDS = BLOCKS.map((b) => b.id);
