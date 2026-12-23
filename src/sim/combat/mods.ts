import type { AuraKind, Content, TalentFx, ProcEvent, SpellDef, SpellModOp } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import type { ClassId } from '../types.ts';
import { SCRIPTS, type TalentScript } from './talent-scripts/index.ts';
import type { Aura, Unit } from './types.ts';

/*
 * The modifier layer talents ride on (Classic's SPELLMOD, the aura 107 / 108, and the passive stat talents):
 * - `compileTalents` turns the ranks a hero holds into a `TalentSet`: pure data, cacheable by the caller;
 * - `attachTalents` puts a set on a unit (`Unit.passives`, `mods`, `procs`, `scripts`, `petTalents`);
 * - `modsOf(unit, spell)` is the one read of the per-spell modifiers: the fight, the estimate and the preview read every quantity through it
 *   (spells.ts `cost`, `castTime`, `cooldownMs`, `durationMs`; damage.ts `spellPoints`, `spellDamage`, `weaponBlow`; `critChance`, `critMult`,
 *   `spellTable`, `spellHit`, `threatOf`), so they cannot disagree. A unit without talents holds no `mods`: one undefined check, `NO_MODS`.
 * The stat passives fold into `recompute` (auras.ts); the procs are rolled by the fight (`fire`); a class's hand-written effects hook in through
 * `talent-scripts/` (a registry the class lanes fill, see its header).
 *
 * How a modifier changes a number (CMaNGOS `Player::ApplySpellMod`, whose source is not on disk here: written from memory of its `diff` form,
 * unverified): `value = base + base × (sum of the percents) / 100 + (sum of the flats)`. The percents of one op add, the flats of one op add,
 * the ops are applied one after the other where they meet (damage, then dot).
 */

/** What the talents (and the charged modifier auras) add up to for one spell: every number is 0 when nothing changes. */
export interface SpellMods {
  /** Percent more damage or healing, direct and periodic (op `damage`, pct). */
  dmgPct: number;
  /** Percent more damage or healing over time, periodic only (op `dot`). */
  dotPct: number;
  /** Percent more points on every effect (op `allEffects`, pct). */
  ptsPct: number;
  /** Points added to every effect (op `allEffects` or `damage`, flat). */
  ptsFlat: number;
  /** Ms added to the aura's duration (op `duration`, flat). */
  durMs: number;
  /** Percent more duration (op `duration`, pct). */
  durPct: number;
  /** Percent more threat (op `threat`, pct). */
  threatPct: number;
  /** Power points added to the cost (op `cost`, flat: negative is cheaper). */
  costFlat: number;
  /** Percent more cost (op `cost`, pct: negative is cheaper). */
  costPct: number;
  /** Percentage points of crit chance added (op `critChance`). */
  crit: number;
  /** Percent more of the crit's extra damage (op `critDamage`: +100 turns a ×1.5 crit into ×2). */
  critDmgPct: number;
  /** Ms added to the cast time, before haste (op `castTime`, flat: negative is faster). */
  castMs: number;
  /** Percent more cast time (op `castTime`, pct: −100 is instant). */
  castPct: number;
  /** Ms added to the cooldown (op `cooldown`, flat: negative is shorter). */
  cdMs: number;
  /** Percent more cooldown (op `cooldown`, pct). */
  cdPct: number;
  /** Percentage points of hit chance added: the miss chance of the importer's op `hit` (resist and miss) is subtracted. */
  hit: number;
  /** Percentage points added to the coefficient of the spell power and the attack power the spell adds (op `coef`: +20 adds 0.2 to the share). */
  coef: number;
  /** Percentage points of the spell's own proc chance (op `procChance`). No reader yet. */
  procChance: number;
  /** Percent more of the value of the spell's own stat aura: an attack power or haste buff (op `auraValue`, pct). */
  auraValPct: number;
  /** Points added to it (op `auraValue`, flat). */
  auraValFlat: number;
  /** Ms added to the time between the ticks of the spell's periodic aura (a script's: Improved Fire Totems, the SPELLMOD_ACTIVATION_TIME op 19; negative is sooner). */
  periodMs: number;
  /** Percent more of the spell's EffectMultipleValue (op `multipleValue`, pct: Improved Mana Shield). No reader yet. */
  multiplePct: number;
  /** Percent points less of the time a hit takes off the cast (op `pushbackResist`, flat or percent: CONFIG.combat.pushback). */
  pushbackResist: number;
}

