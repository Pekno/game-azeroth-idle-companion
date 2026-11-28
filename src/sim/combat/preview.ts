import type { School, SpellDef } from '../../content/types.ts';
import { absorbBonus, healAmount, pointsRange, spellDamage, ticksOf, weaponBlow } from './damage.ts';
import { modsOf } from './mods.ts';
import { castTime, cost, durationMs, healthCost, modCooldown, ownCooldownMs } from './spells.ts';
import { critChance } from './table.ts';
import type { Unit } from './types.ts';

/*
 * What a spell does for a unit, as numbers and with no roll: the tooltip's data (ui/spell-tip.ts). The same terms as the fight
 * (damage.ts: the points' range, the spell power and attack power shares, the unit's damage and healing done, its talents' modifiers on the
 * spell: every one read through the function the fight reads it with), without the target's armor, resists and damage taken, and without the
 * dice: a range is the dump's low and high through the unit's stats.
 */

/** One effect of the spell that has points: a blow, a weapon strike, a heal, the dot / hot they leave, or the points an absorb aura soaks. */
export interface PreviewEffect {
  /** The spell's effect index. */
  index: number;
  kind: 'damage' | 'weapon' | 'heal' | 'absorb';
  /** The school of a blow (physical for a weapon strike); absent for a heal. */
  school?: School;
  /** The lowest and highest points of a blow, or of one tick when `periodic`. */
  min: number;
  max: number;
  periodic: boolean;
  /** A periodic effect: the ticks over its duration, the time between two, and the total over all of them. */
  ticks?: number;
  periodMs?: number;
  totalMin?: number;
  totalMax?: number;
  /** A heal that fills the target's life. */
  full?: boolean;
}

/** A spell's numbers for a unit. */
export interface SpellPreview {
  /** The cost in the spell's power (mana, rage, energy), or in life for a spell that spends it. */
  cost: number;
  /** The cast time in ms after the unit's haste (a channel: its length), 0 for an instant spell. */
  castMs: number;
  channel: boolean;
  cooldownMs: number;
  /** The chance (percent points) that a blow or a heal crits: the unit's melee crit for a physical spell, else its spell crit. */
  crit: number;
  effects: PreviewEffect[];
}

const round = (n: number): number => Math.max(0, Math.round(n));

/** The spell's numbers for the unit (a hero's unit, built once per render). */
export function spellPreview(unit: Unit, spell: SpellDef): SpellPreview {
  const level = unit.level;
  const ranged = spell.dmgClass === 'ranged';
  const mods = modsOf(unit, spell);
  const effects: PreviewEffect[] = [];
  spell.effects.forEach((e, index) => {
    if (e.kind === 'damage') {
      const [lo, hi] = pointsRange(e, spell, level, 0, mods);
      effects.push({ index, kind: 'damage', school: e.school, min: round(spellDamage(unit, unit, spell, e, lo, e.school, false)), max: round(spellDamage(unit, unit, spell, e, hi, e.school, false)), periodic: false });
    } else if (e.kind === 'weapon') {
      const w = ranged ? unit.stats.ranged : unit.stats.mainHand;
      if (!w) return;
      effects.push({ index, kind: 'weapon', school: 'physical', min: round(weaponBlow(unit, spell, e, w, w.min, { ranged })), max: round(weaponBlow(unit, spell, e, w, w.max, { ranged })), periodic: false });
    } else if (e.kind === 'heal') {
      if (e.full) {
        effects.push({ index, kind: 'heal', min: round(unit.stats.hpMax), max: round(unit.stats.hpMax), periodic: false, full: true });
        return;
      }
      const [lo, hi] = pointsRange(e, spell, level, 0, mods);
      effects.push({ index, kind: 'heal', min: round(healAmount(unit, spell, e, lo, false)), max: round(healAmount(unit, spell, e, hi, false)), periodic: false });
    } else if (e.kind === 'aura' && (e.aura === 'dot' || e.aura === 'hot') && (e.periodMs ?? 0) > 0) {
      const [lo, hi] = pointsRange(e, spell, level, 0, mods);
      const ticks = ticksOf(spell, e.periodMs as number, durationMs(unit, spell));
      let a: number;
      let b: number;
      let school: School | undefined;
      if (e.aura === 'dot') {
        school = e.school ?? spell.school;
        a = spellDamage(unit, unit, spell, e, lo, school, true);
        b = spellDamage(unit, unit, spell, e, hi, school, true);
      } else {
        a = healAmount(unit, spell, e, lo, true);
        b = healAmount(unit, spell, e, hi, true);
      }
      effects.push({
        index, kind: e.aura === 'dot' ? 'damage' : 'heal', ...(school ? { school } : {}), min: round(a), max: round(b), periodic: true,
        ticks, periodMs: e.periodMs, totalMin: round(a) * ticks, totalMax: round(b) * ticks,
      });
    } else if (e.kind === 'aura' && e.aura === 'absorb') {
      // The points the aura soaks, as the fight sets them (fight.ts addAura): the level's points, the talents' modifiers, the caster's power share.
      const [lo, hi] = pointsRange(e, spell, level, 0, mods);
      const bonus = absorbBonus(unit, spell, e);
      effects.push({ index, kind: 'absorb', min: round(lo + bonus), max: round(hi + bonus), periodic: false });
    }
  });
  const channel = !!spell.channelMs;
  return {
    cost: spell.healthCost ? healthCost(unit, spell) : Math.round(cost(unit, spell)),
    castMs: channel ? (spell.channelMs as number) : Math.round(castTime(unit, spell)),
    channel,
    // (The longer of the spell's own and its category's, as the dump gives them: a battle rez's configured half hour is the tooltip's text, spell-text.ts.)
    cooldownMs: Math.max(ownCooldownMs(unit, spell), modCooldown(unit, spell, spell.categoryMs ?? 0)),
    crit: critChance(unit, spell),
    effects,
  };
}
