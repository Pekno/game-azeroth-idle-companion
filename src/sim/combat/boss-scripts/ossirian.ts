import type { SpellDef } from '../../../content/types.ts';
import type { Fight, Unit } from '../types.ts';
import type { BossScript } from './index.ts';

/*
 * Ossirian the Unscarred (boss_ossirian.cpp): Strength of Ossirian and the crystals.
 *
 * - Strength of Ossirian (25176: +300 % physical damage done) is on from the pull: CMaNGOS casts it at Reset (boss_ossirian.cpp 117, CAST_AURA_NOT_PRESENT).
 * - Five crystal triggers respawn 10 s after the pull (OSSIRIAN_INITIAL_SPAWN, 93, 263-268). A player using one (go_ossirian_crystal, 312-319) makes its trigger cast
 *   one of the five weaknesses at random (`aWeaknessSpell[urand(0, 4)]`, 316) on Ossirian: fire 25177, frost 25178, nature 25180, arcane 25181, shadow 25183, each
 *   45 s, resistance -100 % and damage taken +100 % of its school. The trigger's hit takes Strength off (SpellHit, 228) and spawns the next crystal (231).
 * - The raid is played as one that uses the first crystal at 10 s and the next as each weakness ends (every 45 s): the kite to the crystal costs nothing here.
 * - Supreme's own recast (OSSIRIAN_SUPREME, 94, 269-282: 45 s after the last crystal, 229) never comes back while the raid keeps using crystals, one every 45 s;
 *   that is why this script owns Strength of Ossirian and the boss list's timed casts no longer hold it.
 * - Left out (the boss list's `left`): the two Sand Vortices and the storm, the speed-up at 10 s, Summon (20477, never cast).
 */

/** Strength of Ossirian. */
const SUPREME = 25176;
/** The weaknesses, in CMaNGOS's order (aWeaknessSpell, 72): fire, frost, nature, arcane, shadow. */
const WEAKNESSES = [25177, 25178, 25180, 25181, 25183] as const;
/** The crystals respawn this long after the pull (OSSIRIAN_INITIAL_SPAWN, 93). */
const FIRST_CRYSTAL_MS = 10_000;

/** The timer key of a crystal's use. */
const USE = 1;

function spellOf(fight: Fight, id: number): SpellDef {
  const s = fight.content.spells[id];
  if (!s) throw new Error(`Ossirian's script needs the spell ${id}, which the world lacks (tools/import-cmangos/bosses/ruins-of-ahnqiraj.json "scripted")`);
  return s;
}

export const OSSIRIAN: Record<string, BossScript> = {
  ossirian: {
    onPull(fight: Fight): void {
      const boss = fight.encounter!.bosses[0];
      if (!boss) return;
      fight.layAuras(boss, spellOf(fight, SUPREME), boss);
      fight.encounterAt(FIRST_CRYSTAL_MS, USE, boss);
    },

    onTimer(fight: Fight, key: number, boss: Unit): void {
      if (key !== USE || !boss.alive) return;
      const spell = spellOf(fight, WEAKNESSES[fight.procRng.int(WEAKNESSES.length)]);
      fight.removeAura(boss, SUPREME);
      fight.layAuras(boss, spell, boss);
      // The next crystal is used as this weakness ends.
      fight.encounterAt(fight.now + spell.durationMs, USE, boss);
    },
  },
};
