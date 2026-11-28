import type { Content } from '../../src/content/types.ts';
import { buffsFor } from '../../src/sim/buffs.ts';
import { buildParty, HERO_ID } from '../../src/sim/combat-party.ts';
import { creatureUnit, newFight, type Unit } from '../../src/sim/combat/index.ts';
import { dummyCreature } from '../../src/sim/dummy.ts';
import { Game } from '../../src/sim/game.ts';
import { spendBuild } from '../../src/sim/headless.ts';
import { racesFor } from '../../src/sim/hero.ts';
import { newSave } from '../../src/sim/player.ts';
import { Rng } from '../../src/sim/rng.ts';
import type { ClassId, Item, ItemCombat, Player, Role } from '../../src/sim/types.ts';

/*
 * One measurement of tools/gear-weights: a character of a class in a role at a level, in a representative doll (doll.ts), plus a little
 * of ONE stat on an extra worn piece, fights a fixed target on the game's own engine, and the measure is read off.
 *   dps   damage per second dealt by the hero and what they own (pet), on the training dummy (sim/dummy.ts: the hero's level, a level-63
 *         raid boss's suppression at 60), the fight long enough that a caster's mana runs low;
 *   heal  effective healing (what went over is not counted) per second on an ally held at 55 % life, so every cast is a needed one and
 *         the mana is spent for it: Intellect, Spirit and mp5 count as the mana they give;
 *   tank  the square root of threat per second times 1 / damage taken per second, against a boss-level foe that swings at a fixed
 *         share of the tank's life: a stat is worth what it adds to either, equally.
 */

export type StatId =
  | 'str' | 'agi' | 'sta' | 'int' | 'spi'
  | 'ap' | 'rap' | 'sp' | 'healing' | 'mp5'
  | 'hit' | 'crit' | 'spellHit' | 'spellCrit' | 'dodge' | 'parry' | 'block' | 'blockValue' | 'defense' | 'armor'
  | 'wdps' | 'rdps'
  | 'spfire' | 'spfrost' | 'spshadow' | 'spholy' | 'spnature' | 'sparcane';

export const STAT_IDS: readonly StatId[] = [
  'str', 'agi', 'sta', 'int', 'spi', 'ap', 'rap', 'sp', 'spfire', 'spfrost', 'spshadow', 'spholy', 'spnature', 'sparcane', 'healing', 'mp5',
  'hit', 'crit', 'spellHit', 'spellCrit', 'dodge', 'parry', 'block', 'blockValue', 'defense', 'armor', 'wdps', 'rdps',
];

const FRENCH: Partial<Record<StatId, string>> = { str: 'Force', agi: 'Agilité', sta: 'Endurance', int: 'Intelligence', spi: 'Esprit' };
const SCHOOL: Partial<Record<StatId, 'fire' | 'frost' | 'shadow' | 'holy' | 'nature' | 'arcane'>> = { spfire: 'fire', spfrost: 'frost', spshadow: 'shadow', spholy: 'holy', spnature: 'nature', sparcane: 'arcane' };

/** The step of each stat at a level: big enough for the fight's noise not to bury it, small enough to stay on the line (a share of the gear's own totals). */
export function deltaOf(stat: StatId, level: number): number {
  const u = 10 + (40 * level) / 60;
  switch (stat) {
    case 'ap': case 'rap': return 2 * u;
    case 'mp5': return u / 2;
    case 'hit': case 'spellHit': case 'dodge': case 'parry': case 'block': return 1;
    case 'crit': case 'spellCrit': return 1.5;
    case 'defense': return Math.round(level / 6);
    case 'armor': return 20 * u;
    case 'wdps': case 'rdps': return Math.max(1, (level / 60) * 6);
    default: return Math.round(u);
  }
}

