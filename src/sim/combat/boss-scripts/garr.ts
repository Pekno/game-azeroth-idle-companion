import type { SpellDef } from '../../../content/types.ts';
import type { Fight, Unit } from '../types.ts';
import type { BossScript } from './index.ts';

/*
 * Garr (boss_garr.cpp, molten_core.cpp): he fights beside eight Firesworn (his authored adds, creature 12099).
 *
 * - Each Firesworn's death (mob_fireswornAI::JustDied, 134-140) casts Eruption (19497: fire, 1850-2150 on those within 15 yd of it) unless it was its own
 *   killer, and always Enrage Trigger (19515), whose hit makes Garr cast Enrage on himself (boss_garrAI::SpellHit, 94-98: haste +9 %, stacking 10).
 * - At Reset the Firesworn cast Thrash (8876) and Immolate (15733) on themselves (permanent proc auras: an extra swing, a fire strike), played from the pull.
 * - Garr's own casts are the boss list's: Magma Shackles, Antimagic Pulse (a dispel of magic on the raid around him, 10-15 s then every 15-20 s) and the
 *   Massive Eruption trigger at 6 minutes.
 * - Left out (the boss list's `left`): Separation Anxiety (23487), which makes a Firesworn led out of Garr's 100 yd aura buff itself: the fight has no
 *   distances, so no add is ever led away from him; and Summon Player (20477), which CMaNGOS never casts.
 */

const ERUPTION = 19497;
const ENRAGE = 19516;
const THRASH = 8876;
const IMMOLATE = 15733;
/** The Firesworn. */
const FIRESWORN = 'npc:12099';

function spellOf(fight: Fight, id: number): SpellDef {
  const s = fight.content.spells[id];
  if (!s) throw new Error(`Garr's script needs the spell ${id}, which the world lacks (tools/import-cmangos/bosses/molten-core.json)`);
  return s;
}

const isFiresworn = (u: Unit): boolean => u.creature?.id === FIRESWORN;

export const GARR: Record<string, BossScript> = {
  garr: {
    onPull(fight) {
      for (const u of fight.foes) {
        if (!isFiresworn(u)) continue;
        fight.layAuras(u, spellOf(fight, THRASH), u);
        fight.layAuras(u, spellOf(fight, IMMOLATE), u);
      }
    },

    onDeath(fight, u, by) {
      const boss = fight.encounter?.bosses[0];
      if (!boss?.alive || !isFiresworn(u)) return;
      if (by !== u) fight.trigger(u, spellOf(fight, ERUPTION), null);
      fight.layAuras(boss, spellOf(fight, ENRAGE), boss);
    },
  },
};
