import { lineOf, spellById } from '../../content/index.ts';
import type { ClassSpellLine, Content, SpellDef } from '../../content/types.ts';
import type { ClassId } from '../types.ts';
import { CONFIG } from '../config.ts';
import { lockEnd, spellLocked } from './lock.ts';
import { flagsOf, modded, modsOf, NO_MODS, type ModHolder } from './mods.ts';
import { closed, meleeHeld, shooter } from './range.ts';
import type { Fight, Form, Unit } from './types.ts';

/* Spells as a unit plays them: which rank, what it costs, whether it can be cast now, how long it takes. */

export const spellOf = (content: Content, id: number): SpellDef => spellById(content, id);

/**
 * The highest rank of a line a caster of that level may use: its trainer level is reached and, when `known` is given, the
 * spell is among the ids learned. Null when none.
 */
export function highestKnown(content: Content, cls: ClassId, line: string, known: ReadonlySet<number> | readonly number[] | null, level: number, talents?: Readonly<Record<number, number>>): SpellDef | null {
  return highestRankOf(content, lineOf(content, cls, line), known, level, talents);
}

/**
 * `highestKnown` for a line already in hand (a class's, or a demon's: content/index.ts petLines). `known` null is a person who knows every
 * rank their level allows (a partner, a member, an enemy player, a raid seat): a line a talent grants (`l.talent`) is then theirs only when
 * their `talents` (sim/talents.ts npcTalents) hold that talent. A hero's `known` set already says what they have learned.
 */
export function highestRankOf(content: Content, l: ClassSpellLine, known: ReadonlySet<number> | readonly number[] | null, level: number, talents?: Readonly<Record<number, number>>): SpellDef | null {
  if (!known && l.talent !== undefined && !talents?.[l.talent]) return null;
  const set = known ? (known instanceof Set ? known : new Set(known)) : null;
  for (let i = l.ranks.length - 1; i >= 0; i--) {
    const r = l.ranks[i];
    if (r.level <= level && (!set || set.has(r.id))) return spellById(content, r.id);
  }
  return null;
}

/** Every rank of a line the caster may use (`highestRankOf`'s rule), lowest first. */
export function knownRanks(content: Content, cls: ClassId, line: string, known: ReadonlySet<number> | readonly number[] | null, level: number): SpellDef[] {
  const l = lineOf(content, cls, line);
  const set = known ? (known instanceof Set ? known : new Set(known)) : null;
  return l.ranks.filter((r) => r.level <= level && (!set || set.has(r.id))).map((r) => spellById(content, r.id));
}

/**
 * The bits of a form in a spell's `stances` (a bit per SpellShapeshiftForm id − 1): cat is form 1, travel 3, bear 5, dire bear 8,
 * Battle Stance 17, Defensive 18, Berserker 19, stealth 30, Moonkin 31. A spell whose `stances` have none of these bits (the priest's and the
 * druid's caster spells carry other bits, Shadowform's and the like) is « stance-less ».
 */
export const FORM_BITS: Readonly<Record<Form, number>> = { none: 0, cat: 1, prowl: 1 | (1 << 29), travel: 4, bear: 16 | 128, battle: 1 << 16, defensive: 1 << 17, berserker: 1 << 18, stealth: 1 << 29,
  // Moonkin Form (form 31): Wrath, Starfire and the other caster spells of the dump carry its bit and `SpellDef.unshifted` (cast in the form, and out of any form).
  moonkin: 1 << 30,
};
const KNOWN_BITS = Object.values(FORM_BITS).reduce((a, b) => a | b, 0);
/** The forms of a beast: a stance-less spell is not cast in them. */
export const BEAST_FORMS: ReadonlySet<Form> = new Set(['bear', 'cat', 'prowl', 'travel']);
/** The forms a druid shifts out of for a Rebirth, a drink or a spell the form refuses: the beasts and Moonkin (Classic: StancesNot, and a drink needs no form). */
export const DRUID_FORMS: ReadonlySet<Form> = new Set(['bear', 'cat', 'prowl', 'travel', 'moonkin']);

