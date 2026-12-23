import { petLines } from '../../content/index.ts';
import { isEliteRank, SCHOOLS, type Content, type School, type SpellDef, type SpellEffectDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import type { ClassId } from '../types.ts';
import { crowdOf, crowdSpell, findAura, findRival, groupRulesOf } from './auras.ts';
import { areaOf, reach } from './area.ts';
import { sameGroup } from './group.ts';
import { matches } from './mods.ts';
import { pointsRange } from './damage.ts';
import { reactMs } from './lock.ts';
import { damageImmune, reflectable, reflectChance, refusesAura, refusesEffect, refusesSpell, refusesTaunt, type Seen, type SideOf } from './immunity.ts';
import { isPlayerFoe } from './threat.ts';
import { drCategoryOf, drImmune, isPvp } from './diminishing.ts';
import { canCast, cost, feedsSwiftmend, highestKnown, highestRankOf, isHidden, knownRanks, isRez, isStone, pointsOn, poolOf, reactiveWindow } from './spells.ts';
import type { Aura, ConditionKind, Fight, Resolved, Unit } from './types.ts';

/*
 * The rotation: a bar of up to ten lines in priority order, each at its highest known rank, each with a built-in condition
 * (what a player would check before pressing it). The first entry that can be cast and whose condition holds is cast.
 */

const Cn = CONFIG.combat.conditions;

/**
 * Whether a short dot is the point of its spell: worth more over its ticks than the blow that lays it (Rake, unlike the small
 * burn a Fireball leaves): recast while it runs, it would only pay the blow again.
 */
function dotOutweighs(spell: SpellDef, dot: Extract<SpellEffectDef, { kind: 'aura' }>, blows: ReadonlyArray<Extract<SpellEffectDef, { kind: 'damage' }>>): boolean {
  const mean = (e: { min: number; max: number }): number => (e.min + e.max) / 2;
  const ticks = Math.floor(spell.durationMs / Math.max(1, dot.periodMs ?? spell.durationMs));
  return mean(dot) * ticks >= blows.reduce((n, b) => n + mean(b), 0);
}

/** The conditions of the emergency spells a present player can cast by hand (hand.ts): a defensive, a Blessing of Protection, an Innervate. */
export const EMERGENCY_CONDS: readonly ConditionKind[] = ['defensive', 'protect', 'manaGift'];

/** The condition kind of a spell, read from its effects (see the module comment for the table). */
export function conditionOf(spell: SpellDef): ConditionKind {
  // An active racial's condition is the config's, by its name (Blood Fury, War Stomp, Stoneform…).
  if (spell.racial) { const c = CONFIG.racials.conditions[spell.line]; if (c) return c; }
  // (A blow kept up for the debuff its caster's talent lays: Scorch's Fire Vulnerability.)
  if (spell.line in CONFIG.combat.debuffLines) return 'refresh';
  const fx = spell.effects;
  const has = (k: SpellEffectDef['kind']): boolean => fx.some((e) => e.kind === k);
  const auras = fx.filter((e): e is Extract<SpellEffectDef, { kind: 'aura' }> => e.kind === 'aura');
  const dmg = fx.filter((e): e is Extract<SpellEffectDef, { kind: 'damage' }> => e.kind === 'damage');
  const onEnemy = auras.filter((a) => a.target === 'enemy' || a.target === 'enemies');
  const friendly = auras.filter((a) => a.target === 'self' || a.target === 'ally' || a.target === 'party' || a.target === 'pet');
  if (CONFIG.combat.behindLines.includes(spell.line as never)) return 'behind';
  if (has('resurrect')) return 'rez';
  // The Voidwalker's Sacrifice (an absorb on its master and its own death) and the Felhunter's Devour Magic (a magic buff off an enemy): the demons' own lines, by their effects.
  if (has('selfKill')) return 'sacrifice';
  if (fx.some((e) => e.kind === 'dispel' && e.type === 'magic' && e.target === 'enemy')) return 'devour';
  // The talent-data lines (their conditions, rotation.ts `pick`): a drain or a burn of mana is for a foe that has some; a ward is for the school a foe deals;
  // Amplify and Dampen Magic are chosen by what the foes deal; a Blessing of Protection is for a friend in danger; Berserker Rage answers a fear.
  if (fx.some((e) => e.kind === 'powerBurn' && e.power === 'mana') || auras.some((a) => a.aura === 'manaLeech' && a.target === 'enemy')) return 'manaFoe';
  if (auras.some((a) => a.aura === 'reflect' && a.target === 'self')) return 'ward';
  if (auras.some((a) => a.aura === 'damageTakenFlat' && a.target === 'ally') && auras.some((a) => a.aura === 'healingTakenFlat' && a.target === 'ally')) return 'magicBuff';
  if (auras.some((a) => a.aura === 'pacify' && a.target === 'ally')) return 'protect';
  if (spell.purgesImmune && auras.length > 0 && auras.every((a) => a.aura === 'immuneMechanic' && a.target === 'self')) return 'breakFree';
  if (has('resetCooldowns')) return 'reset';
  // A modifier on oneself (Cold Blood: the next strike crits; Nature's Swiftness, Presence of Mind, Arcane Power): a spell for the moment it is needed,
  // not a buff to keep up (rotation.ts `charged`).
  if (auras.some((a) => a.aura === 'spellMod' && a.target === 'self')) return 'charged';
  if (auras.some((a) => a.aura === 'soulstone')) return 'stone';
  if (spell.execute) return 'execute';
  if (spell.reactive) return 'reactive';
  if (spell.comboReq) return 'finisher';
  if (has('shapeshift')) return 'form';
  if (has('taunt')) return 'taunt';
  if (has('lifeTap')) return 'lifeTap';
  if (has('petTap')) return 'petTap';
  // Evocation drinks its caster's mana; Innervate (the same aura on an ally) is a gift to whoever runs lowest.
  // The rogue's Adrenaline Rush (a faster energy regen): cast when the energy runs low, as a drink of energy.
  if (auras.some((a) => a.aura === 'manaRegenPct' && a.misc === 3 && a.target === 'self')) return 'energize';
  if (auras.some((a) => a.aura === 'manaRegenPct')) return auras.some((a) => a.aura === 'manaRegenPct' && a.target !== 'self') ? 'manaGift' : 'evocation';
  if (has('judgement')) return 'always';
  // Tranquilizing Shot: a dispel of an enrage laid on a foe (the Frenzy a creature casts on itself), cast on a foe that holds one.
  if (fx.some((e) => e.kind === 'dispel' && e.type === 'enrage' && (e.target === 'enemy' || e.target === 'enemies'))) return 'enrage';
  if (has('interrupt')) return 'interrupt';
  // A silence and nothing else laid on a foe (the priest's Silence) is a kick: cast on one that is casting.
  if (fx.length && fx.every((e) => e.kind === 'aura' && e.aura === 'silence' && e.target === 'enemy')) return 'interrupt';
  if (crowdSpell(spell) && (spell.morph ? spell.breaksOnDamage : true)) return 'cc';
  // Fear (one fear on a foe, no damage: Death Coil has damage, Psychic Scream is an area): cast on a foe that is not the focus, as a sheep is.
  if (fx.some((e) => e.kind === 'aura' && e.aura === 'fear' && e.target === 'enemy') && !fx.some((e) => e.kind === 'aura' && e.aura === 'fear' && e.target === 'enemies') && !fx.some((e) => e.kind === 'damage' || e.kind === 'weapon')) return 'fear';
  if (fx.length && fx.every((e) => (e.kind === 'threat' && e.amount < 0) || e.kind === 'dropThreat')) return 'shed';
  if (has('energize') && fx.every((e) => e.kind === 'energize' || e.kind === 'trigger')) return 'energize';
  if (spell.onNextSwing || CONFIG.combat.dumpLines.includes(spell.line as never)) return 'powerRich';
  if (dmg.some((e) => e.chain && e.chain > 1) || CONFIG.combat.cleaveLines.includes(spell.line as never)) return 'chain';
  // Whirlwind: a weapon blow on the foes around, worth casting on one (Classic's fury warrior: Bloodthirst, Whirlwind, then Heroic Strike), unlike a spell that is only an area.
  if (!dmg.some((e) => e.aoe) && fx.some((e) => e.kind === 'weapon') && spell.dmgClass === 'melee' && spell.range === 0 && !spell.onNextSwing) return 'strike';
  if (dmg.some((e) => e.aoe) || auras.some((a) => a.aura === 'dot' && a.target === 'enemies')) return 'aoe';
  // Sweeping Strikes: its blows strike a second foe, so it is worth its rage only with another foe up (the chain rule's).
  if (auras.some((a) => a.aura === 'sweeping')) return 'chain';
  if (has('heal') || auras.some((a) => a.aura === 'hot')) return 'heal';
  if (auras.some((a) => a.aura === 'absorb' && a.target !== 'self')) return 'shield';
  // (An immunity to every school laid on oneself is the emergency button too: Ice Block, Divine Shield.)
  if (friendly.length && (friendly.reduce((m, a) => (a.target === 'self' && (a.aura === 'immuneSchool' || a.aura === 'immuneDamage') ? m | (a.misc ?? 0) : m), 0) & 127) === 127) return 'defensive';
  // (A self-buff of life alone is a defensive too: Last Stand.)
  if (friendly.length && friendly.every((a) => ['dodge', 'damageTakenPct', 'absorb', 'block', 'parry', 'hpPct'].includes(a.aura))) return 'defensive';
  // (A drain or a dot on a foe that holds a self trigger of its own, Drain Soul's, is the dot to keep up, not a buff.)
  const dotWithTrigger = onEnemy.some((a) => a.aura === 'dot') && friendly.every((a) => a.aura === 'procTrigger');
  if (friendly.length && !dotWithTrigger && !dmg.length && !has('weapon') && spell.durationMs + (spell.permanent ? 1 : 0) > 0) return 'buff';
  // A channelled drain that heals its caster (Drain Life) is a heal for oneself, not a dot to keep up (2026-11-07, the owner: « use in case of needing of heal »).
  if ((spell.channelMs ?? 0) > 0 && onEnemy.some((a) => a.aura === 'dot' && a.leech)) return 'drain';
  if (onEnemy.some((a) => a.aura === 'dot' && (spell.durationMs >= CONFIG.combat.conditions.dotMainMs || !dmg.length || dotOutweighs(spell, a, dmg))) || (onEnemy.length && !dmg.length && spell.durationMs >= 1000)) return 'refresh';
  return 'always';
}

/**
 * The lines of a bar at the highest rank each: for every line, the best rank of the class that the level allows and the
 * known set holds. A line with no known rank is `null` (the bar keeps its slot).
 */
export function resolveRotation(content: Content, cls: ClassId, lines: readonly string[], known: ReadonlySet<number> | readonly number[] | null, level: number, talents?: Readonly<Record<number, number>>): Array<Resolved | null> {
  return lines.map((line) => {
    const spell = highestKnown(content, cls, line, known, level, talents);
    if (!spell) return null;
    const cond = conditionOf(spell);
    // (A direct heal keeps its lower ranks: a healer casts the one that covers what is missing, `healRank`.)
    const ranks = cond === 'heal' && directHeal(spell) ? knownRanks(content, cls, line, known, level) : null;
    return ranks && ranks.length > 1 ? { line, spell, cond, ranks } : { line, spell, cond };
  });
}

/**
 * A demon's rotation (content.petSpells): each line at the highest rank the owner's level allows (a pet learns at its owner's
 * level), in the dump's priority order, with its built-in condition. Empty for a creature with no lines; a hunter's beast has Growl alone.
 */
export function petRotation(content: Content, creatureId: string, level: number): Resolved[] {
  const out: Resolved[] = [];
  for (const line of petLines(content, creatureId)) {
    const spell = highestRankOf(content, line, null, level);
    if (spell) out.push({ line: line.line, spell, cond: conditionOf(spell) });
  }
  return out;
}

/**
 * A hunter's beast's rotation (content.hunterPets): the general abilities (Growl, Cower), then its family's own, each at the highest rank
 * its level allows, with its built-in condition.
 */
export function hunterPetRotation(content: Content, creatureId: string, level: number): Resolved[] {
  const hp = content.hunterPets;
  const tame = content.creatures[creatureId]?.tame;
  const fam = tame ? hp?.families[String(tame.family)] : undefined;
  if (!hp || !fam) return petRotation(content, creatureId, level);
  const out: Resolved[] = [];
  for (const line of [...hp.general, ...fam.lines]) {
    const spell = highestRankOf(content, line, null, level);
    if (spell) out.push({ line: line.line, spell, cond: conditionOf(spell) });
  }
  return out;
}

/** A rotation without the empty slots. */
export const compact = (rot: ReadonlyArray<Resolved | null>): Resolved[] => rot.filter((r): r is Resolved => !!r);

/**
 * The foes in the order the party takes them: the encounter script's `focusRank` (the Flamewaker Healers before the Elites), its `notTarget`
 * boss (Majordomo, whom the party cannot kill: the eight adds are the win) last, else the fight's own order.
 */
function focusOrder(fight: Fight): Unit[] {
  const enc = fight.encounter;
  const script = enc?.script;
  if (!enc || !script || (!script.focusRank && !script.notTarget)) return fight.foes;
  const rank = (f: Unit): number => (script.notTarget && enc.bosses.includes(f) ? 1000 : (script.focusRank?.(fight, f) ?? 0));
  return fight.foes
    .map((f, i) => ({ f, i, r: rank(f) }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.f);
}

/** The first living foe: whom the party focuses. */
export function focusFoe(fight: Fight): Unit | null {
  // (A foe turned into a sheep is left alone while another lives: the party would only break the spell. With only sheep left, it is the focus.)
  const fair = (f: Unit): boolean => f.alive && !isHidden(f.form) && !crowdOf(f) && !f.auras.some((a) => a.kind === 'fear') && !f.away;
  if (fight.focus) {
    const f = fight.units.get(fight.focus);
    if (f && fair(f)) return f;
  }
  const order = focusOrder(fight);
  for (const f of order) if (fair(f)) return f;
  if (fight.focus) {
    const f = fight.units.get(fight.focus);
    if (f?.alive && !isHidden(f.form) && !f.away) return f;
  }
  for (const f of order) if (f.alive && !isHidden(f.form) && !f.away) return f;
  return null;
}

/**
 * The school a party unit's damage is of, to know which foe it can hurt (`focusFor`): physical for a unit that swings a melee weapon or shoots a
 * ranged one (a hunter), else the school of the first damage its rotation holds (a direct damage, a weapon blow, a damage over time), else physical.
 */
export function damageSchoolOf(unit: Unit): School {
  if (unit.autoMelee || (unit.cls === 'Chasseur' && unit.stats.ranged)) return 'physical';
  for (const r of unit.rotation) {
    for (const e of r.spell.effects) {
      if (e.kind === 'damage') return e.school;
      if (e.kind === 'weapon') return r.spell.school;
      if (e.kind === 'aura' && e.aura === 'dot') return e.school ?? r.spell.school;
    }
  }
  return 'physical';
}

/** Whether the creature's own SchoolImmuneMask (`CreatureDef.schoolImmune`) holds the school: it takes none of its damage. */
const refusesSchool = (f: Unit, school: School): boolean => ((f.creature?.schoolImmune ?? 0) & (1 << SCHOOLS.indexOf(school))) !== 0;

/**
 * The foe a party unit goes for when it has none of its own: the focus, unless the focus refuses the unit's school (a creature's own mask: Vek'nilash
 * takes only the physical and the holy, Vek'lor no physical) and another living foe would take it, which is then the first such one. The same rule
 * for the hero, a partner and a pet; a fight with no foe that has a mask never reaches the school.
 */
function focusFor(unit: Unit, fight: Fight): Unit | null {
  const f = focusFoe(fight);
  if (!f?.creature?.schoolImmune) return f;
  const school = damageSchoolOf(unit);
  if (!refusesSchool(f, school)) return f;
  for (const o of fight.foes) {
    if (o !== f && o.alive && !isHidden(o.form) && !crowdOf(o) && !o.away && !refusesSchool(o, school)) return o;
  }
  return f;
}

/**
 * Whom a party unit fights: the focus (or the first foe that takes its damage, `focusFor`); a raid's tank (Fight.shareTanks) the monster it holds,
 * or, that one dead, a monster that has got loose on someone who is no tank, or the focus.
 */
export function foeOf(unit: Unit, fight: Fight): Unit | null {
  if (fight.versus && unit.side === 'party' && (unit.kind === 'mate' || unit.kind === 'hero' || unit.kind === 'pet')) return versusFoe(unit, fight);
  const foe = wantedFoe(unit, fight);
  const reach = fight.encounter?.script.reachable;
  if (!reach || !foe || reach(fight, unit, foe)) return foe;
  // (A script says the unit cannot act on that foe now: the first other living foe it can reach, else none.)
  for (const o of fight.foes) if (o !== foe && o.alive && !o.away && reach(fight, unit, o)) return o;
  return null;
}

/**
 * Whom a party player fights in a versus fight, the enemy players' rule seen from the other side (threat.ts playerTarget): the foe's healer
 * standing, else the foe who dealt this unit the most damage (a tie goes to the first in foe order), else the first foe standing. A pet follows its owner.
 */
export function versusFoe(unit: Unit, fight: Fight): Unit | null {
  if (unit.kind === 'pet' && unit.owner) {
    const owner = fight.units.get(unit.owner);
    if (owner?.alive && owner.side === unit.side) return versusFoe(owner, fight);
  }
  const free = fight.foes.some((f) => f.alive && !f.away && !isHidden(f.form) && f.kind !== 'totem' && !crowdOf(f));
  let first: Unit | null = null;
  let best: Unit | null = null;
  let bv = 0;
  // (A unit the rules put first, in a versus fight, before the healer rule.)
  if (fight.versus) for (const f of fight.foes) if (f.prey && f.kind !== 'pet' && f.alive && !f.away && !isHidden(f.form) && f.kind !== 'totem' && !(free && crowdOf(f))) return f;
  for (const f of fight.foes) {
    if (!f.alive || f.away || isHidden(f.form) || f.kind === 'totem' || (free && crowdOf(f))) continue;
    if (f.role === 'heal' && f.kind !== 'pet') return f;
    first ??= f.kind === 'pet' ? null : f;
    const v = unit.dmgFrom?.get(f.id) ?? 0;
    if (v > bv) { bv = v; best = f; }
  }
  return best ?? first ?? fight.foes.find((f) => f.alive && !f.away && !isHidden(f.form) && f.kind !== 'totem') ?? null;
}

function wantedFoe(unit: Unit, fight: Fight): Unit | null {
  if (unit.holds === undefined) {
    const focus = focusFor(unit, fight);
    return fight.encounter?.script.aim?.(fight, unit, focus) ?? focus;
  }
  const held = unit.holds ? fight.units.get(unit.holds) : undefined;
  if (held?.alive && !held.away) return held;
  for (const f of fight.foes) {
    if (!f.alive || !f.target) continue;
    const on = fight.units.get(f.target);
    if (on && on.role !== 'tank') return f;
  }
  return focusFor(unit, fight);
}

/**
 * Whom a druid's Rebirth goes to: a fallen tank, else a fallen healer, else the fallen DPS who dealt the most. Never a pet, someone
 * away at the keyboard, a Soulstone's holder about to stand, or a body another druid's Rebirth is already on its way to.
 * (`pick` leaves it to a druid whom no monster targets: the caster holds none.)
 */
export function rezTarget(fight: Fight): Unit | null {
  const coming = new Set(fight.party.flatMap((u) => (u.casting && isRez(u.casting.spell) ? [u.casting.target] : [])));
  const down = fight.party.filter((u) => !u.alive && !u.left && !u.idle && !u.rising && !u.spirit && u.kind !== 'pet' && !coming.has(u.id));
  const pick = down.find((u) => u.role === 'tank') ?? down.find((u) => u.role === 'heal');
  if (pick) return pick;
  let best: Unit | null = null;
  for (const u of down) if (u.role === 'dps' && (!best || u.meter.dealt > best.meter.dealt)) best = u;
  return best;
}

/**
 * Whom a warlock lays a Soulstone on, Rebirth's order: a tank with none, else a healer, else themselves, else another DPS (never a
 * pet or someone away). Nobody while one of theirs is still on someone: one stone per warlock. Alone with no one else in the
 * fight, nobody either: their fall is the wipe, and nobody stands from that.
 */
export function stoneTarget(unit: Unit, fight: Fight): Unit | null {
  const players = fight.party.filter((u) => u.kind !== 'pet');
  if (players.length < 2 || players.some((u) => u.auras.some((a) => a.kind === 'soulstone' && a.by === unit.id))) return null;
  const coming = new Set(fight.party.flatMap((u) => (u.casting && isStone(u.casting.spell) ? [u.casting.target] : [])));
  const free = players.filter((u) => u.alive && !u.idle && !coming.has(u.id) && !u.auras.some((a) => a.kind === 'soulstone'));
  return free.find((u) => u.role === 'tank') ?? free.find((u) => u.role === 'heal') ?? (free.includes(unit) ? unit : (free[0] ?? null));
}

const frac = (u: Unit): number => u.hp / Math.max(1, u.stats.hpMax);

/** A unit's own side: the party for a party unit, the foes for a foe-side unit (an enemy player: its allies are the foes, never the party). */
export const alliesOf = (u: Unit, fight: Fight): Unit[] => (u.side === 'party' ? fight.party : fight.foes);

/** Living units of the caster's side (the targets a healer or buffer considers). */
const friends = (u: Unit, fight: Fight): Unit[] => alliesOf(u, fight).filter((x) => x.alive);

/**
 * Whether the enemies are hitting this unit, or it is the tank of the group: it takes the early heals. A party unit is hit by
 * the foes that target it; a foe-side player is « hit » when it is the party's focus (the party has no per-unit target).
 */
const tanked = (fight: Fight, u: Unit): boolean =>
  (u.role === 'tank' && u.kind !== 'pet') || (u.side === 'party' ? fight.foes.some((f) => f.alive && f.target === u.id) : focusFoe(fight) === u);

/** The living friend (of the caster's side) with the lowest life share. */
function lowest(fight: Fight, caster: Unit, ok: (u: Unit) => boolean = () => true, share: (u: Unit) => number = frac): Unit | null {
  let best: Unit | null = null;
  let bv = Infinity;
  for (const u of alliesOf(caster, fight)) {
    if (!u.alive || !ok(u)) continue;
    const v = share(u);
    if (v < bv) { bv = v; best = u; }
  }
  return best;
}

const Hv = CONFIG.combat.heal;
const lerpPair = (pair: readonly [number, number], mastery: number): number => pair[0] + (pair[1] - pair[0]) * (Math.min(100, Math.max(0, mastery)) / 100);

/**
 * The life a healer expects to be on the way to `t`: the direct heals other casters of its side are casting at it (their expected amount) and the ticks
 * every caster's heals over time on it have left. Raw, before the healer's Maitrise (`healView`).
 */
export function healsOnTheWay(fight: Fight, t: Unit, except?: Unit): number {
  let sum = 0;
  for (const c of alliesOf(t, fight)) {
    if (c === except || !c.alive || !c.casting || c.casting.target !== t.id) continue;
    const sp = c.casting.spell;
    if (sp.effects.some((e) => e.kind === 'heal' && e.target !== 'party') && !c.casting.channel) sum += healWorth(c, sp);
  }
  for (const a of t.auras) {
    if (a.kind !== 'hot' || !(a.amount > 0)) continue;
    const per = a.period ?? 3000;
    const next = a.nextTick ?? fight.now + per;
    const ticks = a.until === Infinity || next > a.until ? 0 : Math.floor((a.until - next) / per) + 1;
    sum += a.amount * ticks;
  }
  return sum;
}

/** A healer's view of `t`'s life share: its life plus the share of the heals on the way its Maitrise lets it count (`CONFIG.combat.heal.seenAt`). */
export function healView(healer: Unit, t: Unit, fight: Fight): number {
  const way = healsOnTheWay(fight, t, healer);
  if (way <= 0) return frac(t);
  return Math.min(1, (t.hp + way * lerpPair(Hv.seenAt, healer.mastery ?? 50)) / Math.max(1, t.stats.hpMax));
}

/**
 * The rank of a direct heal a healer casts at `t`: the lowest known rank whose expected heal covers what is missing of `t`'s projected life times the
 * healer's slack (a low Maitrise casts a rank or so above need), the top rank when `t` is under `bigHealBelow` or none covers.
 */
export function healRank(unit: Unit, r: Resolved, t: Unit, fight: Fight): SpellDef {
  const ranks = r.ranks;
  if (!ranks || ranks.length < 2 || t.side !== unit.side) return r.spell;
  const seen = healView(unit, t, fight);
  if (seen < Cn.bigHealBelow) return r.spell;
  const need = (1 - seen) * t.stats.hpMax * lerpPair(Hv.rankSlack, unit.mastery ?? 50);
  for (const sp of ranks) {
    if (sp === r.spell) break;
    if (healWorth(unit, sp) >= need) return sp;
  }
  return r.spell;
}

export const directHeal = (s: SpellDef): boolean => s.effects.some((e) => e.kind === 'heal') && s.castMs > 0 && !s.effects.some((e) => e.kind === 'aura' && e.aura === 'hot');

/** Expected points of a heal for the unit (to rank the bar's heals). */
export function healWorth(unit: Unit, s: SpellDef): number {
  const e = s.effects.find((x) => x.kind === 'heal');
  if (!e || e.kind !== 'heal') return 0;
  const [lo, hi] = pointsRange(e, s, unit.level);
  return (lo + hi) / 2 + unit.stats.healing * (e.coef ?? s.bonus?.direct ?? 0);
}

/** Whether a direct heal of the bar is the right one for a patient this hurt: the biggest under 35 %, the cheapest above. */
function healTier(unit: Unit, r: Resolved, fight: Fight, patientFrac: number): boolean {
  const heals = unit.rotation.filter((x) => x.cond === 'heal' && directHeal(x.spell));
  if (heals.length <= 1) return true;
  const big = patientFrac < Cn.bigHealBelow;
  let pick: Resolved | null = null;
  for (const h of heals) {
    if (!pick) { pick = h; continue; }
    if (big ? healWorth(unit, h.spell) > healWorth(unit, pick.spell) : cost(unit, h.spell) < cost(unit, pick.spell)) pick = h;
  }
  if (pick === r) return true;
  // The right one cannot be cast now (mana, cooldown): any other will do.
  return !!pick && !canCast(unit, pick.spell, fight);
}

/**
 * The foe a unit is about to draw off whoever it is hitting: it holds `shedAt` of their threat, or it is already being hit and is no tank.
 * A foe on the unit needs someone to take it: another player for a cut of threat (Feint), anyone alive for a spell that drops it all
 * (Feign Death: the hunter's pet counts as cover, as a tank does).
 */
function shedFrom(unit: Unit, fight: Fight, petCovers = false): Unit | null {
  if (unit.role === 'tank') return null;
  for (const f of fight.foes) {
    if (!f.alive || !f.target) continue;
    if (f.target === unit.id) {
      if (fight.party.some((u) => u !== unit && u.alive && u.kind !== 'totem' && (petCovers || u.kind !== 'pet'))) return f;
      continue;
    }
    const mine = f.threat.get(unit.id) ?? 0;
    // (Dropping it all is for a monster someone already holds: with the holder at nothing yet, the pull's first shots are no lead to shed.)
    const held = f.threat.get(f.target) ?? 0;
    if (mine > 0 && (!petCovers || held > 0) && mine >= Cn.shedAt * held) return f;
  }
  return null;
}

/** Whether a spell deals damage (a blow or a dot) in one of the schools of the mask (a bit per `SCHOOLS`). */
const dealsIn = (s: SpellDef, mask: number): boolean =>
  s.effects.some((e) => (e.kind === 'damage' || (e.kind === 'aura' && e.aura === 'dot')) && (mask & (1 << SCHOOLS.indexOf(e.school ?? s.school))) !== 0);

/**
 * Whether a living foe of the unit deals damage in one of the schools of the mask: a creature by its melee school and the spells it casts, a person by the
 * spells of its bar. What a ward is cast for, and what chooses Dampen Magic over Amplify Magic.
 */
function foesDeal(unit: Unit, fight: Fight, mask: number): boolean {
  for (const f of unit.side === 'party' ? fight.foes : fight.party) {
    if (!f.alive || f.kind === 'totem') continue;
    if (f.creature) {
      if ((mask & (1 << SCHOOLS.indexOf(f.creature.school))) !== 0) return true;
      for (const c of f.creature.casts ?? []) {
        const sp = fight.content.spells[c.spell];
        if (sp && dealsIn(sp, mask)) return true;
      }
    } else if (f.rotation.some((r) => dealsIn(r.spell, mask))) return true;
  }
  return false;
}

/** The mechanic an aura holds its unit by (the effect's, else the spell's): a fear is 5, a knockout 14. */
const mechOf = (a: Aura): number | undefined => (a.spell.effects[a.effect] as { mech?: number } | undefined)?.mech ?? a.spell.mech;

const DISPEL_OF: Readonly<Record<string, number>> = { magic: 1, curse: 2, disease: 3, poison: 4 };

/** Whether the aura is one the spell frees its caster from: its mechanic or dispel type in the spell's immunities, or the mechanic a dispel effect of the spell clears. */
function breaksFree(s: SpellDef, a: Aura): boolean {
  const mech = mechOf(a);
  const dispel = a.spell.dispel ? DISPEL_OF[a.spell.dispel] : undefined;
  for (const e of s.effects) {
    if (e.kind === 'aura' && e.aura === 'immuneMechanic' && mech !== undefined && e.misc === mech) return true;
    if (e.kind === 'aura' && e.aura === 'immuneDispel' && dispel !== undefined && e.misc === dispel) return true;
    if (e.kind === 'dispel' && ((e.mechanic === 'fear' && a.kind === 'fear') || (e.mechanic === 'root' && a.kind === 'root') || (e.mechanic === 'snare' && a.kind === 'slow') || (e.mechanic === 'charm' && mech === 1) || (e.mechanic === 'sleep' && mech === 10))) return true;
    if (e.kind === 'dispel' && e.type && a.spell.dispel === e.type) return true;
  }
  return false;
}

/**
 * When the first aura of a foe that a racial of this unit frees it from will have been noticed (its landing plus `reactMs`: Infinity when there is none
 * coming): fight.ts wakes the unit then, as it wakes a kicker (`interruptAt`).
 */
export function breakFreeAt(unit: Unit, fight: Fight): number {
  const react = reactMs(unit);
  let at = Infinity;
  for (const r of unit.rotation) {
    if (r.cond !== 'breakFree' || !r.spell.racial) continue;
    for (const a of unit.auras) {
      if (fight.units.get(a.by)?.side === unit.side || !breaksFree(r.spell, a)) continue;
      const t = (a.since ?? fight.now) + react;
      if (t > fight.now && t < at) at = t;
    }
  }
  return at;
}

const lacks = (t: Unit, spell: SpellDef, now: number, refreshMs: number, by?: string): boolean => {
  const a = findAura(t, spell, by);
  return !a || a.until - now < refreshMs;
};

const FILLER: ReadonlySet<string> = new Set(['always', 'refresh', 'aoe', 'strike', 'chain', 'execute']);

/** Whether the spell is the bolt this unit's class and role pull with (config combat.pullLines): cast once at a fresh foe, not a filler. */
export const pullLine = (unit: Unit, s: SpellDef): boolean => CONFIG.combat.pullLines[`${unit.cls}:${unit.role}`]?.includes(s.line) ?? false;

export const isBoss = (unit: Unit, t: Unit): boolean => isEliteRank(t.rank) && t.level >= unit.level + 3;

/*
 * Not casting into an immunity (issues #134 and #139): a hostile spell is not cast at a target that would refuse it, by the same rule for the hero, a partner,
 * a pet and an enemy player. What a unit knows: a creature's own masks (`mechImmune`, `schoolImmune`) at once, as the Polymorph's target choice always did;
 * an immunity aura only once noticed, `reactMs(unit)` (its mastery) after it landed (`Aura.since`): before that the unit keeps casting into it and the
 * fight says « X est insensible à … » as before. A spell that would be refused goes to another living foe that would take it, else it is held (the rest
 * of the bar goes on). White blows are not concerned.
 */

/** The enemy auras that hold a foe for good: the purpose of a spell that has no damage (Hammer of Justice, Intimidating Shout, Frost Nova's root alone, Polymorph). */
const HARD_CC: ReadonlySet<string> = new Set(['stun', 'fear', 'root']);

const onFoe = (e: SpellEffectDef): e is Extract<SpellEffectDef, { kind: 'aura' }> => e.kind === 'aura' && (e.target === 'enemy' || e.target === 'enemies');

/**
 * The effects a spell is cast FOR, or null for all of them: an interrupt (Kick, Shield Bash, Earth Shock, the priest's Silence) is cast for its interrupt or
 * silence, a spell of a stun, a fear or a root with no damage of its own (or a `cc` one: Polymorph) for that aura. Anything else is cast for whatever lands.
 */
function purposeOf(s: SpellDef, cond: ConditionKind): ((e: SpellEffectDef) => boolean) | null {
  // (A racial's stun is a kick too: War Stomp.)
  if (cond === 'interrupt') return (e) => e.kind === 'interrupt' || (onFoe(e) && (e.aura === 'silence' || (s.racial === true && e.aura === 'stun')));
  if (s.effects.some((e) => onFoe(e) && HARD_CC.has(e.aura)) && (cond === 'cc' || cond === 'fear' || !s.effects.some((e) => e.kind === 'damage' || e.kind === 'weapon'))) return (e) => onFoe(e) && HARD_CC.has(e.aura);
  return null;
}

/** Whether `t` refuses one effect of the spell: true refused, false it lands, undefined the effect is none against a foe (a heal, a combo point, a self buff). */
function effectRefused(unit: Unit, t: Unit, s: SpellDef, e: SpellEffectDef, sideOf: SideOf, seen: Seen): boolean | undefined {
  switch (e.kind) {
    case 'damage': return damageImmune(t, e.school, seen);
    case 'weapon': return damageImmune(t, s.school, seen);
    case 'interrupt': return refusesEffect(unit, t, s, e, seen);
    case 'taunt': return refusesTaunt(unit, t);
    case 'aura':
      if (!onFoe(e)) return undefined;
      return refusesAura(unit, t, s, e, sideOf, seen) || (e.aura === 'dot' && damageImmune(t, e.school ?? s.school, seen));
    case 'heal': case 'energize': case 'combo': case 'shapeshift': case 'conjure': case 'conjureItem': case 'summon': case 'lifeTap': case 'petTap': case 'resurrect': case 'resetCooldowns': case 'extraAttacks':
      return undefined;
    default: return false;
  }
}

/** Who an aura's caster is, by the fight's units: immunity.ts `SideOf`. */
const sideIn = (fight: Fight): SideOf => (id) => fight.units.get(id)?.side;

/** What a unit sees of an immunity aura: it is noticed `reactMs` after it landed (an aura with no landing time is known at once). */
const noticed = (unit: Unit, now: number): Seen => {
  const react = reactMs(unit);
  return (a) => a.since === undefined || now - a.since >= react;
};
const NONE: Seen = () => false;

/** Whether `t` would refuse the spell, as far as `seen` of its immunity auras goes: the whole spell, or every effect it is cast for (purposeOf). */
function judged(unit: Unit, s: SpellDef, cond: ConditionKind, t: Unit, sideOf: SideOf, seen: Seen): boolean {
  if (refusesSpell(unit, t, s, sideOf, seen)) return true;
  const purpose = purposeOf(s, cond);
  let any = false;
  for (const e of s.effects) {
    if (purpose && !purpose(e)) continue;
    const v = effectRefused(unit, t, s, e, sideOf, seen);
    if (v === undefined) continue;
    if (!v) return false;
    any = true;
  }
  return any;
}

/** 0: the target takes the spell (as far as the unit knows); 1: it refuses it by the creature's own masks; 2: by an immunity aura the unit has noticed. */
export function refusal(unit: Unit, s: SpellDef, cond: ConditionKind, t: Unit, fight: Fight): 0 | 1 | 2 {
  if (s.ignoresImmunity || t.side === unit.side) return 0;
  const c = t.creature;
  const sideOf = sideIn(fight);
  if (c && (c.mechImmune || c.schoolImmune || c.effectImmune || c.auraImmune) && judged(unit, s, cond, t, sideOf, NONE)) return 1;
  if (!t.auras.some((a) => a.kind.startsWith('immune') || a.kind === 'reflect')) return 0;
  const seen = noticed(unit, fight.now);
  // A reflection that turns half or more of a school's spells back (Majordomo's Magic Reflection, 50 %: every reflected spell hurts its caster): a magic spell of it is held once noticed, not cast into it.
  if (reflectable(s) && reflectChance(t, s.school, seen) >= 50) return 2;
  return t.auras.some((a) => a.kind.startsWith('immune')) && judged(unit, s, cond, t, sideOf, seen) ? 2 : 0;
}

/** The foes a unit may turn a spell to: the living ones in sight, the sheep only when no other is left (the focus's own rule). */
function fairFoes(unit: Unit, fight: Fight): Unit[] {
  const foes = (unit.side === 'party' ? fight.foes : fight.party).filter((f) => f.alive && f.kind !== 'totem' && !isHidden(f.form));
  const fair = foes.filter((f) => !crowdOf(f));
  return fair.length ? fair : foes;
}

/** The foes an area spell cast at `foe` would reach (what its shape reaches, else every living foe). */
function reachedFoes(unit: Unit, s: SpellDef, foe: Unit, fight: Fight): Unit[] {
  for (const e of s.effects) {
    const shape = areaOf(unit, e);
    if (shape) return reach(fight, unit, shape, s, foe);
  }
  return fairFoes(unit, fight);
}

/**
 * Whom the entry would be cast on now, or null when its condition does not hold (or nobody is a legal target). Self-targeted
 * entries return the unit. The caller still checks `canCast`. A target that would refuse the spell (see above) is turned to another foe, or none.
 */
export function pickTarget(unit: Unit, r: Resolved, fight: Fight, hand = false): Unit | null {
  const t = pick(unit, r, fight, undefined, hand);
  if (!t || t.side === unit.side || r.spell.ignoresImmunity) return t;
  const s = r.spell;
  const c = r.cond;
  // (An area spell is held only when nobody it would reach takes it, and then turned nowhere.)
  if (c === 'aoe' || c === 'strike') {
    const list = reachedFoes(unit, s, t, fight);
    // (A shaped area that would reach nobody is held, not cast on nothing: the bar waits for a foe to come near.)
    if (!list.length) return s.effects.some((e) => areaOf(unit, e)) ? null : t;
    let aura = false;
    for (const f of list) {
      const v = refusal(unit, s, c, f, fight);
      if (v === 0) return t;
      if (v === 2) aura = true;
    }
    if (aura) for (const f of list) (unit.immuneHold ??= new Set()).add(f.id);
    return null;
  }
  // A damage shock aimed at a foe that is not casting is judged by its damage, not by the interrupt it was not used for.
  const judge = (x: Unit): ConditionKind => c === 'interrupt' && !(x.casting && x.casting.until > fight.now) ? 'always' : c;
  const v = refusal(unit, s, judge(t), t, fight);
  if (v === 0) return t;
  if (v === 2) (unit.immuneHold ??= new Set()).add(t.id);
  // Another foe that would take it, the condition judged on that one.
  for (const f of fairFoes(unit, fight)) {
    if (f === t) continue;
    const u = pick(unit, r, fight, f, hand);
    if (!u || u.side === unit.side) continue;
    const w = refusal(unit, s, judge(u), u, fight);
    if (w === 0) return u;
    if (w === 2) (unit.immuneHold ??= new Set()).add(u.id);
  }
  return null;
}

function pick(unit: Unit, r: Resolved, fight: Fight, only?: Unit, hand = false): Unit | null {
  const s = r.spell;
  const now = fight.now;
  const live = unit.side === 'party' ? null : unit.target ? fight.units.get(unit.target) : undefined;
  const foe = only ?? (unit.side === 'party' ? foeOf(unit, fight) : live?.alive ? live : null);
  const foes = unit.side === 'party' ? fight.foes : fight.party;
  const livingFoes = foes.filter((u) => u.alive).length;
  const enemyAura = s.effects.find((e): e is Extract<SpellEffectDef, { kind: 'aura' }> => e.kind === 'aura' && (e.target === 'enemy' || e.target === 'enemies'));
  // A healer with someone to heal keeps its mana for the heals: its damage lines wait for the mana to be over the floor.
  if (unit.role === 'heal' && unit.manaMax > 0 && s.power === 'mana' && unit.mana < Cn.healerFillerMana * unit.manaMax && foe && FILLER.has(r.cond)
    && s.effects.some((e) => e.kind === 'damage' || (e.kind === 'aura' && (e.target === 'enemy' || e.target === 'enemies'))) && alliesOf(unit, fight).some((u) => u !== unit && u.alive && u.kind !== 'pet')) return null;
  switch (r.cond) {
    // Behind the target: it fights someone else (a foe faces whom it fights: its target, an enemy player's victim alike).
    // (A blow that wants a dagger, from a unit whose main hand is none, is skipped: the rotation goes on, and nothing waits for it.)
    case 'behind': return foe && !(s.needsDagger && unit.dagger === false) && (foe.side === 'party' ? foeOf(foe, fight) !== unit : foe.target !== unit.id) ? foe : null;
    case 'always': {
      // Holy Shock (a damage for a foe, a heal for a friend, by the target): a healer heals the friend who needs it, anyone else hurts the foe.
      if (s.effects.some((e) => e.kind === 'trigger' && e.when)) return unit.role === 'heal' ? pickTarget(unit, { ...r, cond: 'heal' }, fight) : foe;
      if (s.effects.some((e) => e.kind === 'judgement') && !unit.auras.some((a) => a.kind === 'procDamage' || a.spell.judgementSpell != null)) return null;
      // A pull line: cast at a foe no blow has reached yet, held once the melee has begun.
      if (foe?.struck && pullLine(unit, s)) return null;
      return targetOfSpell(unit, s, foe);
    }
    case 'refresh': {
      if (!foe) return null;
      // Scorch: cast while its talent's debuff is under its cap or about to end, by one who holds that talent; else a plain filler.
      const lay = CONFIG.combat.debuffLines[s.line];
      if (lay !== undefined) {
        if (!unit.procs?.some((x) => x.spell.id === lay)) return foe;
        const ex = foe.auras.find((x) => x.spell.id === lay);
        return !ex || ex.stacks < (ex.spell.stacks ?? 1) || ex.until - now < Cn.dotRefreshMs ? foe : null;
      }
      // A disarm takes a melee weapon: a creature that stands back and casts has none to take.
      if (s.mech === 3 && foe.ranged && !foe.ranged.off) return null;
      const a = enemyAura ?? s.effects.find((e) => e.kind === 'aura');
      if (!a) return foe;
      // A dot (or a per-caster spell) is each caster's own; any other debuff is one on the target, whoever laid it (auras.ts auraKey): two
      // warriors' Sunder Armor is one. A stacking debuff is cast again while it is under its cap, and the debuff of a similar spell that
      // is up (an Expose Armor in the Sunder Armor's place) or a spell of its group (a hunter's other sting, another curse) stands in for it: it would only replace it.
      const own = a.kind === 'aura' && (a.aura === 'dot' || !!s.perCaster) && !s.unique;
      const ex = findAura(foe, s, own ? unit.id : undefined);
      if (!ex) {
        const i = s.effects.indexOf(a);
        const like = i >= 0 ? findRival(foe, s, i, unit.id, groupRulesOf(fight.content)) : undefined;
        return like && like.until - now >= Cn.dotRefreshMs ? null : foe;
      }
      return ex.until - now < Cn.dotRefreshMs || (a.kind === 'aura' && ex.stacks < (a.stacks ?? 1)) ? foe : null;
    }
    case 'buff': {
      const aura = s.effects.find((e): e is Extract<SpellEffectDef, { kind: 'aura' }> => e.kind === 'aura');
      const long = s.durationMs >= Cn.buffMinMs || s.permanent;
      // A long buff is laid before the pull (fight.ts prebuff) and in a fight only on someone who has none of it (a member who rose): never to refresh one running out.
      const ms = long ? 0 : Cn.dotRefreshMs;
      // An instant cast kept for the emergency (a charged cast-time modifier: Nature's Swiftness): only while a friend is down to the big heal's share.
      if (aura?.aura === 'spellMod' && aura.mod?.op === 'castTime') {
        const hurt = lowest(fight, unit, (u) => u.kind !== 'pet');
        if (!hurt || frac(hurt) >= Cn.bigHealBelow) return null;
      }
      // A short buff paid in energy competes with the strikes (Tiger's Fury): only out of energy they leave unspent, and a blow from
      // behind that could land keeps what it is waiting for (fight.ts decide): else the buff takes it each time it gets there.
      if (s.power === 'energy' && !long) {
        const behind = unit.rotation.find((x) => x.cond === 'behind');
        const keep = behind && pickTarget(unit, behind, fight) ? cost(unit, behind.spell) : cost(unit, s);
        if ((poolOf(unit, 'energy') ?? 0) < cost(unit, s) + keep) return null;
      }
      // (A spell of its group already up — another seal, armor, curse or blessing of the caster's — would only be replaced by it.)
      const rival = (h: Unit): boolean => {
        const i = aura ? s.effects.indexOf(aura) : -1;
        const r = s.groups && i >= 0 ? findRival(h, s, i, unit.id, groupRulesOf(fight.content)) : undefined;
        return !!r && r.until - now >= ms;
      };
      if (!aura || aura.target === 'self') return lacks(unit, s, now, ms) && !rival(unit) ? unit : null;
      if (aura.target === 'pet') {
        const pet = alliesOf(unit, fight).find((p) => p.alive && p.owner === unit.id);
        return pet && lacks(pet, s, now, ms) && !rival(pet) ? pet : null;
      }
      // An ally or the party: the first living member (not a pet) without it.
      for (const u of alliesOf(unit, fight)) if (u.alive && u.kind !== 'pet' && (aura.target !== 'party' || sameGroup(fight, unit, u)) && (!r.only || r.only(u)) && lacks(u, s, now, ms) && !rival(u)) return u;
      return null;
    }
    case 'heal': {
      const e = s.effects.find((x) => x.kind === 'heal');
      const hot = s.effects.find((x) => x.kind === 'aura' && x.aura === 'hot') as Extract<SpellEffectDef, { kind: 'aura' }> | undefined;
      if (e && e.kind === 'heal' && e.target === 'party') {
        // (A raid's Prayer of Healing reaches the caster's group of five: it counts the hurt of that group.)
        const hurt = friends(unit, fight).filter((u) => frac(u) < Cn.shieldBelow && sameGroup(fight, unit, u)).length;
        return hurt >= 3 ? unit : null;
      }
      // A heal over time on the whole party (Tranquility) is cast with the area heals' rule: three or more hurt.
      if (!e && hot?.target === 'party') return friends(unit, fight).filter((u) => frac(u) < Cn.shieldBelow).length >= 3 ? unit : null;
      const petOnly = hot?.target === 'pet' || (e && e.kind === 'heal' && e.target === 'pet');
      // Health Funnel is paid in the caster's own life: only while it stays over Life Tap's floor.
      if (petOnly && s.healthCost && frac(unit) <= Cn.lifeTapHpAbove) return null;
      // (Swiftmend goes only to one who has a Rejuvenation or a Regrowth to eat.)
      const needsHot = CONFIG.combat.needsHotLines.includes(s.line as never);
      const fed = (u: Unit): boolean => !needsHot || u.auras.some((a) => a.kind === 'hot' && feedsSwiftmend(a.spell));
      // (A healer counts the heals already on the way: the life it tests and picks by is the projected one, `healView`.)
      const view = petOnly ? frac : (u: Unit): number => healView(unit, u, fight);
      const t = petOnly ? lowest(fight, unit, (u) => u.owner === unit.id) : lowest(fight, unit, (u) => fed(u) && view(u) < (tanked(fight, u) ? Cn.tankHealBelow : Cn.healBelow), view);
      if (!t || view(t) >= (tanked(fight, t) ? Cn.tankHealBelow : Cn.healBelow)) return null;
      if (hot && !e && findAura(t, s, unit.id)) return null;
      if (directHeal(s) && !healTier(unit, r, fight, view(t))) return null;
      return t;
    }
    case 'shield': {
      const t = lowest(fight, unit, (u) => u.kind !== 'pet' && (u.locks.get('weakened') ?? 0) <= now);
      if (!t || frac(t) >= Cn.shieldBelow) return null;
      if (t.auras.some((a) => a.kind === 'absorb' && a.amount > 0)) return null;
      return t;
    }
    // Drain Mana drinks a foe's mana for the caster's own (when it runs low, as Life Tap's pair); Mana Burn burns a foe's, for damage: both need a foe that has some (Spell.cpp:5920 refuses a drain at a target that does not use mana).
    case 'manaFoe': {
      if (!foe || foe.power !== 'mana' || foe.manaMax <= 0 || foe.mana <= 0) return null;
      if (enemyAura && (unit.manaMax <= 0 || unit.mana >= Cn.lifeTapBelow * unit.manaMax)) return null;
      return foe;
    }
    // A ward is cast against a school some foe deals, once it has gone (the Ward's own `reflect` effect names the schools).
    case 'ward': {
      const mask = (s.effects.find((e) => e.kind === 'aura' && e.aura === 'reflect') as Extract<SpellEffectDef, { kind: 'aura' }> | undefined)?.misc ?? 0;
      return foesDeal(unit, fight, mask) && lacks(unit, s, now, Cn.dotRefreshMs) ? unit : null;
    }
    // Dampen Magic while a foe deals magic damage, Amplify Magic while none does and a healer is there to feed on it; never one over the other.
    case 'magicBuff': {
      const flat = s.effects.find((e) => e.kind === 'aura' && e.aura === 'damageTakenFlat') as Extract<SpellEffectDef, { kind: 'aura' }>;
      const magic = foesDeal(unit, fight, 126);
      if (flat.min < 0 ? !magic : magic || !friends(unit, fight).some((u) => u.role === 'heal')) return null;
      for (const u of alliesOf(unit, fight)) {
        if (!u.alive || u.kind === 'pet' || u.kind === 'totem' || !lacks(u, s, now, Cn.buffRefreshMs)) continue;
        if (u.auras.some((a) => a.kind === 'healingTakenFlat' && a.spell.line !== s.line)) continue;
        return u;
      }
      return null;
    }
    // A Blessing of Protection goes to the friend in the most danger who is no tank (a foe is on them, their life under `defensiveBelow`); not on oneself, not while Forbearance holds (the immunity rules refuse it).
    case 'protect': {
      let best: Unit | null = null;
      for (const u of alliesOf(unit, fight)) {
        if (!u.alive || u.idle || u === unit || u.kind === 'pet' || u.kind === 'totem' || u.role === 'tank' || (!hand && frac(u) >= Cn.defensiveBelow)) continue;
        if (!foes.some((f) => f.alive && f.target === u.id) || u.auras.some((a) => a.kind === 'immuneMechanic' && a.misc === 25)) continue;
        if (!best || frac(u) < frac(best)) best = u;
      }
      return best;
    }
    // Berserker Rage answers a fear or a knockout on its caster (its immunity takes the aura off). A racial answers any aura a foe laid on its caster that its
    // mechanic, dispel type or dispel of a mechanic names (Will of the Forsaken, Stoneform, Escape Artist), once its caster has noticed it (reactMs).
    case 'breakFree': {
      if (s.racial) {
        const seen = noticed(unit, now);
        return unit.auras.some((a) => fight.units.get(a.by)?.side !== unit.side && breaksFree(s, a) && seen(a)) ? unit : null;
      }
      const mechs = s.effects.flatMap((e) => (e.kind === 'aura' && e.aura === 'immuneMechanic' ? [e.misc] : []));
      return unit.auras.some((a) => (a.kind === 'fear' || a.kind === 'stun') && mechs.includes(mechOf(a)) && fight.units.get(a.by)?.side !== unit.side) ? unit : null;
    }
    // A racial's burst (Blood Fury, Berserking): on cooldown against a dungeon's or a raid's boss (a boss at the hero's own level counts), never against a pack's elite nor in zone play.
    case 'burst': return foe?.boss ? foe : null;
    case 'execute': return foe && foe.hp <= Cn.executeBelow * foe.stats.hpMax ? foe : null;
    case 'finisher': {
      if (!foe) return null;
      const need = isBoss(unit, foe) ? Cn.bossFinisherAt : Cn.finisherAt;
      if (pointsOn(unit, foe) < need) return null;
      const a = s.effects.find((e): e is Extract<SpellEffectDef, { kind: 'aura' }> => e.kind === 'aura');
      if (a) {
        // On a foe about to fall, the points go to the finisher that hits now, not to what pays over the next seconds.
        if (foe.hp <= Cn.finishBelow * foe.stats.hpMax) return null;
        // A long self-buff of a finisher takes turns: building its points lasts about as long as it does, so refreshing it each time would leave none for the others.
        if (a.target === 'self' && unit.lastFinisher === r.line && unit.rotation.some((x) => x !== r && x.cond === 'finisher')) return null;
        const holder = a.target === 'self' ? unit : foe;
        const ex = findAura(holder, s, a.target === 'self' ? undefined : unit.id);
        if (ex && ex.until - now >= Cn.dotRefreshMs * 2) return null;
        return holder;
      }
      return foe;
    }
    case 'powerRich': {
      const pool = poolOf(unit, s.power);
      return foe && pool !== null && pool >= 2 * cost(unit, s) ? foe : null;
    }
    case 'form': {
      const e = s.effects.find((x) => x.kind === 'shapeshift');
      return e && e.kind === 'shapeshift' && unit.form !== e.form ? unit : null;
    }
    // A tank taunts a foe that is not on a living tank (a pet does not count, but a script's holder does: Razuvious's Understudy): the main tank keeps what it holds, an off-tank takes a foe loose on someone
    // else, or one whose holder died. (CMaNGOS threat: the taunt is the answer to a lost hold, not a swap between two tanks.)
    case 'taunt': {
      if (!(unit.side === 'party' && foe && unit.role === 'tank' && foe.target !== unit.id)) return null;
      const holder = foe.target ? fight.units.get(foe.target) : undefined;
      return holder && holder.alive && holder.role === 'tank' && (holder.kind !== 'pet' || holder.holds !== undefined) ? null : foe;
    }
    case 'aoe': return foe && !hitsSheep(unit, s, foe, fight) && foesReached(unit, s, foe, fight, livingFoes) >= Cn.aoeAt ? foe : null;
    case 'strike': return foe && !hitsSheep(unit, s, foe, fight) ? foe : null;
    case 'chain': return foe && !hitsSheep(unit, s, foe, fight) && livingFoes >= Cn.chainAt ? foe : null;
    case 'cc': return unit.side === 'party' || isPlayerFoe(unit) ? sheepTarget(unit, s, fight, 'cc') : null;
    case 'fear': return unit.side === 'party' || isPlayerFoe(unit) ? sheepTarget(unit, s, fight, 'fear') : null;
    // Cold Snap: worth casting once a spell of the school it frees (another line of the bar) is on its cooldown.
    // Preparation (no school, the family): while a cooldown of the class's long spells (Evasion, Blade Flurry…) still has `resetMs` or more to run.
    case 'reset': {
      const e = s.effects.find((x) => x.kind === 'resetCooldowns');
      const school = e && e.kind === 'resetCooldowns' ? e.school : undefined;
      if (school) {
        const busy = (x: SpellDef): boolean => (unit.cds.get(x.id) ?? 0) > now || (!!x.category && (unit.catCds.get(x.category) ?? 0) > now);
        return unit.rotation.some((x) => x.spell !== s && x.spell.school === school && busy(x.spell)) ? unit : null;
      }
      const fam = (e && e.kind === 'resetCooldowns' ? e.fam : undefined) ?? s.family;
      for (const [id, until] of unit.cds) if (until - now >= Cn.resetMs && fight.content.spells[id]?.family === fam) return unit;
      for (const [cat, until] of unit.catCds) if (until - now >= Cn.resetMs && unit.rotation.some((x) => x.spell.category === cat && x.spell.family === fam)) return unit;
      return null;
    }
    case 'defensive': return hand || frac(unit) < Cn.defensiveBelow ? unit : null;
    // Cold Blood, Presence of Mind, Nature's Swiftness…: never while one is up already (it would only be spent as it is). A healer keeps it for someone
    // in need of a big heal; the others cast it when a spell of the rotation it changes is about to be cast (a finisher it changes first: the burst).
    case 'charged': {
      if (findAura(unit, s) || unit.auras.some((a) => a.kind === 'spellMod' && a.spell.line === s.line)) return null;
      if (unit.role === 'heal') {
        const t = lowest(fight, unit);
        return t && frac(t) < Cn.bigHealBelow ? unit : null;
      }
      const mod = (s.effects.find((e) => e.kind === 'aura' && e.aura === 'spellMod') as Extract<SpellEffectDef, { kind: 'aura' }>).mod;
      if (!mod) return foe ? unit : null;
      const mask = BigInt(mod.mask);
      const hit = unit.rotation.filter((x) => x !== r && matches(mod.fam, mask, x.spell));
      const pick = hit.some((x) => x.cond === 'finisher') ? hit.filter((x) => x.cond === 'finisher') : hit;
      return pick.some((x) => pickTarget(unit, x, fight)) ? unit : null;
    }
    // Alone (a pet aside), the warlock channels it whenever its turn comes; in a group, to heal himself under the threshold.
    case 'drain': return foe && (frac(unit) < Cn.drainBelow || !alliesOf(unit, fight).some((u) => u !== unit && u.alive && u.kind !== 'pet')) ? foe : null;
    case 'lifeTap': return unit.manaMax > 0 && unit.mana < Cn.lifeTapBelow * unit.manaMax && frac(unit) > Cn.lifeTapHpAbove ? unit : null;
    // Dark Pact: when the mana runs low, if the pet is up with mana to give.
    case 'petTap': {
      if (unit.manaMax <= 0 || unit.mana >= Cn.lifeTapBelow * unit.manaMax) return null;
      for (const u of fight.units.values()) if (u.owner === unit.id && u.kind === 'pet' && u.alive && u.manaMax > 0 && u.mana > 0.2 * u.manaMax) return unit;
      return null;
    }
    case 'evocation': return unit.manaMax > 0 && unit.mana < Cn.evocationBelow * unit.manaMax ? unit : null;
    // A cast that has run for the kicker's reaction time (lock.ts reactMs: their mastery) and is not over: a sharp player answers at once, a poor one late.
    case 'interrupt': {
      // By hand (the player's click, hand.ts) there is no reaction to wait for, and the foe in front is cut first.
      const react = hand ? 0 : reactMs(unit);
      if (hand) {
        const tf = unit.target ? fight.units.get(unit.target) : undefined;
        if (tf && tf.side !== unit.side && (!only || tf === only) && tf.alive && tf.casting && tf.casting.until > now) return tf;
      }
      for (const f of foes) if ((!only || f === only) && f.alive && f.casting && f.casting.until > now && now - f.casting.start >= react) return f;
      if (hand) return null;
      // A damage shock (config combat.damageShocks): cast for its damage when nobody is casting; a casting foe still comes first.
      if (CONFIG.combat.damageShocks[`${unit.cls}:${unit.role}`]?.includes(s.line)) return foe && !hitsSheep(unit, s, foe, fight) ? foe : null;
      return null;
    }
    // An enrage on a foe the person has noticed (reactMs: their mastery, after it landed: Aura.since): Tranquilizing Shot takes it off.
    case 'enrage': {
      const seen = noticed(unit, now);
      for (const f of foes) if ((!only || f === only) && f.alive && f.auras.some((a) => a.spell.dispel === 'enrage' && seen(a))) return f;
      return null;
    }
    // Sacrifice (the dump flags it NO_AUTOCAST_AI: a player's button, so no creature AI casts it): an idle demon presses it when its master is under the Power Word: Shield threshold
    // and a monster is hitting them (the master is some foe's target), never while the demon holds every monster; the demon dies, its absorb stays on the master.
    case 'sacrifice': {
      const owner = unit.owner ? fight.units.get(unit.owner) : undefined;
      if (!owner || !owner.alive || owner.side !== unit.side || frac(owner) >= Cn.shieldBelow) return null;
      return foes.some((f) => f.alive && f.target === owner.id) ? unit : null;
    }
    // Devour Magic (CMaNGOS's DevourMagic::OnCheckCast: a magic aura to remove; PetAI casts it on the pet's victim): the foe it fights, while a buff its own side laid on it is dispellable.
    case 'devour': return foe && foe.auras.some((a) => a.spell.dispel === 'magic' && fight.units.get(a.by)?.side === foe.side) ? foe : null;
    case 'shed': return unit.side === 'party' && !fight.versus ? shedFrom(unit, fight, s.effects.some((e) => e.kind === 'dropThreat')) : null;
    // A blow's outcome opened the window (Overpower: on the foe that dodged; Revenge: on the usual foe) and the person has noticed it (reactMs: their mastery).
    case 'reactive': {
      const w = reactiveWindow(unit, s, now);
      if (!w || now < w.from) return null;
      if (s.reactive !== 'dodged') return foe;
      const t = w.on ? fight.units.get(w.on) : undefined;
      return t && t.alive && t.side !== unit.side && !isHidden(t.form) ? t : null;
    }
    // Innervate: the mana user who runs lowest (under `evocationBelow`), a healer before the rest, the caster as well; not one who already has it.
    case 'manaGift': {
      let best: Unit | null = null;
      for (const u of alliesOf(unit, fight)) {
        if (!u.alive || u.idle || u.kind === 'pet' || u.kind === 'totem' || u.power !== 'mana' || u.manaMax <= 0) continue;
        if ((!hand && u.mana >= Cn.evocationBelow * u.manaMax) || findAura(u, s)) continue;
        const better = !best || (u.role === 'heal' && best.role !== 'heal') || ((u.role === 'heal') === (best.role === 'heal') && u.mana / u.manaMax < best.mana / best.manaMax);
        if (better) best = u;
      }
      return best;
    }
    case 'energize': return unit.powMax > 0 && unit.pow < Cn.energizeBelow * unit.powMax ? unit : null;
    // A caster a living monster targets holds it: a tank druid keeps its form (and its Rebirth for later) under the boss.
    case 'rez': return unit.side === 'party' && !fight.versus && !foes.some((f) => f.alive && !f.away && f.target === unit.id) ? rezTarget(fight) : null;
    case 'stone': return unit.side === 'party' && !fight.versus ? stoneTarget(unit, fight) : null;
    default: return null;
  }
}

/**
 * When the first cast of a foe that is not yet worth answering will have run for the unit's reaction time (Infinity: none): the moment
 * fight.ts decide wakes a unit whose rotation holds an interrupt, so the kick comes on time.
 */
export function interruptAt(unit: Unit, fight: Fight): number {
  const foes = unit.side === 'party' ? fight.foes : fight.party;
  const react = reactMs(unit);
  let at = Infinity;
  for (const f of foes) if (f.alive && f.casting) { const t = f.casting.start + react; if (t > fight.now && t < f.casting.until && t < at) at = t; }
  return at;
}

/**
 * How many foes an area spell would reach if cast at its target now: what its shape reaches (area.ts reach: the foes standing back are away
 * from a short one), or every living foe when it has no shape.
 */
function foesReached(unit: Unit, s: SpellDef, foe: Unit, fight: Fight, living: number): number {
  for (const e of s.effects) {
    const shape = areaOf(unit, e);
    if (shape) return reach(fight, unit, shape, s, foe).length;
  }
  return living;
}

/**
 * Whether an area or chain spell cast at `foe` would reach a foe that is a sheep, as a sensible player's would not: it waits (the
 * sheep stays one) rather than break the spell. What it reaches is what the cast will (area.ts reach, a chain's next foes in the
 * party's order, an area with no shape every living foe).
 */
function hitsSheep(unit: Unit, s: SpellDef, foe: Unit, fight: Fight): boolean {
  const enemies = unit.side === 'party' ? fight.foes : isPlayerFoe(unit) ? fight.party : [];
  if (!enemies.some((f) => f.alive && crowdOf(f))) return false;
  const others = enemies.filter((f) => f.alive && f !== foe);
  for (const e of s.effects) {
    const shape = areaOf(unit, e);
    if (shape) { if (reach(fight, unit, shape, s, foe).some((u) => crowdOf(u))) return true; continue; }
    const chain = e.kind === 'damage' ? e.chain ?? 0 : 0;
    // (A person's melee spell of range 0 that is no next-swing blow hits everyone, fight.ts `weapon`: Whirlwind.)
    const area = (e.kind === 'damage' && e.aoe) || (e.kind === 'aura' && e.target === 'enemies') || (e.kind === 'weapon' && !e.area && s.dmgClass === 'melee' && s.range === 0 && !s.onNextSwing);
    if (area) { if (others.some((f) => crowdOf(f))) return true; }
    else if (chain > 1 && others.slice(0, chain - 1).some((f) => crowdOf(f))) return true;
  }
  return false;
}

/**
 * A monster that has got loose: alive, in the fight, attacking someone who is no tank (nor a pet), held by no tank (`Unit.holds`) and not
 * crowd-controlled. The off-tank of a damage seat takes it (Fight.offTankStep).
 */
export function looseFoe(fight: Fight): Unit | null {
  for (const f of fight.foes) {
    if (!f.alive || f.away || isHidden(f.form) || crowdOf(f) || !f.target || isPlayerFoe(f)) continue;
    const on = fight.units.get(f.target);
    if (!on || !on.alive || on.role === 'tank' || on.kind === 'pet') continue;
    if (fight.party.some((u) => u.alive && u.holds === f.id)) continue;
    return f;
  }
  return null;
}

/**
 * Whether a living fire totem of the caster's side pulses on `f` (Magma, Fire Nova: a pulse is an area damage the totem's spell triggers,
 * reached as area.ts says for a totem standing at its owner's side). A player cannot hold a totem's pulse, so a sheep is not made where
 * it would break it at the next tick.
 */
export function pulseReaches(fight: Fight, unit: Unit, f: Unit): boolean {
  for (const t of fight.totems) {
    if (!t.alive || t.side !== unit.side || !t.totemSpell) continue;
    for (const te of t.totemSpell.effects) {
      if (te.kind !== 'aura' || te.aura !== 'periodicTrigger' || te.spell == null) continue;
      const pulse = fight.content.spells[te.spell];
      if (!pulse) continue;
      for (const e of pulse.effects) {
        if (e.kind !== 'damage') continue;
        const shape = areaOf(t, e);
        if (shape && reach(fight, t, shape, pulse, null).includes(f)) return true;
      }
    }
  }
  return false;
}

/**
 * Whom a Polymorph goes to: with two foes or more, the strongest one that is not the party's focus, has taken no blow yet (nor
 * carries a dot of the party's: the spell would end at once), is of a type the spell takes (beasts, humanoids and critters) and not
 * immune by the data, and only when this caster has none up (one at a time). Both sides cast it: a party caster picks among the foes,
 * an enemy player among the party's players (never a pet or a totem), away from its own target; a player target counts as a humanoid
 * and is skipped once the diminishing returns would make it immune (diminishing.ts). A creature's own Polymorph (a mob's cast list) is not this rule: it goes through the AI.
 */
function sheepTarget(unit: Unit, s: SpellDef, fight: Fight, cond: 'cc' | 'fear'): Unit | null {
  const pvpCaster = unit.side !== 'party';
  const pool = pvpCaster ? fight.party.filter((f) => f.kind === 'hero' || f.kind === 'mate') : fight.foes;
  const live = pool.filter((f) => f.alive && !isHidden(f.form));
  const fear = cond === 'fear';
  if (live.length < 2 || pool.some((x) => x.auras.some((a) => a.by === unit.id && (fear ? a.kind === 'fear' : crowdSpell(a.spell))))) return null;
  // (The rotation's own rule, the owner's for the AI: no Fear with a tank in the caster's group, a feared monster runs and may bring more.)
  if (fear && (pvpCaster ? fight.foes.filter((x) => x !== unit && isPlayerFoe(x)) : fight.party).some((x) => x.alive && (x.kind === 'hero' || x.kind === 'mate') && x.role === 'tank')) return null;
  const focus = pvpCaster ? (unit.target ? fight.units.get(unit.target) ?? null : null) : focusFoe(fight);
  const bosses = fight.encounter?.bosses ?? [];
  // (A raid's or a ten-player group's tank holds a monster of its own: that one is not for crowd control, nor is a boss.)
  const held = new Set(fight.party.flatMap((u) => (u.holds ? [u.holds] : [])));
  // (Banish and its like end with a blow only by their own rule: the blow rules below are for a spell the first blow breaks.)
  const breaks = !!s.breaksOnDamage;
  const cat = drCategoryOf(s);
  let best: Unit | null = null;
  for (const f of live) {
    const player = f.kind === 'hero' || f.kind === 'mate';
    if (f === focus || crowdOf(f) || held.has(f.id) || bosses.includes(f)) continue;
    if (!player && (isPlayerFoe(f) || !f.creature)) continue;
    if (breaks && f.struck) continue;
    // (A player is a humanoid, as hunter.slaying reads it.)
    if (fear && (f.auras.some((a) => a.kind === 'fear') || (f.fleeUntil ?? 0) > fight.now)) continue;
    if (!fear && s.creatureTypes && !s.creatureTypes.includes(player ? 7 : f.creature?.ctype ?? 0)) continue;
    if (refusal(unit, s, cond, f, fight) !== 0) continue;
    if (cat && isPvp(unit, f) && drImmune(f, cat, fight.now)) continue;
    if (breaks && pulseReaches(fight, unit, f)) continue;
    if (breaks && f.auras.some((a) => a.kind === 'dot' && fight.units.get(a.by)?.side === unit.side)) continue;
    if (!best || f.stats.hpMax > best.stats.hpMax) best = f;
  }
  return best;
}

/** The target of an unconditioned spell: an enemy when it works on one, else the caster. */
function targetOfSpell(unit: Unit, s: SpellDef, foe: Unit | null): Unit | null {
  const enemy = s.effects.some((e) => e.kind === 'damage' || e.kind === 'weapon' || (e.kind === 'aura' && (e.target === 'enemy' || e.target === 'enemies')) || e.kind === 'threat');
  if (enemy) return foe;
  return unit;
}

/** Whether the entry's condition holds now. */
export const conditionHolds = (unit: Unit, r: Resolved, fight: Fight): boolean => pickTarget(unit, r, fight) !== null;

/** Whether a spell heals an ally (a heal or a heal over time): all a Spirit of Redemption casts. */
export const healsAlly = (s: SpellDef): boolean => s.effects.some((e) => e.kind === 'heal' || (e.kind === 'aura' && e.aura === 'hot'));
