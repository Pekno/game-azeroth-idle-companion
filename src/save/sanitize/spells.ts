import { BAR_FORMS } from '../../sim/types.ts';
import type { SaveV4 } from '../schema.ts';
import type { Ctx } from './context.ts';
import { type Obj, isObj } from './shared.ts';

/* The spells known and the rotation bars. */

/** The spell ids a save lists: whole numbers ≥ 1, once each; null when it lists none (an old save: createPlayer teaches the level's ranks). */
export function spellIds(raw: unknown): number[] | null {
  if (!Array.isArray(raw)) return null;
  const ids = [...new Set(raw.filter((v): v is number => Number.isInteger(v) && v >= 1))].slice(0, 2000);
  return ids.length ? ids : null;
}

/** The rotation bar a save lists: at most ten line names or nulls; null when it is not a list (the spec's default rotation). */
export function barLines(raw: unknown): Array<string | null> | null {
  if (!Array.isArray(raw)) return null;
  return raw.slice(0, 10).map((l) => (typeof l === 'string' && l.length > 0 && l.length <= 60 ? l : null));
}

/** The bars of the forms a save lists: each like `barLines`; a form with no list has none (it plays its default). */
export function formBarLines(raw: unknown): SaveV4['formBars'] {
  const o: Obj = isObj(raw) ? raw : {};
  const out: SaveV4['formBars'] = {};
  for (const form of BAR_FORMS) {
    const bar = barLines(o[form]);
    if (bar) out[form] = bar;
  }
  return out;
}

export const sanitizeSpells = ({ o }: Ctx): Pick<SaveV4, 'spells' | 'bar' | 'formBars'> => ({
  spells: spellIds(o.spells),
  bar: barLines(o.bar),
  formBars: formBarLines(o.formBars),
});
