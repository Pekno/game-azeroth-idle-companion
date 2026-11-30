import type { SpellDef } from '../../../content/types.ts';
import { refresh, removeAura } from '../auras.ts';
import { pointsRange, spellDamage, ticksOf } from '../damage.ts';
import { critMult, resistFraction } from '../table.ts';
import { durationMs } from '../spells.ts';
import { gain } from '../power.ts';
import { wanding } from '../range.ts';
import type { Unit } from '../types.ts';
import type { TalentScript } from './index.ts';

/*
 * The mage's talent scripts (the hand-written effects of its talents: the importer's tools/import-cmangos/talents/Mage.json names each by
 * an id; see ./index.ts for the hooks and how a script is written). The semantics are CMaNGOS's (UnitAuraProcHandler.cpp HandleDummyAuraProc,
 * ClassScripts/Mage.cpp); each script says its source.
 */

/** Ignite (12654): the damage over time a fire crit lays, 4 s of a tick every 2 s, stacking five times. */
const IGNITE = 12654;
/** Combustion's crit stack (28682: +10 % fire crit a stack, ten stacks) and the spell that starts it (11129). */
const COMBUSTION_STACK = 28682;
const COMBUSTION = 11129;

const isFire = (s: SpellDef | undefined): s is SpellDef => !!s && s.school === 'fire' && s.family === 3 && s.dmgClass === 'magic';

/** A spell's base mana cost (its own, before any modifier): what Master of Elements gives a share of. */
function baseCost(spell: SpellDef, u: Unit): number {
  const lv = spell.maxLevel > 0 ? Math.min(u.level, spell.maxLevel) : u.level;
  return spell.cost + spell.costPerLevel * Math.max(0, lv - spell.spellLevel) + (spell.costPct * u.baseMana) / 100;
}

/** Whether a unit is frozen: a frost spell roots it (Frost Nova, Frostbite): CMaNGOS's AURA_STATE_FROZEN. */
const frozen = (u: Unit): boolean => u.auras.some((a) => a.kind === 'root' && a.spell.school === 'frost');

/** The crits Combustion has left to count, by unit (the aura that carries the stacks has no counter of its own). */
const combustionLeft = new WeakMap<Unit, number>();
/** The last cast Master of Elements gave mana for, by unit: it pays once a cast, whoever the cast hit (`procOnce`). */
const masterLast = new WeakMap<Unit, string>();

