import { isNum, isObj, isStr, whole } from './context.ts';
import type { Obj, Validator } from './context.ts';

/*
 * The racials: the base's texts of each race (`racials: [{ spell, short, text }]`, `short` the label under an icon, 14 characters at most)
 * and, once the world has them (`world.racials`, written by the import), their match: every base race has an entry, every text names
 * one racial of its race and the reverse, and every spell id they use is in the world. A world with no racial at all is valid.
 */

export const SHORT_MAX = 14;

export const racialDefs: Validator = (ctx) => {
  const { err, p, spells, raceDefs } = ctx;
  const racials = p.racials;
  if (racials != null && !isObj(racials)) return err('racials', 'expected { race id: racials }');
  const world: Obj = isObj(racials) ? racials : {};
  const present = Object.values(world).some((l) => Array.isArray(l) && l.length > 0);
  if (isObj(racials)) for (const id of Object.keys(racials)) if (!ctx.raceIds.has(id)) err(`racials.${id}`, 'not a race of the base');

  raceDefs.forEach((r, i) => {
    const at = `races[${i}].racials`;
    if (!Array.isArray(r.racials)) return err(at, 'expected a list of { spell, short, text }');
    const names = new Map<string, number>();
    r.racials.forEach((t, j) => {
      const a = `${at}[${j}]`;
      if (!isObj(t) || !isStr(t.spell) || !isStr(t.short) || !isStr(t.text)) return err(a, 'expected { spell, short, text } strings');
      if (t.short.length > SHORT_MAX) err(`${a}.short`, `expected at most ${SHORT_MAX} characters (got ${t.short.length})`);
      names.set(t.spell, (names.get(t.spell) ?? 0) + 1);
    });
    if (!present) return;
    const id = String(r.id);
    const list = world[id];
    if (!Array.isArray(list)) return err(`racials.${id}`, 'expected the race to have an entry');
    const defs = list.filter(isObj);
    for (const [name, n] of names) {
      const hits = defs.filter((d) => d.name === name).length;
      if (n > 1) err(at, `"${name}" is listed ${n} times`);
      else if (hits !== 1) err(at, `"${name}" matches ${hits} racials of the world's ${id} (expected exactly one)`);
    }
    for (const d of defs) if (!names.has(String(d.name))) err(`racials.${id}`, `"${String(d.name)}" has no text in the base`);
  });

  if (!present) return;
  const known = (id: unknown): boolean => whole(id) && String(id) in spells;
  for (const [race, list] of Object.entries(world)) {
    if (!Array.isArray(list)) continue;
    list.forEach((d, i) => {
      const at = `racials.${race}[${i}]`;
      if (!isObj(d) || !whole(d.id) || !isStr(d.name)) return err(at, 'expected { id, name, icon, kind }');
      if (!isStr(d.icon)) err(`${at}.icon`, 'expected an icon name');
      if (d.kind !== 'passive' && d.kind !== 'active') err(`${at}.kind`, 'expected "passive" or "active"');
      if (d.kind === 'active') {
        if (!Array.isArray(d.spells) || !d.spells.length) err(`${at}.spells`, 'expected an active\'s spell ids');
        else for (const s of d.spells) if (!known(s)) err(`${at}.spells`, `the spell ${String(s)} is not in the world's spells`);
      }
      if (d.fx != null) {
        if (!Array.isArray(d.fx)) err(`${at}.fx`, 'expected a list of effects');
        else d.fx.forEach((e, k) => {
          if (!isObj(e)) return err(`${at}.fx[${k}]`, 'expected an effect');
          if (Array.isArray(e.spell)) for (const s of e.spell) if (!known(s)) err(`${at}.fx[${k}].spell`, `the proc spell ${String(s)} is not in the world's spells`);
        });
      }
      if (d.world != null) {
        const w = d.world;
        if (!isObj(w) || !['rep', 'ghostSpeed', 'rest', 'skill'].includes(String(w.what)) || !isNum(w.v)) err(`${at}.world`, 'expected { what, v }');
      }
    });
  }
};
