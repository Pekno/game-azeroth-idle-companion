import type { SpellDef } from '../../../content/types.ts';
import type { Fight, Unit } from '../types.ts';
import { withoutArea } from './index.ts';
import type { BossScript } from './index.ts';

/*
 * Noth the Plaguebringer (boss_noth.cpp): every Blink (29208) wipes the whole raid's threat on him (OnSpellCast, 210-220: `DoResetThreat()`, a
 * `modifyAllThreatPercent(-100)`), so after each blink (every 25 s) he turns on whoever builds threat first; and Cripple (29212, 204-208) falls on the raid
 * as the Blink's leap lands (the boss list's `scripted`).
 * The list's Blink is the one cast the script reads: it is the encounter's `onFoeCast`.
 * - Left out (the boss list's `left`): the skeleton waves, the balcony phases.
 */

/** Blink. */
const BLINK = 29208;
/** Cripple. */
const CRIPPLE = 29212;

function spellOf(fight: Fight, id: number): SpellDef {
  const s = fight.content.spells[id];
  if (!s) throw new Error(`Noth's script needs the spell ${id}, which the world lacks (tools/import-cmangos/bosses/naxxramas.json "scripted")`);
  return s;
}

export const NOTH: Record<string, BossScript> = {
  noth: {
    onFoeCast(fight: Fight, unit: Unit, spell: SpellDef): void {
      if (spell.id !== BLINK || !fight.encounter?.bosses.includes(unit)) return;
      const cripple = withoutArea(spellOf(fight, CRIPPLE));
      fight.wipeThreat(unit);
      for (const u of fight.party) if (u.alive) fight.layAuras(unit, cripple, u);
    },
  },
};
