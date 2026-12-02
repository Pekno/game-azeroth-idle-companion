import { cost, spellPreview, type Unit } from './combat/index.ts';
import { buildParty, heroUnitOf } from './combat-party.ts';
import type { Game } from './game.ts';
import { supplyPoints } from './road.ts';
import type { Mate } from './types.ts';

/**
 * What a healer's care costs at a break (CONFIG.dungeon.restHeal): the healer's first direct heal line, at the rank their unit plays, heals
 * `heal` percent of the hero's life a cast and costs `cost` percent of the healer's own mana. Null for a healer with no direct heal.
 * Read once when the break starts; the pool and the spell are the fight's own (a partner's unit is built as for a fight, the hero's too).
 */
export interface Care {
  /** Percent of the healer's mana per percent of the hero's life the cast gives back. */
  perPct: number;
}

export function careOf(g: Game, healer: Mate): Care | null {
  const u: Unit = healer.me ? heroUnitOf(g, healer) : buildParty(g, null, { mates: [healer], run: true }).party[0];
  const hpMax = supplyPoints(g, 'food');
  if (!hpMax || u.manaMax <= 0) return null;
  for (const entry of u.rotation) {
    const fx = spellPreview(u, entry.spell).effects.find((e) => e.kind === 'heal' && !e.periodic && !e.full);
    if (!fx) continue;
    const heal = ((fx.min + fx.max) / 2 / hpMax) * 100;
    const pct = (100 * cost(u, entry.spell)) / u.manaMax;
    if (heal > 0) return { perPct: pct / heal };
  }
  return null;
}
