import type { SpellDef } from '../../../content/types.ts';
import type { Fight } from '../types.ts';
import type { BossScript } from './index.ts';

/*
 * Grand Widow Faerlina (boss_faerlina.cpp, CMaNGOS ScriptDevAI; decided 2026-11-25, « Grand Widow Faerlina is scripted like Majordomo »):
 * her AI holds no action; Poison Bolt Volley, Rain of Fire and Enrage (28798, the boss list's casts) come from the dump's spell list.
 * - Widow's Embrace (28732, the spell script WidowEmbrace, 89-109): a Naxxramas Worshipper, mind controlled by a priest, casts it on her; its second effect
 *   makes the caster kill itself (Instakill Self 28748), and its aura's OnApply takes Enrage off her and casts Widow's Embrace's cooldown (28797) on herself.
 *   28797 is a dummy with a category cooldown of 30 s in the client's tables (SpellCooldowns.csv), which bars Enrage (the same category) for that long.
 * - The raid plays it as Classic's raids did: when she enrages, a priest of the raid (the priests in turn) sacrifices a living Worshipper: the Worshipper
 *   falls, Enrage drops, 28732 is laid on her and Enrage is barred for 30 s. Four Worshippers, so four Embraces at most; the Followers are fought as adds.
 * - Left out: Mind Control itself (the engine has none; the priest's spell is not played, only its effect), the leash and the yells.
 */

const EMBRACE = 28732;
const ENRAGE = 28798;
/** The Naxxramas Worshipper: the add a priest takes over. */
const WORSHIPPER = 'npc:16506';
const PRIEST = 'Prêtre';
/** Widow's Embrace's cooldown (28797): a category cooldown of 30 s on Enrage (SpellCooldowns.csv, CategoryRecoveryTime). */
const LOCK_MS = 30_000;
/** How often the script looks at her auras (game ms): a priest answers an Enrage within this. */
const WATCH_MS = 500;

const WATCH = 1;

interface State {
  /** The fight ms until which Enrage cannot be cast (the cooldown 28797). */
  lockUntil: number;
  /** The priest that takes the next Worshipper (the priests in turn). */
  next: number;
}

const stateOf = (fight: Fight): State => fight.encounter!.state as unknown as State;

function spellOf(fight: Fight, id: number): SpellDef {
  const s = fight.content.spells[id];
  if (!s) throw new Error(`Faerlina's script needs the spell ${id}, which the world lacks (tools/import-cmangos/bosses/naxxramas.json)`);
  return s;
}

export const FAERLINA: Record<string, BossScript> = {
  faerlina: {
    onPull(fight) {
      const boss = fight.encounter?.bosses[0];
      if (!boss) return;
      const s = stateOf(fight);
      s.lockUntil = 0;
      s.next = 0;
      fight.encounterAt(fight.now + WATCH_MS, WATCH, boss);
    },

    /** Widow's Embrace's cooldown: she cannot enrage again until it is over. */
    canCast(fight, unit, spell) {
      return !(spell.id === ENRAGE && unit === fight.encounter?.bosses[0] && fight.now < stateOf(fight).lockUntil);
    },

    onTimer(fight, key, boss) {
      if (key !== WATCH || !boss.alive) return;
      fight.encounterAt(fight.now + WATCH_MS, WATCH, boss);
      if (!boss.auras.some((a) => a.id === ENRAGE)) return;
      const worshipper = fight.foes.find((u) => u.alive && u.creature?.id === WORSHIPPER);
      const priests = fight.party.filter((u) => u.alive && !u.idle && u.kind !== 'pet' && u.kind !== 'totem' && u.cls === PRIEST);
      if (!worshipper || !priests.length) return;
      const s = stateOf(fight);
      const priest = priests[s.next++ % priests.length];
      // The sacrifice: the Worshipper falls (Instakill Self), Enrage comes off her, Widow's Embrace lands and its cooldown starts.
      fight.setLife(worshipper, 0, priest);
      fight.removeAura(boss, ENRAGE);
      fight.layAuras(priest, spellOf(fight, EMBRACE), boss);
      s.lockUntil = fight.now + LOCK_MS;
    },
  },
};
