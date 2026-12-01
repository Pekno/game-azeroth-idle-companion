import { NO_MECHANICS, PROC_EVENTS } from '../../src/content/types.ts';
import type { AuraKind, ClassSpells, NoMechanic, ProcEvent, SpellDef, TalentDef, TalentFx, TalentFxScope, TalentTab } from '../../src/content/types.ts';
import type { Table as ClientTable } from '../lib/item-icons.ts';
import { auraName } from './aura-names.ts';
import type { Cols } from './cols.ts';
import type { Value } from './sql.ts';
import { WEAPON_KIND } from './item-types.ts';
import { AURA_MAP, EFFECT_MAP, MOD_OPS, refineKind } from './spells.ts';
import type { Raw, RawSpell, SpellParser } from './spells.ts';

/*
 * Classic's talent trees (the client's Talent, TalentTab and NumTalentsAtLevel; the dump's spell_template, spell_affect,
 * spell_proc_event and spell_pet_auras). A talent's rank spells are passives the fight does not play, so the importer reads what
 * each one does from its raw fields and writes it as data (`TalentDef.fx`, one value per rank).
 *
 * The CLASSIFICATION GATE decides, effect by effect, what a talent comes to; an effect it cannot place is an error, collected and
 * thrown once, naming each. Five outcomes:
 *   1. `stat`: an aura the game already plays (AURA_MAP, the same kind and misc as a spell's aura), scoped by the spell's weapon and form;
 *   2. `mod`: aura 107 / 108 with an op the game models over a family mask that meets at least one spell line of the class;
 *   3. `proc`: aura 42 / 109 whose proc flags map onto the closed ProcEvent list and whose triggered spell parses strict;
 *   4. `none`: an op or an aura of the explicit list the game has no mechanic for (the talent stays in the tree, marked);
 *   5. the HAND TABLE `tools/import-cmangos/talents/<Class>.json` (script talents, dummies, class scripts, the active talents the strict
 *      parse cannot play), whose entries are checked against the dump (id and name), or `pending` (transitional: a talent the class's
 *      lane has not written yet, which the importer lands as `none: ['other']` and counts).
 * Pure: everything it reads is passed in.
 */

/** A hand table: the entries of one class, keyed by the rank-1 spell id (`"12294"`: the whole talent) or `"12294:1"` (one effect of it, 0-based). */
export type HandTable = Record<string, HandEntry | string>;

export interface HandEntry {
  /** The English name of the rank-1 spell: checked against the dump. */
  name: string;
  /** Effects the talent has: `k: 'script'` and the like; a per-rank number list may be written `"e1"` (the effect 1 points of each rank), `"e1.misc"` or `"e1.trigger"`. */
  fx?: Array<Record<string, unknown>>;
  /** No mechanic in the game, with the reason in `why`. */
  none?: NoMechanic;
  why?: string;
  /** Not written yet: what the dump says (auras, ops, masks, proc flags, trigger). */
  pending?: string;
}

export interface TalentSources {
  talents: ClientTable;
  tabs: ClientTable;
  numTalents: ClientTable;
  /** spell_affect, spell_proc_event, spell_pet_auras. */
  affect: Cols;
  procEvent: Cols;
  petAuras: Cols;
  /** The client's class id → the game's (config `classes`). */
  classes: Record<string, string>;
  /** The hand tables by game class id. */
  hand: Record<string, HandTable>;
  hasIcon: (name: string) => boolean;
}

/** A talent before its effects are read. */
interface Planned {
  def: TalentDef;
  cls: string;
  passive: boolean;
  /** A castable talent: its first rank becomes a class spell line. */
  active: boolean;
  rank1: RawSpell;
  ranks: RawSpell[];
}

export interface TalentPlan {
  tabs: TalentTab[];
  points: number[];
  planned: Planned[];
  /** The active talents' first-rank spells → their talent: `classSpells` marks the lines. */
  activeOf: Map<number, number>;
  errors: string[];
}

/** The bits set in a 32-bit mask (a number, so no `>>`: the masks run up to 2^31 and over). */
const maskBits = (m: number): number[] => {
  const out: number[] = [];
  for (let b = 0; b < 32; b++) if (Math.floor(m / 2 ** b) % 2 === 1) out.push(b);
  return out;
};

/** The item kinds (`Item.kind`) an equipment requirement names: a weapon's by its subclass, a shield; undefined when it names none. */
const equipKinds = (cls: number, mask: number): string[] | undefined => {
  if (mask <= 0 || (cls !== 2 && cls !== 4)) return undefined;
  const kinds = cls === 4 ? (mask & 64 ? ['shield'] : []) : [...new Set(maskBits(mask).map((b) => WEAPON_KIND[b]).filter((x): x is NonNullable<typeof x> => !!x))];
  return kinds.length ? kinds : undefined;
};

/* ---------- the plan: tabs, grid, prerequisites, points, which talents are castable ---------- */

