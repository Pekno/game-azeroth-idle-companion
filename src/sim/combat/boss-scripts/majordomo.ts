import type { SpellDef } from '../../../content/types.ts';
import type { Fight, Unit } from '../types.ts';
import type { BossScript } from './index.ts';

/*
 * Majordomo Executus (boss_majordomo_executus.cpp, molten_core.cpp SpawnMajordomo): he comes with four Flamewaker Elites and four Flamewaker Healers
 * (his authored adds, imported from the config's `summonedAdds`), and the fight is won when the eight are down.
 *
 * - He never dies: `SetDeathPrevention(true)` (96). A blow that would kill him leaves 1 life; his own casts (Aegis, Damage Shield) are the boss list's.
 * - Each death of an add (SummonedCreatureJustDied, 217-245): with one add left, Champion (21090: haste +50 %, healed to full) goes onto it; once four
 *   have fallen the Healers left get Immunity (21087: immune to polymorph); then every add left gets Encouragement (21086: +8 % damage, stacking).
 *   The eighth death casts nothing: he retreats and surrenders (the encounter is over, his loot, the Cache of the Firelord, is his table), so the
 *   script ends the fight as a win by letting him fall at that moment.
 * - Left out (the boss list's `left`): Magic Reflection, the teleports and Separation Anxiety.
 */

const ENCOURAGEMENT = 21086;
const IMMUNITY = 21087;
const CHAMPION = 21090;
/** The Flamewaker Healer: the only add Immunity goes onto. */
const HEALER = 'npc:11663';
/** The adds: Flamewaker Elite and Flamewaker Healer. */
const ADDS: readonly string[] = ['npc:11664', HEALER];
/** Immunity comes once this many adds are down (MAX_MAJORDOMO_ADDS / 2, 232). */
const HALF = 4;

function spellOf(fight: Fight, id: number): SpellDef {
  const s = fight.content.spells[id];
  if (!s) throw new Error(`Majordomo's script needs the spell ${id}, which the world lacks (tools/import-cmangos/bosses/molten-core.json "scripted")`);
  return s;
}

const addsOf = (fight: Fight): Unit[] => fight.foes.filter((u) => !!u.creature && ADDS.includes(u.creature.id));

export const MAJORDOMO: Record<string, BossScript> = {
  majordomo: {
    /** He cannot die: the raid goes for the adds, the Healers first (Classic's kill order, the sheeped ones last by the focus's own rule). */
    notTarget: true,
    focusRank: (_fight, u) => (u.creature?.id === HEALER ? -1 : 0),

    /** Death prevention: whatever the blow, he is left at 1 life; only the script's eighth death lets him fall. */
    onDamaged(fight, to) {
      if (to.hp < 1) fight.setLife(to, 1, null);
    },

    onDeath(fight, u, by) {
      const boss = fight.encounter?.bosses[0];
      if (!boss?.alive || !u.creature || !ADDS.includes(u.creature.id)) return;
      const adds = addsOf(fight);
      const left = adds.filter((a) => a.alive);
      const down = adds.length - left.length;
      // The last add down: he surrenders (SummonedCreatureJustDied 232-238 returns before any spell).
      if (!left.length) return fight.setLife(boss, 0, by);
      if (down === adds.length - 1) {
        fight.layAuras(boss, spellOf(fight, CHAMPION), left[0]);
        fight.setLife(left[0], left[0].stats.hpMax, boss);
      }
      if (down >= HALF) for (const a of left) if (a.creature?.id === HEALER) fight.layAuras(boss, spellOf(fight, IMMUNITY), a);
      for (const a of left) fight.layAuras(boss, spellOf(fight, ENCOURAGEMENT), a);
    },
  },
};