const FORM_SPELLS = new WeakMap<Content, Map<string, readonly number[]>>();

/**
 * The spells a form spell triggers and the form keeps while it lasts (Moonkin Aura, 24907: a party aura). The passives the core casts on the shift
 * (CMaNGOS SpellAuras.cpp HandleShapeshiftBoosts: Moonkin Form (Passive) 24905, Dire Bear Form (Passive)…) are not here: they are the shapeshift
 * effect's `passives`, the unit's `formAuras` (stats.ts applyForm).
 */
export function formSpellIds(content: Content, form: Form): readonly number[] {
  if (form === 'none') return [];
  let byForm = FORM_SPELLS.get(content);
  if (!byForm) FORM_SPELLS.set(content, (byForm = new Map()));
  let ids = byForm.get(form);
  if (!ids) {
    const out = new Set<number>();
    for (const s of Object.values(content.spells)) {
      if (!s.effects.some((e) => e.kind === 'shapeshift' && e.form === form)) continue;
      for (const e of s.effects) if (e.kind === 'trigger') out.add(e.spell);
    }
    byForm.set(form, (ids = [...out]));
  }
  return ids;
}

/** A Rejuvenation or a Regrowth (family 7, flags 0x50): the heals over time Swiftmend consumes (CMaNGOS ClassScripts/Druid.cpp, EffectHeal). */
export const feedsSwiftmend = (spell: SpellDef): boolean => spell.family === 7 && (flagsOf(spell) & 0x50n) !== 0n;

/** A form no foe sees: a rogue's Stealth, a druid's Prowl. Its first spell ends it (fight.ts unstealth). */
export const isHidden = (form: Form): boolean => form === 'stealth' || form === 'prowl';

/** The form a hidden unit is left in once it is seen: a prowling druid is still a cat. */
export const afterHiding = (form: Form): Form => (form === 'prowl' ? 'cat' : 'none');

/** A spell that brings the fallen back in the fight (Rebirth). */
export const isRez = (spell: SpellDef): boolean => spell.effects.some((e) => e.kind === 'resurrect');

/** A spell that lays a Soulstone. */
export const isStone = (spell: SpellDef): boolean => spell.effects.some((e) => e.kind === 'aura' && e.aura === 'soulstone');

/** A spell's category cooldown: a battle rez's is the config's, any other's the dump's. */
export const categoryMsOf = (spell: SpellDef): number => (isRez(spell) || isStone(spell) ? CONFIG.combat.rezCooldownMs : (spell.categoryMs ?? 0));

/**
 * Whether the unit's form lets the spell be cast: a shapeshift spell always; a spell with form bits only in a form that has
 * one (Charge in Battle Stance, Whirlwind in Berserker, Ambush in stealth, Claw in cat form); a stance-less spell anywhere but
 * in a beast form (a stance or stealth lets it through), but for Rebirth, which the druid shifts out for (fight.ts startCast).
 * Units with no class (creatures, pets) are not gated.
 */
export function formAllows(unit: Unit, spell: SpellDef): boolean {
  if (!unit.cls) return true;
  // An aura that shuts a school (Shadowform: no holy spell) shuts it to its holder.
  if (spell.school !== 'physical' && unit.auras.some((a) => a.spell.blocksSchool === spell.school) && !spell.effects.some((e) => e.kind === 'shapeshift')) return false;
  return formAllowsSpell(unit.form, spell);
}

