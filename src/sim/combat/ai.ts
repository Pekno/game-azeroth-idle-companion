import type { Content, CreatureCast, SpellDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import { fnv1a, type Rng } from '../rng.ts';
import { spellLocked } from './lock.ts';
import { atRange, inReach, meleeReach, outOfReach, reachTarget, rooted } from './range.ts';
import { cost } from './spells.ts';
import type { CastEntry, CreatureAi, Fight, Unit } from './types.ts';

/*
 * Creature AI: a creature swings like anyone, and casts from its `casts` (each on its own timers, the dump's AI) and nothing else: a creature with none casts nothing (the bar of creature_template_spells is gone, 2026-11-07). The fight schedules an `aiCast` event per timer; this module says what each one casts and on whom.
 */

const CR = CONFIG.combat.creature;

const between = (rng: Rng, r: readonly [number, number]): number => (r[1] > r[0] ? rng.range(r[0], r[1]) : r[0]);

const useful = (s: SpellDef): boolean => s.effects.length > 0;

/** Builds a creature's AI from its sheet (the spells the world holds): its casts (a totem's attack has its own timer). */
export function setupAi(content: Content, unit: Unit, o: { rng?: Rng; pickKey?: string } = {}): CreatureAi | undefined {
  const c = unit.creature;
  if (!c) return undefined;
  // A totem (Searing) throws its Attack back to back, every `castMs` of the spell from the plant on (CMaNGOS's TotemAI), not at a
  // creature's default cadence; fight.ts onAi resolves it instantly at each pulse. A totem whose spell is an area aura (Strength
  // of Earth…) has no timer: its auras were put on at the plant.
  if (unit.kind === 'totem') {
    const attack = unit.totemSpell && unit.totemSpell.effects.some((e) => e.kind === 'damage') ? unit.totemSpell : null;
    if (!attack) return undefined;
    const every = Math.max(200, attack.castMs);
    return { list: [{ spell: attack, initial: [every, every], repeat: [every, every], target: 'victim' }] };
  }
  // A pet casts what its own rotation holds (a beast's Growl, Bite and Claw, a demon's lines: rotation.ts petRotation) through the party's decide, and nothing on creature timers:
  // its wild creature's casts are not its own, and it has no built-in taunt (the dump's Growl is a threat only, issue #54).
  if (unit.kind === 'pet') return undefined;
  // A creature with timed casts (even none: an empty array) plays them and nothing else; one with none casts nothing.
  if (c.casts != null) return { list: null, casts: castEntries(content, c, o.rng, o.pickKey), lastCast: -Infinity, askAt: Infinity };
  return undefined;
}

/**
 * The entries of a creature's casts for one fight: of the casts that share a `pick` group, one is kept (a hash of the creature's id,
 * the group and `pickKey`, the fight's Rng state when none, read without advancing it); an `availability` under 100 is rolled once,
 * here, and a cast that fails is not in this fight's list. A cast whose spell does nothing is left out.
 */
function castEntries(content: Content, c: NonNullable<Unit['creature']>, rng: Rng | undefined, pickKey: string | undefined): CastEntry[] {
  const casts = c.casts ?? [];
  const key = pickKey ?? String(rng?.state ?? 0);
  const groups = new Map<string, number[]>();
  casts.forEach((e, i) => { if (e.pick) groups.set(e.pick, [...(groups.get(e.pick) ?? []), i]); });
  const kept = new Map<string, number>();
  for (const [g, ix] of groups) kept.set(g, ix[fnv1a(`${c.id}|${g}|${key}`) % ix.length]);
  const out: CastEntry[] = [];
  casts.forEach((cast, i) => {
    if (cast.pick && kept.get(cast.pick) !== i) return;
    const spell = content.spells[cast.spell];
    if (!spell || !useful(spell)) return;
    if ((cast.availability ?? 100) < 100 && rng && !rng.chance((cast.availability ?? 100) / 100)) return;
    out.push({ spell, cast, ready: false, spent: false });
  });
  return out;
}

/** The first times the AI wakes: one per list entry (index). */
export function aiTimers(unit: Unit, rng: Rng): Array<{ idx: number; in: number }> {
  const ai = unit.ai;
  if (!ai) return [];
  const out: Array<{ idx: number; in: number }> = [];
  if (ai.casts) ai.casts.forEach((e, idx) => out.push({ idx, in: between(rng, e.cast.initial) }));
  else if (ai.list) ai.list.forEach((e, idx) => out.push({ idx, in: between(rng, e.initial) }));
  return out;
}

/** The delay to the next time of a timer. */
export function aiRepeat(unit: Unit, idx: number, rng: Rng): number {
  const ai = unit.ai;
  if (!ai) return 0;
  if (idx >= 0 && ai.casts) {
    const c = ai.casts[idx].cast;
    // (A cast with a chance is looked at every list tick at the soonest: a repeat of 0 is not a cast per gcd.)
    return c.chance ? Math.max(CR.listTickMs, between(rng, c.repeat)) : between(rng, c.repeat);
  }
  if (idx >= 0 && ai.list) return between(rng, ai.list[idx].repeat);
  return 0;
}

/** Who a creature is hitting now (its threat-driven target), or the first living enemy. */
export function creatureTarget(unit: Unit, fight: Fight): Unit | null {
  const enemies = unit.side === 'foe' ? fight.party : fight.foes;
  const t = unit.target ? fight.units.get(unit.target) : undefined;
  if (t && t.alive) return t;
  return enemies.find((u) => u.alive) ?? null;
}

const allies = (unit: Unit, fight: Fight): Unit[] => (unit.side === 'foe' ? fight.foes : fight.party).filter((u) => u.alive);

/** The ally with the lowest life share, the creature itself included. */
function weakestAlly(unit: Unit, fight: Fight): Unit {
  let best = unit;
  for (const a of allies(unit, fight)) if (a.hp / a.stats.hpMax < best.hp / best.stats.hpMax) best = a;
  return best;
}

/**
 * The friend (the creature included) who misses the most life, if he misses more than a cast's `allyHurt` says (CMaNGOS's
 * DoSelectLowestHpFriendly: points, or percent of his life): null when nobody does.
 */
function hurtAlly(unit: Unit, fight: Fight, need: NonNullable<CreatureCast['allyHurt']>): Unit | null {
  let best: Unit | null = null;
  let most = need.missing;
  for (const a of allies(unit, fight)) {
    const missing = need.percent ? (100 * (a.stats.hpMax - a.hp)) / Math.max(1, a.stats.hpMax) : a.stats.hpMax - a.hp;
    if (missing > most) { best = a; most = missing; }
  }
  return best;
}

/** What a list timer casts (a totem's attack): the spell and its target, or null. */
export function aiChoose(unit: Unit, fight: Fight, idx: number): { spell: SpellDef; target: Unit } | null {
  const ai = unit.ai;
  if (!ai) return null;
  if (idx >= 0 && ai.list) {
    // (A totem's attack: always its victim.)
    const e = ai.list[idx];
    const target = creatureTarget(unit, fight);
    return target ? { spell: e.spell, target } : null;
  }
  return null;
}

/**
 * Whether a creature can pay a spell now: a `free` cast (triggered, forced), a spell that costs nothing, or enough mana. Only mana
 * is paid (power.ts `spend` charges a creature's mana alone: a rage or energy spell of the dump costs it nothing).
 */
export const affordable = (u: Unit, spell: SpellDef, free: boolean): boolean => free || spell.power !== 'mana' || cost(u, spell) === 0 || u.mana >= cost(u, spell);

/**
 * The living units a ready cast could be cast on now, by its target kind: `self`; `victim` (the threat target); `ally` (the weakest
 * friend, or with `allyHurt` the one who misses the most life; with `ifMissing`, every friend without the spell's aura); `random` (any
 * enemy); `other` (an enemy that is not the victim, the victim when alone); `ranged` (an enemy at range, any when none); `melee` (an enemy
 * not at range, any when none); with `ifMissing`, only those not carrying an aura of the spell. An empty pool: the cast waits for its
 * condition (`whenCasting`: the victim is casting; `targetHp`: the victim's life percent is in the window; `allyHurt`: a friend is hurt).
 * No draw: the pool is a rule, the pick from it is the fight's.
 */
export function castPool(unit: Unit, fight: Fight, e: CastEntry): Unit[] {
  const enemies = (unit.side === 'foe' ? fight.party : fight.foes).filter((u) => u.alive);
  let list: Unit[];
  switch (e.cast.target) {
    case 'self': list = [unit]; break;
    case 'ally': {
      if (e.cast.ifMissing) list = allies(unit, fight);
      else if (e.cast.allyHurt) { const h = hurtAlly(unit, fight, e.cast.allyHurt); list = h ? [h] : []; }
      else list = [weakestAlly(unit, fight)];
      break;
    }
    case 'victim': { const v = creatureTarget(unit, fight); list = v ? [v] : []; break; }
    case 'random': list = enemies; break;
    case 'other': { const v = creatureTarget(unit, fight); const rest = enemies.filter((u) => u !== v); list = rest.length ? rest : v ? [v] : []; break; }
    case 'ranged': { const r = enemies.filter((u) => atRange(fight, u)); list = r.length ? r : enemies; break; }
    case 'melee': { const r = enemies.filter((u) => !atRange(fight, u)); list = r.length ? r : enemies; break; }
    case 'hateful': {
      // (Patchwerk's Hateful Strike, boss_patchwerk.cpp: among the top `top` on its threat who stand in its melee, the one with the most life.)
      const top = enemies.filter((u) => (unit.threat.get(u.id) ?? 0) > 0).sort((a, b) => (unit.threat.get(b.id) ?? 0) - (unit.threat.get(a.id) ?? 0)).slice(0, e.cast.top ?? 4);
      const near = top.filter((u) => !atRange(fight, u));
      const best = near.reduce<Unit | null>((m, u) => (!m || u.hp > m.hp ? u : m), null);
      const v = best ?? creatureTarget(unit, fight);
      list = v ? [v] : [];
      break;
    }
  }
  const c = e.cast;
  // The conditions on the victim (the core's GetVictim) and on a hurt friend hold for any target kind.
  if (c.whenCasting || c.targetHp || (c.allyHurt && c.target !== 'ally')) {
    const v = creatureTarget(unit, fight);
    if (c.whenCasting && !v?.casting) return [];
    if (c.targetHp) {
      const pct = v ? (100 * v.hp) / Math.max(1, v.stats.hpMax) : -1;
      if (!v || pct < c.targetHp[0] || pct > c.targetHp[1]) return [];
    }
    if (c.allyHurt && c.target !== 'ally' && !hurtAlly(unit, fight, c.allyHurt)) return [];
  }
  return c.ifMissing ? list.filter((t) => !t.auras.some((a) => a.spell.id === e.spell.id)) : list;
}

/** Whether the creature's life percent is within a cast's `hp` window (no window: always). */
const inWindow = (unit: Unit, e: CastEntry): boolean => {
  const w = e.cast.hp;
  if (!w) return true;
  const pct = (100 * unit.hp) / Math.max(1, unit.stats.hpMax);
  return pct >= w[0] && pct <= w[1];
};

/** Whether the creature's mana percent is within a cast's `mana` window (no window: always; no mana: never). */
const manaWindow = (unit: Unit, e: CastEntry): boolean => {
  const w = e.cast.mana;
  if (!w) return true;
  if (unit.manaMax <= 0) return false;
  const pct = (100 * unit.mana) / unit.manaMax;
  return pct >= w[0] && pct <= w[1];
};

/**
 * What a creature that can act casts now, among its ready entries that are castable (inside their `hp` window, with a target):
 * if any has a weight over 0, one of those drawn by weight (a draw only when two or more are castable); else the first in the list's
 * order. Null: nothing is ready; 'wait': some are ready and none is castable (an hp window not reached).
 */
export function castsChoose(unit: Unit, fight: Fight): { entry: CastEntry; target: Unit } | 'wait' | null {
  const casts = unit.ai?.casts;
  if (!casts) return null;
  let anyReady = false;
  const ok: Array<{ entry: CastEntry; pool: Unit[] }> = [];
  for (const entry of casts) {
    if (!entry.ready) continue;
    anyReady = true;
    if (!inWindow(unit, entry) || !manaWindow(unit, entry)) continue;
    // A twin entry plays in its own mode; a `near` one only once the creature has reached its victim.
    if (entry.cast.mode && entry.cast.mode !== (unit.mode ?? 'melee')) continue;
    if (entry.cast.near && !inReach(fight, unit)) continue;
    // A raid encounter's own condition on a cast (Vek'lor's Arcane Burst).
    if (fight.encounter?.script.canCast && !fight.encounter.script.canCast(fight, unit, entry.spell)) continue;
    // An `outOfReach` cast is the creature's answer to a victim its melee cannot touch.
    if (entry.cast.outOfReach && !outOfReach(fight, unit)) continue;
    // Silenced, or its school locked by an interrupt (lock.ts); a `free` cast (triggered, forced) is not cast by the creature.
    if (entry.cast.free !== true && spellLocked(unit, entry.spell, fight.now)) continue;
    if (!affordable(unit, entry.spell, entry.cast.free === true)) {
      // (The core's CAST_FAIL_POWER: a ranged creature that cannot pay its main spell goes to melee: fight.ts aiAct reads `oom`.)
      if (unit.ranged && unit.mode === 'ranged' && unit.creature?.ranged?.main.includes(entry.spell.id)) unit.ranged.oom = true;
      continue;
    }
    let pool = castPool(unit, fight, entry);
    // A rooted creature's melee spell lands only on a unit at it: its victim if in reach, else the highest-threat unit at it (range.ts reachTarget).
    if (entry.spell.dmgClass === 'melee' && rooted(fight, unit)) {
      const k = entry.cast.target;
      if (k === 'victim' || k === 'hateful') { const t = reachTarget(fight, unit); pool = t ? [t] : []; }
      else if (k !== 'self' && k !== 'ally') pool = pool.filter((t) => meleeReach(fight, unit, t));
    }
    if (pool.length) ok.push({ entry, pool });
  }
  if (!anyReady) return null;
  if (!ok.length) return 'wait';
  const weighted = ok.filter((x) => x.entry.cast.weight > 0);
  const pick = weighted.length >= 2 ? fight.rng.weighted(weighted, (x) => x.entry.cast.weight) : weighted.length === 1 ? weighted[0] : ok[0];
  const target = pick.pool.length > 1 && pick.entry.cast.target !== 'victim' ? pick.pool[fight.rng.int(pick.pool.length)] : pick.pool[0];
  return { entry: pick.entry, target };
}
