import type { PowerType, SpellDef } from '../../content/types.ts';
import { CONFIG } from '../config.ts';
import { cost, healthCost } from './spells.ts';
import type { Unit } from './types.ts';

/* Rage, energy and mana: what a blow gives, what a spell costs, what the regen tick restores. */

const K = CONFIG.combat;
const CR = K.creature;

/** Classic's rage conversion: the damage that is worth 1 rage... RC(L) = 0.0091107836 L² + 3.225598133 L + 4.2652911. */
export const rageConversion = (level: number): number => 0.0091107836 * level * level + 3.225598133 * level + 4.2652911;

/** Rage from damage dealt by a white blow. */
export const rageFromDamage = (dealt: number, level: number): number => (K.rage.dealt * dealt) / rageConversion(level);

/** Rage from damage taken. */
export const rageTaken = (taken: number, level: number): number => (K.rage.taken * taken) / rageConversion(level);

/** Gives a unit rage, energy or mana (when `type` is the fight's power, or mana); caps at the pool's end. Returns what was added. */
export function gain(u: Unit, type: PowerType, n: number): number {
  if (type === 'mana') {
    const m = Math.min(u.manaMax, u.mana + n);
    const d = m - u.mana;
    u.mana = m;
    return d;
  }
  if (u.power !== type) return 0;
  const p = Math.min(u.powMax, Math.max(0, u.pow + n));
  const d = p - u.pow;
  u.pow = p;
  return d;
}

/** Whether a unit fights on this power: mana for one with a mana pool that is its power now (a bear druid has rage, its mana is not drained), else the unit's own. */
export const usesPower = (u: Unit, type: PowerType): boolean => (type === 'mana' ? u.power === 'mana' && u.manaMax > 0 : u.power === type);

/** Takes up to `n` of a unit's power of that type, returns what was taken (power drain and burn: CMaNGOS `ModifyPower(-min(n, current))`). */
export function takePower(u: Unit, type: PowerType, n: number): number {
  if (type === 'mana') {
    const d = Math.max(0, Math.min(n, u.mana));
    u.mana -= d;
    return d;
  }
  const d = Math.max(0, Math.min(n, u.pow));
  u.pow -= d;
  return d;
}

/** Pays a spell's cost now: its power (from the pool it uses) and its life; a mana spend resets the five-second clock. */
export function spend(u: Unit, spell: SpellDef, now: number): void {
  const c = cost(u, spell);
  if (c > 0) {
    if (spell.power === 'mana') {
      u.mana = Math.max(0, u.mana - c);
      u.lastSpendAt = now;
    } else if (u.power === spell.power) u.pow = Math.max(0, u.pow - c);
  }
  const h = healthCost(u, spell);
  if (h > 0) u.hp = Math.max(1, u.hp - h);
}

/** Energy per regen tick: +20, capped. */
export function energyTick(u: Unit): number {
  return u.power === 'energy' ? gain(u, 'energy', K.energy.tick * (u.stats.energyMult ?? 1)) : 0;
}

/** Focus per regen tick (a hunter's beast): Classic's 24 per 4 s, spread on the engine's tick. */
export function focusTick(u: Unit): number {
  return u.power === 'focus' ? gain(u, 'focus', K.pet.focus.perTick * u.stats.regenMult) : 0;
}

/** The mana a unit regenerates per 2 s tick, `base + spirit × perSpirit`: its class's (Classic's), or the pet's (CONFIG.combat.pet.regen). Null for a unit with neither. */
export function regenOf(u: Pick<Unit, 'kind' | 'cls'>): { base: number; perSpirit: number } | null {
  if (u.kind === 'pet') return K.pet.regen;
  const k = u.cls ? K.classes[u.cls as keyof typeof K.classes] : undefined;
  return k ? k.regen : null;
}

/**
 * Mana per regen tick (every 2 s): `base + spirit × perSpirit` only 5 s after the last spend (or while the unit's casting
 * does not stop it), plus `mp5` (per 5 s) always.
 */
export function manaTick(u: Unit, now: number): number {
  if (u.manaMax <= 0) return 0;
  const k = regenOf(u);
  const free = now - u.lastSpendAt >= K.fiveSecondMs;
  // (Casting keeps `castRegen` of the regeneration, 0 to 1: Meditation, Spirit Tap.)
  const share = free ? 1 : Math.min(1, u.stats.castRegen);
  let n = (u.stats.mp5 * K.regenMs) / 5000;
  if (k && share > 0) n += (k.base + u.stats.spi * k.perSpirit) * u.stats.regenMult * share;
  // A creature (Creature.cpp:792-835): once 5 s have passed since its last mana use, maxMana / 20 per core regen tick (5 s), here spread on the engine's tick.
  if (u.kind === 'mob' && now - u.lastSpendAt >= K.fiveSecondMs) n += (u.manaMax * CR.manaRegen * K.regenMs) / CR.regenTickMs;
  return gain(u, 'mana', n);
}