export function planTalents(parser: SpellParser, src: TalentSources): TalentPlan {
  const errors: string[] = [];
  const classOfMask = (mask: number): string | undefined => {
    const bits = maskBits(mask);
    return bits.length === 1 ? src.classes[String(bits[0] + 1)] : undefined;
  };
  const classOrder = Object.keys(src.classes).map(Number).sort((a, b) => a - b).map((k) => src.classes[String(k)]);
  const tabs: TalentTab[] = [];
  const tabClass = new Map<number, string>();
  for (const r of src.tabs.rows) {
    const cls = classOfMask(Number(r.ClassMask));
    if (!cls) continue;
    const id = Number(r.ID);
    const icon = parser.iconOfFile(Number(r.SpellIconID));
    if (!icon || !src.hasIcon(icon)) {
      errors.push(`tab ${id} ${r.Name_lang}: the icon (SpellIconID ${r.SpellIconID}) is not one of the client's icons`);
      continue;
    }
    const order = Number(r.OrderIndex);
    if (order !== 0 && order !== 1 && order !== 2) {
      errors.push(`tab ${id} ${r.Name_lang}: OrderIndex ${r.OrderIndex} is not 0, 1 or 2`);
      continue;
    }
    tabClass.set(id, cls);
    tabs.push({ id, cls, name: r.Name_lang, order, icon, bg: r.BackgroundFile.toLowerCase() });
  }
  tabs.sort((a, b) => classOrder.indexOf(a.cls) - classOrder.indexOf(b.cls) || a.order - b.order);

  const planned: Planned[] = [];
  const byId = new Map<number, Planned>();
  const activeOf = new Map<number, number>();
  for (const r of src.talents.rows) {
    const tab = Number(r.TabID);
    const cls = tabClass.get(tab);
    if (!cls) continue;
    const id = Number(r.ID);
    const ranks = r.SpellRank.split(',').map(Number).filter((x) => x > 0);
    const at = `${cls} talent ${id}`;
    if (!ranks.length || ranks.some((x) => !parser.has(x))) {
      errors.push(`${at}: its rank spells ${r.SpellRank} are not all in spell_template`);
      continue;
    }
    const rankSpells = ranks.map((x) => parser.describe(x));
    const rank1 = rankSpells[0];
    const icon = parser.iconOf(rank1.id);
    if (!icon || !src.hasIcon(icon)) {
      errors.push(`${at} ${rank1.name}: the icon of its first rank is not one of the client's icons`);
      continue;
    }
    const passive = (rank1.attributes & 0x40) !== 0;
    // A learn-a-spell talent (the shaman's Parry, Two-Handed Axes and Maces) is a skill grant, not a castable.
    const active = !passive && !rank1.effects.every((e) => e.effect === 36);
    const def: TalentDef = { id, tab, tier: Number(r.TierID), col: Number(r.ColumnIndex), name: rank1.name, icon, ranks, fx: [] };
    const p: Planned = { def, cls, passive, active, rank1, ranks: rankSpells };
    planned.push(p);
    byId.set(id, p);
    if (active) activeOf.set(rank1.id, id);
  }
  // The prerequisites: one per talent, which must be at its last rank (the validator's rule, Classic's data).
  for (const r of src.talents.rows) {
    const p = byId.get(Number(r.ID));
    if (!p) continue;
    const need = r.PrereqTalent.split(',').map(Number).filter((x) => x > 0);
    if (!need.length) continue;
    const at = `${p.cls} talent ${p.def.id} ${p.def.name}`;
    if (need.length > 1) {
      errors.push(`${at}: ${need.length} prerequisites (${need.join(', ')}); the model holds one`);
      continue;
    }
    const target = byId.get(need[0]);
    if (!target) {
      errors.push(`${at}: its prerequisite ${need[0]} is not a talent of the world`);
      continue;
    }
    const rank = Number(r.PrereqRank.split(',')[0]) + 1; // the client's rank is 0-based
    if (rank !== target.def.ranks.length) {
      errors.push(`${at}: asks ${target.def.name} at rank ${rank} of ${target.def.ranks.length}; the model asks the last rank`);
      continue;
    }
    p.def.req = { talent: need[0], rank };
  }
  // The points to spend at each level, index = level (0 to 60): the table's rows are the levels.
  const points = [0];
  const rows = new Map(src.numTalents.rows.map((x) => [Number(x.ID), Number(x.NumTalents)]));
  for (let level = 1; level <= 60; level++) {
    const n = rows.get(level);
    if (n === undefined) {
      errors.push(`NumTalentsAtLevel has no row for level ${level}`);
      break;
    }
    points.push(n);
  }
  return { tabs, points, planned, activeOf, errors };
}

/* ---------- the gate ---------- */

/** The spell modifier ops the game has no mechanic for (the explicit list). 5 RANGE: the sim reads a spell's `range` only to tell a melee spell (0), never to gate a cast, so a longer reach changes nothing. */
const NONE_OPS: Readonly<Record<number, NoMechanic>> = { 9: 'pushback', 6: 'radius', 12: 'moveSpeed', 5: 'range', 28: 'dispelResist' };
/** The auras the game has no mechanic for. 149 RESIST_PUSHBACK; 31 / 129 a run speed (no positions in a fight); 154 a stealth level. */
const NONE_AURAS: Readonly<Record<number, NoMechanic>> = { 149: 'pushback', 31: 'moveSpeed', 129: 'moveSpeed', 154: 'stealth', 16: 'stealth', 17: 'stealth' };
/** The AURA_MAP kinds a passive talent plays as a `stat`: the rest of the map is the spells' own (a dot, a stun, a proc trigger). */
const STAT_KINDS: ReadonlySet<AuraKind> = new Set<AuraKind>([
  'stat', 'statPct', 'resist', 'armor', 'armorPct', 'armorBasePct', 'resistPct', 'hp', 'hpPct', 'powMax', 'powMaxPct', 'spellPen', 'spellPower', 'meleePower', 'healing', 'ap', 'rap',
  'damageDonePct', 'damageTakenPct', 'damageTakenFlat', 'healingTakenPct', 'haste', 'rangedHaste', 'castSpeed', 'parry', 'dodge', 'block',
  'blockValue', 'mechResist', 'damageVsType', 'crit', 'spellCrit', 'hit', 'spellHit', 'skill', 'manaRegen', 'manaRegenPct', 'castRegen', 'hpRegen', 'powerCostPct', 'threatPct', 'threatFlat',
]);

/** PROC_FLAG_* (SpellMgr.h) the mapping reads. */
const F = { kill: 0x2, melee: 0x4 | 0x10 | 0x400000 | 0x800000, ranged: 0x40 | 0x100, helpful: 0x400 | 0x4000, harmful: 0x1000 | 0x10000, periodic: 0x40000 | 0x80000, taken: 0x8 | 0x20 | 0x80 | 0x200 | 0x800 | 0x2000 | 0x8000 | 0x20000 | 0x100000 };
/** PROC_EX_*: critical, dodge, parry, block. */
const EX = { crit: 2, dodge: 0x10, parry: 0x20, block: 0x40 };

