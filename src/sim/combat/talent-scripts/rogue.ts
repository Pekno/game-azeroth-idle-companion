import type { Fight, Unit } from '../types.ts';
import { armorReduction } from '../damage.ts';
import { gain } from '../power.ts';
import { cooldownMs, durationMs } from '../spells.ts';
import { spellTable } from '../table.ts';
import type { TalentScript } from './index.ts';

/*
 * The rogue's hand-written talents (the hand table `tools/import-cmangos/talents/Voleur.json`; every id is `rogue.<talent>`).
 * Each is a rule of CMaNGOS's own, read from the dump's spells and the core's scripts:
 * - `dualWield` (Dual Wield Specialization): the off hand's damage +`v` %;
 * - `deadliness`: attack power +`v` % (the passives' share: the buffs' flat attack power, added later, is not multiplied);
 * - `critAvoid` and `rangedCritAvoid` (Sleight of Hand: the melee and the ranged crit chance against the rogue) / `rangedAvoid` and `spellAvoid`
 *   (Heightened Senses: the ranged blows and the spells miss more): points off what the foes' blows do to the rogue; `v` is the dump's signed value (negative);
 * - `murder`: `v` % more damage to the creature types `v2` names (the dump's mask, a bit for each CreatureType id − 1);
 * - `serratedBlades`: the physical blows ignore `v` armor points for each level of the rogue (the dump's per-level value of the aura);
 * - `setup`: `v` % when a foe's blow is dodged or its spell fully resisted (the `resist` event), a combo point on that foe if it is the rogue's target (the core's OnCheckProc);
 * - `relentless` (Relentless Strikes): a finisher gives `v` % for each combo point spent to restore `v2` energy;
 * - `ruthlessness`: a finisher that lands has `v` % to add a combo point on its target once its points are spent;
 * - `bladeFlurry`: while the Blade Flurry aura is on, each melee hit copies its damage onto another foe (the core's HandleHasteAuraProc, 22482).
 */

/** The spell of the Blade Flurry aura (the haste); the copy is its proc. */
const BLADE_FLURRY = 13877;

/** A combo point on a foe: the points are on the target they were built on, a point on another foe starts them over (fight.ts, the `combo` effect). */
function addCombo(u: Unit, foe: Unit): void {
  if (u.comboOn !== foe.id) { u.combo = 0; u.comboOn = foe.id; }
  u.combo = Math.min(5, u.combo + 1);
}

/** Whom the finisher was for: its target when it is a foe, else the foe the unit's points are on. */
function foeOfCast(fight: Fight, u: Unit, target: Unit | null): Unit | null {
  if (target && target.side !== u.side) return target;
  return u.comboOn ? fight.units.get(u.comboOn) ?? null : null;
}

export const SCRIPTS_ROGUE: Record<string, TalentScript> = {
  'rogue.dualWield': {
    stats(s, _u, v) {
      s.offHandPct = (s.offHandPct ?? 0) + v;
    },
  },
  'rogue.deadliness': {
    stats(s, _u, v) {
      s.ap *= 1 + v / 100;
    },
  },
  'rogue.critAvoid': {
    stats(s, _u, v) {
      s.critAvoid = (s.critAvoid ?? 0) - v;
    },
  },
  'rogue.rangedCritAvoid': {
    stats(s, _u, v) {
      s.rangedCritAvoid = (s.rangedCritAvoid ?? 0) - v;
    },
  },
  'rogue.rangedAvoid': {
    stats(s, _u, v) {
      s.rangedAvoid = (s.rangedAvoid ?? 0) - v;
    },
  },
  'rogue.spellAvoid': {
    stats(s, _u, v) {
      s.spellAvoid = (s.spellAvoid ?? 0) - v;
    },
  },
  'rogue.murder': {
    onDamage(_by, to, _spell, v, v2) {
      const type = to.creature?.ctype;
      return type !== undefined && type >= 1 && Math.floor(v2 / 2 ** (type - 1)) % 2 === 1 ? 1 + v / 100 : 1;
    },
  },
  'rogue.serratedBlades': {
    onDamage(by, to, spell, v) {
      if (spell && spell.school !== 'physical') return 1;
      const armor = to.stats.armor;
      const cut = armorReduction(armor, by.level);
      if (cut >= 1) return 1;
      return (1 - armorReduction(Math.max(0, armor - v * by.level), by.level)) / (1 - cut);
    },
  },
  'rogue.setup': {
    onEvent(fight, by, to, ev, _spell, _crit, v) {
      if ((ev !== 'dodge' && ev !== 'resist') || (by.target ?? fight.focus) !== to.id || !to.alive) return;
      if (fight.procRng.chance(v / 100)) addCombo(by, to);
    },
  },
  'rogue.relentless': {
    onCast(fight, u, spell, _target, v, v2) {
      if (!spell.comboReq || u.combo <= 0) return;
      if (fight.procRng.chance((v * u.combo) / 100)) gain(u, 'energy', v2);
    },
    // The estimate: each finisher of the cycle (estimate.ts finisherCycle) gives back `v2` energy `v` % for each of its `need` points.
    estimate: (_u, _vs, ctx, v, v2) => ({ energy: ctx.finisherRate * ctx.need * (v / 100) * v2 }),
  },
  'rogue.ruthlessness': {
    afterCast(fight, u, spell, target, landed, v) {
      if (!spell.comboReq || !landed) return;
      const foe = foeOfCast(fight, u, target);
      if (!foe || !foe.alive) return;
      if (fight.procRng.chance(v / 100)) addCombo(u, foe);
    },
    // The estimate: a finisher that lands (the rotation's first with points to spend) has `v` % to give a point back, which saves a builder.
    estimate(u, vs, ctx, v) {
      const fin = u.rotation.find((r) => r.cond === 'finisher' && r.spell.comboReq);
      if (!fin || ctx.finisherRate <= 0) return {};
      const t = spellTable(u, vs, fin.spell);
      return { combo: ctx.finisherRate * (t.p.hit + t.p.crit + t.p.glance + t.p.crush + t.p.block) * (v / 100) };
    },
  },
  'rogue.bladeFlurry': {
    onEvent(fight, by, to, ev) {
      if (ev !== 'meleeHit' || !by.auras.some((a) => a.id === BLADE_FLURRY)) return;
      const others = fight.foes.filter((f) => f.alive && f !== to);
      if (!others.length || fight.blow <= 0) return;
      const pick = others[Math.floor(fight.procRng.next() * others.length)];
      fight.extraBlow(by, pick, fight.blow, BLADE_FLURRY);
    },
    // The estimate: while the unit plays the Aura (a rotation line), a copy of every melee hit's damage goes to another foe, when there is one,
    // for the aura's share of its cooldown (duration / max(duration, cooldown)). Its haste is the line's own, priced as a burst.
    estimate(u, _vs, ctx) {
      const line = u.rotation.find((r) => r.spell.id === BLADE_FLURRY);
      const spell = ctx.spell(BLADE_FLURRY);
      if (!line || !spell || ctx.others <= 0) return {};
      const dur = durationMs(u, spell);
      const uptime = dur > 0 ? dur / Math.max(dur, cooldownMs(u, spell)) : 0;
      let melee = 0;
      for (const l of ctx.events) if (l.ev === 'meleeHit') melee += l.dps ?? 0;
      return { dps: melee * uptime * Math.min(1, ctx.others) };
    },
  },
};