/** `formAllows` for a form alone (the action bar shows only the lines the hero's form lets them cast: ui/spellbook-model.ts). */
export function formAllowsSpell(form: Form, spell: SpellDef): boolean {
  // CMaNGOS SpellMgr.cpp GetErrorAtShapeshiftedCast: a form named in `StancesNot` refuses the spell first (Healing Touch in Moonkin Form),
  // a shapeshift included; a Rebirth is the druid's to cast by leaving the form (fight.ts startCast).
  const isRebirth = spell.effects.some((e) => e.kind === 'resurrect');
  if (spell.stancesNot && (spell.stancesNot & FORM_BITS[form]) !== 0 && !isRebirth) return false;
  if (isRebirth || spell.effects.some((e) => e.kind === 'shapeshift')) return true;
  if (spell.onlyStealthed && !isHidden(form)) return false;
  const needs = spell.stances & KNOWN_BITS;
  // A spell with stances needs one of them, but for those flagged ALLOW_WHILE_NOT_SHAPESHIFTED (`unshifted`: Wrath, Starfire), cast out of any form.
  if (needs !== 0) return (needs & FORM_BITS[form]) !== 0 || (form === 'none' && !!spell.unshifted);
  return !BEAST_FORMS.has(form);
}

/**
 * Points of the spell's power it costs this unit (mana: `cost` + `costPct` of the class's base mana; rage and energy as given), after the
 * unit's cost modifiers (talents: a percent and a flat, `mods.ts`).
 */
export function cost(unit: Pick<Unit, 'level' | 'baseMana' | 'spirit'> & ModHolder, spell: SpellDef): number {
  // A spirit (Spirit of Redemption) casts for no mana.
  if (unit.spirit) return 0;
  const lv = spell.maxLevel > 0 ? Math.min(unit.level, spell.maxLevel) : unit.level;
  const own = spell.cost + spell.costPerLevel * Math.max(0, lv - spell.spellLevel);
  if (spell.healthCost) return 0;
  const c = Math.max(0, own + (spell.costPct * unit.baseMana) / 100);
  if (!unit.mods) return c;
  const m = modsOf(unit, spell);
  return m === NO_MODS ? c : Math.max(0, modded(c, m.costPct, m.costFlat));
}

/** The life a spell costs (Bloodrage: a share of the caster's life). */
export const healthCost = (unit: Unit, spell: SpellDef): number => (spell.healthCost && spell.costPct > 0 ? Math.floor((spell.costPct * unit.stats.hpMax) / 100) : 0);

/** The unit's pool for a power type: mana, or its rage/energy when that is the fight's power. Null when it has none. */
export function poolOf(unit: Unit, power: SpellDef['power']): number | null {
  if (power === 'mana') return unit.manaMax > 0 ? unit.mana : null;
  return unit.power === power ? unit.pow : null;
}

/**
 * The spell's cast time in ms before haste, after the unit's modifiers (Improved Fireball: −100 ms a rank; Presence of Mind: −100 %, which
 * leaves a cast of 10 s or more alone, as CMaNGOS does). 0 when the spell is instant for that unit.
 */
export function castMsOf(unit: ModHolder | null | undefined, spell: SpellDef): number {
  const base = spell.castMs;
  if (base <= 0 || !unit?.mods) return base > 0 ? base : 0;
  const m = modsOf(unit, spell);
  if (m === NO_MODS) return base;
  const pct = m.castPct <= -100 && base >= 10000 ? 0 : m.castPct;
  return Math.max(0, Math.round(modded(base, pct, m.castMs)));
}

/** Cast time in ms, after the unit's cast time modifiers and its haste to casting. */
export const castTime = (unit: Unit, spell: SpellDef): number => {
  const ms = castMsOf(unit, spell);
  return ms > 0 ? (ms * unit.stats.castSlow) / Math.max(0.2, 1 + unit.stats.castSpeed) : 0;
};

/**
 * How full the cast bar is at `now`, 0..1: a cast fills up to its landing, a channel drains to its end. It is read back from the end
 * (`until`) and the cast's full time, so a hit that delays a cast or cuts a channel (pushback.ts) steps it back. With no `full` (the
 * zone's own casts: a tame, a poison), the full time is `until - start`.
 */
export function castProgress(c: { start: number; until: number; full?: number; channel?: boolean }, now: number): number {
  const full = c.full ?? c.until - c.start;
  const left = full > 0 ? (c.until - now) / full : 0;
  return Math.max(0, Math.min(1, c.channel ? left : 1 - left));
}