/** What a proc's flags and extra flags come to in the closed list, or why they do not. `kinds`: what the spells the mask meets are (to tell a crit of several kinds). */
function procEvent(flags: number, ex: number, kinds: ReadonlySet<'heal' | 'melee' | 'ranged' | 'spell'>): ProcEvent | string {
  if (!flags) return 'no proc flags';
  const deal = flags & (F.melee | F.ranged | F.helpful | F.harmful);
  const taken = flags & F.taken;
  const periodic = flags & F.periodic;
  const kill = flags & F.kill;
  if (kill && !deal && !taken && !periodic) return 'kill';
  if (periodic && !deal && !taken) return 'periodic';
  if (taken && !deal && !periodic) {
    if (ex === 0 || ex === 1) return 'hitTaken';
    if (ex === EX.crit) return 'critTaken';
    if (ex === EX.dodge) return 'dodge';
    if (ex === EX.parry) return 'parry';
    if (ex === EX.block) return 'block';
    return `taken with extra flags ${ex}`;
  }
  if (!deal || taken || periodic || kill) return `proc flags ${flags} mix several moments`;
  if (ex !== 0 && ex !== 1 && ex !== EX.crit) return `extra flags ${ex}`;
  const crit = ex === EX.crit;
  const cats = [flags & F.melee, flags & F.ranged, flags & F.harmful, flags & F.helpful].filter(Boolean).length;
  if (cats === 1) {
    if (flags & F.melee) return crit ? 'meleeCrit' : 'meleeHit';
    if (flags & F.ranged) return crit ? 'rangedCrit' : 'rangedHit';
    if (flags & F.harmful) return crit ? 'spellCrit' : 'spellHit';
    return crit ? 'healCrit' : 'a helpful spell that is not a crit';
  }
  if (!crit) return 'cast';
  // A crit of several kinds: the spells the mask meets say which.
  if (kinds.size === 1) {
    const k = [...kinds][0];
    return k === 'heal' ? 'healCrit' : k === 'melee' ? 'meleeCrit' : k === 'ranged' ? 'rangedCrit' : 'spellCrit';
  }
  return `a crit of several kinds (melee, ranged, spells: proc flags ${flags}) with no mask that says which`;
}

/** One effect's outcome. */
export type Outcome =
  | { tag: 'stat' | 'mod' | 'proc' | 'hand'; fx: TalentFx[]; note: string }
  | { tag: 'none' | 'handNone'; code: NoMechanic; note: string }
  | { tag: 'pending'; text: string }
  | { tag: 'bad'; why: string; suggest?: Omit<HandEntry, 'name'> };

export interface TalentLine {
  cls: string;
  tab: string;
  id: number;
  name: string;
  tier: number;
  col: number;
  ranks: number;
  /** One row per effect plus the talent's own header notes. */
  rows: string[];
}

export interface TalentReport {
  lines: TalentLine[];
  /** Effects by outcome: stat, mod, proc, hand, none:<code>, handNone:<code>, pending. */
  effects: Record<string, number>;
  /** Talents by their worst outcome: auto (stat / mod / proc only), none, hand, pending, line (an active talent with its line), lineless (active, hand). */
  talents: Record<string, number>;
  /** Pending effects and talents by class. */
  pending: Record<string, number>;
  /** The active talents: castable, the line each one got (or why none). */
  active: Array<{ cls: string; id: number; name: string; line?: string; why?: string; unplayed?: string[] }>;
  /** The spell ids the proc effects trigger. */
  procSpells: number[];
}

const BIG = (s: string): bigint => {
  try {
    return BigInt(s);
  } catch {
    return 0n;
  }
};

/**
 * A class's spell definitions a mask can meet: its lines' ranks, then what they trigger and what their totems cast, to a fixpoint, then the
 * companion spell of each weapon enchant they play (a talent's modifier names Rockbiter Weapon (Passive), Windfury Weapon, Flametongue Weapon Proc,
 * a totem's Windfury and Flametongue procs, not the line that lays the enchant: `weaponEnchant.reach` carries their family and flags, and the
 * entry reads as that spell, under the line's name).
 */
function classDefs(parser: SpellParser, classes: Record<string, ClassSpells>, cls: string): Array<{ def: SpellDef; name: string }> {
  const out = new Map<number, { def: SpellDef; name: string }>();
  for (const l of classes[cls]?.lines ?? []) {
    for (const r of l.ranks) {
      const d = parser.parsed.get(r.id);
      if (d) out.set(d.id, { def: d, name: l.line });
    }
  }
  for (let again = true; again; ) {
    again = false;
    for (const { def, name } of [...out.values()]) {
      // What a spell sets off, and what its totem casts (Searing Totem's bolts).
      const next = [...(def.triggers ?? []), ...(def.judgementSpell ? [def.judgementSpell] : []), ...def.effects.flatMap((e) => (e.kind === 'summon' && e.totemSpell ? [e.totemSpell] : []))];
      // (A totem's passive sets off its pulse, one level deeper than the lines' expansion went: Magma's and Fire Nova's blows are read here, the world keeps them anyway.)
      const passive = def.effects.some((e) => e.kind === 'aura' && e.aura === 'periodicTrigger');
      for (const t of next) {
        const d = parser.parsed.get(t) ?? (passive && parser.has(t) ? parser.parse(t, { strict: false }) : undefined);
        if (d && !out.has(t)) {
          out.set(t, { def: d, name: `${name} > ${d.name}` });
          again = true;
        }
      }
    }
  }
  const all = [...out.values()];
  for (const { def, name } of [...all]) {
    for (const e of def.effects) if (e.kind === 'weaponEnchant' && e.reach) all.push({ def: { ...def, family: e.reach.fam, familyFlags: e.reach.mask }, name: `${name} > ${def.name} (enchant)` });
  }
  return all;
}

/** The chain's first rank of a spell (a rank with no row of its own reads its first rank's proc event). */
const firstRank = (parser: SpellParser, id: number): number => parser.chainOf(id)?.first ?? id;

/**
 * The classification gate over a spell's rank list, with what it reads of the dump (spell_affect, spell_proc_event, spell_pet_auras) and of the classes' lines
 * (the family masks of a modifier and of a proc meet them): shared by the talents (`classifyTalents`) and the racials (`classifyEffects`).
 */