const blank = (): SpellMods => ({
  dmgPct: 0, dotPct: 0, ptsPct: 0, ptsFlat: 0, durMs: 0, durPct: 0, threatPct: 0, costFlat: 0, costPct: 0, crit: 0, critDmgPct: 0, castMs: 0, castPct: 0,
  cdMs: 0, cdPct: 0, hit: 0, coef: 0, procChance: 0, auraValPct: 0, auraValFlat: 0, periodMs: 0, multiplePct: 0, pushbackResist: 0,
});

/** The modifiers of a unit with none (or of a spell none matches): compare by identity to skip the arithmetic. */
export const NO_MODS: Readonly<SpellMods> = Object.freeze(blank());

/** The field an op's value goes to (flat or percent), and its sign; null for a form the op does not have. */
function slotOf(op: SpellModOp, pct: boolean): { field: keyof SpellMods; sign: 1 | -1 } | null {
  const f = (field: keyof SpellMods, sign: 1 | -1 = 1) => ({ field, sign });
  switch (op) {
    case 'damage': return pct ? f('dmgPct') : f('ptsFlat');
    case 'duration': return pct ? f('durPct') : f('durMs');
    case 'threat': return pct ? f('threatPct') : null;
    case 'auraValue': return pct ? f('auraValPct') : f('auraValFlat');
    case 'allEffects': return pct ? f('ptsPct') : f('ptsFlat');
    case 'critChance': return pct ? null : f('crit');
    case 'castTime': return pct ? f('castPct') : f('castMs');
    case 'cooldown': return pct ? f('cdPct') : f('cdMs');
    case 'cost': return pct ? f('costPct') : f('costFlat');
    case 'critDamage': return pct ? f('critDmgPct') : null;
    // (CMaNGOS adds SPELLMOD_RESIST_MISS_CHANCE to the spell's hit chance: the dump's +2 is two points more of it.)
    case 'hit': return pct ? null : f('hit');
    case 'procChance': return pct ? null : f('procChance');
    case 'dot': return pct ? f('dotPct') : null;
    case 'coef': return f('coef');
    // played by the combat phase (talent-data)
    case 'multipleValue': return pct ? f('multiplePct') : null;
    // (CMaNGOS applies it on a base of 100 and takes the 100 off: a percent of 100 and a flat add the same value.)
    case 'pushbackResist': return f('pushbackResist');
  }
}

/** One modifier of a talent: the spells it matches (`fam` and the bits of `mask`), the field it changes and by how much. */
export interface ModEntry {
  fam: number;
  mask: bigint;
  field: keyof SpellMods;
  v: number;
  weapon?: string[];
}

/** A passive stat of a talent: an aura kind `recompute` applies to the unit's stats (`forms`: only in these forms, a `SpellDef.stances`-style bitmask). */
export interface PassiveEntry {
  aura: AuraKind;
  misc?: number;
  n: number;
  forms: number;
  weapon?: string[];
}

/** A talent's proc: on `on`, `chance` percent (or `ppm` per minute of the weapon's speed) to cast `spell`; `fam`/`mask` filter the triggering spell. */
export interface ProcEntry {
  on: ProcEvent;
  chance: number;
  ppm: number;
  spell: SpellDef;
  fam?: number;
  mask?: bigint;
  cdMs: number;
  weapon?: string[];
  /** Only while the unit is in one of these forms (a `SpellDef.stances`-style bitmask; 0 or absent: any). */
  forms?: number;
  /** The fight's clock the proc is ready again at (the internal cooldown): the unit's own copy, 0 at the attach. */
  readyAt: number;
}

