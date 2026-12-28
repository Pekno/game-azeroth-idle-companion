import { enOf } from '../../../content/names.ts';
import { CONFIG } from '../../config.ts';
import { removeAura } from '../auras.ts';
import { gain } from '../power.ts';
import type { Aura, Unit } from '../types.ts';
import type { TalentScript } from './index.ts';

/*
 * The warrior's talent scripts (the hand-written effects of its talents: the importer's tools/import-cmangos/talents/Guerrier.json names each by
 * an id; see ./index.ts for the hooks and how a script is written). This lane's file only: add entries to the map, nothing else changes.
 *
 * - `warrior.angerManagement`  (Anger Management): CMaNGOS's aura 85 on rage: `amount × 3 / 5` tenths of rage every 3 s in combat, here spread on the regen tick.
 * - `warrior.anticipation`     (Anticipation): `v` points of Defense skill (MOD_SKILL_TALENT, misc 95).
 * - `warrior.dualWieldSpecialization` (Dual Wield Specialization): `v` percent more off-hand damage.
 * - `warrior.deepWounds`       (Deep Wounds): a critical melee blow lays the bleed (12721), `v` percent of the weapon's average blow spread over its ticks, with no hit roll
 *   (CMaNGOS's HandleProcTriggerSpellAuraProc casts it as a trigger of the talent's aura: Classic's bleed cannot miss or be resisted).
 * - `warrior.shieldSlam`       (Shield Slam): the shield's block value added to the blow (SpellEffects.cpp: damage += GetShieldBlockValue).
 * - `warrior.bloodthirst`      (Bloodthirst): the next melee hits heal (the companion aura the line lays; its heal spell is the aura's).
 * - `warrior.improvedShieldBlock` (Improved Shield Block): `v` more blocked blows on the Shield Block aura (the spell mod of the dump's SPELLMOD_CHARGES; its duration half is the gate's).
 * - `warrior.tacticalMastery`  (Tactical Mastery): a marker with no hook; stats.ts applyForm keeps up to `v` rage at a change of stance (Classic: the rest is lost).
 * - `warrior.lastStand`        (Last Stand): `v` percent of the maximum life now, besides the aura's +30 % maximum life.
 */

const K = CONFIG.combat;

/** The bleed Deep Wounds lays (12721 « Deep Wound »). */
const DEEP_WOUND = 12721;

/** The average blow of the unit's main hand: the weapon's mean and the attack power's share (Classic's UNIT_FIELD_MINDAMAGE / MAXDAMAGE average). */
function averageBlow(u: Unit): number {
  const w = u.stats.mainHand;
  if (!w) return 0;
  return (w.min + w.max) / 2 + (u.stats.ap / 14) * (w.speedMs / 1000);
}

export const SCRIPTS_WARRIOR: Record<string, TalentScript> = {
  'warrior.tacticalMastery': {},
  'warrior.angerManagement': {
    onRegen(_fight, u, v) {
      gain(u, 'rage', (((v * 3) / 5) / 10) * (K.regenMs / K.angerMs));
    },
    estimate(_u, _vs, _ctx, v) {
      return { rage: ((v * 3) / 5 / 10) / (K.angerMs / 1000) };
    },
  },
  'warrior.anticipation': {
    stats(s, _u, v) {
      s.defense += v;
    },
  },
  'warrior.dualWieldSpecialization': {
    stats(s, _u, v) {
      s.offHandPct += v;
    },
  },
  'warrior.deepWounds': {
    onEvent(fight, by, to, ev, _spell, crit, v) {
      if (ev !== 'meleeHit' || !crit || !to.alive) return;
      const bleed = fight.content.spells[DEEP_WOUND];
      const e = bleed?.effects[0];
      if (!bleed || !e || e.kind !== 'aura') return;
      const ticks = Math.max(1, Math.floor(bleed.durationMs / Math.max(1, e.periodMs ?? 0)));
      // (The bleed's tick is the share of the blow spread over its ticks; `layAura` rolls nothing.)
      fight.layAura(by, bleed, to, (averageBlow(by) * v) / 100 / ticks);
    },
    // The estimate: the bleed's whole damage (`v` percent of the mean blow) a crit, spread over its duration; a new crit while it runs
    // refreshes it, so its uptime is 1 - exp(-crits a second × duration). No hit roll, no armor (the script's own rule).
    estimate(u, _vs, ctx, v) {
      const dur = (ctx.spell(DEEP_WOUND)?.durationMs ?? 0) / 1000;
      if (!(dur > 0)) return {};
      let critRate = 0;
      for (const l of ctx.events) if (l.ev === 'meleeHit') critRate += l.rate * l.crit;
      return { dps: ((averageBlow(u) * v) / 100 / dur) * (1 - Math.exp(-critRate * dur)) };
    },
  },
  'warrior.shieldSlam': {
    mods(u, spell, m) {
      if (spell.line === 'Shield Slam') m.ptsFlat += u.stats.blockValue;
    },
  },
  'warrior.bloodthirst': {
    onEvent(fight, by, _to, ev) {
      if (ev !== 'meleeHit') return;
      const a: Aura | undefined = by.auras.find((x) => x.kind === 'procTrigger' && enOf(x.spell) === 'Bloodthirst' && (x.charges ?? 0) > 0);
      if (!a) return;
      const eff = a.spell.effects[a.effect];
      const heal = eff && eff.kind === 'aura' && eff.spell !== undefined ? fight.content.spells[eff.spell] : undefined;
      if (heal) fight.trigger(by, heal, by);
      if (--(a.charges as number) <= 0) removeAura(by, a);
    },
  },
  'warrior.improvedShieldBlock': {
    afterCast(_fight, u, spell, _target, _landed, v) {
      if (spell.line !== 'Shield Block') return;
      const a = u.auras.find((x) => x.kind === 'block' && x.spell === spell);
      if (a?.charges !== undefined) a.charges += v;
    },
  },
  'warrior.lastStand': {
    onCast(_fight, u, spell, _target, v) {
      // (Before the aura raises the maximum: the recompute that follows keeps the life above the old maximum, now under the new.)
      if (spell.line === 'Last Stand') u.hp += (u.stats.hpMax * v) / 100;
    },
  },
};
