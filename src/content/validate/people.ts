import { CITIES, PERSON_ROLES } from '../types/people.ts';
import { isNum, isObj, isStr, whole } from './context.ts';
import type { Validator } from './context.ts';
import { PLACE_TOLERANCE } from './places.ts';

/*
 * The people who serve in a zone (`ZoneDef.people`, issue #502, types/people.ts; optional until the import has run): each has an entry, a name, whole-yard
 * coordinates inside the zone's picture (the places' tolerance; a capital's person is listed in the zone the capital is entered from, whose picture its streets reach beyond), at least one known role once each (in the order of `PERSON_ROLES`), a `trains` only when a trainer
 * and naming a class, a profession or a craft of the game, a skill line, pets or riding, and a `city` that is one of the six capitals.
 */
export const people: Validator = (ctx) => {
  const { err, p } = ctx;
  const classes = isObj(p.classes) ? Object.keys(p.classes) : [];
  const professions = new Set<string>([
    ...(Array.isArray(p.professions) ? p.professions.filter(isObj).map((x) => String(x.id)) : []),
    ...(isObj(p.crafting) && Array.isArray(p.crafting.professions) ? p.crafting.professions.filter(isObj).map((x) => String(x.id)) : []),
  ]);
  for (const [zi, z] of (Array.isArray(p.zones) ? p.zones : []).entries()) {
    if (!isObj(z) || z.people === undefined) continue;
    const at = `zones[${zi}].people`;
    if (!Array.isArray(z.people)) {
      err(at, 'expected a list of people');
      continue;
    }
    const e = z.extent;
    const box = isObj(e) && Array.isArray(e.box) && e.box.length === 4 && e.box.every(isNum) ? (e.box as number[]) : null;
    z.people.forEach((q, k) => {
      const a = `${at}[${k}]`;
      if (!isObj(q)) return err(a, 'expected a person');
      if (!whole(q.entry) || !isStr(q.name)) err(a, 'expected an entry (whole) and a name');
      if (q.title !== undefined && !isStr(q.title)) err(`${a}.title`, 'expected a title or none');
      if (!Array.isArray(q.at) || q.at.length !== 2 || !q.at.every(whole)) err(`${a}.at`, 'expected [x, y] of whole yards');
      else if (box && q.city === undefined && (q.at[0] < box[0] - PLACE_TOLERANCE || q.at[0] > box[2] + PLACE_TOLERANCE || q.at[1] < box[1] - PLACE_TOLERANCE || q.at[1] > box[3] + PLACE_TOLERANCE)) {
        err(a, `${String(q.name)} (${q.at.join(', ')}) lies outside the extent of ${String(z.id)}`);
      }
      if (q.side !== undefined && q.side !== 'alliance' && q.side !== 'horde') err(`${a}.side`, `expected alliance or horde (got ${String(q.side)})`);
      const roles = q.roles;
      if (!Array.isArray(roles) || !roles.length || !roles.every((r) => (PERSON_ROLES as readonly unknown[]).includes(r))) err(`${a}.roles`, `expected one or more of ${PERSON_ROLES.join(', ')}`);
      else if (new Set(roles).size !== roles.length) err(`${a}.roles`, 'a role is listed twice');
      else if (roles.some((r, i) => i > 0 && PERSON_ROLES.indexOf(r as never) < PERSON_ROLES.indexOf(roles[i - 1] as never))) err(`${a}.roles`, `expected the order ${PERSON_ROLES.join(', ')}`);
      if (q.trains !== undefined) {
        const t = q.trains;
        if (!Array.isArray(roles) || !roles.includes('trainer')) err(`${a}.trains`, 'only a trainer trains');
        if (t === 'pets' || t === 'riding') {
          // (nothing more to check)
        } else if (!isObj(t)) err(`${a}.trains`, 'expected { class }, { profession }, { skill }, "pets" or "riding"');
        else if (t.class !== undefined && !classes.includes(String(t.class))) err(`${a}.trains`, `unknown class "${String(t.class)}"`);
        else if (t.profession !== undefined && !professions.has(String(t.profession))) err(`${a}.trains`, `unknown profession "${String(t.profession)}"`);
        else if (t.skill !== undefined && !(whole(t.skill) && t.skill > 0)) err(`${a}.trains`, 'expected a skill line id above 0');
        else if (Object.keys(t).length !== 1 || !['class', 'profession', 'skill'].some((x) => x in t)) err(`${a}.trains`, 'expected exactly one of class, profession, skill');
      }
      if (q.city !== undefined && !(CITIES as readonly unknown[]).includes(q.city)) err(`${a}.city`, `expected one of ${CITIES.join(', ')} (got ${String(q.city)})`);
    });
  }
};
