import type { SpellArea, SpellDef, SpellEffectDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import { atRange } from './range.ts';
import { foeOf } from './rotation.ts';
import { isPlayerFoe } from './threat.ts';
import { castTime } from './spells.ts';
import type { Rng } from '../rng.ts';
import type { Fight, Unit } from './types.ts';

/*
 * Areas: who a creature's area effect reaches and whether a person moves out of it. The engine has no positions, but it knows who
 * fights in melee and who stands at range (range.ts atRange), and the effects carry their shape from the client's tables
 * (`SpellArea`: a radius in yards, and whether it is centred on the caster, in a cone in front of it, or on a target). The reach is the
 * same rule for a creature and a person, the sides swapped (an enemy standing back, `standsBack`, is out of a short area as a party unit at range is).
 * A person's own area spares even its focus when that stands back;
 * an effect without `area` plays as it always has.
 * No random number is drawn here: the reach is a rule, and the avoid roll is made by the fight on its own stream.
 */

const A = CONFIG.combat.area;
const V = CONFIG.combat.avoid;

/**
 * The area an effect strikes with: a creature's damage, weapon blow or aura on enemies that carries a shape; a person's (hero, mate,
 * pet, totem: either side) area spell, a damage with `aoe`, a blow or an aura on `enemies` that carries one. A person's area without
 * a shape (the data has none such) plays as before: it reaches every living enemy.
 */
export function areaOf(caster: Unit, e: SpellEffectDef): SpellArea | undefined {
  if (caster.kind === 'mob') {
    if (e.kind === 'damage' || e.kind === 'weapon' || e.kind === 'powerDrain' || e.kind === 'powerBurn') return e.area;
    if (e.kind === 'aura' && (e.target === 'enemy' || e.target === 'enemies')) return e.area;
    // Garr's Antimagic Pulse: a dispel of magic on the enemies around him.
    if (e.kind === 'dispel' && e.target === 'enemies') return e.area;
    return undefined;
  }
  if (e.kind === 'damage') return e.aoe ? e.area : undefined;
  if (e.kind === 'weapon') return e.area;
  if (e.kind === 'aura' && e.target === 'enemies') return e.area;
  return undefined;
}

/**
 * Whether an enemy of the caster stands back, out of the reach of a short area: for a party unit's area, a creature in ranged mode
 * (a caster or shooter standing back, `mode`) or one running away, or an enemy player at range (range.ts atRange: a healer, a caster,
 * a shooter); for an enemy's area on the party, a party unit at range. The same rule both ways, only the sides swapped.
 */
export function standsBack(fight: Fight, u: Unit): boolean {
  if (u.side === 'party') return atRange(fight, u);
  if ((u.fleeUntil ?? 0) > fight.now || u.mode === 'ranged') return true;
  return isPlayerFoe(u) && atRange(fight, u);
}

/**
 * The area an effect strikes `t` with, for the avoid roll (fight.ts moves): a creature's (`areaOf`), or a person's area spell on the other
 * side's person (a damage with `aoe`, an aura on `enemies`, a blow of its own area): a party unit's on an enemy player, an enemy player's
 * on a party unit, the same rules both ways. Monsters never avoid (mayAvoid).
 */
export function avoidShape(caster: Unit, e: SpellEffectDef, t: Unit): SpellArea | undefined {
  if (caster.kind === 'mob') return areaOf(caster, e);
  if (caster.side === 'party' ? !isPlayerFoe(t) : t.side !== 'party' || !isPlayerFoe(caster) && caster.kind !== 'totem') return undefined;
  if (e.kind === 'damage') return e.aoe ? e.area : undefined;
  if (e.kind === 'weapon') return e.area;
  if (e.kind === 'aura' && e.target === 'enemies') return e.area;
  return undefined;
}

const enemiesOf = (fight: Fight, caster: Unit): Unit[] => (caster.side === 'party' ? fight.foes : fight.party);

/** The caster's current victim (its threat target), else the first enemy standing. */
export function victimOf(fight: Fight, caster: Unit): Unit | null {
  const t = caster.target ? fight.units.get(caster.target) : undefined;
  if (t && t.alive && t.side !== caster.side) return t;
  return enemiesOf(fight, caster).find((u) => u.alive) ?? null;
}

/**
 * Keeps `max` of a list, `first` (the cast's target or the victim) before the others. The others are drawn at random from `rng` when it is
 * given (CMaNGOS picks `MaxAffectedTargets` among the targets at random: Spell::FillAreaTargets, `Trinity::Containers::RandomResize`); without
 * one (a count for a rotation's decision, which draws nothing) they keep their order. No cap: as it is, no draw.
 */
export function capTargets(list: Unit[], first: Unit | null, max: number | undefined, rng?: Rng): Unit[] {
  if (!max || list.length <= max) return list;
  const head = first && list.includes(first) ? [first] : [];
  const rest = head.length ? list.filter((u) => u !== first) : [...list];
  const need = max - head.length;
  if (!rng) return [...head, ...rest.slice(0, need)];
  // (A partial shuffle: `need` draws, each one of what is left.)
  for (let i = 0; i < need; i++) {
    const j = i + rng.int(rest.length - i);
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  return [...head, ...rest.slice(0, need)];
}

/**
 * The enemies an area effect reaches (a party unit's: the foes in melee, its target standing for the victim; see `standsBack`).
 * - Around the caster under `rangedYd` (30): its victim and every enemy in melee (not at range, a pet among them, or one a foe is
 *   holding). The victim is always in, even a caster fighting alone, who is at range by range.ts and still the one hit; except for a person's
 *   self-centred area (`spell.range === 0`), which spares its focus too when that one stands back (issue #15). The ranged stand
 *   at their spells' range (up to 30 yd), so an area reaches them only from there on: then every enemy.
 * - A creature's cone by its `angle` (the dump's spell_cone, CMaNGOS Spell::GetCone): 180 degrees or more is the clump above; behind the caster
 *   (a negative angle: Tail Sweep, Tail Lash) `coneBehind` (3) of the melee, drawn, that are not its victim nor a tank; in front (a positive angle, or none) its
 *   victim and the units holding the caster (`Unit.holds`, a raid's tanks).
 * - Around a target: the target and up to `min(neighboursMax, round(r / spacingYd))` neighbours, the next living units after it in
 *   the party's order (wrapping round) that stand in its group, melee or at range.
 * Then the spell's `maxTargets` keeps that many, the cast's target (or the victim) first and the others drawn at random when the fight gives its `rng`.
 */
/** A boss of a raid encounter of several bosses (Fight.encounter): it stands apart from the others (`reach`). */
function apart(fight: Fight, caster: Unit): boolean {
  const e = fight.encounter;
  return !!e && e.bosses.length > 1 && e.bosses.includes(caster);
}

export function reach(fight: Fight, caster: Unit, area: SpellArea, spell: SpellDef, primary: Unit | null, rng?: Rng): Unit[] {
  const enemies = enemiesOf(fight, caster);
  // (A party unit's area has no victim of its own: the cast's target, which the caller resolves, is hit too, unless the area is the person's own, around themselves, and the target stands back.)
  const aimed = primary && primary.side !== caster.side && primary.alive ? primary : null;
  const victim = caster.side === 'party' ? aimed : victimOf(fight, caster);
  if (area.at === 'target') {
    const target = aimed ?? victimOf(fight, caster);
    if (!target) return [];
    const n = Math.min(A.neighboursMax, Math.round(area.r / A.spacingYd));
    const group = standsBack(fight, target);
    const list = [target];
    const from = enemies.indexOf(target);
    for (let k = 1; k < enemies.length && list.length <= n; k++) {
      const u = enemies[(from + k) % enemies.length];
      if (u.alive && u !== target && standsBack(fight, u) === group) list.push(u);
    }
    return capTargets(list, target, spell.maxTargets, rng);
  }
  // (A spare tank a script keeps waiting, Unit.rests, stands out of every area.)
  const live = enemies.filter((u) => u.alive && !u.rests);
  if (!live.length) return [];
  let list = live;
  // (A creature's cone: a person's cone, Cone of Cold or Frost Nova's, has no tank to spare nor to keep, it plays as the clump.)
  const angle = area.at === 'cone' && caster.kind === 'mob' ? area.angle ?? 1 : 180;
  if (Math.abs(angle) < 180) {
    // A cone's reach is a rule of who stands where: the victim faces the caster, the tanks hold it, the melee clump stands around it.
    if (angle < 0) list = live.filter((u) => u !== victim && !standsBack(fight, u) && u.role !== 'tank');
    else list = live.filter((u) => u === victim || u.holds === caster.id);
    // (Behind a dragon, as Classic's raids stood: a few of the melee, not all of them; which ones is drawn.)
    return capTargets(list, angle < 0 ? null : victim, angle < 0 ? Math.min(spell.maxTargets ?? A.coneBehind, A.coneBehind) : spell.maxTargets, rng);
  }
  if (area.at === 'cone' || area.r < A.rangedYd) {
    // A boss of a raid encounter fought together stands apart from the others, as Classic's raids kept them (the Twin Emperors, the trio, the
    // Horsemen in their corners): its own area reaches only those engaged with it, its victim, the tank holding it and the melee fighting it.
    if (apart(fight, caster)) return capTargets(live.filter((u) => u === victim || !standsBack(fight, u) && (u.holds === caster.id || foeOf(u, fight) === caster)), victim, spell.maxTargets, rng);
    // (Held: a person a foe is after stands in its melee whatever their role. A foe is never "held" this way: one standing back is away.)
    const held = new Set<string>();
    if (caster.side !== 'party') for (const f of fight.foes) if (f.alive && f.target) held.add(f.target);
    // (A person's area around themselves, not aimed, spares even the cast's focus when it stands back: it reaches what is near them.)
    const near = caster.kind !== 'mob' && spell.range === 0 && !!victim && standsBack(fight, victim) ? null : victim;
    list = live.filter((u) => u === near || !standsBack(fight, u) || held.has(u.id));
    return capTargets(list, near, spell.maxTargets, rng);
  }
  return capTargets(list, victim, spell.maxTargets, rng);
}

/**
 * Whether a unit may move out of a creature's area effect: a person (hero or mate) who is alive, not away, not stunned or feared,
 * and, against a creature, not its current victim (whoever holds the boss takes the blow). A pet or a totem never does.
 */
export function mayAvoid(fight: Fight, caster: Unit, u: Unit): boolean {
  if ((u.kind !== 'hero' && u.kind !== 'mate') || !u.alive || u.idle || u.stunnedUntil > fight.now) return false;
  // (A person's area on an enemy player: nobody is held, whoever the caster aims at steps out too; only a creature has a victim to keep.)
  if (caster.kind !== 'mob') return true;
  return victimOf(fight, caster)?.id !== u.id;
}

/**
 * The chance, 0..1, that a unit moves out of an area effect of `root` (the spell the creature cast: a triggered spell is judged by
 * the one that triggered it), or null when it cannot (an instant area whose radius is over `maxYd` cannot be outrun).
 * A base by how the spell announces itself: `cast` for a cast of `castMs` or more or a channel, in proportion between `instant` and
 * `cast` for a shorter one, `instant` for none, `tick` for a pulse or a tick of a periodic or ground area. Then `(mastery − 50) ×
 * perPoint`, the unit's own points (its tags, the callers of its group) and the ranged bonus, times its factors (a laggy one's on the
 * instant ones), kept to `min`..`max`.
 */
export function avoidChance(_fight: Fight, caster: Unit, root: SpellDef, area: SpellArea, u: Unit, tick: boolean): number | null {
  const ct = castTime(caster, root);
  let base: number;
  let instant = false;
  if (tick) base = V.tick;
  else if ((root.channelMs ?? 0) > 0 || ct >= V.castMs) base = V.cast;
  else if (ct > 0) base = V.instant + ((V.cast - V.instant) * ct) / V.castMs;
  else {
    if (area.r > V.maxYd) return null;
    base = V.instant;
    instant = true;
  }
  let p = base + ((u.mastery ?? 50) - 50) * V.perPoint + (u.avoidPts ?? 0) / 100;
  p *= u.avoidK ?? 1;
  if (instant) p *= u.instantAvoidK ?? 1;
  return Math.min(V.max, Math.max(V.min, p));
}
