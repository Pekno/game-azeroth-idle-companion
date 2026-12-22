import { STAT_KEYS, type Content, type CreatureCast, type CreatureDef, type PowerType, type School, type SpellDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import { dualWields } from '../items.ts';
import { enchantOf } from '../enchant.ts';
import { broken, damageOf, heroSheet, type Wearer } from '../scale.ts';
import type { ClassId, Item, ItemCombat, Role, SlotKey } from '../types.ts';
import { creatureOf, lineOf } from '../../content/index.ts';
import { ofOwner } from '../text.ts';
import { auraKey, recompute } from './auras.ts';
import { pointsRange, ticksOf } from './damage.ts';
import { attachTalents, type TalentSet } from './mods.ts';
import { racialRotation, withRacials } from './racials.ts';
import type { Aura, Form, Meter, Resolved, SpellModel, SpellPhase, TotemDrop, Unit, UnitStats, WeaponStats } from './types.ts';

/*
 * Units from what the game knows: the hero (its sheet and worn items), a teammate or an enemy player (the same build, from the
 * items they wear: sim/mate-gear.ts), a pet and a creature (the dump's numbers). The class constants are CONFIG.combat.classes (Classic's).
 */

const C = CONFIG.combat;
type ClassConst = (typeof C.classes)[keyof typeof C.classes];

export const blankStats = (): UnitStats => ({
  str: 0, agi: 0, sta: 0, int: 0, spi: 0, hpMax: 1, manaMax: 0, ap: 0, rap: 0, sp: 0, spBySchool: {}, healing: 0, mp5: 0,
  crit: 0, spellCrit: 0, hit: 0, spellHit: 0, dodge: 0, parry: 0, block: 0, blockValue: 0, defense: 0, weaponSkill: 0, armor: 0, itemArmor: 0,
  resist: {}, spellPen: 0, pushbackResist: 0, mainHand: null, offHand: null, ranged: null, haste: 0, rangedHaste: 0, castSpeed: 0, castSlow: 1, damageDone: {}, damageTaken: {}, damageTakenFlat: {}, rangedTakenFlat: 0, healDone: 0,
  threatMult: 1, regenMult: 1, castRegen: 0, offHandPct: 0,
});

/** A copy of stats that a recompute may mutate (the nested objects cloned, the weapons shared: they are never mutated). */
export const copyStats = (s: UnitStats): UnitStats => ({
  ...s, spBySchool: { ...s.spBySchool }, resist: { ...s.resist }, damageDone: { ...s.damageDone }, damageTaken: { ...s.damageTaken },
  damageTakenFlat: { ...s.damageTakenFlat }, ...(s.threatBySchool ? { threatBySchool: { ...s.threatBySchool } } : {}),
  ...(s.mechResist ? { mechResist: { ...s.mechResist } } : {}), ...(s.damageVs ? { damageVs: [...s.damageVs] } : {}),
});

export const newMeter = (): Meter => ({ dealt: 0, healed: 0, overheal: 0, taken: 0, absorbed: 0, activeMs: 0, bySpell: new Map() });

export interface UnitInit {
  id: string;
  name: string;
  side: 'party' | 'foe';
  kind: Unit['kind'];
  level: number;
  base: UnitStats;
  power: PowerType;
  baseMana?: number;
  hp?: number;
  mana?: number;
  cls?: ClassId;
  role?: Role;
  rotation?: Resolved[];
}

/** A unit at full life and mana (rage 0, energy full), its stats not yet touched by any aura. */
export function makeUnit(i: UnitInit): Unit {
  const st = i.base;
  const powMax = i.power === 'mana' ? 0 : 100;
  const rotation = i.rotation ?? [];
  return {
    id: i.id, name: i.name, side: i.side, kind: i.kind, cls: i.cls, role: i.role, level: i.level,
    base: st, stats: copyStats(st), hp: i.hp ?? st.hpMax, power: i.power,
    pow: i.power === 'energy' ? 100 : 0, powMax, mana: i.mana ?? st.manaMax, manaMax: st.manaMax, baseMana: i.baseMana ?? st.manaMax,
    combo: 0, comboOn: null, form: 'none', auras: [], cds: new Map(), catCds: new Map(), gcdUntil: 0, casting: null,
    swingAt: 0, offSwingAt: 0, rangedAt: 0, queuedSwing: null, lastSpendAt: -1e9, threat: new Map(), target: null, targetSince: 0, rotation,
    meter: newMeter(), alive: true, idle: false, stunnedUntil: 0, swingK: 1, autoMelee: !!st.mainHand && !(st.ranged && i.cls === 'Chasseur'),
    dirty: false, wakeAt: Infinity, locks: new Map(), enchant: null,
    healer: rotation.some((r) => r.cond === 'heal' || r.cond === 'shield'),
  };
}

/** The passive spells a shapeshift spell names (its effect's `passives`), from the content; an id the world lacks is an error. Undefined: it names none. */
export function passivesOf(content: Content, spell: SpellDef | null | undefined): readonly SpellDef[] | undefined {
  const e = spell?.effects.find((x) => x.kind === 'shapeshift');
  if (!spell || !e || e.kind !== 'shapeshift' || !e.passives) return undefined;
  return e.passives.map((id) => {
    const p = content.spells[id];
    if (!p) throw new Error(`${spell.name} (${spell.id}): passive spell ${id} is not in the world`);
    return p;
  });
}

/**
 * The passives of a form for a unit: the shapeshift spell's own when it names them, else those of the form's spell for that level (`formSpellOf`:
 * a prowling cat has the cat's, a form a caller only knows by name). Undefined when the world gives the form none.
 */
export function passivesFor(content: Content, form: Form, level: number, spell?: SpellDef | null): readonly SpellDef[] | undefined {
  return passivesOf(content, spell) ?? passivesOf(content, formSpellOf(content, form === 'prowl' ? 'cat' : form, level));
}

const FORM_SPELLS = new WeakMap<Content, Map<string, SpellDef[]>>();

/**
 * The shapeshift spell of a form that names passives, for a unit of that level: the highest spell of the form the level allows (Dire Bear
 * Form from 40, Bear Form before), for a caller that knows the form and not the spell (the sheet's player frame, a form a fight comes back to).
 */
export function formSpellOf(content: Content, form: Form, level: number): SpellDef | null {
  let byForm = FORM_SPELLS.get(content);
  if (!byForm) {
    byForm = new Map();
    for (const sp of Object.values(content.spells)) {
      const e = sp.effects.find((x) => x.kind === 'shapeshift');
      if (!e || e.kind !== 'shapeshift' || !e.passives?.length) continue;
      (byForm.get(e.form) ?? byForm.set(e.form, []).get(e.form)!).push(sp);
    }
    for (const list of byForm.values()) list.sort((x, y) => y.level - x.level || x.id - y.id);
    FORM_SPELLS.set(content, byForm);
  }
  return byForm.get(form)?.find((sp) => sp.level <= level) ?? null;
}

/**
 * The auras of a form's passive spells on a unit (CMaNGOS Aura::HandleShapeshiftBoosts casts them on the holder: Dire Bear Form (Passive), Cat
 * Form (Passive), the stances'): each aura effect of each passive, permanent, from the unit itself, the points of its level.
 */
function formAurasOf(u: Unit, passives: readonly SpellDef[]): Aura[] {
  const out: Aura[] = [];
  for (const sp of passives) {
    sp.effects.forEach((e, idx) => {
      if (e.kind !== 'aura' || e.target === 'enemy' || e.target === 'enemies') return;
      const [lo, hi] = pointsRange(e, sp, u.level);
      out.push({ id: sp.id, kind: e.aura, key: auraKey(sp, idx, e.aura, u.id), by: u.id, target: u.id, until: Infinity, amount: (lo + hi) / 2, school: e.school ?? sp.school, stacks: 1, misc: e.misc, pct: e.pct, spell: sp, effect: idx });
    });
  }
  return out;
}

/** The warrior's stances (Tactical Mastery's change of stance is between two of them). */
const STANCES: readonly Form[] = ['battle', 'defensive', 'berserker'];

/**
 * Puts a unit in a form: the form itself, the power it fights on (bear: rage from 0; cat and stealth: energy, full when it wasn't energy
 * yet; a stance keeps the class's), and the passive spells of the form as auras on the unit (CMaNGOS HandleShapeshiftBoosts: the +armor,
 * life, attack power and threat of Dire Bear Form, the stances' damage and threat), those of the form it leaves taken off. `passives` are
 * the shapeshift spell's (`passivesOf`): remembered by form, so a form the unit comes back to (a rebirth, a prowl ended) has them without
 * being told; a prowling cat keeps the cat's. The life keeps its share across a change of the maximum, as the bear's passive does there
 * (HandleAuraModIncreaseHealth: SetHealthPercent). The fight's shapeshift spell, a hero built in its posture and a mate all come through here.
 */
export function applyForm(u: Unit, form: Form, passives?: readonly SpellDef[]): void {
  const before = u.stats.hpMax;
  const share = before > 0 ? u.hp / before : 1;
  const was = u.form;
  u.form = form;
  if (passives) (u.formPassives ??= {})[form] = passives;
  const held = u.formPassives?.[form] ?? (form === 'prowl' ? u.formPassives?.cat : undefined);
  u.formAuras = held?.length ? formAurasOf(u, held) : undefined;
  // Tactical Mastery (Classic): a change from one warrior stance to another empties the rage down to the talent's `v`, or to 0 without it.
  // (A rage bar is only the fight's: units are built at 0, so no posture change out of a fight has rage to cap.)
  if (u.power === 'rage' && was !== form && STANCES.includes(was) && STANCES.includes(form)) {
    u.pow = Math.min(u.pow, u.scripts?.find((s) => s.id === 'warrior.tacticalMastery')?.v ?? 0);
  }
  if (form === 'bear') { u.power = 'rage'; u.pow = 0; u.powMax = 100; }
  else if (form === 'cat' || form === 'prowl' || form === 'stealth') { if (u.power !== 'energy') u.pow = 100; u.power = 'energy'; u.powMax = 100; }
  // A Moonkin stands at range and casts, like a caster of the damage role (range.ts atRange); it fights on its mana (Classic: no bar of its own) and swings no weapon.
  if (form === 'moonkin') { u.autoMelee = false; if (u.manaMax > 0) u.power = 'mana'; }
  else if (was === 'moonkin') u.autoMelee = !!u.base.mainHand;
  u.dirty = true;
  recompute(u);
  if (u.stats.hpMax !== before && u.hp > 0) u.hp = Math.max(1, Math.min(u.stats.hpMax, share * u.stats.hpMax));
}

/** The share of the level-60 agility (melee: crit, dodge) / intellect (spell: spell crit) per 1 % that a class needs at a level (CONFIG.crit). */
export const critRatio = (cls: string | undefined, level: number, kind: 'melee' | 'spell'): number => {
  const t = (CONFIG.crit[kind] as Record<string, readonly number[]>)[cls ?? ''];
  if (!t) throw new Error(`No crit table for the class "${cls}"`);
  return t[Math.max(1, Math.min(60, Math.round(level))) - 1];
};

const lvlOf = (level: number): number => Math.max(1, Math.min(60, Math.round(level)));

/** The class's attack power, ranged attack power, crit, spell crit, dodge and parry from primary stats (percent points). */
function derive(st: UnitStats, k: ClassConst, cls: string, level: number, weapon: boolean): void {
  const K = critRatio(cls, level, 'melee');
  const KS = critRatio(cls, level, 'spell');
  st.ap = Math.max(0, k.apPerLevel * level + k.apPerStr * st.str + k.apPerAgi * st.agi + k.apBase) + st.ap;
  st.rap = k.rapPerLevel + k.rapPerAgi > 0 ? Math.max(0, k.rapPerLevel * level + k.rapPerAgi * st.agi - 10) + st.rap : st.rap;
  st.crit += st.agi / (k.agiPerCrit * K);
  if (k.intPerSpellCrit > 0) st.spellCrit += k.spellCritBase + st.int / (k.intPerSpellCrit * KS);
  st.dodge += Math.max(0, k.dodgeBase + st.agi / (k.agiPerDodge * K));
  if (weapon) st.parry += k.parry;
  st.defense += 5 * level;
  st.weaponSkill = 5 * level;
}

/** What the worn items add up to (a broken one nothing). */
function gearCombat(content: Content, equipment: Partial<Record<SlotKey, Item>>): Required<Pick<ItemCombat, 'ap' | 'rap' | 'sp' | 'healing' | 'mp5' | 'hit' | 'crit' | 'spellHit' | 'spellCrit' | 'dodge' | 'parry' | 'block' | 'blockValue' | 'defense'>> & { spBySchool: Partial<Record<School, number>>; resist: Partial<Record<School, number>>; armor: number } {
  const g = { ap: 0, rap: 0, sp: 0, healing: 0, mp5: 0, hit: 0, crit: 0, spellHit: 0, spellCrit: 0, dodge: 0, parry: 0, block: 0, blockValue: 0, defense: 0, spBySchool: {} as Partial<Record<School, number>>, resist: {} as Partial<Record<School, number>>, armor: 0 };
  for (const it of Object.values(equipment)) {
    if (!it || broken(it)) continue;
    // The piece's own equip numbers, then its enchantment's (Item.enchant: a resistance, a dodge, a spell power).
    for (const c of [it.combat, enchantOf(content, it)?.combat]) {
      if (!c) continue;
      g.ap += c.ap ?? 0; g.rap += c.rap ?? 0; g.sp += c.sp ?? 0; g.healing += c.healing ?? 0; g.mp5 += c.mp5 ?? 0;
      g.hit += c.hit ?? 0; g.crit += c.crit ?? 0; g.spellHit += c.spellHit ?? 0; g.spellCrit += c.spellCrit ?? 0;
      g.dodge += c.dodge ?? 0; g.parry += c.parry ?? 0; g.block += c.block ?? 0; g.blockValue += c.blockValue ?? 0; g.defense += c.defense ?? 0;
      for (const [s, v] of Object.entries(c.spBySchool ?? {})) g.spBySchool[s as School] = (g.spBySchool[s as School] ?? 0) + (v ?? 0);
      for (const [s, v] of Object.entries(c.resist ?? {})) {
        if (s === 'armor') g.armor += v ?? 0;
        else g.resist[s as School] = (g.resist[s as School] ?? 0) + (v ?? 0);
      }
    }
  }
  return g;
}

const weaponOf = (content: Content, it: Item | undefined): WeaponStats | null => {
  const d = it && !broken(it) ? damageOf(content, it) : null;
  return d ? { min: d.min, max: d.max, speedMs: Math.round(d.speed * 1000) } : null;
};

/** A wand in the ranged slot as Shoot's weapon: its damage and speed, in the school the dump gives it (physical when it gives none). */
function wandOf(content: Content, it: Item | undefined): WeaponStats | null {
  const w = weaponOf(content, it);
  return w ? { ...w, school: it?.dmg?.school ?? 'physical', wand: true } : null;
}

// (Only the hunter shoots, and a thrown weapon, kind `thrown`, is no hunter's shooter here: the three are the weapons the sheet's ranged blow reads.)
const RANGED_KINDS: ReadonlySet<string> = new Set(['bow', 'gun', 'crossbow']);

/** The hero's classes spend this fighting (the druid starts in caster form: mana). */
export const powerOfClass = (content: Content, cls: ClassId): PowerType => content.classes[cls]?.hero?.power ?? 'mana';

const classMana = (content: Content, cls: ClassId, level: number): number => content.classLevels[cls]?.[lvlOf(level) - 1]?.mana ?? 0;

export interface HeroOpts {
  id?: string;
  name?: string;
  side?: 'party' | 'foe';
  /** Life and mana at the start (default full). */
  hp?: number;
  mana?: number;
  /** What the unit stands for: the hero (default), or another player (a teammate, an enemy: `mate`). */
  kind?: 'hero' | 'mate';
  /**
   * The compiled talents of the person (mods.ts `talentSetOf(content, cls, ranks)`): attached after the unit is built, its stats recomputed with
   * the passives and its life and mana set from them. Missing: a person with no talent (the engine's formula tests).
   */
  talentSet?: TalentSet;
}

/** The rotation and the race's active racials it does not hold already (a racial the bar placed keeps its slot). */
function withRacialLines(content: Content, p: Wearer, rotation: Resolved[]): Resolved[] {
  const extra = racialRotation(content, p.race, p.cls, p.level).filter((r) => !rotation.some((x) => x.line === r.line));
  return extra.length ? [...rotation, ...extra] : rotation;
}

/** The hero, or anyone wearing items (`kind: 'mate'`): their sheet (stats, life, mana, armor), their worn items' combat numbers and weapons, the class constants. */
export function heroUnit(content: Content, player: Wearer & { name: string }, hero: { role: Role }, rotation: Resolved[], opts: HeroOpts = {}): Unit {
  const sheet = heroSheet(content, player);
  const k = C.classes[player.cls as keyof typeof C.classes];
  if (!k) throw new Error(`No combat constants for the class "${player.cls}"`);
  const eq = player.equipment;
  const g = gearCombat(content, eq);
  const st = blankStats();
  for (const key of STAT_KEYS) st[key] = sheet.stats[key];
  const L = player.level;
  const main = weaponOf(content, eq.weapon);
  const off = dualWields(content, player.cls, L) && eq.weapon?.hand !== 'two' && eq.offhand && eq.offhand.kind !== 'shield' ? weaponOf(content, eq.offhand) : null;
  // (A wand is a caster's ranged weapon, Classic's Shoot: the classes whose items list it; the hunter's slot is his bow's alone.)
  const rangedItem = eq.ranged && RANGED_KINDS.has(eq.ranged.kind) ? weaponOf(content, eq.ranged) : eq.ranged?.kind === 'wand' && player.cls !== 'Chasseur' ? wandOf(content, eq.ranged) : null;
  const unarmed: WeaponStats = { min: C.unarmed.min, max: C.unarmed.max, speedMs: C.unarmed.speed * 1000 };
  st.mainHand = main ?? unarmed;
  st.offHand = off;
  st.ranged = rangedItem;
  st.ap = g.ap; st.rap = g.rap; st.sp = g.sp; st.spBySchool = { ...g.spBySchool }; st.healing = g.healing; st.mp5 = g.mp5;
  st.hit = g.hit; st.crit = g.crit; st.spellHit = g.spellHit; st.spellCrit = g.spellCrit; st.dodge = g.dodge; st.parry = g.parry;
  st.defense = g.defense; st.resist = { ...g.resist };
  const shield = eq.offhand && eq.offhand.kind === 'shield' && !broken(eq.offhand) ? eq.offhand : null;
  if (shield) { st.block = 5 + g.block; st.blockValue = (shield.block ?? 0) + g.blockValue + st.str / 20; }
  derive(st, k, player.cls, L, !!main);
  st.hpMax = sheet.life;
  st.manaMax = sheet.mana ?? 0;
  st.armor = sheet.armor + g.armor;
  st.itemArmor = sheet.itemArmor + g.armor;
  const u = makeUnit({
    id: opts.id ?? 'hero', name: opts.name ?? player.name, side: opts.side ?? 'party', kind: opts.kind ?? 'hero', level: L, base: st,
    power: powerOfClass(content, player.cls), baseMana: classMana(content, player.cls, L), hp: opts.hp, mana: opts.mana,
    cls: player.cls, role: hero.role, rotation: opts.talentSet ? withRacialLines(content, player, rotation) : rotation,
  });
  // A pure caster (and the shaman of the damage role) at range never swings its melee weapon: a wand caster shoots its wand between
  // its casts (fight.ts), the others stand and cast. A hunter shoots his bow until a monster is on him.
  u.autoMelee = !(rangedItem && player.cls === 'Chasseur') && !noMelee(player.cls, hero.role);
  u.shield = !!shield;
  // (A broken weapon is no weapon: the unit fights bare-handed, as `main` says.)
  u.dagger = !!main && eq.weapon?.kind === 'dagger';
  // A stone held in the off hand gives the main-hand weapon its proc (the Firestone: Item.heldProc), unless it is broken.
  const held = eq.offhand?.heldProc ?? (eq.offhand?.id ? content.items[eq.offhand.id]?.heldProc : undefined);
  if (held && !broken(eq.offhand) && content.spells[held.spell]) u.held = { spell: content.spells[held.spell], ppm: held.ppm, perSec: held.perSec, chance: held.chance };
  if (opts.talentSet) {
    // The kinds of the weapons they wield: a talent that wants a weapon (Two-Handed Weapon Specialization) is kept only with one of them.
    const worn: string[] = [eq.weapon, eq.offhand, eq.ranged].filter((it): it is Item => !!it && !broken(it)).map((it) => it.kind);
    // (And how the main hand is held: a talent for two-handed or for one-handed weapons names `twoHand` or `oneHand`.)
    if (eq.weapon && !broken(eq.weapon)) worn.push(eq.weapon.hand === 'two' ? 'twoHand' : 'oneHand');
    attachTalents(u, withRacials(content, opts.talentSet, player.race), worn);
    recompute(u);
    if (opts.hp === undefined) u.hp = u.stats.hpMax;
    if (opts.mana === undefined) u.mana = u.manaMax;
  }
  return u;
}

export const CASTER_DPS: ReadonlySet<string> = new Set(['Mage', 'Prêtre', 'Démoniste']);

/** The classes whose items list the wand (base.json « Baguette »): the pure casters, who never swing a weapon. */
export const WAND_CLASSES: ReadonlySet<string> = new Set(['Prêtre', 'Mage', 'Démoniste']);

/**
 * Whether a person never swings their weapon: a wand class at range (a healer, or a caster of the damage role: they shoot their wand
 * between casts, fight.ts, or stand and cast with none). The hybrids (a paladin, a druid, a shaman, the damage shaman included, who
 * fights in melee with a weapon imbue) keep their melee.
 */
export const noMelee = (cls: string | undefined, role: Role | undefined): boolean => !!cls && WAND_CLASSES.has(cls) && (role === 'heal' || role === 'dps');

/** A creature's life or mana between its lowest and highest level, like scale.ts mobLife. */
function lerp(range: readonly [number, number], lo: number, hi: number, level: number): number {
  return Math.round(hi > lo ? range[0] + (range[1] - range[0]) * Math.min(1, Math.max(0, (level - lo) / (hi - lo))) : range[1]);
}

const MOB_CLASS_POWER: PowerType = 'mana';

function creatureBase(c: CreatureDef, level: number, hp: number, mana: number): UnitStats {
  const st = blankStats();
  st.hpMax = Math.max(1, hp);
  st.manaMax = mana;
  st.armor = c.armor;
  st.resist = { ...c.resist };
  st.mainHand = { min: c.dmg[0], max: c.dmg[1], speedMs: c.speedMs || 2000 };
  st.ap = c.ap;
  st.defense = C.creature.defense * level;
  st.weaponSkill = C.creature.skill * level;
  st.dodge = C.creature.dodge;
  st.crit = C.creature.crit;
  return st;
}

/**
 * What a creature's spells come to, for the estimate (combat/estimate.ts): from its timed casts each entry's average damage (direct and
 * over time) at the rate it is cast (a creature with none casts nothing); the stuns as the
 * share of the time they hold the victim. An entry is cast no more often than its timer (the mean repeat) and than the creature can cast
 * (a cast holds it for its cast time, never less than the gcd); a list entry with a `chance` is rolled every listTickMs, so it waits the
 * tick's geometric run (fight.ts onReady). The casts are split by the stance they are played in (`mode`, `near`: ranged mode has no
 * `near`, melee no `mode: 'ranged'`; the chance is the stance's), each with the mana it pays per second (a `free` entry, a spell that costs
 * no mana pays none) and what the creature gets back at that pace; the entries that cannot all be cast (the casting time is over 1) share it.
 * An entry with a `fire` chance is cast at that share of its firings; a self buff cast `ifMissing` (Frost Armor, 30 minutes) is cast once a fight,
 * like a `once` entry, so it is not priced; a `whenCasting` entry (the victim must be casting) is not priced either (a
 * tank seldom casts); `targetHp` and `mana` windows count as the share of the life they span, like `hp`.
 * `est` is the melee stance's pace with no mana limit (the old unitDps); `model` is what foeDamage reads.
 */
function spellEstimate(content: Content, c: CreatureDef, level: number, mana: number): { est: { dps: number; stun: number; immune: number }; model: SpellModel } {
  const Kc = C.creature;
  const mean = (r: readonly [number, number]) => (r[0] + r[1]) / 2;
  const costOf = (s: SpellDef | undefined): number => {
    if (!s || s.power !== 'mana' || s.healthCost) return 0;
    const lv = s.maxLevel > 0 ? Math.min(level, s.maxLevel) : level;
    return Math.max(0, s.cost + s.costPerLevel * Math.max(0, lv - s.spellLevel) + (s.costPct * mana) / 100);
  };
  const each = (id: number): { dmg: number; stun: number; immune: number; hold: number; breaks: boolean } => {
    const s = content.spells[id];
    let dmg = 0;
    let stun = 0;
    // (Seconds a cast holds its victim: a stun that carries a `morph` holds him whole, a cut of the damage done by its share; a root is not priced: estimate.ts threatRace.)
    let hold = 0;
    // (A cast that makes the creature immune to every school holds the party's blows back for its duration: priced like a stun of the party, estimate.ts fightCost.)
    const schools = (s?.effects ?? []).reduce((m, e) => (e.kind === 'aura' && (e.aura === 'immuneSchool' || e.aura === 'immuneDamage') && (e.target === 'self' || e.target === 'ally') ? m | (e.misc ?? 0) : m), 0);
    const immune = (schools & 127) === 127 ? (s?.durationMs ?? 0) / 1000 : 0;
    for (const e of s?.effects ?? []) {
      if (e.kind === 'damage') { const [lo, hi] = pointsRange(e, s, level); dmg += (lo + hi) / 2; }
      else if (e.kind === 'aura' && e.aura === 'dot' && (e.target === 'enemy' || e.target === 'enemies')) { const [lo, hi] = pointsRange(e, s, level); dmg += ((lo + hi) / 2) * ticksOf(s, e.periodMs ?? 1000) * Kc.spellK; }
      else if (e.kind === 'aura' && (e.aura === 'stun' || e.aura === 'fear')) stun += s.durationMs / 1000;
      if (e.kind === 'aura' && e.target === 'enemy') {
        if (e.aura === 'stun' && s.morph) hold = Math.max(hold, s.durationMs / 1000);
        else if (e.aura === 'damageDonePct' && e.min < 0) hold = Math.max(hold, (s.durationMs / 1000) * Math.min(1, -e.min / 100));
      }
    }
    return { dmg: dmg * Kc.spellK, stun, immune, hold, breaks: !!s?.breaksOnDamage };
  };
  /** Mean ms between two casts of an entry in a stance (its `chance` there: percent, or null for a timer that fires on its own). */
  const gap = (e: CreatureCast, occ: number, chance: number | null): number => {
    const rep = mean(e.repeat);
    if (chance == null) return Math.max(rep, occ);
    const p = Math.min(1, chance / 100);
    const first = Math.max(Kc.listTickMs, rep);
    let sum = 0;
    for (let g = 1; g <= 80; g++) sum += p * (1 - p) ** (g - 1) * Math.max(occ, first + Kc.listTickMs * (g - 1));
    return sum;
  };
  const regenS = (mana * Kc.manaRegen) / (Kc.regenTickMs / 1000);
  const phase = (stance: 'ranged' | 'melee'): SpellPhase => {
    let dps = 0;
    let stun = 0;
    let immune = 0;
    let hold = 0;
    let rate = 0;
    let casting = 0;
    let casts = 0;
    let leadSum = 0;
    let leadW = 0;
    const off = { random: 0, other: 0, ranged: 0, melee: 0 };
    if (c.casts != null) {
      const rows: Array<{ f: number; dmg: number; stun: number; immune: number; hold: number; breaks: boolean; cost: number; cast: number; to: CreatureCast['target'] }> = [];
      for (const e of c.casts) {
        if (e.once || e.whenCasting || (e.ifMissing && e.target === 'self')) continue;
        if (stance === 'ranged' ? e.mode === 'melee' || e.near : e.mode === 'ranged') continue;
        const chance = e.chance ? e.chance[stance === 'ranged' ? 0 : 1] : null;
        if (chance === 0) continue;
        const span = (w: readonly [number, number] | undefined): number => (w ? Math.max(0, Math.min(100, w[1]) - Math.max(0, w[0])) / 100 : 1);
        const share = span(e.hp) * span(e.targetHp) * span(e.mana) * ((e.fire ?? 100) / 100);
        const s = content.spells[e.spell];
        const castMs = e.free ? 0 : s?.castMs ?? 0;
        const f = (((e.availability ?? 100) / 100) * share) / (gap(e, Math.max(castMs, Kc.gcdMs), chance) / 1000);
        const x = each(e.spell);
        rows.push({ f, dmg: x.dmg, stun: x.stun, immune: x.immune, hold: x.hold, breaks: x.breaks, cost: e.free ? 0 : costOf(s), cast: castMs / 1000, to: e.target });
      }
      // (One creature casts one thing at a time: the entries that want more than all of its time get a share of it.)
      const busy = rows.reduce((t, r) => t + r.f * Math.max(r.cast, Kc.gcdMs / 1000), 0);
      const k = busy > 1 ? 1 / busy : 1;
      // (A hold that breaks on damage runs to the creature's next damaging cast: the mean gap of its entries that deal damage.)
      const hitsPerS = rows.reduce((n, r) => n + (r.dmg > 0 ? r.f * k : 0), 0);
      const untilHit = hitsPerS > 0 ? 1 / hitsPerS : Infinity;
      for (const r of rows) {
        if (r.to === 'victim') {
          hold += Math.min(r.hold, r.breaks ? untilHit : Infinity) * r.f * k;
        }
        dps += r.dmg * r.f * k;
        if (r.to === 'random' || r.to === 'other' || r.to === 'ranged' || r.to === 'melee') off[r.to] += r.dmg * r.f * k;
        stun += r.stun * r.f * k;
        immune += r.immune * r.f * k;
        rate += r.cost * r.f * k;
        casting += r.cast * r.f * k;
        casts += r.f * k;
        leadSum += r.dmg * r.f * k * r.cast;
        leadW += r.dmg * r.f * k;
      }
    }
    // (The five-second rule: a creature that spends again before 5 s are over never gets its mana back.)
    const regen = casts > 0 ? regenS * Math.max(0, 1 - 5 * casts) : regenS;
    const cut = c.ranged ? 1 : 0.85;
    return { dps: dps * cut, stun: Math.min(0.6, stun), immune: Math.min(0.6, immune), manaRate: rate, regen, castShare: Math.min(1, casting), lead: leadW > 0 ? leadSum / leadW : 0, hold: Math.min(0.6, hold), off: { random: off.random * cut, other: off.other * cut, ranged: off.ranged * cut, melee: off.melee * cut } };
  };
  const standOff = !!c.ranged;
  const melee = phase('melee');
  return {
    est: { dps: melee.dps, stun: melee.stun, immune: melee.immune },
    model: { ranged: standOff ? phase('ranged') : melee, melee, pool: mana, standOff, ...(c.flee !== undefined ? { flee: c.flee } : {}) },
  };
}

/** A creature at a level (clamped by its dump range for life and mana): its swing is `rand(dmg) × dmgK` (the dump's damage already holds its attack power: damage.ts `dumpPower`). */
export function creatureUnit(content: Content, c: CreatureDef, level: number, o: { id: string; name?: string; side?: 'party' | 'foe'; hp?: number }): Unit {
  const [l0, l1] = c.level;
  const st = creatureBase(c, level, lerp(c.hp, l0, l1, level), lerp(c.mana, l0, l1, level));
  const u = makeUnit({ id: o.id, name: o.name ?? c.name, side: o.side ?? 'foe', kind: 'mob', level, base: st, power: MOB_CLASS_POWER, hp: o.hp });
  u.creature = c;
  const sp = spellEstimate(content, c, level, st.manaMax);
  u.spellEst = sp.est;
  u.spellModel = sp.model;
  u.rank = c.rank;
  u.swingK = c.dmgK || 1;
  // EventAI « set mana » out of combat (action 17 on UNIT_FIELD_POWER1): the Obsidian Eradicator and Nullifier start a fight empty, and fill by draining.
  if (c.startMana !== undefined) u.mana = Math.min(c.startMana, u.manaMax);
  u.autoMelee = true;
  u.powMax = 0;
  return u;
}

/** Creatures by their world id with a lookup (used by tests and Phase 3). */
export const creatureUnitOf = (content: Content, mobId: string, level: number, o: { id: string; name?: string }): Unit =>
  creatureUnit(content, creatureOf(content, mobId), level, o);

/** A pet that casts instead of swinging: the dump's UnitClass of the Imp is mage (the other demons are paladins, the beasts warriors). */
export const isCasterPet = (content: Content, creatureId: string): boolean => content.creatures[creatureId]?.cls === 'mage';

/** The hunter's beast or the warlock's demon: `petStats` by level, the beast's dump damage, `ap = 2 × str − 20`, its Growl. */
export function petUnit(content: Content, owner: Unit, creatureId: string, level: number, id?: string, rotation: Resolved[] = [], talents: TalentSet | undefined = owner.petTalents): Unit {
  const c = creatureOf(content, creatureId);
  // A hunter's beast of a family of the world (Classic's taming): the one pet growth, and the family's passive modifiers (health, armor, damage).
  const hunter = c.tame && content.hunterPets ? content.hunterPets : null;
  const fam = hunter && c.tame ? hunter.families[String(c.tame.family)] : undefined;
  const rows = hunter && fam ? hunter.stats : content.petStats[c.id] ?? content.petStats[C.pet.fallback] ?? Object.values(content.petStats)[0];
  const row = rows?.[lvlOf(level) - 1];
  const pct = (v: number, p: number | undefined): number => (p ? v * (1 + p / 100) : v);
  const st = blankStats();
  const f = Math.max(1, level) / Math.max(1, c.level[1]);
  st.hpMax = pct(row?.hp ?? lerp(c.hp, c.level[0], c.level[1], level), fam?.hpPct);
  st.manaMax = row?.mana ?? 0;
  st.str = row?.str ?? 20; st.agi = row?.agi ?? 20; st.sta = row?.sta ?? 20; st.int = row?.int ?? 20; st.spi = row?.spi ?? 20;
  st.armor = pct(row?.armor ?? c.armor, fam?.armorPct);
  st.mainHand = { min: Math.max(1, Math.round(pct(c.dmg[0] * f, fam?.dmgPct))), max: Math.max(2, Math.round(pct(c.dmg[1] * f, fam?.dmgPct))), speedMs: c.speedMs || C.pet.swingMs };
  st.ap = Math.max(0, C.pet.apPerStr * st.str - 20);
  st.defense = 5 * level;
  st.weaponSkill = 5 * level;
  st.dodge = C.creature.dodge;
  st.crit = C.creature.crit;
  st.spellCrit = C.creature.crit;
  const u = makeUnit({ id: id ?? `${owner.id}:pet`, name: c.name, side: owner.side, kind: 'pet', level, base: st, power: 'mana', rotation });
  // A caster pet (the Imp: UnitClass mage in the dump) with spells to cast throws them and does not swing; a pet never crits spells otherwise.
  u.autoMelee = !(rotation.length && isCasterPet(content, c.id));
  u.owner = owner.id;
  u.creature = c;
  u.swingK = c.dmgK || 1;
  // A beast (no mana in the dump's pet stats, not a caster) runs on focus: Classic's pets have 100, Growl costs 15 of it.
  if (!isCasterPet(content, c.id) && (row?.mana ?? 0) <= 1) { u.power = 'focus'; u.pow = C.pet.focus.max; u.powMax = C.pet.focus.max; u.manaMax = 0; u.mana = 0; }
  else u.powMax = 0;
  // What the owner's talents give the pet (the effects with `to: 'pet'`, mods.ts): its stats, its spell modifiers and its procs.
  if (talents) {
    attachTalents(u, talents);
    recompute(u);
    u.hp = u.stats.hpMax;
  }
  return u;
}

/**
 * A shaman's totem as the fight plants it: the summon effect's creature (its life from the dump: nothing can hit it, but for a
 * `bait`: Stoneclaw's, whose passive pulses a threat at the foes and so draws their blows), at the
 * owner's level, on the owner's side, with the owner's spell power, healing, spell hit and spell crit (a documented
 * simplification: Classic's totems use their owner's bonuses, as the engine reads them at the plant). No weapon, no swing, no
 * regen, no rotation. Its id is `totem:<owner id>:<element>` (a re-drop reuses it) and its name the line's French name and the
 * owner's (« Totem incendiaire de X »).
 */
export function totemUnit(content: Content, owner: Unit, drop: TotemDrop): Unit {
  const sum = drop.spell.effects.find((e) => e.kind === 'summon');
  if (!sum || sum.kind !== 'summon' || sum.what !== 'totem') throw new Error(`${drop.spell.name} is not a totem`);
  const c = creatureOf(content, sum.creature);
  const st = blankStats();
  const os = owner.stats;
  st.hpMax = Math.max(1, c.hp[1]);
  st.sp = os.sp;
  st.spBySchool = { ...os.spBySchool };
  st.healing = os.healing;
  st.spellHit = os.spellHit;
  st.spellCrit = os.spellCrit;
  st.defense = 5 * owner.level;
  const name = `${lineOf(content, owner.cls as string, drop.spell.line).fr} ${ofOwner(owner.name)}`;
  const u = makeUnit({ id: `totem:${owner.id}:${drop.element}`, name, side: owner.side, kind: 'totem', level: owner.level, base: st, power: 'mana' });
  u.owner = owner.id;
  u.creature = c;
  // A totem's spells take the owner's modifiers (a talent that changes a totem spell, a spell power talent on its Attack): the same object, so the owner's charged auras too.
  if (owner.mods) u.mods = owner.mods;
  u.totemElement = drop.element;
  u.totemSpell = drop.totemSpell ?? undefined;
  u.totemSummon = drop.spell;
  u.bait = !!drop.totemSpell?.effects.some((e) => e.kind === 'aura' && e.aura === 'periodicTrigger' && e.spell != null && content.spells[e.spell]?.effects.some((x) => x.kind === 'threat'));
  u.autoMelee = false;
  u.powMax = 0;
  return u;
}