/** A worn piece that carries `amount` of one stat and nothing else (merged into the back slot's piece). */
export function carrier(stat: StatId, amount: number): Item {
  const it: Item = { name: 'gear-weights carrier', quality: 'blue', kind: 'cloth' as Item['kind'], slot: 'back', use: [], level: 1, price: 0, stats: [] };
  if (FRENCH[stat]) it.stats = [{ stat: FRENCH[stat]!, v: amount }];
  else if (SCHOOL[stat]) it.combat = { spBySchool: { [SCHOOL[stat]!]: amount } };
  else if (stat === 'armor') it.combat = { resist: { armor: amount } };
  else if (stat !== 'wdps' && stat !== 'rdps') it.combat = { [stat]: amount } as ItemCombat;
  return it;
}

export interface Target {
  role: Role;
  level: number;
  /** The foe is a raid boss's level (+3). */
  boss: boolean;
}

export interface Setup {
  cls: ClassId;
  role: Role;
  level: number;
}

/** The fight's length by role, in seconds of game time. */
const SECONDS: Record<Role, number> = { dps: 120, heal: 150, tank: 90 };

/** A hero of the setup holding `equipment`, with the first build of their class at their level (what the climb's heroes follow). */
function gameOf(content: Content, s: Setup, equipment: Player['equipment']): Game {
  const race = racesFor(content, s.cls)[0]?.id ?? content.hero.defaultRace;
  const save = { ...newSave(content, { name: 'Pesée', cls: s.cls, race }), spells: null, level: s.level, xp: 0, role: s.role, equipment };
  const g = new Game({ seed: 1, content, save });
  // (The game remakes worn items from their ids; the step's piece is set on after, as it is.)
  g.player.equipment = { ...equipment };
  spendBuild(g, 0);
  g.player.autoEquip = false;
  return g;
}

/** What one fight measured, as a number to compare: bigger is better. */
export function fightOnce(content: Content, s: Setup, equipment: Player['equipment'], seed: number, tweak?: (units: Unit[]) => void, swingOf?: number): number {
  const g = gameOf(content, s, equipment);
  const boss = s.level >= 60;
  const level = s.level + (boss ? 3 : 0);
  const { party } = buildParty(g, null);
  const hero = party[0];
  const secs = SECONDS[s.role];
  const foe = creatureUnit(content, dummyCreature(content, level, boss), level, { id: 'dummy', name: 'Combat Dummy' });
  for (const u of party) { u.hp = u.stats.hpMax; if (u.manaMax > 0) u.mana = u.manaMax; }
  let ally: Unit | null = null;
  if (s.role === 'heal') {
    ally = creatureUnit(content, dummyCreature(content, s.level, false), s.level, { id: 'ally', name: 'Ally', side: 'party', hp: 60000 });
    ally.stats.hpMax = ally.hp = 60000;
    party.push(ally);
  }
  let tankFoe = foe;
  if (s.role === 'tank') {
    // A foe that swings every 2 s for a share of the tank's own life, so every tank is hit as hard whatever its pool.
    const swing = swingOf ?? Math.round(hero.stats.hpMax * 0.04);
    const c = { ...dummyCreature(content, level, boss), dmg: [swing, swing] as [number, number], speedMs: 2000, dmgK: 1 };
    tankFoe = creatureUnit(content, c, level, { id: 'dummy', name: 'Boss' });
    tankFoe.autoMelee = true;
  } else foe.autoMelee = false;
  tweak?.(party);
  const f = newFight({ content, rng: new Rng(seed), party, foes: [tankFoe], minding: false, log: false, buffs: buffsFor(g, HERO_ID) });
  for (let t = 1000; t <= secs * 1000; t += 1000) {
    f.advance(t);
    if (ally) ally.hp = Math.min(ally.hp, ally.stats.hpMax * 0.55);
    if (s.role === 'tank') hero.hp = hero.stats.hpMax;
  }
  if (s.role === 'dps') return party.reduce((n, u) => n + u.meter.dealt, 0) / secs;
  if (s.role === 'heal') return (hero.meter.healed - hero.meter.overheal) / secs;
  const tps = (tankFoe.threat.get(hero.id) ?? 0) / secs;
  // (Seconds the tank's life lasts under that foe: life over damage taken a second, the armor, the avoidance and the defense in it.)
  const lasts = hero.stats.hpMax / (Math.max(1, hero.meter.taken) / secs);
  return Math.sqrt(Math.max(0.01, tps) * lasts);
}

