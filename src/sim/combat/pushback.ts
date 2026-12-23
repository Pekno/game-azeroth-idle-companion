/*
 * Spell pushback (CMaNGOS `Spell::Delayed` / `Spell::DelayedChannel`): a damaging hit on a player-like caster delays their cast or takes a
 * part of their channel off. A fixed rule: no random number, and the person's mastery has no say. `Fight.pushback` applies these numbers.
 */
import { CONFIG } from '../config.ts';
import type { SpellDef } from '../../content/types.ts';
import { modsOf } from './mods.ts';
import type { Unit } from './types.ts';

const K = CONFIG.combat.pushback;

/** Only players are pushed back (CMaNGOS returns for any other caster): the hero and the mates, enemy players being mate-kind units. */
export const pushable = (u: Unit): boolean => u.kind === 'hero' || u.kind === 'mate';

/** The percent of a pushback the unit resists on this spell, 0..100: its talents' modifiers for the spell plus its auras and passives. */
export function pushbackResist(u: Unit, spell: SpellDef): number {
  return Math.max(0, Math.min(100, modsOf(u, spell).pushbackResist + u.stats.pushbackResist));
}

/** How long one hit delays a cast. */
export const castDelayMs = (resist: number): number => Math.trunc((K.castMs * (100 - resist)) / 100);

/** How long one hit takes off a channel: a share of its base duration. */
export const channelCutMs = (spell: SpellDef, resist: number): number =>
  Math.trunc((Math.trunc(((spell.channelMs ?? 0) * K.channelPct) / 100) * (100 - resist)) / 100);
