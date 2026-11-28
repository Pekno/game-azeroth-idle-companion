import { SCHOOLS } from '../../content/types.ts';
import type { School, SpellDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import { autoShotMods, critVsOf, matches, modsOf, NO_MODS } from './mods.ts';
import { PARTIAL_RESIST } from './resist-table.ts';
import type { Unit } from './types.ts';

/* The attack tables: one roll over cumulative buckets for a blow, one roll for a spell to land, the partial resists. */

const M = CONFIG.combat.melee;

/** Cumulative bucket edges of a melee blow, in order miss, dodge, parry, glance, crush, block, crit (the rest is a hit). */
export interface MeleeTable {
  miss: number;
  dodge: number;
  parry: number;
  glance: number;
  crush: number;
  block: number;
  crit: number;
  /** 1: the table's end. */
  hit: number;
  /** The share of damage a glancing blow keeps. */
  glanceDamage: number;
  /** The chance of each outcome (not cumulative), for the estimate and the tests. */
  p: { miss: number; dodge: number; parry: number; glance: number; crush: number; block: number; crit: number; hit: number };
}

export interface TableOpts {
  /** A white (auto-attack) blow: it can glance; a yellow one cannot. */
  white: boolean;
  /** A ranged blow: no dodge, parry or block. */
  ranged?: boolean;
  /** The off hand's white blow: +19 % miss. */
  offHand?: boolean;
  /** Percentage points of crit and of hit added to the attacker's for this blow (a spell's own modifiers: `spellTable`). */
  crit?: number;
  hit?: number;
  /** No miss chance (SPELL_ATTR_EX3_ALWAYS_HIT: CalculateSpellMissChance is 0); dodge, parry and block still apply (MeleeSpellHitResult). */
  noMiss?: boolean;
}

/**
 * The table of an attacker's blow against a defender (Classic's single roll): miss `5 % + 0.2 % per point` the defense is
 * over the weapon skill (less the attacker's hit), dodge and parry the defender's own `+ 0.1 %` per point, a glancing
 * blow (white, by a player) `10 % + 2 %` per point of the gap capped, a crushing blow (a creature three levels over) 15 %,
 * block with a shield, crit the attacker's less 0.04 % per point of the gap. The parts sum with the hit to 1.
 */
export function meleeTable(att: Unit, def: Unit, opts: TableOpts): MeleeTable {
  const a = att.stats;
  const d = def.stats;
  const gap = d.defense - a.weaponSkill;
  const pos = Math.max(0, gap);
  let miss = M.missBase + (gap > 0 ? gap : gap * 0.001) * M.skillMiss;
  if (opts.offHand) miss += M.dualWieldMiss;
  if (opts.ranged && d.rangedAvoid) miss += d.rangedAvoid / 100;
  miss = opts.noMiss ? 0 : Math.max(0, miss - (opts.hit ? a.hit + opts.hit : a.hit) / 100);
  const dodge = opts.ranged ? 0 : Math.max(0, (d.dodge + pos * M.skillDodge) / 100);
  const parry = opts.ranged ? 0 : Math.max(0, (d.parry + (d.parry > 0 ? pos * M.skillDodge : 0)) / 100);
  const glance = opts.white && att.kind !== 'mob' && att.kind !== 'pet' && def.kind === 'mob' ? Math.min(M.glanceCap, Math.max(0, M.glanceBase + pos * M.glancePerSkill)) : 0;
  const crush = att.kind === 'mob' && opts.white && att.level - def.level >= M.crushAt ? M.crushChance : 0;
  const block = !opts.ranged && d.block > 0 ? d.block / 100 : 0;
  const critVs = att.scripts ? critVsOf(att, def) : 0;
  const crit = Math.max(0, ((opts.crit ? a.crit + opts.crit : a.crit) + critVs - pos * M.critSuppress - ((opts.ranged ? d.rangedCritAvoid : d.critAvoid) ?? 0)) / 100);
  // Fit the buckets into 1 in order: later ones shrink first.
  let left = 1;
  const take = (x: number): number => { const t = Math.min(Math.max(0, x), left); left -= t; return t; };
  const pMiss = take(miss);
  const pDodge = take(dodge);
  const pParry = take(parry);
  const pGlance = take(glance);
  const pCrush = take(crush);
  const pBlock = take(block);
  const pCrit = take(crit);
  const p = { miss: pMiss, dodge: pDodge, parry: pParry, glance: pGlance, crush: pCrush, block: pBlock, crit: pCrit, hit: left };
  const gd = pos >= 10 ? M.glanceDamage : 1 - Math.min(1 - M.glanceDamage, Math.max(0.05, 0.05 + pos * 0.025));
  let c = 0;
  const edge = (x: number): number => (c += x);
  return {
    miss: edge(pMiss), dodge: edge(pDodge), parry: edge(pParry), glance: edge(pGlance), crush: edge(pCrush), block: edge(pBlock), crit: edge(pCrit),
    hit: 1, glanceDamage: gd, p,
  };
}

export type MeleeOutcome = 'miss' | 'dodge' | 'parry' | 'glance' | 'crush' | 'block' | 'crit' | 'hit';

/** Where a roll in [0, 1) falls on a table. */
export function rollMelee(t: MeleeTable, r: number): MeleeOutcome {
  if (r < t.miss) return 'miss';
  if (r < t.dodge) return 'dodge';
  if (r < t.parry) return 'parry';
  if (r < t.glance) return 'glance';
  if (r < t.crush) return 'crush';
  if (r < t.block) return 'block';
  if (r < t.crit) return 'crit';
  return 'hit';
}

/** Chance a magic spell of the attacker lands on the defender (Unit::MagicSpellHitResult; Classic: 96 % at an even level, 83 % from +3, plus the gear's and the spell's own hit modifiers). */
export function spellHit(att: Unit, def: Unit, spell?: SpellDef): number {
  const H = CONFIG.combat.spellHit;
  // SPELL_ATTR_EX3_ALWAYS_HIT: CalculateSpellMissChance is 0, and a magic spell's die is that chance (MagicSpellHitResult; the resistance is the partial resist's).
  if (spell?.alwaysHit) return 1;
  const gap = def.level - att.level;
  const base = gap >= 3 ? H.farGap : gap <= 0 ? H.base : H.base - H.perLevel * gap;
  const m = spell && att.mods ? modsOf(att, spell) : NO_MODS;
  const avoid = (def.stats.spellAvoid ?? 0) / 100;
  // A binary spell of a magic school is resisted whole by the resistance's percent (CalculateSpellResistChance: on the hit die, with no level bonus).
  const resisted = spell && spell.school !== 'physical' && spell.dmgClass === 'magic' && isBinary(spell) ? resistPercent(att, def, spell.school, true) / 100 : 0;
  return Math.min(H.cap, (m === NO_MODS ? base + att.stats.spellHit / 100 : base + att.stats.spellHit / 100 + m.hit / 100) - avoid - resisted);
}

const binaries = new WeakMap<SpellDef, boolean>();

/**
 * Whether a spell is binary for the resistance (CMaNGOS IsBinarySpell, pre-WotLK): it has no direct damage effect (a pure aura, a debuff, a fear, a spell of damage over
 * time), or a direct blow comes with a debuff on the enemy (Frostbolt's slow, Frost Nova's root).
 */
export function isBinary(spell: SpellDef): boolean {
  let b = binaries.get(spell);
  if (b === undefined) {
    const valid = spell.effects.filter((e) => e.kind !== 'trigger');
    b = valid.length > 0 && (!valid.some((e) => e.kind === 'damage' || e.kind === 'weapon') || valid.some((e) => e.kind === 'aura' && e.target === 'enemy' && e.aura !== 'dot'));
    binaries.set(spell, b);
  }
  return b;
}

/**
 * The resistance of the defender against the attacker's school, in percent of the blow on average (CMaNGOS CalculateEffectiveMagicResistancePercent, CONFIG.combat.resist):
 * the penetration (`spellPen`) taken off, holy and physical never resisted, a creature's level bonus on top (`binary`: none).
 */
export function resistPercent(att: Unit, def: Unit, school: School, binary = false): number {
  const R = CONFIG.combat.resist;
  if (school === 'physical') return 0;
  const skill = Math.max(att.level * R.perLevel, R.minSkill);
  const r = school === 'holy' ? 0 : Math.max(0, (def.stats.resist[school] ?? 0) - att.stats.spellPen);
  let p = (r / skill) * 100 * R.factor;
  if (!binary && def.kind === 'mob') p += R.levelBonus * Math.max(def.level * R.perLevel - skill, 0);
  return Math.min(R.cap, p);
}

/**
 * The chances (0..1) of a magic blow's outcomes against a defender: none, a quarter, a half, three quarters, all of it resisted. The table's row of the resistance percent,
 * its rows interpolated; a creature's spell cannot be resisted whole (that outcome cuts at CONFIG.combat.resist.creatureMax of the blow, `mitigate`'s). A binary spell's
 * damage keeps everything here (its whole resist is in `spellHit`).
 */
export function resistOutcomes(att: Unit, def: Unit, school: School, binary = false): [number, number, number, number, number] {
  const pct = resistPercent(att, def, school, binary);
  if (pct <= 0 || binary) return [1, 0, 0, 0, 0];
  const x = Math.min(PARTIAL_RESIST.length - 1, pct);
  const lo = Math.floor(x);
  const a = PARTIAL_RESIST[lo];
  const b = PARTIAL_RESIST[Math.min(PARTIAL_RESIST.length - 1, lo + 1)];
  const f = x - lo;
  const c = [0, 1, 2, 3, 4].map((k) => (a[k] + (b[k] - a[k]) * f) / 10000);
  if (att.kind === 'mob') {
    const cut = Math.round(CONFIG.combat.resist.creatureMax * 4);
    c[cut] += c[4];
    c[4] = 0;
  }
  return c as [number, number, number, number, number];
}

/** The share of a magic blow a defender resists on average (the mean of the outcomes: the estimates and the tooltips price a blow by it). */
export function resistFraction(att: Unit, def: Unit, school: School, binary = false): number {
  const o = resistOutcomes(att, def, school, binary);
  return o[1] * 0.25 + o[2] * 0.5 + o[3] * 0.75 + o[4];
}

/**
 * The table of a spell's own melee or ranged strike (a yellow blow) against a defender: `meleeTable` with the caster's modifiers on the spell
 * (its crit points and its hit points: Improved Heroic Strike's crit, Precision's hit). The fight, the estimate and the tooltip roll or price it here.
 */
export function spellTable(caster: Unit, target: Unit, spell: SpellDef): MeleeTable {
  const m = modsOf(caster, spell);
  const ranged = spell.dmgClass === 'ranged';
  const noMiss = !!spell.alwaysHit;
  return m === NO_MODS ? meleeTable(caster, target, { white: false, ranged, noMiss }) : meleeTable(caster, target, { white: false, ranged, crit: m.crit, hit: m.hit, noMiss });
}

/**
 * Whether the spell's hit is rolled at all (Unit::SpellHitResult): a spell of damage class none never is (« usually never misses »), nor one marked
 * SPELL_ATTR_EX3_NO_AVOIDANCE (`noAvoid`: Fire Nova, Magma Totem). An unrolled spell draws no random number.
 */
export const rollsHit = (spell: SpellDef): boolean => spell.dmgClass !== 'none' && !spell.noAvoid;

/**
 * The chance (percent points) that a blow or a heal of the spell crits for the caster: its melee crit for a physical spell, else its spell crit, plus the
 * spell's crit modifiers. `target`, when the blow has one: the crit chance of the spells of the school against it (a `critTaken` aura on it: Winter's
 * Chill) and what the caster's scripts add against it (`critVs`: Shatter on a frozen foe). The estimate and the tooltip, with no target, leave both out.
 */
export function critChance(unit: Unit, spell: SpellDef, target?: Unit): number {
  const phys = spell.dmgClass === 'melee' || spell.dmgClass === 'ranged';
  let c = phys ? unit.stats.crit : unit.stats.spellCrit;
  if (unit.mods) {
    const m = modsOf(unit, spell);
    if (m !== NO_MODS) c += m.crit;
  }
  if (target) {
    if (!phys) {
      const bit = 1 << SCHOOLS.indexOf(spell.school);
      for (const a of target.auras) if (a.kind === 'critTaken' && ((a.misc ?? 127) & bit) !== 0) c += a.amount * a.stacks;
    }
    // (A script that names a family mask is for the spells that meet it: Shatter's crit is the mage spells of spell_affect's row, not a wand's shot, Classic's
    // CalculateSpellCritChance asks Aura::isAffectedOnSpell of each aura.)
    if (unit.scripts) for (const s of unit.scripts) if (s.script.critVs && (s.mask === undefined || matches(s.fam as number, s.mask, spell))) c += s.script.critVs(unit, target, spell, s.v, s.v2);
  }
  return c;
}

/** The multiplier of a crit of a white blow: a melee one, or a ranged one, which the talents that name Auto Shot grow (Mortal Shots) the way they grow a spell's. */
export function whiteCritMult(unit: Unit, ranged: boolean): number {
  const base = CONFIG.combat.critMult.melee;
  if (!ranged || !unit.mods) return base;
  const m = autoShotMods(unit);
  return m === NO_MODS || m.critDmgPct === 0 ? base : 1 + (base - 1) * (1 + m.critDmgPct / 100);
}

/**
 * The multiplier of a crit of the spell (`CONFIG.combat.critMult` of its kind): the bonus part (`mult − 1`) grows by the caster's `critDmgPct`
 * (Impale +20 %: a ×2 crit becomes ×2.2).
 */
export function critMult(unit: Unit, spell: SpellDef, kind: 'melee' | 'spell' | 'heal'): number {
  const base = CONFIG.combat.critMult[kind];
  if (!unit.mods) return base;
  const m = modsOf(unit, spell);
  return m === NO_MODS || m.critDmgPct === 0 ? base : 1 + (base - 1) * (1 + m.critDmgPct / 100);
}
