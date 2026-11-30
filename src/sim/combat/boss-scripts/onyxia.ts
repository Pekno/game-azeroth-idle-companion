import type { Fight } from '../types.ts';
import { atRange } from '../range.ts';
import type { BossScript } from './index.ts';

/*
 * Onyxia (boss_onyxia.cpp, CMaNGOS ScriptDevAI; the `left` notes of tools/import-cmangos/bosses/onyxias-lair.json; decided 2026-11-30, issue #32):
 * - Phase 1, from the pull to 65 % of her life: the boss list's ground casts (Flame Breath, Cleave, Tail Sweep, Wing Buffet).
 * - Phase 2, from 65 % to 40 %: she lifts off and makes no melee blow (`Fight.meleeOff`); the list's Fireball (hp band 40-65 %) plays by itself.
 *   Only the raid's ranged fighters and healers can act on her (`reachable`): decided, a stand-in for the raid's positioning, not a rule of the script.
 * - Phase 3, under 40 %: she lands, her melee is back (`Fight.meleeOn`) and the list's phase 3 casts follow her life by themselves. A blow that crosses
 *   both thresholds goes straight to phase 3.
 * - Left out: the Onyxian Whelps and the directional breaths (not in the world: tools/import-cmangos/bosses/onyxias-lair.json), Fireball's threat clear, Heated Ground,
 *   the out-of-room Breath and the yells.
 */

const UP_AT = 0.65;
const DOWN_AT = 0.4;

interface State {
  /** 1 on the ground, 2 in the air, 3 landed. */
  phase: 1 | 2 | 3;
}

const stateOf = (fight: Fight): State => fight.encounter!.state as unknown as State;

export const ONYXIA: Record<string, BossScript> = {
  onyxia: {
    onPull(fight) {
      stateOf(fight).phase = 1;
    },

    onDamaged(fight, to) {
      const boss = fight.encounter?.bosses[0];
      if (!boss || to !== boss || !boss.alive) return;
      const s = stateOf(fight);
      const share = boss.hp / boss.stats.hpMax;
      if (s.phase === 1 && share <= UP_AT) {
        s.phase = 2;
        fight.meleeOff(boss);
      }
      if (s.phase === 2 && share <= DOWN_AT) {
        s.phase = 3;
        fight.meleeOn(boss);
      }
    },

    reachable(fight, unit, foe) {
      return stateOf(fight).phase !== 2 || foe !== fight.encounter?.bosses[0] || atRange(fight, unit);
    },
  },
};