function mergeCombat(a: ItemCombat | undefined, b: ItemCombat | undefined): ItemCombat | undefined {
  if (!b) return a;
  const out: Record<string, unknown> = { ...(a ?? {}) };
  for (const [k, v] of Object.entries(b)) {
    if (typeof v === 'number') out[k] = ((out[k] as number | undefined) ?? 0) + v;
    else out[k] = { ...((out[k] as object | undefined) ?? {}), ...Object.fromEntries(Object.entries(v as object).map(([s, n]) => [s, (((out[k] as Record<string, number> | undefined)?.[s]) ?? 0) + (n as number)])) };
  }
  return out as ItemCombat;
}

/** The average over the seeds of the same fight, with the doll's extra piece when given. */
export function measure(content: Content, s: Setup, doll: Player['equipment'], seeds: number, extra?: { stat: StatId; amount: number }, swing?: number): number {
  const eq = { ...doll };
  if (extra) {
    if (extra.stat === 'wdps' || extra.stat === 'rdps') {
      const key = extra.stat === 'wdps' ? 'weapon' : 'ranged';
      const w = eq[key];
      if (w?.dmg) eq[key] = { ...w, dmg: { ...w.dmg, min: w.dmg.min + extra.amount * w.dmg.speed, max: w.dmg.max + extra.amount * w.dmg.speed } };
    } else {
      const c = carrier(extra.stat, extra.amount);
      const b = eq.back;
      eq.back = b ? { ...b, stats: [...b.stats, ...c.stats], combat: mergeCombat(b.combat, c.combat) } : c;
    }
  }
  let sum = 0;
  for (let k = 1; k <= seeds; k++) sum += fightOnce(content, s, eq, k, undefined, swing);
  return sum / seeds;
}


/* ---------- a cell's weights ---------- */

/** The stats a role's measure can see (the others weigh nothing for it), and which of the sweeps (the caps) it runs. */
const MEASURED: Record<Role, { stats: readonly StatId[]; sweeps: ReadonlyArray<'hit' | 'spellHit'> }> = {
  dps: { stats: ['str', 'agi', 'sta', 'int', 'spi', 'ap', 'rap', 'sp', 'mp5', 'crit', 'spellCrit', 'wdps', 'rdps'], sweeps: ['hit', 'spellHit'] },
  heal: { stats: ['sta', 'int', 'spi', 'sp', 'healing', 'mp5', 'spellCrit'], sweeps: [] },
  tank: { stats: ['str', 'agi', 'sta', 'ap', 'crit', 'dodge', 'parry', 'block', 'blockValue', 'defense', 'armor', 'wdps'], sweeps: ['hit'] },
};

/** The stats a unit of weight may be (what a piece of gear is mostly made of). */
const UNITS: readonly StatId[] = ['str', 'agi', 'sta', 'int', 'spi', 'sp', 'healing', 'ap'];

/** The schools a class casts in (a spell power of another school is worth nothing to it). */
const SCHOOLS: Record<string, StatId[]> = {
  Mage: ['spfire', 'spfrost', 'sparcane'], 'Prêtre': ['spholy', 'spshadow'], 'Démoniste': ['spshadow', 'spfire'], Chaman: ['spnature', 'spfire', 'spfrost'],
  Druide: ['spnature', 'sparcane'], Paladin: ['spholy'],
};

export interface Cell {
  /** The weight of each stat, the spec's main stat 1. */
  w: Partial<Record<StatId, number>>;
  /** The main stat the weights are measured against. */
  main: StatId;
  /** The hit and spell hit the fight stops gaining at (percent points of gear). */
  cap: { hit: number; spellHit: number };
  /** The base measure (damage a second, healing a second, or the tank's score). */
  base: number;
}