/** A talent's hand-written effect, with the values of the rank held (`v`, `v2`). */
export interface ScriptEntry {
  id: string;
  script: TalentScript;
  v: number;
  v2: number;
  weapon?: string[];
  /** The spells the script is for, as a modifier's `fam`/`mask`: only those it hooks on a spell (Shatter's crit); absent: every spell. */
  fam?: number;
  mask?: bigint;
  /** The world's spells, for a script's `estimate` hook (`EstimateCtx.spell`). */
  spells: Readonly<Record<number, SpellDef>>;
}

/** What a class's talents are, compiled: the pure product of `compileTalents`. */
export interface TalentSet {
  passives: PassiveEntry[];
  mods: ModEntry[];
  procs: Array<Omit<ProcEntry, 'readyAt'>>;
  scripts: ScriptEntry[];
  /** What the owner's pet gets (the effects with `to: 'pet'`). */
  pet?: TalentSet;
}

/** What a unit holds of the modifiers: its talents' entries, the per-spell sums, and whether anything but the talents can change them. */
export interface UnitMods {
  entries: ModEntry[];
  /** The sums by spell id, for the unit's talents alone (the charged auras and the scripts are added on top). */
  memo: Map<number, Readonly<SpellMods>>;
  /** A `spellMod` aura has been put on the unit: `modsOf` reads its auras. */
  live: boolean;
  /** The scripts with a `mods` hook (conditions of the moment: never memoized). */
  dynamic: ScriptEntry[];
}

export const emptySet = (): TalentSet => ({ passives: [], mods: [], procs: [], scripts: [] });
export const emptyUnitMods = (): UnitMods => ({ entries: [], memo: new Map(), live: false, dynamic: [] });

/**
 * One effect of a talent (or a racial) into a set, at rank index `i` (0-based). `at` names the source for the errors. A `to: 'pet'` effect goes to
 * the set's `pet` part. Strict: a missing value, an op with no such form, an unknown script or a proc spell the world lacks throws.
 */
export function compileFx(content: Content, set: TalentSet, fx: TalentFx, i: number, at: string): void {
    const into = fx.to === 'pet' ? (set.pet ??= emptySet()) : set;
    const weapon = fx.weapon ? [...fx.weapon] : undefined;
    const val = (a: readonly number[] | undefined, what: string): number => {
      const x = a?.[i];
      if (x === undefined) throw new Error(`${at}: no ${what} for rank ${i + 1}`);
      return x;
    };
    switch (fx.k) {
      case 'stat':
        into.passives.push({ aura: fx.aura, ...(fx.misc !== undefined ? { misc: fx.misc } : {}), n: val(fx.v, 'value'), forms: fx.forms ?? 0, ...(weapon ? { weapon } : {}) });
        break;
      case 'mod': {
        const slot = slotOf(fx.op, !!fx.pct);
        if (!slot) throw new Error(`${at}: the op ${fx.op} has no ${fx.pct ? 'percent' : 'flat'} form`);
        into.mods.push({ fam: fx.fam, mask: BigInt(fx.mask), field: slot.field, v: slot.sign * val(fx.v, 'value'), ...(weapon ? { weapon } : {}) });
        break;
      }
      case 'proc': {
        const sid = val(fx.spell, 'spell');
        const spell = content.spells[sid];
        if (!spell) throw new Error(`${at}: the proc spell ${sid} is not in the world`);
        into.procs.push({
          on: fx.on, chance: fx.chance?.[i] ?? 0, ppm: fx.ppm?.[i] ?? 0, spell, cdMs: fx.cdMs ?? 0,
          ...(fx.fam !== undefined ? { fam: fx.fam } : {}), ...(fx.mask !== undefined ? { mask: BigInt(fx.mask) } : {}), ...(weapon ? { weapon } : {}),
          ...(fx.forms ? { forms: fx.forms } : {}),
        });
        break;
      }
      case 'script': {
        const script = SCRIPTS[fx.id];
        if (!script) throw new Error(`${at}: unknown talent script "${fx.id}" (src/sim/combat/talent-scripts/)`);
        into.scripts.push({ id: fx.id, script, spells: content.spells, v: val(fx.v, 'value'), v2: fx.v2?.[i] ?? 0, ...(weapon ? { weapon } : {}), ...(fx.fam !== undefined && fx.mask !== undefined ? { fam: fx.fam, mask: BigInt(fx.mask) } : {}) });
        break;
      }
    }
}

