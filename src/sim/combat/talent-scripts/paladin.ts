import { enOf } from '../../../content/names.ts';
import type { Content, SpellDef } from '../../../content/types.ts';
import { flagsOf, ppmChance } from '../mods.ts';
import { armorReduction, weaponBlow } from '../damage.ts';
import { critMult, spellTable } from '../table.ts';
import { CONFIG } from '../../config.ts';
import { gain } from '../power.ts';
import type { Fight, Unit } from '../types.ts';
import type { TalentScript } from './index.ts';

/*
 * The paladin's talent scripts (the hand-written effects of its talents: the importer's tools/import-cmangos/talents/Paladin.json names each by
 * an id; see ./index.ts for the hooks and how a script is written). This lane's file only: add entries to the map, nothing else changes.
 *
 * - `paladin.anticipation` (Anticipation): `v` points of defense skill (the dump's MOD_SKILL_TALENT, misc 95).
 * - `paladin.shieldSpecialization` (Shield Specialization): `v` percent more block value (MOD_SHIELD_BLOCKVALUE_PCT).
 * - `paladin.eyeForAnEye` (Eye for an Eye): a critical spell against the paladin hurts its caster for `v` percent of the damage, the absorbed part
 *   included, at most half the paladin's life (CMaNGOS UnitAuraProcHandler, case 9799: a spell of the magic damage class only, never a weapon blow).
 * - `paladin.illumination` (Illumination): a critical heal of Holy Light, Flash of Light or Holy Shock gives, with `v` percent of chance, mana equal to the
 *   spell's base cost (the core gives the whole `manaCost` of the original spell: the Illumination case of UnitAuraProcHandler, spell 20272).
 * - `paladin.sealOfCommand` (Seal of Command): while the seal is up, a white melee blow sets off its proc spell with `v` procs per minute (7: the dump's
 *   spell_proc_event of 20375, ppmRate 7, with 3 s of internal cooldown): the proc is the spell the seal's aura names (70 % of the weapon's damage,
 *   holy). Its Judgement (Judgement of Command) deals half its damage unless the target is stunned (the core's script spell_judgement_of_command).
 */

/** What Illumination listens to: Holy Light, Flash of Light and Holy Shock (spell_proc_event 20210's family mask). */
const ILLUMINATION_MASK = 3223347200n;

/** A Holy Shock's heal is a spell of its own with no cost (its dummy pays): by content, the heal's id to the rank that casts it. */
const SHOCKS = new WeakMap<Content, Map<number, SpellDef>>();

/** The base mana cost of the spell a heal belongs to. */
function costOf(content: Content, spell: SpellDef): number {
  if (spell.cost > 0) return spell.cost;
  let m = SHOCKS.get(content);
  if (!m) {
    SHOCKS.set(content, (m = new Map()));
    for (const s of Object.values(content.spells)) {
      if (enOf(s) === 'Holy Shock' && s.family === 10) for (const t of s.triggers ?? []) m.set(t, s);
    }
  }
  return m.get(spell.id)?.cost ?? 0;
}

/** The seal's proc: the fight's clock it may next fire at, by unit (a fight's clock starts at 0, so the fight is kept with it). */
const READY = new WeakMap<Unit, { fight: Fight; at: number }>();
const SEAL_COOLDOWN_MS = 3000;

export const SCRIPTS_PALADIN: Record<string, TalentScript> = {
  'paladin.anticipation': {
    stats(s, _u, v) {
      s.defense += v;
    },
  },
  'paladin.shieldSpecialization': {
    stats(s, _u, v) {
      s.blockValue *= 1 + v / 100;
    },
  },
  'paladin.eyeForAnEye': {
    onEvent(fight, by, to, ev, spell, crit, v) {
      if (ev !== 'hitTaken' || !crit || !spell || spell.dmgClass !== 'magic' || to.side === by.side) return;
      const amount = Math.min((fight.lastBlow * v) / 100, by.stats.hpMax / 2);
      fight.scriptBlow(by, to, amount, 'holy', spell.id);
    },
  },
  'paladin.illumination': {
    onEvent(fight, by, _to, ev, spell, _crit, v) {
      if (ev !== 'healCrit' || !spell || spell.family !== 10 || (flagsOf(spell) & ILLUMINATION_MASK) === 0n) return;
      const cost = costOf(fight.content, spell);
      if (cost <= 0 || !fight.procRng.chance(v / 100)) return;
      gain(by, 'mana', cost);
    },
  },
  'paladin.sealOfCommand': {
    onEvent(fight, by, to, ev, spell, _crit, ppm) {
      if (ev !== 'meleeHit' || spell) return;
      const seal = by.auras.find((a) => a.spell.line === 'Seal of Command');
      const proc = seal?.spell.triggers?.[0];
      const procSpell = proc === undefined ? undefined : fight.content.spells[proc];
      if (!procSpell) return;
      const st = READY.get(by);
      if (st && st.fight === fight && st.at > fight.now) return;
      if (!fight.procRng.chance(ppmChance(ppm, by.stats.mainHand?.speedMs ?? 2000) / 100)) return;
      READY.set(by, { fight, at: fight.now + SEAL_COOLDOWN_MS });
      fight.trigger(by, procSpell, to);
    },
    // The estimate: the seal's proc is its own spell (`procTrigger`, no `seal` flag), so profileOf's seal branch never prices it. One proc a
    // white main-hand blow at the weapon's ppm, cut by the 3 s cooldown, for the weapon blow it names (its `pct` of the main hand's mean blow, physical whatever the spell's school, as fight.ts deals every weapon effect: armor cuts it).
    estimate(u, vs, ctx, ppm) {
      const held = u.posture?.line === 'Seal of Command' || u.rotation.some((r) => r.cond === 'buff' && r.spell.line === 'Seal of Command');
      if (!held) return {};
      const trigger = u.posture?.line === 'Seal of Command' ? u.posture : u.rotation.find((r) => r.spell.line === 'Seal of Command')?.spell;
      const procSpell = trigger?.triggers?.[0] === undefined ? undefined : ctx.spell(trigger.triggers[0]);
      const wp = procSpell?.effects.find((e) => e.kind === 'weapon');
      const line = ctx.events.find((l) => l.ev === 'meleeHit' && l.hand === 'main' && !l.spell);
      if (!procSpell || !wp || wp.kind !== 'weapon' || !line) return {};
      const raw = (line.rate * ppmChance(ppm, line.speedMs ?? u.stats.mainHand?.speedMs ?? 2000)) / 100;
      const rate = raw / (1 + (raw * SEAL_COOLDOWN_MS) / 1000);
      const w = u.stats.mainHand;
      if (!w) return {};
      // (The proc is a weapon blow of its own spell, rolled on the table like a yellow hit: the engine's `fight.trigger`.)
      const t = spellTable(u, vs, procSpell);
      const through = t.p.hit + t.p.crit * critMult(u, procSpell, 'melee') + t.p.glance * t.glanceDamage + t.p.crush * CONFIG.combat.melee.crushMult;
      return { dps: rate * weaponBlow(u, procSpell, wp, w, (w.min + w.max) / 2) * through * (1 - armorReduction(vs.stats.armor, u.level)) };
    },
    onDamage(_by, to, spell) {
      return spell && enOf(spell) === 'Judgement of Command' && !to.auras.some((a) => a.kind === 'stun') ? 0.5 : 1;
    },
  },
};
