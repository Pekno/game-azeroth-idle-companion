import { CONFIG } from './config.ts';
import { racialsOf } from '../content/index.ts';
import type { Game } from './game.ts';

/** Diplomacy's factor on the faction reputation (quest rewards, kills, hand-ins): 1 + CONFIG.racials.diplomacy.repPct / 100 when the hero's race holds a `rep` racial, else 1. The finder's reputation is the game's own and never takes it. */
export function diplomacyK(g: Game): number {
  const has = racialsOf(g.content, g.hero.race.id).some((r) => r.world?.what === 'rep');
  return has ? 1 + CONFIG.racials.diplomacy.repPct / 100 : 1;
}
