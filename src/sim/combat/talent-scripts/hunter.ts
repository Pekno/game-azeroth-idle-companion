import type { DispelType, School, SpellDef, SpellEffectDef } from '../../../content/types.ts';
import { refresh, removeAura } from '../auras.ts';
import { pointsRange } from '../damage.ts';
import { durationMs } from '../spells.ts';
import { flagsOf } from '../mods.ts';
import type { Fight, Unit } from '../types.ts';
import type { TalentScript } from './index.ts';

/*
 * The hunter's talent scripts (the hand-written effects of its talents: the importer's tools/import-cmangos/talents/Chasseur.json names each by
 * an id; see ./index.ts for the hooks and how a script is written).
 *
 * - `hunter.slaying` (Monster Slaying, Humanoid Slaying): `v` percent more damage and `v` points of crit against the creature types of the mask `v2`
 *   (the dump's aura 168 and 169, miscvalue = 1 << (CreatureType - 1)); a unit with no creature sheet (an enemy player) is a humanoid.
 * - `hunter.improvedHawk` (Improved Aspect of the Hawk): while the hunter holds an Aspect of the Hawk, a ranged hit has `v` percent to give Quick
 *   Shots (+30 % ranged haste for 12 s, the Aspect's own triggered spell 6150, which no engine rule plays by itself).
 * - `hunter.improvedMendPet` (Improved Mend Pet): each tick of Mend Pet has `v` percent to dispel one curse, disease, magic or poison from the pet
 *   (CMaNGOS's ImprovedMendPet script: a proc of the Mend Pet's tick casting spell 24406, a dispel).
 * - `hunter.spiritBond` (Spirit Bond): the hunter and the pet regenerate `v` percent of their life every 10 s (the pet aura 19579 / 24529,
 *   APPLY_AREA_AURA_PET with OBS_MOD_HEALTH every 10 s), laid at the hunter's first event of the fight as a permanent heal over time.
 * - `hunter.improvedScorpidSting` (Improved Scorpid Sting): when a Scorpid Sting lands, `v` percent (10 / 20 / 30) of its Strength cut, cut again from the foe's
 *   Stamina for as long as the sting lasts (CMaNGOS SpellAuras.cpp HandleAuraModStat, family flag 0x8000: casts spell 19486 with that value; the integer
 *   division truncates, and the largest sting's 68 gives at most 20). Played by the `onLand` hook and `fight.layAura`: no second hit roll.
 * - `hunter.intimidation` (Intimidation, aimed at the pet): the line's aura on the pet is the dump's proc (the pet's next melee blow casts spell
 *   24394: a stun and a threat on its victim); the engine plays no `procTrigger` aura, so the pet's script spends it.
 */

/** The creature type's bit of a unit (CreatureType n is bit n - 1): a unit with no creature sheet is a humanoid, 7. */
function typeBit(to: Unit): number {
  const t = to.creature ? to.creature.ctype ?? 0 : 7;
  return t > 0 ? 1 << (t - 1) : 0;
}

/** Quick Shots, the Aspect of the Hawk's proc spell. */
const QUICK_SHOTS = 6150;
/** Mend Pet's family flag (`SpellDef.familyFlags` of the line). */
const MEND_PET = 8388608n;
/** The Scorpid Sting's family flag (`SpellDef.familyFlags` of the line), and Improved Scorpid Sting's stamina cut (spell 19486; the stat's misc 2 is the Stamina). */
const SCORPID_STING = 32768n;
const STING_STAMINA = 19486;
/** How often Spirit Bond heals (its aura's amplitude). */
const BOND_PERIOD_MS = 10000;

/** A spell made of these effects: the shape the engine needs of a spell it has no row for (a talent's own effect, which the dump holds only as a script). */
function plain(id: number, name: string, school: School, effects: SpellEffectDef[], over: Partial<SpellDef> = {}): SpellDef {
  return {
    id, name, rank: 1, line: '', level: 0, spellLevel: 0, maxLevel: 0, school, power: 'mana', cost: 0, costPct: 0, costPerLevel: 0, castMs: 0, cooldownMs: 0, gcdMs: 0,
    durationMs: 0, range: 0, minRange: 0, stances: 0, dmgClass: 'none', family: 0, familyFlags: '0', multiplier: [1, 1, 1], effects, ...over,
  };
}

/** Improved Scorpid Sting's stamina cut: the engine has no row for it, the amount is the script's (`layAura`). */
const STAMINA_CUT = plain(STING_STAMINA, 'Improved Scorpid Sting', 'nature', [{ kind: 'aura', aura: 'stat', target: 'enemy', min: 0, max: 0, perLevel: 0, misc: 2 }], { durationMs: 20000 });

const DISPELS = new Map<DispelType, SpellDef>();
/** Improved Mend Pet's dispel (spell 24406) of one kind: the engine's dispel takes one type, so the type is the one of the pet's debuff. */
function dispelOf(type: DispelType): SpellDef {
  let s = DISPELS.get(type);
  if (!s) DISPELS.set(type, (s = plain(24406, 'Improved Mend Pet', 'nature', [{ kind: 'dispel', target: 'pet', n: 1, type }])));
  return s;
}