/**
 * The talents a class holds at these ranks (`ranks`: the talent id to the rank held, 1-based; a rank of 0 holds nothing) as data the engine
 * applies. Pure in its inputs, so a caller may cache it by (content, class, ranks) (`talentSetOf`). Strict: a talent of another class, an
 * unknown id, a rank over the talent's, an unknown script or a proc spell the world lacks throws.
 */
export function compileTalents(content: Content, cls: ClassId, ranks: Readonly<Record<number, number>>): TalentSet {
  const set = emptySet();
  const ids = Object.keys(ranks).map(Number).sort((a, b) => a - b);
  for (const id of ids) {
    const rank = ranks[id];
    if (!rank) continue;
    const def = content.talents[id];
    if (!def) throw new Error(`Unknown talent ${id}`);
    const tab = content.talentTabs.find((t) => t.id === def.tab);
    if (!tab || tab.cls !== cls) throw new Error(`Talent ${def.name} (${id}) is not a ${cls} talent`);
    if (!Number.isInteger(rank) || rank < 1 || rank > def.ranks.length) throw new Error(`Talent ${def.name} has ${def.ranks.length} ranks, not ${rank}`);
    const at = `talent ${def.name} (${id})`;
    for (const fx of def.fx) compileFx(content, set, fx, rank - 1, at);
  }
  return set;
}

const SETS = new WeakMap<Content, Map<string, TalentSet>>();

/** `compileTalents`, kept by (content, class, ranks): the build of a hero or a person is paid once. */
export function talentSetOf(content: Content, cls: ClassId, ranks: Readonly<Record<number, number>>): TalentSet {
  let m = SETS.get(content);
  if (!m) SETS.set(content, (m = new Map()));
  const key = `${cls}|${Object.keys(ranks).map(Number).sort((a, b) => a - b).filter((k) => ranks[k]).map((k) => `${k}:${ranks[k]}`).join(',')}`;
  let s = m.get(key);
  if (!s) m.set(key, (s = compileTalents(content, cls, ranks)));
  return s;
}

/**
 * Puts a set on a unit. `worn`: the kinds of the weapons it wields (the main hand's, the off hand's and the ranged slot's `Item.kind`, as the
 * importer's `fx.weapon` names them); an effect scoped to weapons is kept only when one of them is worn (none given: none is kept). The caller
 * then `recompute`s the unit (the passives are part of its stats) and sets its life and mana from `stats` (stats.ts heroUnit does).
 */
export function attachTalents(u: Unit, set: TalentSet, worn: readonly string[] = []): void {
  const keep = (e: { weapon?: string[] }): boolean => !e.weapon || e.weapon.some((w) => worn.includes(w));
  const passives = set.passives.filter(keep);
  const scripts = set.scripts.filter(keep);
  const procs = set.procs.filter(keep).map((p): ProcEntry => ({ ...p, readyAt: 0 }));
  u.passives = passives.length ? passives : undefined;
  u.scripts = scripts.length ? scripts : undefined;
  u.procs = procs.length ? procs : undefined;
  const mods = emptyUnitMods();
  mods.entries = set.mods.filter(keep);
  mods.dynamic = scripts.filter((s) => s.script.mods);
  u.mods = mods;
  u.petTalents = set.pet;
  u.dirty = true;
}

