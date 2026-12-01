import { isObj, whole, nonNeg } from './context.ts';
import type { Obj, Validator } from './context.ts';

/*
 * The look fields (issue #19): `displays` (every client model of a creature, the first its `display`) and `equip` (its main-hand and off-hand
 * items), on the zone and quest monsters, the bosses' and packs' looks and the creatures' combat sheets.
 */
export const creatureLooks: Validator = (ctx) => {
  const { err, p } = ctx;
  const check = (m: unknown, at: string): void => {
    if (!isObj(m)) return;
    if (m.displays != null) {
      const d = m.displays;
      if (!(Array.isArray(d) && d.length > 0 && d.every((x) => whole(x) && x > 0) && new Set(d).size === d.length && d[0] === m.display)) err(`${at}.displays`, 'expected distinct positive whole numbers, the first being the display');
    }
    if (m.equip != null) {
      const e = m.equip;
      if (!(Array.isArray(e) && e.length === 2 && e.every((x) => whole(x) && nonNeg(x)) && (e[0] > 0 || e[1] > 0))) err(`${at}.equip`, 'expected [main hand, off hand], whole numbers from 0 up, not both 0');
    }
  };
  const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  list(p.zones).forEach((z, i) => {
    if (!isObj(z)) return;
    list(z.mobs).forEach((m, j) => check(m, `zones[${i}].mobs[${j}]`));
    list(z.questMobs).forEach((m, j) => check(m, `zones[${i}].questMobs[${j}]`));
  });
  for (const key of ['dungeons', 'raids'] as const) {
    list(p[key]).forEach((d, i) => {
      if (!isObj(d)) return;
      list(d.bosses).forEach((b, j) => isObj(b) && check(b.look, `${key}[${i}].bosses[${j}].look`));
      list(d.packs).forEach((x, j) => isObj(x) && check(x.look, `${key}[${i}].packs[${j}].look`));
    });
  }
  if (isObj(p.creatures)) for (const [id, c] of Object.entries(p.creatures as Obj)) check(c, `creatures.${id}`);
};
