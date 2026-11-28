import type { SpellDef } from '../content/types.ts';
import { highestKnown } from './combat/spells.ts';
import type { Game } from './game.ts';
import type { Player } from './types.ts';

/* What the hero knows of their class's lines: the learned ranks as a set, the highest rank of a line. Kept while nothing is learned. */

const knownSets = new WeakMap<number[], { n: number; set: Set<number> }>();

/** The spells the player knows, as a set (kept while the list doesn't change). */
export function knownSet(p: Pick<Player, 'spells'>): Set<number> {
  const hit = knownSets.get(p.spells);
  if (hit && hit.n === p.spells.length) return hit.set;
  const set = new Set(p.spells);
  knownSets.set(p.spells, { n: set.size, set });
  return set;
}

const lineCache = new WeakMap<Player, Map<string, { level: number; n: number; spell: SpellDef | null }>>();

/** The highest rank of a line the hero knows, or null (the class lacks the line, or no rank is learned). */
export function knownSpell(g: Game, line: string): SpellDef | null {
  const p = g.player;
  let by = lineCache.get(p);
  if (!by) lineCache.set(p, (by = new Map()));
  const hit = by.get(line);
  if (hit && hit.level === p.level && hit.n === p.spells.length) return hit.spell;
  const spell = (g.content.classSpells[p.cls]?.lines ?? []).some((l) => l.line === line) ? highestKnown(g.content, p.cls, line, knownSet(p), p.level) : null;
  by.set(line, { level: p.level, n: p.spells.length, spell });
  return spell;
}