/** What the readers need of a unit to read its modifiers (a unit-like object with neither reads none). */
export interface ModHolder {
  mods?: UnitMods;
  auras?: readonly Aura[];
}

/**
 * The modifiers of a talent set with no unit behind them: what a cast made out of a fight reads (a posture, a demon summoned on the road:
 * `castMsOf`, `cost`). The effects that want a weapon in hand are left out: no such cast has one.
 */
export function holderOf(set: TalentSet): ModHolder {
  const u = {} as Unit;
  attachTalents(u, set);
  return { mods: u.mods };
}

const FLAGS = new WeakMap<SpellDef, bigint>();
const MASKS = new WeakMap<object, bigint>();

/** A spell's family flags as a bigint, parsed once. */
export function flagsOf(spell: SpellDef): bigint {
  let f = FLAGS.get(spell);
  if (f === undefined) FLAGS.set(spell, (f = BigInt(spell.familyFlags || '0')));
  return f;
}

/** Whether a modifier of family `fam` and flags `mask` is on this spell. */
export const matches = (fam: number, mask: bigint, spell: SpellDef): boolean => fam === spell.family && (mask & flagsOf(spell)) !== 0n;

/** The white ranged blow as a spell the modifiers can meet: a hunter's Auto Shot (`CONFIG.combat.autoShot`, the dump's spell 75). */
const AUTO_SHOT = { id: 0, family: CONFIG.combat.autoShot.family, familyFlags: CONFIG.combat.autoShot.flags } as SpellDef;

/** The sum of a unit's talent entries on one spell: `NO_MODS` itself when none matches. */
function sum(entries: readonly ModEntry[], spell: SpellDef): Readonly<SpellMods> {
  let r: SpellMods | null = null;
  for (const e of entries) {
    if (!matches(e.fam, e.mask, spell)) continue;
    r ??= blank();
    r[e.field] += e.v;
  }
  return r ?? NO_MODS;
}

/** What the unit's talents change on its white ranged blow (Mortal Shots: the crit damage of Auto Shot); `NO_MODS` for a unit without talents. */
export function autoShotMods(u: ModHolder): Readonly<SpellMods> {
  const m = u.mods;
  if (!m) return NO_MODS;
  let r = m.memo.get(AUTO_SHOT.id);
  if (!r) m.memo.set(AUTO_SHOT.id, (r = sum(m.entries, AUTO_SHOT)));
  return r;
}

/** The charged modifier auras of a unit that are on a spell: a `spellMod` aura whose mod matches it. */
export function modAurasOn(u: ModHolder, spell: SpellDef): Aura[] {
  const out: Aura[] = [];
  for (const a of u.auras ?? []) {
    if (a.kind !== 'spellMod') continue;
    const mod = (a.spell.effects[a.effect] as { mod?: { fam: number; mask: string } } | undefined)?.mod;
    if (!mod) continue;
    let mask = MASKS.get(mod);
    if (mask === undefined) MASKS.set(mod, (mask = BigInt(mod.mask)));
    if (matches(mod.fam, mask, spell)) out.push(a);
  }
  return out;
}

/**
 * What the unit's modifiers change on this spell: its talents' (summed once per spell, memoized), the charged `spellMod` auras on it and its
 * scripts' (read at each call). `NO_MODS` for a unit without `mods`, and for a spell nothing matches: callers may compare by identity.
 */