function makeGate(parser: SpellParser, classes: Record<string, ClassSpells>, src: Pick<TalentSources, 'affect' | 'procEvent' | 'petAuras'>) {
  const defsOf = new Map<string, Array<{ def: SpellDef; name: string }>>();
  const defsFor = (cls: string) => {
    if (!defsOf.has(cls)) defsOf.set(cls, classDefs(parser, classes, cls));
    return defsOf.get(cls)!;
  };
  // The class mask of an effect (CMaNGOS `GetSpellAffectMask`): spell_affect wins, then the 1.12 EffectItemType. The core copies a
  // first rank's spell_affect row to the ranks of its chain that have none, so a later rank reads the first rank's.
  const affectRows = new Map<string, string>();
  for (const r of src.affect.rows) affectRows.set(`${src.affect.num(r, 'entry')}:${src.affect.num(r, 'effectId')}`, String(src.affect.get(r, 'SpellFamilyMask') ?? '0'));
  const affectMaskOf = (id: number, idx: number, raw: Raw, first: number): string => affectRows.get(`${id}:${idx}`) ?? affectRows.get(`${firstRank(parser, id)}:${idx}`) ?? affectRows.get(`${first}:${idx}`) ?? String(raw.item < 0 ? raw.item + 2 ** 32 : raw.item);
  const procEvents = new Map<number, Value[]>();
  for (const r of src.procEvent.rows) procEvents.set(src.procEvent.num(r, 'entry'), r);
  const peOf = (id: number, first: number) => {
    const row = procEvents.get(id) ?? procEvents.get(firstRank(parser, id)) ?? procEvents.get(first);
    if (!row) return undefined;
    const c = src.procEvent;
    const rowv = row;
    return {
      school: c.num(rowv, 'SchoolMask'),
      family: c.num(rowv, 'SpellFamilyName'),
      masks: [0, 1, 2].map((i) => String(c.get(rowv, `SpellFamilyMask${i}`) ?? '0')),
      flags: c.num(rowv, 'procFlags'),
      ex: c.num(rowv, 'procEx'),
      ppm: c.num(rowv, 'ppmRate'),
      chance: c.num(rowv, 'CustomChance'),
      cd: c.num(rowv, 'Cooldown'),
    };
  };
  const petAuraRows = new Map<number, number[]>();
  for (const r of src.petAuras.rows) {
    const spell = src.petAuras.num(r, 'spell');
    petAuraRows.set(spell, [...(petAuraRows.get(spell) ?? []), src.petAuras.num(r, 'aura')]);
  }
  /** The gate for one effect of a passive talent. */
  function gate(p: GateSubject, base: Raw & { idx: number }, cls: string): Outcome {
    const idx = base.idx;
    // Every rank: the same effect at this index, the same shape; only the values change.
    const per = p.ranks.map((rs) => rs.effects.find((e) => e.idx === idx));
    if (per.some((e) => !e)) return { tag: 'bad', why: `a rank has no effect ${idx}` };
    const effs = per as Array<Raw & { idx: number }>;
    const r1 = p.rank1;
    const shape = (e: Raw & { idx: number }, rs: RawSpell): string => `${e.effect}/${e.aura}/${rs.family}/${rs.equippedClass}/${rs.equippedSub}/${rs.stances}`;
    if (new Set(effs.map((e, i) => shape(e, p.ranks[i]))).size > 1) return { tag: 'bad', why: 'the ranks differ in effect, aura, family, equipment or form (only the values may change): hand-table it' };
    const what = `effect ${base.effect}${base.aura ? ` aura ${base.aura} ${auraName(base.aura)}` : ''}`;
    if (base.effect !== 6) return { tag: 'bad', why: `${what}, misc ${base.misc}, points ${base.min}${base.trigger ? `, trigger ${base.trigger}` : ''}: not an aura (hand table)` };
    const aura = base.aura;
    // Scope: the weapon kinds and the form the spell asks for.
    const scope: TalentFxScope = {};
    if (r1.equippedClass === 2 || r1.equippedClass === 4) {
      const kinds = equipKinds(r1.equippedClass, r1.equippedSub);
      if (!kinds) return { tag: 'bad', why: `${what}: equipment class ${r1.equippedClass} subclasses ${r1.equippedSub} name no weapon or shield kind` };
      scope.weapon = kinds;
    }
    // The forms as the spell's own `stances` bitmask, as SpellDef.stances holds them.
    if (r1.stances > 0) scope.forms = r1.stances;
    const values = (): number[] | string => {
      if (effs.some((e) => e.min !== e.max)) return `a die in the points (${effs.map((e) => `${e.min}..${e.max}`).join(', ')})`;
      return effs.map((e) => e.min);
    };
    // 4. what the game has no mechanic for.
    if (NONE_AURAS[aura]) return { tag: 'none', code: NONE_AURAS[aura], note: `${auraName(aura)} (${what})` };
    if (aura === 107 || aura === 108) {
      const opNo = base.misc;
      if (NONE_OPS[opNo]) return { tag: 'none', code: NONE_OPS[opNo], note: `${aura === 108 ? 'pct' : 'flat'} modifier, op ${opNo}` };
      const op = MOD_OPS[opNo];
      if (!op) return { tag: 'bad', why: `modifier (${auraName(aura)}) of op ${opNo}, which the game does not model: hand table` };
      const masks = effs.map((e, i) => affectMaskOf(p.ranks[i].id, idx, e, p.rank1.id));
      if (new Set(masks).size > 1) return { tag: 'bad', why: `the ranks' family masks differ (${masks.join(', ')})` };
      const mask = masks[0];
      if (BIG(mask) === 0n) {
        const why = `modifier of op ${opNo} with no family mask (spell_affect has no row or a row of 0, and EffectItemType is 0): it meets no spell`;
        return { tag: 'bad', why: `${why}: hand table it as none "noSpell"`, suggest: { none: 'noSpell', why } };
      }
      if (!r1.family) return { tag: 'bad', why: `modifier of op ${opNo} on a spell with no family: hand table` };
      // The engine takes threat and dot as percent only, critChance and hit as flat only.
      if ((op === 'threat' || op === 'dot') && aura !== 108) return { tag: 'bad', why: `a flat ${op} modifier, which the engine takes as a percent only: hand table` };
      if ((op === 'critChance' || op === 'hit') && aura !== 107) return { tag: 'bad', why: `a percent ${op} modifier, which the engine takes flat only: hand table` };
      const v = values();
      if (typeof v === 'string') return { tag: 'bad', why: v };
      // (A cast time modifier meets the spells that have a cast time: an instant has none to shorten, CMaNGOS's GetSpellCastTime reads the cast time before it applies the modifier. Improved Slam's mask also meets Concussion Blow, which shares a bit with Slam.)
      const hits = defsFor(cls).filter(({ def }) => def.family === r1.family && (BIG(def.familyFlags) & BIG(mask)) !== 0n && (op !== 'castTime' || def.castMs > 0));
      if (!hits.length) {
        const why = `the modifier of op ${opNo} (${op}) over family ${r1.family} mask ${mask} meets no spell line of ${cls}`;
        return { tag: 'bad', why: `${why}: hand table it as none "noSpell"`, suggest: { none: 'noSpell', why } };
      }
      let vals = v;
      // A flat cost on rage is written in tenths of rage in the dump; the world's rage costs are rage ÷ 10 (the spells' own `cost`).
      if (op === 'cost' && aura === 107) {
        const powers = new Set(hits.map((h) => h.def.power));
        if (powers.size > 1) return { tag: 'bad', why: `a flat cost over spells of several powers (${[...powers].join(', ')}): hand table` };
        if (powers.has('rage')) vals = v.map((x) => x / 10);
      }
      // Likewise a flat bonus to every effect of spells whose effects are rage gains (Improved Charge: +3 / +6 rage).
      if (op === 'allEffects' && aura === 107 && hits.every((h) => h.def.effects.some((e) => e.kind === 'energize' && e.power === 'rage'))) vals = v.map((x) => x / 10);
      const lineNames = [...new Set(hits.map((h) => h.name.split(' > ')[0]))];
      return {
        tag: 'mod',
        fx: [{ k: 'mod', op, ...(aura === 108 ? { pct: true as const } : {}), fam: r1.family, mask, v: vals, ...scope }],
        note: `${op} ${aura === 108 ? '%' : 'flat'} family ${r1.family} mask ${mask}: ${vals.join('/')} on ${lineNames.join(', ')}`,
      };
    }
    if (aura === 42 || aura === 109) return procGate(p, effs, scope, cls, what);
    const rule = AURA_MAP[aura];
    if (rule && rule.kind !== 'skip' && rule.kind !== 'shapeshift') {
      const kind = refineKind(aura, base.misc, rule.kind);
      if (STAT_KINDS.has(kind)) {
        const misc = effs.map((e) => e.misc);
        if (new Set(misc).size > 1) return { tag: 'bad', why: `${what}: the ranks' miscvalue differs (${misc.join(', ')})` };
        const v = values();
        if (typeof v === 'string') return { tag: 'bad', why: v };
        const pet = petAuraRows.get(r1.id);
        if (pet) return { tag: 'bad', why: `${what}: the talent also gives the pet auras ${pet.join(', ')} (spell_pet_auras): hand table` };
        return { tag: 'stat', fx: [{ k: 'stat', aura: kind, ...(base.misc ? { misc: base.misc } : {}), v, ...scope }], note: `${kind}${base.misc ? ` misc ${base.misc}` : ''}: ${v.join('/')}${scope.weapon ? ` with ${scope.weapon.join('/')}` : ''}${scope.forms ? ` in form ${scope.forms}` : ''}` };
      }
    }
    const pet = petAuraRows.get(r1.id);
    return { tag: 'bad', why: `${what}, misc ${base.misc}, points ${base.min}${base.trigger ? `, trigger ${base.trigger}` : ''}${pet ? `, pet auras ${pet.join(', ')}` : ''}: hand table` };
  }

  /** The proc gate: aura 42 PROC_TRIGGER_SPELL and 109 ADD_TARGET_TRIGGER. */
  function procGate(p: GateSubject, effs: Array<Raw & { idx: number }>, scope: TalentFxScope, cls: string, what: string): Outcome {
    const idx = effs[0].idx;
    const base = effs[0];
    const aura = base.aura;
    if (effs.some((e) => !e.trigger)) return { tag: 'bad', why: `${what}: a rank triggers no spell` };
    const pes = p.ranks.map((rs) => peOf(rs.id, p.rank1.id));
    const pe = pes[0];
    // The proc event is the first rank's, as the core reads it for every rank; the ppm may differ by rank.
    if (pes.some((x) => x && pe && (x.flags !== pe.flags || x.ex !== pe.ex || x.school !== pe.school || x.cd !== pe.cd))) return { tag: 'bad', why: `${what}: the ranks' proc events differ in flags, extra flags, school or cooldown` };
    if (pe && pe.school && pe.school !== 126 && pe.school !== 127) return { tag: 'bad', why: `${what}: the proc is restricted to schools ${pe.school}, which the proc model cannot say (hand table)` };
    // Which spells set it off: the proc event's family and mask, else the effect's class mask.
    const classMask = effs.map((e, i) => affectMaskOf(p.ranks[i].id, idx, e, p.rank1.id));
    const peMask = pe?.masks[idx] ?? '0';
    const mask = BIG(peMask) ? peMask : classMask[0];
    if (new Set(BIG(peMask) ? [peMask] : classMask).size > 1) return { tag: 'bad', why: `${what}: the ranks' class masks differ` };
    const fam = pe?.family ? pe.family : p.rank1.family;
    const kinds = new Set<'heal' | 'melee' | 'ranged' | 'spell'>();
    const hits = BIG(mask) ? defsFor(cls).filter(({ def }) => def.family === fam && (BIG(def.familyFlags) & BIG(mask)) !== 0n) : [];
    if (BIG(mask) && !hits.length) {
      const why = `the proc's family ${fam} mask ${mask} meets no spell line of ${cls}`;
      return { tag: 'bad', why: `${what}: ${why}: hand table it as none "noSpell"`, suggest: { none: 'noSpell', why } };
    }
    for (const h of hits) {
      const heals = h.def.effects.some((e) => e.kind === 'heal') && !h.def.effects.some((e) => e.kind === 'damage' || e.kind === 'weapon');
      kinds.add(heals ? 'heal' : h.def.dmgClass === 'melee' ? 'melee' : h.def.dmgClass === 'ranged' ? 'ranged' : 'spell');
    }
    let on: ProcEvent;
    if (aura === 109) on = 'cast';
    else {
      const flags = pe?.flags || p.rank1.procFlags;
      const got = procEvent(flags, pe?.ex ?? 0, kinds);
      if (!(PROC_EVENTS as readonly string[]).includes(got)) return { tag: 'bad', why: `${what}: ${got} (hand table)` };
      on = got as ProcEvent;
    }
    // Chance per rank: the target trigger's own value, a weapon-speed rate (ppm), or the spell's proc chance.
    const ppms = pes.map((x) => x?.ppm ?? 0);
    const useP = ppms.some((x) => x > 0);
    let chance: number[] | undefined;
    if (!useP) {
      if (aura === 109) {
        if (effs.some((e) => e.ppc || e.min <= 0 || e.min > 100)) return { tag: 'bad', why: `${what}: an add-target-trigger whose chance (${effs.map((e) => e.min).join(', ')}${effs.some((e) => e.ppc) ? ', per combo point' : ''}) is not a flat percent: hand table` };
        chance = effs.map((e) => e.min);
      } else chance = p.ranks.map((rs, i) => Math.min(100, pes[i]?.chance || rs.procChance));
    }
    const spell = effs.map((e) => e.trigger);
    const failed: string[] = [];
    for (const s of new Set(spell)) {
      try {
        if (!parser.has(s)) throw new Error('not in spell_template');
        parser.parse(s, { strict: true });
      } catch (e) {
        failed.push(`${s}: ${(e as Error).message.replace(/^spell \d+ /, '')}`);
      }
    }
    if (failed.length) return { tag: 'bad', why: `${what}: the triggered spell does not parse strict (${failed.join('; ')}): hand table` };
    const cdMs = (pe?.cd ?? 0) * 1000;
    const f: TalentFx = {
      k: 'proc', on, ...(chance ? { chance } : { ppm: ppms }), spell,
      ...(BIG(mask) ? { fam, mask } : {}), ...(cdMs ? { cdMs } : {}), ...scope,
    };
    return { tag: 'proc', fx: [f], note: `${on}${chance ? ` ${chance.join('/')} %` : ` ${ppms.join('/')} ppm`}${BIG(mask) ? ` on family ${fam} mask ${mask} (${[...new Set(hits.map((h) => h.name.split(' > ')[0]))].join(', ')})` : ''} -> ${[...new Set(spell)].map((s) => `${s} ${parser.name(s)}`).join(', ')}${cdMs ? `, cd ${cdMs} ms` : ''}` };
  }

  return { gate, petAuraRows };
}

