import type { AuraKind, Content, School, SpellDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import { FORM_BITS } from './spells.ts';
import { copyStats, critRatio } from './stats.ts';
import type { Aura, Unit, UnitStats } from './types.ts';

/* Auras on a unit: stacking rules, and the stats a unit has with them (recomputed when the set changes). */

const SCHOOLS: readonly School[] = ['physical', 'holy', 'fire', 'nature', 'frost', 'shadow', 'arcane'];

/**
 * An aura's stacking key: the spell's line (its id for a creature's spell), the effect, and the caster for a dot or a hot (each
 * caster keeps their own: CMaNGOS lets two warlocks' Corruption tick side by side) and for a `perCaster` spell (Curse of Agony: a
 * stack per caster); a `unique` spell (one copy per target, whoever casts it) drops the caster again. Any other aura has one key
 * on the target: another rank of the line, another caster's copy, is the same aura (applyAura says which one stays).
 */
export const auraKey = (spell: SpellDef, effect: number, kind: Aura['kind'], by: string): string =>
  `${spell.line || spell.id}|${effect}|${kind}${ownCopy(spell, kind) ? `|${by}` : ''}`;

/** Whether each caster keeps their own copy of this spell's aura (a dot, a hot, a per-caster stack), unless the spell is unique. */
export const ownCopy = (spell: SpellDef, kind: Aura['kind']): boolean => (kind === 'dot' || kind === 'hot' || !!spell.perCaster) && !spell.unique;

/** How many stacks an aura of this effect can reach (1: it only refreshes). */
export const stackCap = (spell: SpellDef, effect: number): number => {
  const e = spell.effects[effect];
  return (e?.kind === 'aura' ? e.stacks : undefined) ?? 1;
};
/** The aura of that key on a unit, if any. */
export const findByKey = (u: Unit, key: string): Aura | undefined => u.auras.find((a) => a.key === key);

/** The first aura of a spell (by line or id) on a unit, from that caster when given. */
export function findAura(u: Unit, spell: SpellDef, by?: string): Aura | undefined {
  const line = spell.line || String(spell.id);
  return u.auras.find((a) => (a.spell.line || String(a.spell.id)) === line && (by === undefined || a.by === by));
}

/**
 * The spell that has turned a unit into something else (a Polymorph, a Hex: a stun that carries a `morph`), or null. The renderer
 * draws what the spell's `morph` names, the rotation leaves the unit alone (it is not whom the party fights).
 */
export const morphOf = (u: Unit): SpellDef | null => u.auras.find((a) => a.kind === 'stun' && a.spell.morph)?.spell ?? null;

/**
 * Whether a spell is a class's crowd control by creature type: a Polymorph (its `morph`), or a stun with no blow of its own that only
 * some creature types take and that ends with the first blow (Hibernate, Shackle Undead: `breaksOnDamage`) or shields its victim from every
 * school (Banish: an all-schools immunity laid beside the stun).
 */
export const crowdSpell = (s: SpellDef): boolean =>
  !!s.morph
  || (!!s.creatureTypes
    && s.effects.some((e) => e.kind === 'aura' && e.aura === 'stun' && e.target === 'enemy')
    && !s.effects.some((e) => e.kind === 'damage' || e.kind === 'weapon')
    && (!!s.breaksOnDamage || s.effects.some((e) => e.kind === 'aura' && e.aura === 'immuneSchool' && e.target === 'enemy')));

/**
 * The crowd control a unit is held by (a sheep, a hibernated beast, a shackled undead, a banished demon), or null: the party leaves it
 * alone while another foe lives, as it would only break the spell (or, banished, strike a wall).
 */
export const crowdOf = (u: Unit): SpellDef | null => u.auras.find((a) => a.kind === 'stun' && crowdSpell(a.spell))?.spell ?? null;

/** Whether a unit carries an aura of that kind. */
export const hasKind = (u: Unit, kind: Aura['kind']): boolean => u.auras.some((a) => a.kind === kind);

/** The aura kinds whose number is a plain strength the target feels (recompute reads them): the ones a stronger copy blocks a weaker one of, and that similar spells exclude one another on. */
const STRENGTH_KINDS: ReadonlySet<Aura['kind']> = new Set<Aura['kind']>([
  'stat', 'statPct', 'resist', 'armor', 'armorPct', 'armorBasePct', 'hp', 'hpPct', 'powMax', 'spellPower', 'meleePower', 'healing', 'ap', 'rap', 'rapTaken',
  'damageDonePct', 'damageTakenPct', 'damageTakenFlat', 'healingTakenPct', 'healDonePct', 'threatPct', 'haste', 'rangedHaste', 'castSpeed', 'pushbackResist',
  'crit', 'spellCrit', 'hit', 'spellHit', 'dodge', 'parry', 'block', 'blockValue', 'skill',
]);

/** The potion family (an elixir, a flask, a potion) stacks with any other spell (config.ts buffs.family). */
const POTION_FAMILY = CONFIG.buffs.family;

const strength = (a: Aura): number => Math.abs(a.amount * a.stacks);

/** Whether the spell's effect lands on the caster's enemies (a debuff, whoever casts it). */
const hostile = (spell: SpellDef, effect: number): boolean => {
  const e = spell.effects[effect];
  return e?.kind === 'aura' && (e.target === 'enemy' || e.target === 'enemies');
};

/**
 * CMaNGOS's « similar spells » (SpellStacker::IsStackableAuraEffect, SpellStacking.cpp) as far as our data goes: whether a hostile aura
 * of `spell` and one already on the unit exclude each other, aura type by aura type (the first effect of each decides):
 * - `armor`, `resist` (MOD_RESISTANCE): the same misc value, the same Dispel and the same non-zero PreventionType (Sunder Armor and Expose Armor,
 *   2 and none; the two Faerie Fires, 1 and magic);
 * - `stat` (a debuff): the same misc value and the same non-zero Dispel (Curse of Recklessness's and Shrink effects);
 * - `healingTakenPct`, `healing`: the same misc value (Mortal Strike, Mortal Wound, Aimed Shot);
 * - `meleePower`, `ap` that lower the power: when either spell has a family (Curse of Weakness, Demoralizing Shout and Roar exclude each other).
 * Any other kind stacks with another spell: CMaNGOS only forbids the same spell and its ranks there (the key does that). The potion
 * family stacks with everything. Left out: the buffs (a class's by their groups below, the elixirs by buffs.ts), and the raid debuffs'
 * family-flag test (Hunter's Mark against itself is the same line).
 */
function excludes(spell: SpellDef, neg: boolean, kind: Aura['kind'], misc: number | undefined, x: Aura): boolean {
  if (x.kind !== kind || x.misc !== misc || spell.family === POTION_FAMILY || x.spell.family === POTION_FAMILY || !hostile(x.spell, x.effect)) return false;
  switch (kind) {
    case 'armor': case 'resist': return !!spell.prevention && spell.prevention === x.spell.prevention && spell.dispel === x.spell.dispel;
    case 'stat': return !!spell.dispel && spell.dispel === x.spell.dispel;
    case 'healingTakenPct': case 'healing': return true;
    case 'meleePower': case 'ap': return neg && x.amount < 0 && (spell.family !== 0 || x.spell.family !== 0);
    default: return false;
  }
}

function similarTo(u: Unit, spell: SpellDef, effect: number, kind: Aura['kind'], misc: number | undefined, key: string, neg: boolean): Aura[] {
  if (!STRENGTH_KINDS.has(kind) || !hostile(spell, effect)) return [];
  return u.auras.filter((x) => x.key !== key && excludes(spell, neg, kind, misc, x));
}

/** The first aura on the unit that excludes this spell's effect (the same debuff by another spell), if any: what a rotation checks before it casts. */
export function findSimilar(u: Unit, spell: SpellDef, effect: number): Aura | undefined {
  const e = spell.effects[effect];
  if (e?.kind !== 'aura') return undefined;
  return similarTo(u, spell, effect, e.aura, e.misc, auraKey(spell, effect, e.aura, ''), e.min < 0)[0];
}

/** The spell groups (CMaNGOS spell_group): an id → its rule, 'unique' (one per target) or 'perCaster' (one per caster). */
export type GroupRules = ReadonlyMap<number, 'unique' | 'perCaster'>;

const RULES = new WeakMap<Content, GroupRules>();

/** The content's spell groups by id (built once a content). */
export const groupRulesOf = (content: Content): GroupRules => {
  let r = RULES.get(content);
  if (!r) RULES.set(content, (r = new Map(content.spellGroups.map((g) => [g.id, g.rule] as const))));
  return r;
};

/**
 * The aura on a unit that would keep this spell's aura from standing beside it, if any, for a rotation to leave the spell alone (else
 * the two would replace each other at every cast): a similar debuff (`findSimilar`), or an aura of another spell of one of its groups
 * (any caster's in a rule 1 group, `by`'s own in a rule 2 group).
 */
export function findRival(u: Unit, spell: SpellDef, effect: number, by: string, groups: GroupRules): Aura | undefined {
  const like = findSimilar(u, spell, effect);
  if (like) return like;
  if (!spell.groups) return undefined;
  return u.auras.find((x) => x.spell !== spell && !(x.spell.line && x.spell.line === spell.line)
    && spell.groups!.some((g) => x.spell.groups?.includes(g) && (groups.get(g) === 'unique' || (groups.get(g) === 'perCaster' && x.by === by))));
}

/** What putting an aura on a unit did. `removed` are the auras it took off (another spell of its group, a similar debuff); `blocked`: a stronger copy is already there and nothing was added. */
export interface Applied { aura: Aura; created: boolean; blocked?: boolean; removed: Aura[] }

/**
 * Puts an aura on a unit, by CMaNGOS's AddSpellAuraHolder:
 * - the same key (the same line and effect; the caster too for a dot, a hot and a per-caster spell): a stacking aura gains a stack up to
 *   `maxStacks` and takes the new caster (two warriors build one Sunder Armor), any other refreshes (the new numbers, the new end);
 *   it keeps its tick phase. When another caster's copy of a plain aura is already there and stronger, it stays and the new one is
 *   `blocked`;
 * - otherwise the aura is new, and takes off what it excludes: the auras of its spell groups (`groups`: a rule 1 group holds one aura
 *   a target, a rule 2 group one per caster), and a similar debuff of another spell if that one is not stronger (else it is `blocked`).
 */
export function applyAura(target: Unit, a: Aura, maxStacks = 1, groups?: GroupRules): Applied {
  const old = target.auras.find((x) => x.key === a.key);
  const removed: Aura[] = [];
  if (old) {
    const stacking = maxStacks > 1;
    if (!stacking && old.by !== a.by && STRENGTH_KINDS.has(a.kind) && strength(old) > strength(a)) return { aura: old, created: false, blocked: true, removed };
    target.dirty = true;
    old.until = a.until;
    old.amount = a.amount;
    old.spell = a.spell;
    old.id = a.id;
    old.by = a.by;
    old.charges = a.charges;
    old.fired = a.fired;
    old.stacks = stacking ? Math.min(maxStacks, old.stacks + 1) : 1;
    return { aura: old, created: false, removed };
  }
  const drop: Aura[] = [];
  for (const x of similarTo(target, a.spell, a.effect, a.kind, a.misc, a.key, a.amount < 0)) {
    if (strength(x) > strength(a)) return { aura: x, created: false, blocked: true, removed };
    drop.push(x);
  }
  if (groups && a.spell.groups) {
    for (const g of a.spell.groups) {
      const rule = groups.get(g);
      if (!rule) continue;
      for (const x of target.auras) {
        if (x.spell === a.spell || !x.spell.groups?.includes(g) || (x.spell.line && x.spell.line === a.spell.line)) continue;
        if (rule === 'perCaster' && x.by !== a.by) continue;
        drop.push(x);
      }
    }
  }
  // The whole holder goes: every effect of that spell from that caster.
  for (const x of drop) {
    for (const y of target.auras.filter((z) => z.spell === x.spell && z.by === x.by)) if (!removed.includes(y)) removed.push(y);
  }
  for (const y of removed) removeAura(target, y);
  target.dirty = true;
  target.auras.push(a);
  return { aura: a, created: true, removed };
}
/** Takes an aura off (it ended, was spent or its unit fell). */
export function removeAura(u: Unit, a: Aura): void {
  const i = u.auras.indexOf(a);
  if (i >= 0) {
    u.auras.splice(i, 1);
    u.dirty = true;
  }
}

/** The schools of a bit mask (bit i = school i; 127 is all). */
const maskSchools = (m: number | undefined): School[] => SCHOOLS.filter((_, i) => ((m ?? 127) & (1 << i)) !== 0);

/** A stat changing by `d`: what it brings with it (attack power, crit, dodge, life, mana, armor). */
function statDelta(s: Unit['stats'], cls: string | undefined, level: number, key: 'str' | 'agi' | 'sta' | 'int' | 'spi', d: number): void {
  s[key] += d;
  const k = cls ? CONFIG.combat.classes[cls as keyof typeof CONFIG.combat.classes] : undefined;
  if (!k) return;
  const L60 = critRatio(cls, level, 'melee');
  const S60 = critRatio(cls, level, 'spell');
  if (key === 'str') { s.ap += k.apPerStr * d; s.blockValue += d / 20; }
  else if (key === 'agi') {
    s.ap += k.apPerAgi * d;
    if (k.rapPerLevel + k.rapPerAgi > 0) s.rap += k.rapPerAgi * d;
    s.crit += d / (k.agiPerCrit * L60);
    s.dodge += d / (k.agiPerDodge * L60);
    s.armor += 2 * d;
  } else if (key === 'sta') s.hpMax += d * 10;
  else if (key === 'int') {
    if (s.manaMax > 0) s.manaMax += d * 15;
    if (k.intPerSpellCrit > 0) s.spellCrit += d / (k.intPerSpellCrit * S60);
  }
}

const STAT_KEYS_BY_MISC = ['str', 'agi', 'sta', 'int', 'spi'] as const;

/**
 * The unit's stats with its auras on: the base, then every aura's change (flat adds first, percents after). Kinds that only
 * matter at the moment they trigger (dot, hot, absorb, damageShield, procs, taunt, stun, fear) change nothing here; slow,
 * speed, root, silence, immune, hpRegen, rapTaken, a rangedTakenFlat that adds damage
 * are applied and shown but have no effect on the numbers (the engine plays no movement, no silence lock, no immunities); a spellMagnet is read where a foe's spell lands (fight.ts), a fear where it stuns, and a healingTakenPct (Mortal Strike's -50) where a heal lands (fight.ts healUnit).
 */
/**
 * Amplify Magic and Dampen Magic (the pair of MOD_DAMAGE_TAKEN and MOD_HEALING auras of one spell, Unit.cpp:7191 SpellBaseDamageBonusTaken, 7270 SpellBaseHealingBonusTaken): their points,
 * positive or negative, are added to the spells' damage and healing the unit takes, times each spell's coefficient (`spellTakenFlat`, `healTakenFlat`). A positive `damageTakenFlat` aura (a vulnerability:
 * Judgement of the Crusader, Flame Buffet, Mark of Flames…) is played the same way, on the spells of its schools, and on the melee blows through `damageTakenFlat` (`applyStatKind`).
 * A negative one with no healing pair (Blessing of Sanctuary, Shadow Barrier) keeps to the melee blows: a known gap.
 */
function applyTakenFlat(s: UnitStats, a: Aura): void {
  const n = a.amount * a.stacks;
  const pair = a.spell.effects.some((e) => e.kind === 'aura' && e.aura === 'healingTakenFlat');
  if (!pair && !(a.kind === 'damageTakenFlat' && n > 0)) return;
  if (a.kind === 'healingTakenFlat') {
    s.healTakenFlat = (s.healTakenFlat ?? 0) + n;
    return;
  }
  const by = (s.spellTakenFlat ??= {});
  for (const sc of a.misc != null ? maskSchools(a.misc) : [a.school]) if (sc !== 'physical') by[sc] = (by[sc] ?? 0) + n;
}

/** The percents a recompute collects while it adds the flat changes, and applies after them. */
interface StatAcc {
  pctStat: Array<[number, number]>;
  armorPct: number;
  hpPct: number;
  /** Maximum mana in percent (Arcane Mind). */
  manaPct: number;
  /** The base-armor percents (MOD_BASE_RESISTANCE_PCT, CMaNGOS BASE_PCT: they multiply), as a factor of the item armor. */
  baseArmor: number;
  /** The base-resistance percents (MOD_BASE_RESISTANCE_PCT on a magic school, CMaNGOS BASE_PCT: they multiply), per school in SCHOOLS' order, as a factor of the unit's own resistance. */
  baseResist: number[];
}

/**
 * One stat change of a kind `kind` of size `n` (an aura's amount times its stacks, or a talent's passive) on the stats being built: the flat
 * ones are added now, `statPct`, `armorPct` and `hpPct` are collected in `acc` for after them (so a percent passive multiplies a flat buff).
 * `misc` is the aura's miscvalue (a school mask, a stat), `school` the spell's and `periodic` whether the aura ticks (a ticking mana regen is not a mp5).
 */
function applyStatKind(s: UnitStats, u: Pick<Unit, 'cls' | 'level'>, acc: StatAcc, kind: AuraKind, n: number, misc: number | undefined, school: School, periodic: boolean): void {
  switch (kind) {
    case 'stat': {
      const m = misc ?? 0;
      if (m < 0) for (const k of STAT_KEYS_BY_MISC) statDelta(s, u.cls, u.level, k, n);
      else if (m < 5) statDelta(s, u.cls, u.level, STAT_KEYS_BY_MISC[m], n);
      break;
    }
    case 'statPct': acc.pctStat.push([misc ?? -1, n]); break;
    case 'armor': s.armor += n; break;
    case 'armorPct': acc.armorPct += n; break;
    case 'resist': for (const sc of maskSchools(misc)) s.resist[sc] = (s.resist[sc] ?? 0) + n; break;
    // Aura 142 on armor (`armorBasePct`, MOD_BASE_RESISTANCE_PCT): a percent of the armor the items give, not of the agility's nor a buff's (Dire Bear Form +360 %,
    // Moonkin Form +360 %, Toughness, Thick Hide). CMaNGOS BASE_PCT: they multiply. Aura 142 on a magic school is `resistPct`, below.
    case 'armorBasePct': acc.baseArmor *= 1 + n / 100; break;
    // Aura 142 (MOD_BASE_RESISTANCE_PCT) on magic schools: a percent of the resistance the unit has of its own (a creature's sheet, a hero's gear: `base.resist`),
    // not of a buff's flat points (CMaNGOS BASE_PCT: they multiply). Ossirian's weaknesses (-100) take his 1000 of that school to 0; every unit reads it the same.
    case 'resistPct': {
      const f = Math.max(0, 1 + n / 100);
      for (const sc of maskSchools(misc)) if (sc !== 'physical') acc.baseResist[SCHOOLS.indexOf(sc)] *= f;
      break;
    }
    case 'hp': s.hpMax += n; break;
    case 'hpPct': acc.hpPct += n; break;
    case 'powMax': if (s.manaMax > 0) s.manaMax += n; break;
    case 'powMaxPct': acc.manaPct += n; break;
    // The dump's points are negative (the resistance the target loses): the unit's spells ignore that many points.
    case 'spellPen': s.spellPen -= n; break;
    case 'pushbackResist': s.pushbackResist += n; break;
    case 'mechResist': { const r = (s.mechResist ??= {}); r[misc ?? 0] = Math.min(100, (r[misc ?? 0] ?? 0) + n); break; }
    case 'damageVsType': (s.damageVs ??= []).push({ mask: misc ?? 0, pct: n }); break;
    case 'spellPower': {
      const sch = maskSchools(misc).filter((x) => x !== 'physical');
      if (sch.length >= 6) s.sp += n;
      else for (const sc of sch) s.spBySchool[sc] = (s.spBySchool[sc] ?? 0) + n;
      break;
    }
    case 'healing': s.healing += n; break;
    case 'healDonePct': s.healDone += n; break;
    case 'ap': case 'meleePower': s.ap += n; break;
    case 'rap': s.rap += n; break;
    case 'damageDonePct': {
      const sch = maskSchools(misc);
      if (sch.length >= 7) s.damageDone.all = (s.damageDone.all ?? 0) + n;
      else for (const sc of sch) s.damageDone[sc] = (s.damageDone[sc] ?? 0) + n;
      break;
    }
    case 'damageTakenPct': {
      const sch = maskSchools(misc);
      if (sch.length >= 7) s.damageTaken.all = (s.damageTaken.all ?? 0) + n;
      else for (const sc of sch) s.damageTaken[sc] = (s.damageTaken[sc] ?? 0) + n;
      break;
    }
    case 'damageTakenFlat': {
      // The reductions (Stoneskin Totem, Stone Skin, Shadow Barrier) and the vulnerabilities (Mark of Flames +1000, Flame Buffet,
      // Judgement of the Crusader, Hemorrhage's 3 to 7 points for 30 blows, which the fight spends, `Fight.spendTaken`) are added alike.
      for (const sc of misc != null ? maskSchools(misc) : [school]) s.damageTakenFlat[sc] = (s.damageTakenFlat[sc] ?? 0) + n;
      break;
    }
    case 'rangedTakenFlat': {
      // Only the reductions (Windwall Totem): a bonus to the ranged blows taken stays shown only.
      if (n < 0) s.rangedTakenFlat += n;
      break;
    }
    case 'haste': s.haste += n / 100; break;
    case 'rangedHaste': s.rangedHaste += n / 100; break;
    case 'castSpeed': if (n < 0) s.castSlow *= 1 - n / 100; else s.castSpeed += n / 100; break;
    case 'threatPct': {
      // A mask of some schools (Arcane Subtlety: arcane; Silent Resolve: holy, shadow, arcane) scopes the percent to them, as the core's MOD_THREAT does; all seven, or none, is every blow.
      const schools = misc != null && (misc & 127) !== 127 ? maskSchools(misc) : [];
      if (!schools.length) s.threatMult *= 1 + n / 100;
      else {
        const by = (s.threatBySchool ??= {});
        for (const sc of schools) by[sc] = (by[sc] ?? 1) * (1 + n / 100);
      }
      break;
    }
    case 'crit': s.crit += n; break;
    case 'spellCrit': s.spellCrit += n; break;
    case 'hit': s.hit += n; break;
    case 'spellHit': s.spellHit += n; break;
    case 'dodge': s.dodge += n; break;
    case 'parry': s.parry += n; break;
    case 'block': s.block += n; break;
    case 'blockValue': s.blockValue += n; break;
    case 'skill': s.weaponSkill += n; break;
    case 'manaRegen': if (!periodic) s.mp5 += n; break;
    // (An energy user's is the rogue's Adrenaline Rush: the power is the aura's misc 3, the energy regen is that much faster.)
    case 'manaRegenPct': if (misc === 3) s.energyMult = (s.energyMult ?? 1) + n / 100; else s.regenMult = Math.max(s.regenMult, n / 100); break;
    // (The share of the regeneration that goes on while casting: Spirit Tap's 50 %, Meditation's 5 to 15 %; the strongest one counts.)
    case 'castRegen': s.castRegen = Math.max(s.castRegen, n / 100); break;
    default: break;
  }
}

const ACC: StatAcc = { pctStat: [], armorPct: 0, hpPct: 0, manaPct: 0, baseArmor: 1, baseResist: [1, 1, 1, 1, 1, 1, 1] };

export function recompute(u: Unit): void {
  const s = copyStats(u.base);
  const acc = ACC;
  acc.pctStat.length = 0;
  acc.armorPct = 0;
  acc.hpPct = 0;
  acc.manaPct = 0;
  acc.baseArmor = 1;
  acc.baseResist.fill(1);
  // The talents' passives first (a percent one multiplies the flat buffs below, as an aura's does), then the scripts' stats.
  if (u.passives) {
    const bits = FORM_BITS[u.form];
    for (const p of u.passives) if (p.forms === 0 || (p.forms & bits) !== 0) applyStatKind(s, u, acc, p.aura, p.n, p.misc, 'physical', false);
  }
  // The passive spells of the form it is in (stats.ts applyForm), then the scripts' stats: they see the form's numbers.
  if (u.formAuras) for (const a of u.formAuras) applyStatKind(s, u, acc, a.kind, a.amount * a.stacks, a.misc, a.school, false);
  if (u.scripts) for (const sc of u.scripts) sc.script.stats?.(s, u, sc.v, sc.v2);
  for (const a of u.auras) applyStatKind(s, u, acc, a.kind, a.amount * a.stacks, a.misc, a.school, !!a.period);
  for (const a of u.auras) if (a.kind === 'healingTakenFlat' || a.kind === 'damageTakenFlat') applyTakenFlat(s, a);
  const { pctStat, armorPct, hpPct, manaPct } = acc;
  for (const [m, n] of pctStat) {
    const keys = m < 0 || m > 4 ? STAT_KEYS_BY_MISC : [STAT_KEYS_BY_MISC[m]];
    for (const k of keys) statDelta(s, u.cls, u.level, k, (s[k] * n) / 100);
  }
  // CMaNGOS Player::UpdateArmor: (base value x base percent + 2 a point of Agility + flat) x total percent. The base value is the items' armor (a hero's,
  // a partner's, an enemy player's: `itemArmor`); a creature's armor is all base value.
  if (acc.baseArmor !== 1) s.armor += (u.kind === 'mob' || u.kind === 'pet' || u.kind === 'totem' ? u.base.armor : s.itemArmor) * (acc.baseArmor - 1);
  for (let i = 1; i < SCHOOLS.length; i++) {
    const f = acc.baseResist[i];
    if (f !== 1) s.resist[SCHOOLS[i]] = (s.resist[SCHOOLS[i]] ?? 0) + (u.base.resist[SCHOOLS[i]] ?? 0) * (f - 1);
  }
  if (armorPct) s.armor *= 1 + armorPct / 100;
  if (hpPct) s.hpMax *= 1 + hpPct / 100;
  if (manaPct && s.manaMax > 0) s.manaMax *= 1 + manaPct / 100;
  // The scripts' last word: the stats as they stand with every aura and percent in (a share of the total Spirit, a percent of the total mana).
  if (u.scripts) for (const sc of u.scripts) sc.script.after?.(s, u, sc.v, sc.v2);
  // The druid's beast forms: their own attack power and weapon.
  if (u.cls === 'Druide' && (u.form === 'cat' || u.form === 'prowl' || u.form === 'bear') && s.mainHand) {
    const w = s.mainHand;
    const speedMs = u.form === 'bear' ? 2500 : 1000;
    const k = speedMs / w.speedMs;
    s.mainHand = { min: w.min * k, max: w.max * k, speedMs };
    // Attack power is the class's (3 a level, 2 a Strength, −20: CMaNGOS Player::UpdateAttackPowerAndDamage, StatSystem.cpp 255) in every form; the cat's
    // form flag (SHAPESHIFT_FLAG_AGILITY_ATTACK_BONUS, 0x20 in the client's SpellShapeshiftForm: Cat only, not Bear nor Dire Bear) adds the Agility too.
    if (u.form !== 'bear') s.ap += s.agi;
  } else if ((u.kind === 'hero' || u.kind === 'mate') && s.mainHand && u.auras.some((a) => a.kind === 'disarm')) {
    // A disarmed player fights with their fists: CMaNGOS Aura::HandleAuraModDisarm (SpellAuras.cpp 2432-2456) sets the main hand's attack time to
    // BASE_ATTACK_TIME and Player::UpdateDamagePhysical (StatSystem.cpp 339-343) swings it unarmed, the attack power added as for any weapon; the off
    // hand and the ranged weapon go on (Unit::CanUseEquippedWeapon, Unit.h 1200). A beast form has no weapon to drop (IsNoWeaponShapeShift: above).
    // (A creature's damage ignores the flag in CMaNGOS: its white blows wait for the disarm's end, fight.ts onSwing.)
    const k = CONFIG.combat.unarmed;
    s.mainHand = { min: k.min, max: k.max, speedMs: k.speed * 1000 };
  }
  u.stats = s;
  u.hp = Math.min(u.hp, s.hpMax);
  u.manaMax = s.manaMax;
  u.mana = Math.min(u.mana, s.manaMax);
  u.dirty = false;
}

/** Recomputes the stats if the aura set changed since. */
export function refresh(u: Unit): void {
  if (u.dirty) recompute(u);
}
