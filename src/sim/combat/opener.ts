import { CONFIG } from '../config.ts';
import type { SpellDef } from '../../content/types.ts';
import { refusal } from './rotation.ts';
import { canCast } from './spells.ts';
import type { Fight, Unit } from './types.ts';

/* The pull from range (issue #576): who of a party pulls, and with which spell (config combat.openers). Pure: nothing is drawn or changed. */

const openersOf = (u: Unit): readonly string[] | undefined => CONFIG.combat.openers[`${u.cls}:${u.role}`];

/** Who pulls for the party, or null: a living tank does (no opener); else the hero alone; else the first living damage dealer with an opener. */
export function pullerOf(party: readonly Unit[]): Unit | null {
  const people = party.filter((u) => u.kind !== 'pet');
  if (people.some((u) => u.alive && u.role === 'tank')) return null;
  if (people.length === 1 && people[0].kind === 'hero') return people[0].alive ? people[0] : null;
  return people.find((u) => u.alive && u.role === 'dps' && openersOf(u)) ?? null;
}

/** The spell `u` opens with on `foe`: the first listed line it holds, may cast now and the foe does not refuse (the rotation's immunity rules), or null. */
export function openerFor(fight: Fight, u: Unit, foe: Unit): SpellDef | null {
  for (const line of openersOf(u) ?? []) {
    const r = u.rotation.find((x) => x.line === line);
    if (r && canCast(u, r.spell, fight) && refusal(u, r.spell, 'always', foe, fight) === 0) return r.spell;
  }
  return null;
}
