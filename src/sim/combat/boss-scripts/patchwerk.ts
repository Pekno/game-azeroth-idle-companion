import type { Fight, Unit } from '../types.ts';
import type { BossScript } from './index.ts';

/*
 * Patchwerk (boss_patchwerk.cpp, CMaNGOS ScriptDevAI; decided 2026-11-25, « Naxxramas's mechanics are scripted from CMaNGOS »): Hateful Strike (28308)
 * goes to the target with the most life among the top four on his threat who stand in his melee (the Hateful Strike Primer's SCHEME_HIGHEST_HP, ai.ts
 * `hateful`). Classic's raids put the three off-tanks with the most life in that top four, so the strike falls on them and never on a damage dealer.
 * - The off-tanks (the raid's tanks that are not the one he is on) keep their threat on him just under the main tank's, above the damage dealers' (who
 *   mind theirs under the main tank's, threat.ts mindHold), so they stand in his top four whatever the casters and melee deal. The floor never passes
 *   105 % of the main tank's threat: he does not turn on an off-tank (the switch is at 110 %).
 * - Left out: the enrage at 5 % and the berserk at 7 minutes are the boss list's casts; the yells.
 */

/** How often the script looks at his threat (game ms). */
const WATCH_MS = 500;
/** An off-tank's threat stays within this share of the main tank's: under the switch (CONFIG.combat.threat.switchAt, 110 %). */
const BELOW_SWITCH = 1.05;

const WATCH = 1;

/** The raid's tanks that could hold him: a person of the tank role, alive. */
const tanks = (fight: Fight): Unit[] => fight.party.filter((u) => u.alive && !u.idle && u.role === 'tank' && u.kind !== 'pet' && u.kind !== 'totem');

export const PATCHWERK: Record<string, BossScript> = {
  patchwerk: {
    onPull(fight) {
      const boss = fight.encounter?.bosses[0];
      if (boss) fight.encounterAt(fight.now + WATCH_MS, WATCH, boss);
    },

    onTimer(fight, key, boss) {
      if (key !== WATCH || !boss.alive) return;
      fight.encounterAt(fight.now + WATCH_MS, WATCH, boss);
      const t = tanks(fight);
      const holder = boss.target ? fight.units.get(boss.target) : undefined;
      const main = holder && holder.alive && t.includes(holder) ? holder : null;
      if (!main) return;
      const mt = boss.threat.get(main.id) ?? 0;
      let others = 0;
      for (const u of fight.party) {
        if (!u.alive || t.includes(u)) continue;
        others = Math.max(others, boss.threat.get(u.id) ?? 0);
      }
      // The off-tanks lift their threat just over the best damage dealer's, never over the main tank's by more than the switch allows.
      const floor = Math.min(others * 1.05 + 1, mt * BELOW_SWITCH);
      for (const u of t) if (u !== main && (boss.threat.get(u.id) ?? 0) < floor) boss.threat.set(u.id, floor);
    },
  },
};