/** An instant spell: no cast time and no channel (Life Tap, a stance): the global cooldown is all it holds the caster for, with no cast bar. */
export const isInstant = (spell: SpellDef): boolean => spell.castMs <= 0 && !(spell.channelMs && spell.channelMs > 0);

/** `isInstant` for a caster: a talent can make a cast instant (Presence of Mind). With no unit, the spell's own. */
export const isInstantFor = (unit: ModHolder | null | undefined, spell: SpellDef): boolean => castMsOf(unit, spell) <= 0 && !(spell.channelMs && spell.channelMs > 0);

/** A cooldown of the spell (its own, its category's) after the unit's cooldown modifiers. */
export const modCooldown = (unit: ModHolder, spell: SpellDef, base: number): number => {
  if (base <= 0 || !unit.mods) return base;
  const m = modsOf(unit, spell);
  return m === NO_MODS ? base : Math.max(0, Math.round(modded(base, m.cdPct, m.cdMs)));
};

/** The spell's own cooldown for the unit, after its cooldown modifiers. */
export const ownCooldownMs = (unit: ModHolder, spell: SpellDef): number => modCooldown(unit, spell, spell.cooldownMs);

/** The spell's category cooldown for the unit (`categoryMsOf`, after its cooldown modifiers). */
export const categoryCooldownMs = (unit: ModHolder, spell: SpellDef): number => modCooldown(unit, spell, categoryMsOf(spell));

/** The longer of the two: what the tooltip, the bar and the estimate call the spell's cooldown. */
export const cooldownMs = (unit: ModHolder, spell: SpellDef): number => Math.max(ownCooldownMs(unit, spell), categoryCooldownMs(unit, spell));

/**
 * The duration of the aura a cast of the spell leaves (its channel apart): `durationMs` and the combo points' part, after the caster's duration
 * modifiers (flat ms, then percent). A permanent spell or a spell with no duration is left as it is.
 */
export function durationMs(unit: ModHolder, spell: SpellDef, combo = 0): number {
  const base = spell.durationMs + (spell.durationPerCombo ?? 0) * combo;
  if (base <= 0 || !unit.mods) return base;
  const m = modsOf(unit, spell);
  return m === NO_MODS ? base : Math.max(0, Math.round(modded(base, m.durPct, m.durMs)));
}

/** The GCD a spell starts (its own, or the config's when the dump gives none and it is not marked off the GCD). */
export const gcdOf = (spell: SpellDef): number => spell.gcdMs;

/**
 * The window a reactive spell reads (Overpower after the target's dodge, Revenge after one of ours: `Unit.reactive`), or null when
 * none is open at `now`. Open from the blow to `CONFIG.combat.conditions.reactiveMs` after it; `from` (when the person has noticed it) is the rotation's to read.
 */
export function reactiveWindow(unit: Pick<Unit, 'reactive'>, spell: Pick<SpellDef, 'reactive'>, now: number): { on?: string; from: number; until: number } | null {
  const w = spell.reactive === 'dodged' ? unit.reactive?.dodged : spell.reactive === 'defended' ? unit.reactive?.defended : undefined;
  return w && now < w.until ? w : null;
}

/** Whether the window of a reactive spell is open (the cell lights, `canCast` allows it). */
export const reactiveOpen = (unit: Pick<Unit, 'reactive'>, spell: Pick<SpellDef, 'reactive'>, now: number): boolean => reactiveWindow(unit, spell, now) !== null;

/** The combo points the unit has on this target (Classic keeps them on the foe they were built on): 0 on any other, or with no target. */
export const pointsOn = (unit: Unit, target: Unit | null | undefined): number => (target && unit.comboOn === target.id ? unit.combo : 0);

/**
 * Why a spell cannot be cast now, apart from its cooldowns and the global cooldown (the action bar's sweeps show those): the
 * form, the gear (a shield spell with no shield, a dagger spell with no dagger in the main hand), the window of a reactive spell (Overpower, Revenge: not open), the points of a finisher, the power, the life a spell costs, the
 * range, a silence or a school's lock, or a swing already queued. Null when none holds.
 */