export function modsOf(u: ModHolder, s: SpellDef): Readonly<SpellMods> {
  const m = u.mods;
  if (!m) return NO_MODS;
  let r = m.memo.get(s.id);
  if (!r) m.memo.set(s.id, (r = sum(m.entries, s)));
  if (!m.live && m.dynamic.length === 0) return r;
  let out: SpellMods | null = null;
  if (m.live) {
    for (const a of modAurasOn(u, s)) {
      const mod = (a.spell.effects[a.effect] as { mod: { op: SpellModOp; pct?: true } }).mod;
      const slot = slotOf(mod.op, !!mod.pct);
      if (!slot) continue;
      out ??= { ...r };
      out[slot.field] += slot.sign * a.amount * a.stacks;
    }
  }
  for (const d of m.dynamic) {
    out ??= { ...r };
    d.script.mods?.(u as Unit, s, out, d.v, d.v2);
  }
  return out ?? r;
}

/**
 * The attack power and the fire damage of a weapon enchant a unit lays (Rockbiter, Windfury, Flametongue, a totem's Windfury and Flametongue), after its
 * talents: the entries that meet the enchant's companion spell (`weaponEnchant.reach`, the spell the numbers are the dump's: Elemental Weapons, Improved
 * Weapon Totems). The attack power takes the aura-value and all-effects modifiers (CMaNGOS: `SPELLMOD_ATTACK_POWER` on the aura's value, the all-effects
 * op on every effect), the fire damage (a percent of the weapon's speed) the damage and all-effects ones. `ap` is the effect's, already scaled to level.
 */
export function enchantNumbers(u: ModHolder, e: { proc?: { damagePct?: number }; reach?: { fam: number; mask: string } }, ap: number): { ap: number; damagePct: number } {
  const damagePct = e.proc?.damagePct ?? 0;
  const m = u.mods;
  if (!m || !e.reach) return { ap, damagePct };
  const bits = BigInt(e.reach.mask);
  let r: SpellMods | null = null;
  for (const x of m.entries) {
    if (x.fam !== e.reach.fam || (x.mask & bits) === 0n) continue;
    r ??= blank();
    r[x.field] += x.v;
  }
  if (!r) return { ap, damagePct };
  return { ap: modded(ap, r.auraValPct + r.ptsPct, r.auraValFlat + r.ptsFlat), damagePct: damagePct > 0 ? modded(damagePct, r.dmgPct + r.ptsPct, 0) : 0 };
}

/** The value after a modifier: `base + base × pct / 100 + flat` (CMaNGOS's `diff` form of ApplySpellMod). */
export const modded = (base: number, pct: number, flat: number): number => base + (base * pct) / 100 + flat;

/** The product of the holder's scripts' `onDamage` multipliers for a blow against `to` (1 with none: nothing is called for a unit without scripts). */
export function damageMult(by: Unit, to: Unit, spell: SpellDef | undefined): number {
  const sc = by.scripts;
  if (!sc) return 1;
  let k = 1;
  for (const s of sc) if (s.script.onDamage) k *= s.script.onDamage(by, to, spell, s.v, s.v2);
  return k;
}

/** The percentage points of crit the holder's scripts add against `to` (a kind of creature: `critVs` hooks); 0 for a unit without scripts. */
export function critVsOf(by: Unit, to: Unit): number {
  const sc = by.scripts;
  if (!sc) return 0;
  let n = 0;
  for (const s of sc) if (s.script.critVs && s.mask === undefined) n += s.script.critVs(by, to, undefined, s.v, s.v2);
  return n;
}

/** The points the holder's scripts add to a direct heal on `to` (0 with none: nothing is called for a unit without scripts). */
export function healBonus(by: Unit, to: Unit, spell: SpellDef): number {
  const sc = by.scripts;
  if (!sc) return 0;
  let n = 0;
  for (const s of sc) if (s.script.healPoints) n += s.script.healPoints(by, to, spell, s.v, s.v2);
  return n;
}

/** The percent chance of a proc given in procs per minute, for a weapon of that speed (Classic: `ppm × speed / 60`). */
export const ppmChance = (ppm: number, speedMs: number): number => (ppm * speedMs) / 600;