/** What the gate reads of a spell: its first rank and every rank (a racial has one). */
type GateSubject = Pick<Planned, 'rank1' | 'ranks'>;

/** The sources the shared gate reads besides the spells: the dump's rows and the classes' lines. */
export type GateSources = Pick<TalentSources, 'affect' | 'procEvent' | 'petAuras'>;

/**
 * The classification gate on its own: the outcome of each effect of a spell whose ranks are `ranks` (the first is the one the scope is read from), as
 * `classifyTalents` reads a passive talent's. A racial passes its one spell as the one rank. `cls` is the class a modifier's family mask must meet ('' for none).
 */
export function classifyEffects(parser: SpellParser, ranks: RawSpell[], ctx: { src: GateSources; classes: Record<string, ClassSpells>; cls: string }): Array<{ idx: number; outcome: Outcome }> {
  const { gate } = makeGate(parser, ctx.classes, ctx.src);
  const subject: GateSubject = { rank1: ranks[0], ranks };
  return ranks[0].effects.map((e) => ({ idx: e.idx, outcome: gate(subject, e, ctx.cls) }));
}

export interface HandUse {
  /** Hand entries by key that the gate consumed. */
  used: Set<string>;
}

export function classifyTalents(parser: SpellParser, plan: TalentPlan, classes: Record<string, ClassSpells>, src: TalentSources): { talents: Record<number, TalentDef>; report: TalentReport; errors: string[]; suggest: Record<string, HandTable> } {
  const suggest: Record<string, HandTable> = {};
  const suggestFor = (cls: string, key: string, name: string, entry: Omit<HandEntry, 'name'>): void => {
    (suggest[cls] ??= {})[key] = { name, ...entry };
  };
  const errors: string[] = [...plan.errors];
  const report: TalentReport = { lines: [], effects: {}, talents: {}, pending: {}, active: [], procSpells: [] };
  const bump = (m: Record<string, number>, k: string, n = 1): void => {
    m[k] = (m[k] ?? 0) + n;
  };
  const tabName = new Map(plan.tabs.map((t) => [t.id, t.name]));
  const { gate } = makeGate(parser, classes, src);
  // The hand tables: every key must be consumed by a talent of the class, its name checked against the dump.
  const handUsed = new Set<string>();
  const handOf = (cls: string, key: string): HandEntry | undefined => {
    const e = src.hand[cls]?.[key];
    if (e === undefined || typeof e === 'string') return undefined;
    return e;
  };
  const talents: Record<number, TalentDef> = {};

  for (const p of [...plan.planned].sort((a, b) => a.def.id - b.def.id)) {
    const { def, cls } = p;
    const where = `${cls} / ${tabName.get(def.tab) ?? def.tab} / ${def.name} [${def.id}, spell ${p.rank1.id}]`;
    const tl: TalentLine = { cls, tab: tabName.get(def.tab) ?? String(def.tab), id: def.id, name: def.name, tier: def.tier, col: def.col, ranks: def.ranks.length, rows: [] };
    report.lines.push(tl);
    const none: NoMechanic[] = [];
    const fx: TalentFx[] = [];
    const addNone = (c: NoMechanic): void => {
      if (!none.includes(c)) none.push(c);
    };
    let worst: 'auto' | 'none' | 'hand' | 'pending' = 'auto';
    const rankWorse = (w: typeof worst): void => {
      const order = ['auto', 'none', 'hand', 'pending'] as const;
      if (order.indexOf(w) > order.indexOf(worst)) worst = w;
    };
    const wholeKey = String(p.rank1.id);
    const whole = handOf(cls, wholeKey);
    const resolveFx = (entry: HandEntry, at: string): TalentFx[] => {
      const out: TalentFx[] = [];
      for (const raw of entry.fx ?? []) {
        const o: Record<string, unknown> = { ...raw };
        for (const k of ['v', 'v2', 'chance', 'ppm', 'spell']) {
          const ref = o[k];
          if (typeof ref !== 'string') continue;
          const m = /^e(\d)(?:\.(misc|trigger))?$/.exec(ref);
          if (!m) {
            errors.push(`${at}: "${k}": "${ref}" is not a list or a reference like "e1", "e1.misc", "e1.trigger"`);
            continue;
          }
          const vals = p.ranks.map((rs) => {
            const e = rs.effects.find((x) => x.idx === Number(m[1]));
            return e ? (m[2] === 'misc' ? e.misc : m[2] === 'trigger' ? e.trigger : e.min) : undefined;
          });
          if (vals.some((v) => v === undefined)) errors.push(`${at}: "${ref}": a rank has no effect ${m[1]}`);
          else o[k] = vals;
        }
        // The spells the effect plays, strict, so they join the world's spells: a proc's spells and the ones a script lists in `parse` (the key is not kept).
        // (`parse` and `spells` are two lanes' names for the same list; neither is a field of the effect.)
        const wanted = [...(Array.isArray(o.spell) ? (o.spell as number[]) : []), ...(Array.isArray(o.parse) ? (o.parse as number[]) : []), ...(Array.isArray(o.spells) ? (o.spells as number[]) : [])];
        delete o.parse;
        delete o.spells;
        for (const sid of new Set(wanted)) {
          try {
            if (!parser.has(sid)) throw new Error('not in spell_template');
            parser.parse(sid, { strict: true });
            if (!report.procSpells.includes(sid)) report.procSpells.push(sid);
          } catch (e) {
            errors.push(`${at}: the spell ${sid} the effect plays does not parse strict: ${(e as Error).message.replace(/^spell \d+ /, '')}`);
          }
        }
        out.push(o as unknown as TalentFx);
        // A proc the hand table writes casts spells the world must hold: each parses strict, as a gate-read proc's does.
        if (o.k === 'proc' && Array.isArray(o.spell)) {
          for (const sid of o.spell as number[]) {
            try {
              if (!parser.has(sid)) throw new Error('not in spell_template');
              parser.parse(sid, { strict: true });
            } catch (e) {
              errors.push(`${at}: the proc spell ${sid} does not parse strict: ${(e as Error).message}`);
            }
          }
        }
      }
      return out;
    };
    const handOutcome = (e: HandEntry, key: string): Outcome => {
      handUsed.add(key);
      if (e.name !== p.rank1.name) return { tag: 'bad', why: `the hand entry ${key} says "${e.name}" but the dump's spell ${p.rank1.id} is "${p.rank1.name}"` };
      const kinds = [e.fx?.length ? 1 : 0, e.none ? 1 : 0, e.pending ? 1 : 0].reduce((a, b) => a + b, 0);
      if (kinds !== 1) return { tag: 'bad', why: `the hand entry ${key} must hold exactly one of fx, none (with why), pending` };
      if (e.pending !== undefined) return e.pending.trim() ? { tag: 'pending', text: e.pending } : { tag: 'bad', why: `the hand entry ${key} has an empty pending text` };
      if (e.none !== undefined) {
        if (!(NO_MECHANICS as readonly string[]).includes(e.none)) return { tag: 'bad', why: `the hand entry ${key}: unknown none code "${e.none}"` };
        if (!e.why?.trim()) return { tag: 'bad', why: `the hand entry ${key}: a none needs its why` };
        if (e.none === 'noSpell' && key.includes(':')) {
          // A noSpell stands while no line meets the modifier: once the class has the spell, the effect is a `mod` (or a script) and the entry goes.
          const g = gate(p, p.rank1.effects.find((x) => x.idx === Number(key.split(':')[1]))!, cls);
          if (g.tag !== 'bad') return { tag: 'bad', why: `the hand entry ${key} says noSpell, but the gate now reads this effect (${g.tag}): delete the entry` };
        }
        return { tag: 'handNone', code: e.none, note: e.why };
      }
      return { tag: 'hand', fx: resolveFx(e, `${where}: ${key}`), note: `hand: ${(e.fx ?? []).map((f) => String(f.k) + (f.id ? ` ${String(f.id)}` : '')).join(', ')}` };
    };
    const apply = (o: Outcome, label: string): void => {
      switch (o.tag) {
        case 'stat':
        case 'mod':
        case 'proc':
        case 'hand':
          fx.push(...o.fx);
          // (A script may name the spells it casts, `spell`: they come into the world as a proc's do.)
          for (const f of o.fx) {
            if (f.k === 'script' && f.spell) {
              for (const s of f.spell) {
                if (!parser.has(s)) errors.push(`${where}: the script's spell ${s} is not in spell_template`);
                else parser.parse(s, { strict: true });
              }
            }
            if (f.k === 'proc' || (f.k === 'script' && f.spell)) for (const s of f.spell ?? []) if (!report.procSpells.includes(s)) report.procSpells.push(s);
          }
          tl.rows.push(`${label} ${o.tag}: ${o.note}`);
          bump(report.effects, o.tag);
          if (o.tag === 'hand') rankWorse('hand');
          break;
        case 'none':
        case 'handNone':
          addNone(o.code);
          tl.rows.push(`${label} none ${o.code}: ${o.note}`);
          bump(report.effects, `${o.tag}:${o.code}`);
          rankWorse(o.tag === 'none' ? 'none' : 'hand');
          break;
        case 'pending':
          addNone('other');
          tl.rows.push(`${label} PENDING: ${o.text}`);
          bump(report.effects, 'pending');
          bump(report.pending, cls);
          rankWorse('pending');
          break;
        case 'bad':
          errors.push(`${where}: ${label} ${o.why}`);
          if (!o.why.startsWith('the hand entry')) {
            const key = label === 'hand' ? wholeKey : `${wholeKey}:${label.slice(1)}`;
            suggestFor(cls, key, p.rank1.name, o.suggest ?? { pending: `${describeEffects(p.rank1)}${p.rank1.procFlags ? `; procFlags ${p.rank1.procFlags}` : ''}: ${o.why}` });
          }
          tl.rows.push(`${label} UNCLASSIFIED: ${o.why}`);
          bump(report.effects, 'unclassified');
          break;
      }
    };
    const describeEffects = (rs: RawSpell): string =>
      rs.effects.map((e) => `e${e.idx}: effect ${e.effect}${e.aura ? ` aura ${e.aura} ${auraName(e.aura)}` : ''} misc ${e.misc} points ${e.min}${e.max !== e.min ? `..${e.max}` : ''}${e.trigger ? ` trigger ${e.trigger}` : ''}`).join('; ');

    // An active talent is a class spell line; its spell is its effect.
    if (p.active) {
      const line = (classes[cls]?.lines ?? []).find((l) => l.talent === def.id);
      if (line) {
        if (line.ranks[0]?.id !== p.rank1.id) errors.push(`${where}: its line "${line.line}" starts at spell ${line.ranks[0]?.id}, not at the talent's first rank`);
        def.line = line.line;
        // The dump's BaseLevel of a talent spell is 0 for some (Bloodthirst): the first rank is then known from the level its tier opens (the 5 t + 1 th point comes at level 10 + 5 t).
        if (line.ranks[0].level < 1) line.ranks[0].level = 10 + 5 * def.tier;
        // What of the rank-1 spell the fight does not play: the slots the parser lists as skips (a dummy aura, a dispel, an item effect).
        const unplayed = p.rank1.effects
          .filter((e) => {
            const rule = EFFECT_MAP[e.effect];
            if (rule === 'skip' || rule === 'dispel' || rule === 'dispelMech' || rule === 'enchantHeld') return true;
            // (A class spell's modifier aura 107 / 108 is the charged `spellMod`, and Vampiric Embrace's dummy aura its own `vampiric`: spells.ts.)
            if (e.aura === 107 || e.aura === 108 || (e.aura === 4 && p.rank1.name === 'Vampiric Embrace')) return false;
            return (rule === 'aura' || rule === 'areaParty' || rule === 'persistent' || rule === 'areaPet') && AURA_MAP[e.aura]?.kind === 'skip';
          })
          .map((e) => `e${e.idx} effect ${e.effect}${e.aura ? ` aura ${e.aura} ${auraName(e.aura)}` : ''}`);
        tl.rows.push(`active: the line "${line.line}" (${line.ranks.length} ranks, rank 1 free)${unplayed.length ? `; the fight does not play ${unplayed.join(', ')}` : ''}`);
        report.active.push({ cls, id: def.id, name: def.name, line: line.line, ...(unplayed.length ? { unplayed } : {}) });
      } else if (!whole) {
        let why: string;
        try {
          parser.parse(p.rank1.id, { strict: true, icon: true });
          why = `its spell parses strict: add a line to config.json classSpells (["${p.rank1.name}", "<French name>", { "pin": [${p.rank1.id}] }])`;
        } catch (e) {
          why = `the strict parse says: ${(e as Error).message}; hand-table it as pending (${wholeKey}) with that text`;
        }
        errors.push(`${where}: an active talent with no line and no hand entry: ${why}`);
        if (why.startsWith('the strict parse says')) suggestFor(cls, wholeKey, p.rank1.name, { pending: why.replace(/^the strict parse says: /, '').replace(/; hand-table it as pending.*$/, '') });
        report.active.push({ cls, id: def.id, name: def.name, why });
      }
    }

    if (whole) {
      // A whole-talent hand entry replaces the gate.
      const o = handOutcome(whole, wholeKey);
      apply(o, 'hand');
      if (p.active && !def.line) report.active.push({ cls, id: def.id, name: def.name, why: o.tag === 'pending' ? `pending: ${o.text}` : 'hand table' });
    } else if (!p.active) {
      for (const base of p.rank1.effects) {
        const key = `${wholeKey}:${base.idx}`;
        const label = `e${base.idx}`;
        const hand = handOf(cls, key);
        if (hand) {
          apply(handOutcome(hand, key), label);
          continue;
        }
        apply(gate(p, base, cls), label);
      }
    }
    // Hand entries for effects the talent has not.
    for (const k of Object.keys(src.hand[cls] ?? {})) {
      const m = /^(\d+):(\d)$/.exec(k);
      if (m && Number(m[1]) === p.rank1.id && !p.rank1.effects.some((e) => e.idx === Number(m[2]))) errors.push(`${where}: the hand entry ${k} names an effect the spell lacks`);
    }

    def.fx = fx;
    if (none.length) def.none = none;
    if (!fx.length && !none.length && !def.line) {
      errors.push(`${where}: no effect, no no-mechanic reason and no line`);
    }
    bump(report.talents, p.active ? (def.line ? 'active with a line' : 'active without a line') : worst);
    tl.rows.unshift(`${p.passive ? 'passive' : 'castable'}${def.req ? `, needs ${def.req.talent} at rank ${def.req.rank}` : ''}`);
    talents[def.id] = def;
  }

  // Hand entries no talent consumed (a typo, a stale id).
  for (const [cls, table] of Object.entries(src.hand)) {
    for (const k of Object.keys(table)) {
      if (k.startsWith('//')) continue;
      if (!/^\d+(:\d)?$/.test(k)) {
        errors.push(`hand table ${cls}: the key "${k}" is not a spell id or "<id>:<effect index>"`);
        continue;
      }
      if (!handUsed.has(k)) errors.push(`hand table ${cls}: the entry ${k} (${typeof table[k] === 'string' ? table[k] : (table[k] as HandEntry).name}) matches no talent effect of the class`);
    }
  }

  return { talents, report, errors, suggest };
}

