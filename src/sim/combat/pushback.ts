/*
 * Spell pushback (CMaNGOS `Spell::Delayed` / `Spell::DelayedChannel`): a damaging hit on a player-like caster delays their cast or takes time
 * off their channel, by a series that shrinks with each pushback of the cast (`Spell::GetNextDelayAtDamageMsTime`), unless the unit's
 * pushback resist, a chance, makes them ignore the hit. The person's mastery has no say. `Fight.pushback` applies these numbers.
 */
import { CONFIG } from '../config.ts';
import type { SpellDef } from '../../content/types.ts';
import type { Rng } from '../rng.ts';
import { modsOf } from './mods.ts';
import type { Unit } from './types.ts';

const K = CONFIG.combat.pushback;

/** Only players are pushed back (CMaNGOS returns for any other caster): the hero and the mates, enemy players being mate-kind units. */
export const pushable = (u: Unit): boolean => u.kind === 'hero' || u.kind === 'mate';

/** The percent chance that the unit ignores a hit's pushback on this spell, 0..100: its talents' modifiers for the spell plus its auras and passives. */
export function pushbackResist(u: Unit, spell: SpellDef): number {
  return Math.max(0, Math.min(100, modsOf(u, spell).pushbackResist + u.stats.pushbackResist));
}

/** The resist's roll (`roll_chance_i`). A unit with no resist draws nothing. */
export const resisted = (resist: number, rng: Rng): boolean => resist > 0 && rng.next() * 100 < resist;

/** How long the next pushback delays a cast, or takes off a channel, `done` pushbacks already taken by it: 1000, 800, 600, 400, then 200 ms. */
export const pushbackMs = (done: number): number => Math.max(K.floorMs, K.firstMs - done * K.stepMs);
