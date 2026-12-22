import type { Content, SpellDef } from '../../content/types.ts';
import type { ClassId } from '../types.ts';
import { conditionOf } from './rotation.ts';
import { highestKnown, isInstant } from './spells.ts';
import type { Resolved } from './types.ts';

/*
 * The retreat kit (#573): the spells of a class that help break off a fight, read from their effects alone.
 */

/** What a spell does for a unit that runs: it holds the foe (`root`), slows it, makes it forget him (`drop`) or speeds him up. */
export type RetreatKind = 'root' | 'slow' | 'drop' | 'speed';

const ORDER: readonly RetreatKind[] = ['root', 'slow', 'drop', 'speed'];

/** The spell's kind, or null. Only an instant spell counts: a running unit does not stand still to cast or channel. */
export function retreatKind(spell: SpellDef): RetreatKind | null {
  if (!isInstant(spell)) return null;
  const aura = (kind: 'root' | 'slow' | 'speed', onSelf: boolean): boolean =>
    spell.effects.some((e) => e.kind === 'aura' && e.aura === kind && (onSelf ? e.target === 'self' : e.target === 'enemy' || e.target === 'enemies'));
  if (aura('root', false)) return 'root';
  if (aura('slow', false)) return 'slow';
  // Feign Death is this effect: fight.ts `feignDeath` answers it.
  if (spell.effects.some((e) => e.kind === 'dropThreat')) return 'drop';
  if (aura('speed', true)) return 'speed';
  return null;
}

/** The highest known rank of each of the class's lines that helps a retreat: roots first, then slows, threat drops and speeds. */
export function retreatKit(content: Content, cls: ClassId, known: ReadonlySet<number> | readonly number[] | null, level: number, talents?: Readonly<Record<number, number>>): Resolved[] {
  const found: Array<{ r: Resolved; kind: RetreatKind }> = [];
  for (const { line } of content.classSpells[cls]?.lines ?? []) {
    const spell = highestKnown(content, cls, line, known, level, talents);
    const kind = spell && retreatKind(spell);
    if (spell && kind) found.push({ r: { line, spell, cond: conditionOf(spell) }, kind });
  }
  return found.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind)).map((f) => f.r);
}