/** The totals of a talents report, as lines: effects by outcome, talents by their worst effect, pending by class, the active talents. */
export function talentTotals(r: TalentReport): string[] {
  const lines = (Object.entries(r.pending) as Array<[string, number]>).sort();
  const lineless = r.active.filter((a) => !a.line).length;
  return [
    `${r.lines.length} talents in ${new Set(r.lines.map((l) => `${l.cls}/${l.tab}`)).size} trees.`,
    `Effects by outcome: ${Object.entries(r.effects).sort().map(([k, n]) => `${k} ${n}`).join(', ')}.`,
    `Talents by their worst effect: ${Object.entries(r.talents).sort().map(([k, n]) => `${k} ${n}`).join(', ')}.`,
    `Pending effects (the hand tables' \`pending\`, each lands as none "other"): ${lines.reduce((n, [, c]) => n + c, 0)}${lines.length ? ` (${lines.map(([k, n]) => `${k} ${n}`).join(', ')})` : ''}.`,
    `Active talents: ${r.active.length}, ${r.active.length - lineless} with a class spell line, ${lineless} pending in a hand table.`,
    `${r.procSpells.length} proc spells brought into the world's spells.`,
  ];
}

/** The talents' report, one block per class and tree, ending with the totals. */
export function formatTalentReport(r: TalentReport, tabs: readonly TalentTab[]): string {
  const L: string[] = ['== Talents (local/import/talents-report.txt) ==', ''];
  const order = tabs.map((t) => `${t.cls}/${t.name}`);
  const lines = [...r.lines].sort((a, b) => order.indexOf(`${a.cls}/${a.tab}`) - order.indexOf(`${b.cls}/${b.tab}`) || a.tier - b.tier || a.col - b.col);
  let cur = '';
  for (const t of lines) {
    const head = `${t.cls} / ${t.tab}`;
    if (head !== cur) {
      L.push('', `-- ${head} --`);
      cur = head;
    }
    L.push(`  t${t.tier}c${t.col} [${t.id}] ${t.name} (${t.ranks} rank${t.ranks > 1 ? 's' : ''}) ${t.rows[0]}`);
    for (const row of t.rows.slice(1)) L.push(`      ${row}`);
  }
  L.push('', '-- Totals --', ...talentTotals(r));
  L.push('', `Active talents (${r.active.length}):`, ...r.active.map((a) => `  ${a.cls} ${a.name} [${a.id}]: ${a.line ? `line "${a.line}"${a.unplayed ? ` (unplayed: ${a.unplayed.join(', ')})` : ''}` : `NO LINE: ${a.why}`}`));
  return L.join('\n');
}


/** The hand tables from their files (one per game class: `<class>.json`): an unknown class or a malformed table is an error. */
export function readHandTables(files: ReadonlyArray<{ file: string; data: unknown }>, classes: readonly string[]): Record<string, HandTable> {
  const out: Record<string, HandTable> = {};
  for (const { file, data } of files) {
    const cls = file.replace(/\.json$/, '');
    if (!classes.includes(cls)) throw new Error(`talents/${file}: "${cls}" is not a class of the config (${classes.join(', ')})`);
    if (typeof data !== 'object' || data === null || Array.isArray(data)) throw new Error(`talents/${file}: expected an object keyed by spell id`);
    out[cls] = data as HandTable;
  }
  return out;
}