export type CastBlock = 'form' | 'gear' | 'reactive' | 'combo' | 'power' | 'health' | 'range' | 'lock' | 'swing';

/**
 * The first check of `canCast` (its order) that fails, as a reason; no random draw, no change. `foe`: when given (the bar's
 * reading), a finisher's points are those held on that foe (`pointsOn`: points built on another monster are no use here);
 * `canCast` leaves it out and reads `unit.combo` as it always did.
 */
export function castBlock(unit: Unit, spell: SpellDef, fight: Fight, ignorePower = false, foe?: Unit | null): CastBlock | null {
  const now = fight.now;
  if (!formAllows(unit, spell)) return 'form';
  if (spell.needsShield && unit.shield === false) return 'gear';
  if (spell.needsDagger && unit.dagger === false) return 'gear';
  if (spell.reactive && !reactiveOpen(unit, spell, now)) return 'reactive';
  // A silence, or the lock of its school an interrupt left (lock.ts): the physical school is never locked.
  if (spellLocked(unit, spell, now)) return 'lock';
  if (spell.comboReq && (foe === undefined ? unit.combo : pointsOn(unit, foe)) < 1) return 'combo';
  // The next-swing skill (Heroic Strike): one already queued is « swing »; no melee chain to carry it (a hunter who is not closed on, anyone not in melee) is « range ».
  if (spell.onNextSwing) {
    if (unit.queuedSwing) return 'swing';
    if (shooter(unit) ? !closed(fight, unit) : !unit.autoMelee) return 'range';
  }
  // The hunter's dead zone (range.ts): no shot or sting at a monster that is on him, no melee skill at one that is not.
  if (spell.minRange > 0 && closed(fight, unit)) return 'range';
  if (shooter(unit) && spell.dmgClass === 'melee' && !closed(fight, unit)) return 'range';
  // A rooted unit does not walk: a melee spell needs someone already at it (range.ts meleeReach). Its other casts go on.
  if (spell.dmgClass === 'melee' && meleeHeld(fight, unit)) return 'range';
  const hc = healthCost(unit, spell);
  if (hc > 0 && unit.hp <= hc) return 'health';
  if (!ignorePower && !spell.healthCost) {
    const pool = poolOf(unit, spell.power);
    const c = cost(unit, spell);
    if (c > 0 && (pool === null || pool < c)) return 'power';
    if (c === 0 && spell.power !== 'mana' && pool === null && !spell.effects.some((e) => e.kind === 'shapeshift')) return 'power';
  }
  return null;
}

/**
 * Whether the unit may start the spell now: alive and free (checked by the caller), form, cooldowns, GCD, power, combo
 * points for a finisher, the lock of a stun, and — for an on-next-swing spell — a melee chain to carry it. The checks other
 * than the cooldowns and the GCD are `castBlock`'s.
 */
export function canCast(unit: Unit, spell: SpellDef, fight: Fight, ignorePower = false): boolean {
  const now = fight.now;
  if ((unit.cds.get(spell.id) ?? 0) > now) return false;
  if (spell.category && (unit.catCds.get(spell.category) ?? 0) > now) return false;
  if (spell.gcdMs > 0 && unit.gcdUntil > now) return false;
  return castBlock(unit, spell, fight, ignorePower) === null;
}

/** The earliest time the spell's cooldown, category cooldown and GCD all allow it (now when none holds it). */
export function readyAt(unit: Unit, spell: SpellDef, now: number): number {
  let t = now;
  const cd = unit.cds.get(spell.id) ?? 0;
  if (cd > t) t = cd;
  if (spell.category) { const c = unit.catCds.get(spell.category) ?? 0; if (c > t) t = c; }
  if (spell.gcdMs > 0 && unit.gcdUntil > t) t = unit.gcdUntil;
  const lock = lockEnd(unit, spell);
  if (lock > t) t = lock;
  return t;
}

export const DEFAULT_GCD = CONFIG.combat.gcdMs;