const BONDS = new Map<string, SpellDef>();
/** Spirit Bond's heal over time on `who` for `amount` life every 10 s, until the fight ends. */
function bondOf(id: number, who: 'self' | 'pet', amount: number): SpellDef {
  const key = `${id}|${who}|${amount}`;
  let s = BONDS.get(key);
  if (!s) {
    s = plain(id, 'Spirit Bond', 'nature', [{ kind: 'aura', aura: 'hot', target: who, min: amount, max: amount, perLevel: 0, periodMs: BOND_PERIOD_MS, coef: 0 }], { permanent: true });
    BONDS.set(key, s);
  }
  return s;
}

/** The units a fight has already bonded (the hunter, then the pet), by fight: a fight is a fresh object, so nothing carries over. */
const BONDED = new WeakMap<Fight, WeakSet<Unit>>();

export const SCRIPTS_HUNTER: Record<string, TalentScript> = {
  'hunter.slaying': {
    onDamage: (_by, to, _spell, v, v2) => ((v2 & typeBit(to)) !== 0 ? 1 + v / 100 : 1),
    critVs: (_by, to, _spell, v, v2) => ((v2 & typeBit(to)) !== 0 ? v : 0),
  },

  'hunter.improvedHawk': {
    onEvent(fight, by, _to, ev, _spell, _crit, v) {
      if (ev !== 'rangedHit') return;
      if (!by.auras.some((a) => a.spell.line === 'Aspect of the Hawk')) return;
      const quick = fight.content.spells[QUICK_SHOTS];
      if (quick && fight.procRng.chance(v / 100)) fight.trigger(by, quick, by);
    },
    // The estimate: while the Aspect is held, each ranged blow has `v` percent to lay Quick Shots, whose haste is up for its duration after
    // the last proc: 1 - exp(-procs a second × duration). Both calls (the white shot, the yellow ones) price their own lines.
    estimate(u, _vs, ctx, v) {
      const held = u.posture?.line === 'Aspect of the Hawk' || u.auras.some((a) => a.spell.line === 'Aspect of the Hawk') || u.rotation.some((r) => r.cond === 'buff' && r.spell.line === 'Aspect of the Hawk');
      const quick = ctx.spell(QUICK_SHOTS);
      const e = quick?.effects.find((x) => x.kind === 'aura' && x.aura === 'rangedHaste' && x.target === 'self' && x.pct);
      if (!held || !quick || !e || e.kind !== 'aura') return {};
      let shots = 0;
      for (const l of ctx.events) if (l.ev === 'rangedHit') shots += l.rate;
      const [lo, hi] = pointsRange(e, quick, u.level);
      return { hasteRanged: (1 - Math.exp(-((shots * v) / 100) * (durationMs(u, quick) / 1000))) * ((lo + hi) / 2 / 100) };
    },
  },

  'hunter.improvedMendPet': {
    onEvent(fight, by, to, ev, spell, _crit, v) {
      if (ev !== 'periodic' || !spell || spell.family !== 9 || (flagsOf(spell) & MEND_PET) === 0n) return;
      if (!fight.procRng.chance(v / 100)) return;
      const bad = to.auras.find((a) => a.spell.dispel && fight.units.get(a.by)?.side !== to.side);
      if (bad?.spell.dispel) fight.trigger(by, dispelOf(bad.spell.dispel), to);
    },
  },

  'hunter.spiritBond': {
    onEvent(fight, by, _to, _ev, _spell, _crit, v) {
      let done = BONDED.get(fight);
      if (!done) BONDED.set(fight, (done = new WeakSet()));
      if (!done.has(by)) {
        done.add(by);
        fight.trigger(by, bondOf(19578, 'self', (by.stats.hpMax * v) / 100), by);
      }
      for (const p of fight.units.values()) {
        if (p.owner !== by.id || p.kind !== 'pet' || !p.alive || done.has(p)) continue;
        done.add(p);
        fight.trigger(by, bondOf(20895, 'pet', (p.stats.hpMax * v) / 100), p);
      }
    },
  },

  'hunter.improvedScorpidSting': {
    onLand(fight, by, spell, to, v) {
      if (spell.family !== 9 || (flagsOf(spell) & SCORPID_STING) === 0n || !to.alive) return;
      // The sting's own Strength cut on the foe, which the stamina cut follows: a share of its value, whole points, and gone with it.
      const cut = to.auras.find((a) => a.id === spell.id && a.by === by.id && a.kind === 'stat' && (a.misc ?? 0) === 0);
      if (!cut) return;
      const points = Math.trunc((cut.amount * v) / 100);
      const left = cut.until - fight.now;
      if (points !== 0 && left > 0) fight.layAura(by, STAMINA_CUT, to, points, left);
    },
  },

  'hunter.intimidation': {
    onEvent(fight, by, to, ev) {
      if (ev !== 'meleeHit') return;
      const a = by.auras.find((x) => x.kind === 'procTrigger' && x.spell.line === 'Intimidation');
      if (!a) return;
      removeAura(by, a);
      refresh(by);
      const eff = a.spell.effects[a.effect] as { spell?: number } | undefined;
      const stun = eff?.spell !== undefined ? fight.content.spells[eff.spell] : undefined;
      if (stun) fight.trigger(by, stun, to);
    },
  },
};