export const SCRIPTS_MAGE: Record<string, TalentScript> = {
  /**
   * Ignite (11119 and its ranks; HandleDummyAuraProc case 11119 to 12848): a critical hit of a fire spell sets the target burning for `v` percent
   * of the blow's damage a tick, two ticks (8 to 40 % in all). The amount is the blow's own (no spell power, no modifier: `trigger`'s `points`).
   */
  'mage.ignite': {
    onEvent(fight, by, to, ev, spell, crit, v, _v2, dealt) {
      if (ev !== 'spellHit' || !crit || !isFire(spell) || spell.id === IGNITE || !dealt || dealt <= 0) return;
      const ignite = fight.content.spells[IGNITE];
      if (ignite) fight.trigger(by, ignite, to, (dealt * v) / 100);
    },
    // The estimate: a crit of a fire spell lays `v` percent of the blow's damage a tick for the spell's ticks. The blow is the line's mean hit
    // (points, spell power, the foe's resistance) times the crit's multiplier. Refreshes and stacks are not modelled: a crit while the
    // fire burns restarts it (no extra tick), and the engine's five stacks are not counted.
    estimate(u, vs, ctx, v) {
      const ignite = ctx.spell(IGNITE);
      const dot = ignite?.effects.find((e) => e.kind === 'aura' && e.aura === 'dot');
      if (!ignite || !dot || dot.kind !== 'aura') return {};
      const ticks = ticksOf(ignite, dot.periodMs ?? 1000, durationMs(u, ignite));
      let dps = 0;
      for (const l of ctx.events) {
        const s = l.spell;
        if (l.ev !== 'spellHit' || !isFire(s) || s.id === IGNITE || l.crit <= 0) continue;
        const e = s.effects.find((x) => x.kind === 'damage' && !x.aoe && !(x.chain && x.chain > 1));
        if (!e || e.kind !== 'damage') continue;
        const [lo, hi] = pointsRange(e, s, u.level, 0);
        const hit = spellDamage(u, vs, s, e, (lo + hi) / 2, e.school, false) * (1 - resistFraction(u, vs, e.school)) * critMult(u, s, 'spell');
        dps += l.rate * l.crit * hit;
      }
      return { dps: (dps * v * ticks) / 100 };
    },
  },

  /**
   * Combustion (11129; HandleDummyAuraProc case 11129): the cast puts the first stack of 28682 (+`v2` percent crit on fire spells) on the mage; each
   * fire spell that hits adds a stack, and the effect ends with the `v`th critical hit (the spell's ProcCharges: 3), taking every stack with it.
   */
  'mage.combustion': {
    onCast(_fight, u, spell, _target, v) {
      if (spell.id === COMBUSTION) combustionLeft.set(u, v);
    },
    onEvent(fight, by, _to, ev, spell, crit, v) {
      if (ev !== 'spellHit' || !isFire(spell) || spell.id === COMBUSTION_STACK) return;
      const stack = fight.content.spells[COMBUSTION_STACK];
      if (!stack || !by.auras.some((a) => a.id === COMBUSTION_STACK)) return;
      if (crit) {
        const left = (combustionLeft.get(by) ?? v) - 1;
        if (left <= 0) {
          // The last charge and a crit: every stack goes, and none is added.
          for (const a of by.auras.filter((x) => x.id === COMBUSTION_STACK)) removeAura(by, a);
          combustionLeft.delete(by);
          refresh(by);
          return;
        }
        combustionLeft.set(by, left);
      }
      fight.trigger(by, stack, by);
    },
  },

  /**
   * Shatter (ClassScripts/Mage.cpp ShatterMage): `v` percentage points of crit chance with every spell against a frozen target, 10 to 50.
   * Frozen: rooted by a frost spell (Frost Nova, Frostbite). Only the spells of the aura's family mask (the talent's `fam`/`mask`, spell_affect row 11170:
   * Aura::isAffectedOnSpell, read by CalculateSpellCritChance) gain it: table.ts critChance asks the mask, so a wand's shot (family 0) gets nothing.
   */
  'mage.shatter': {
    critVs(_by, to, spell, v) {
      // (A blow with no spell, a staff's or a wand's, gains nothing: the table asks for no spell, and the mask keeps the rest.)
      return spell && frozen(to) ? v : 0;
    },
  },

  /**
   * Master of Elements (HandleDummyAuraProc, SpellIconID 1920): a critical hit of a fire or a frost spell gives back `v` percent of the spell's
   * base mana cost (its own cost, before any modifier), once a cast.
   */
  'mage.masterOfElements': {
    onEvent(fight, by, _to, ev, spell, crit, v) {
      if (ev !== 'spellHit' || !crit || !spell || spell.family !== 3 || (spell.school !== 'fire' && spell.school !== 'frost') || by.manaMax <= 0) return;
      const key = `${spell.id}@${fight.now}`;
      if (masterLast.get(by) === key) return;
      const base = baseCost(spell, by);
      if (base <= 0) return;
      masterLast.set(by, key);
      gain(by, 'mana', (base * v) / 100);
    },
    // The estimate: `v` percent of the base cost on each fire or frost crit (once a cast: the lines are per cast).
    estimate(u, _vs, ctx, v) {
      if (u.manaMax <= 0) return {};
      let mana = 0;
      for (const l of ctx.events) {
        const s = l.spell;
        if (l.ev !== 'spellHit' || !s || s.family !== 3 || (s.school !== 'fire' && s.school !== 'frost')) continue;
        mana += l.rate * l.crit * Math.max(0, baseCost(s, u));
      }
      return { mana: (mana * v) / 100 };
    },
  },

  /**
   * Magic Absorption (HandleDummyAuraProc, SpellIconID 459): when the mage fully resists a spell, `v` percent of their maximum mana comes back (spell 29442).
   * (Its other effect, `v` times two resistance points, is the talent's own stat.)
   */
  'mage.magicAbsorption': {
    onEvent(_fight, by, _to, ev, _spell, _crit, v) {
      if (ev === 'resist' && by.manaMax > 0) gain(by, 'mana', (by.manaMax * v) / 100);
    },
  },

  /**
   * Wand Specialization (aura 79 over the magic schools, with a wand in hand): `v` percent more damage on the wand's own blows (Shoot). The dump's
   * aura reads like a stat, but Classic's tooltip, and the server's equipment test, aim it at the wand alone: the spells are not touched.
   */
  'mage.wandSpecialization': {
    onDamage(by, _to, spell, v) {
      return !spell && wanding(by) ? 1 + v / 100 : 1;
    },
  },

  /**
   * Improved Fire Ward and Frost Warding (CMaNGOS ClassScripts/Mage.cpp:43-74, the Ward's aura-value calculation adds the talent's points): `v` percent more chance for the ward's
   * reflect, `v2` the schools' mask of the ward it improves (4 fire, 16 frost). The ward's own reflect effect carries a base of 0; the chance is laid on it after the cast.
   */
  'mage.wardReflect': {
    afterCast(_fight, u, spell, _target, _landed, v, v2) {
      for (const a of u.auras) if (a.kind === 'reflect' && a.spell === spell && ((a.misc ?? 0) & v2) !== 0) a.amount += v;
    },
  },

  /** Arcane Resilience (aura 182, MOD_RESISTANCE_OF_STAT_PERCENT): armor equal to `v` percent of the total intellect (gear, talents and buffs: the `after` hook reads the stats as they finally stand). */
  'mage.arcaneResilience': {
    after(s, _u, v) {
      s.armor += (s.int * v) / 100;
    },
  },
};
