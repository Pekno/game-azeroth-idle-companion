import { enOf } from '../content/names.ts';
import { racialsOf } from '../content/index.ts';
import type { Content } from '../content/types.ts';
import { raceById } from '../sim/hero.ts';

/** One racial of a race as the creation screen and the character window show it. */
export interface RacialRow {
  /** The spell's English name (Classic's names stay English). */
  name: string;
  /** The label under the icon in the character window (14 characters at most). */
  short: string;
  /** The French one-line effect. */
  text: string;
  /** The client icon name (`spellIcon` takes the row). */
  icon: string;
  active: boolean;
}

/** The race's racials in the base's order, from the world's racials and the base's texts; `[]` for an unknown race. */
export function racialRows(content: Content, race: string): RacialRow[] {
  const defs = racialsOf(content, race);
  return (raceById(content, race)?.racials ?? []).flatMap((t) => {
    const r = defs.find((x) => enOf(x) === t.spell);
    return r ? [{ name: r.name, short: t.short, text: t.text, icon: r.icon, active: r.kind === 'active' }] : [];
  });
}