/** The slope of ln(measure) per unit of `stat` over the steps 1 and 2 of its delta, through the baseline. */
function slopeOf(content: Content, s: Setup, doll: Player['equipment'], seeds: number, base: number, stat: StatId, swing: number): number {
  const d = deltaOf(stat, s.level);
  let num = 0;
  let den = 0;
  for (const k of [1, 2]) {
    const y = Math.log(Math.max(1e-6, measure(content, s, doll, seeds, { stat, amount: d * k }, swing))) - Math.log(base);
    num += k * d * y;
    den += (k * d) ** 2;
  }
  return num / den;
}

/** A hit stat's sweep: ln(measure) over 0..12 percent of it, fitted with a line that stops at a cap (a + b x up to c, flat after). */
function sweepOf(content: Content, s: Setup, doll: Player['equipment'], seeds: number, stat: 'hit' | 'spellHit', swing: number): { slope: number; cap: number } {
  const xs = [0, 1.5, 3, 4.5, 6, 7.5, 9, 10.5, 12, 14];
  const ys = xs.map((x) => Math.log(Math.max(1e-6, measure(content, s, doll, seeds, x ? { stat, amount: x } : undefined, swing))));
  let best = { err: Infinity, slope: 0, cap: 0 };
  for (let c = 0; c <= 14; c += 0.5) {
    const z = xs.map((x) => Math.min(x, c));
    const n = xs.length;
    const mz = z.reduce((a, b) => a + b, 0) / n;
    const my = ys.reduce((a, b) => a + b, 0) / n;
    const vz = z.reduce((a, b) => a + (b - mz) ** 2, 0);
    const b = vz > 0 ? z.reduce((a, zi, i) => a + (zi - mz) * (ys[i] - my), 0) / vz : 0;
    const err = ys.reduce((a, y, i) => a + (y - my - b * (z[i] - mz)) ** 2, 0);
    if (b >= 0 && err < best.err - 1e-12) best = { err, slope: b, cap: c };
  }
  return best;
}

/** The weights of a class in a role at a level (see the header): the whole of one cell of the table. */
export function weightsOfCell(content: Content, s: Setup, doll: Player['equipment'], seeds: number): Cell {
  const spec = content.classes[s.cls]?.hero?.specs?.[s.role];
  const mainStat = (Object.entries(spec?.stats ?? { int: 1 }).sort((a, b) => b[1] - a[1])[0][0]) as StatId;
  // The tank's foe swings by the share of the doll's own life.
  let swing: number | undefined;
  if (s.role === 'tank') {
    const g = gameOf(content, s, doll);
    swing = Math.round(buildParty(g, null).party[0].stats.hpMax * 0.04);
  }
  const base = measure(content, s, doll, seeds, undefined, swing);
  const plan = MEASURED[s.role];
  const stats = [...plan.stats, ...(s.role === 'tank' ? [] : (SCHOOLS[s.cls] ?? []))];
  const slope: Partial<Record<StatId, number>> = {};
  for (const st of new Set<StatId>([mainStat, ...stats])) slope[st] = slopeOf(content, s, doll, seeds, base, st, swing!);
  // The unit is the spec's main stat's gain; when the measure hardly sees it (a warlock's Intellect: his mana is not what stops him), the strongest of the
  // stats a gear piece is mostly made of takes its place, so a weight is never a ratio to noise.
  let main = mainStat;
  const lead = (Object.entries(slope) as Array<[StatId, number]>).filter(([k]) => UNITS.includes(k)).sort((a, b) => b[1] - a[1])[0];
  if (!(slope[mainStat]! >= 0.35 * lead[1]) && lead[1] > 0) main = lead[0];
  const unit = slope[main]!;
  const cap = { hit: 0, spellHit: 0 };
  for (const sw of plan.sweeps) {
    const r = sweepOf(content, s, doll, seeds, sw, swing!);
    slope[sw] = r.slope;
    cap[sw] = r.cap;
  }
  const w: Partial<Record<StatId, number>> = {};
  for (const [st, v] of Object.entries(slope) as Array<[StatId, number]>) w[st] = Math.max(0, v / Math.max(unit, 1e-9));
  return { w, main, cap, base };
}
