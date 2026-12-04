import { isNum, isObj, isStr, nonNeg, whole } from './context.ts';
import type { Validator } from './context.ts';

/*
 * Classic's hunter pets (the world's `hunterPets`, issue #225; optional until the import has run): the one growth, the general lines and the
 * families with their lines and modifiers, and the tameable creatures that name a family. Every rank is a spell of the world, every line's ranks
 * go up, a creature's taught abilities are ranks of its family's lines.
 */
export const hunterPets: Validator = (ctx) => {
  const { err, p, creatures, spells } = ctx;
  const hp = p.hunterPets;
  const tamed = Object.entries(creatures).filter(([, c]) => isObj(c) && c.tame != null);
  if (hp == null) {
    for (const [id] of tamed) err(`creatures.${id}.tame`, 'a tameable creature in a world with no hunterPets');
    return;
  }
  if (!isObj(hp)) return err('hunterPets', 'expected { stats, general, families }');
  const lines = (at: string, v: unknown): Set<number> => {
    const ids = new Set<number>();
    if (!Array.isArray(v) || !v.length) {
      err(at, 'expected at least one line');
      return ids;
    }
    const names = new Set<string>();
    v.forEach((l, i) => {
      const lt = `${at}[${i}]`;
      if (!isObj(l) || !isStr(l.line) || !isStr(l.fr) || !Array.isArray(l.ranks) || !l.ranks.length) return err(lt, 'expected { line, fr, ranks } with a rank');
      if (names.has(l.line)) err(`${lt}.line`, `duplicate line "${l.line}"`);
      names.add(l.line);
      let prev = 0;
      (l.ranks as unknown[]).forEach((r, k) => {
        const rt = `${lt}.ranks[${k}]`;
        if (!isObj(r) || !whole(r.id) || !(String(r.id) in spells)) return err(rt, 'expected a rank whose spell is in the world’s spells');
        ids.add(r.id);
        if (!(whole(r.level) && r.level >= 1 && r.level <= 60)) err(`${rt}.level`, 'expected a level from 1 to 60');
        if (!(whole(r.rank) && r.rank > prev)) err(`${rt}.rank`, 'expected ranks that go up');
        prev = whole(r.rank) ? r.rank : prev;
      });
    });
    return ids;
  };
  if (!Array.isArray(hp.stats) || hp.stats.length !== 60 || !hp.stats.every((s) => isObj(s) && ['hp', 'armor', 'str', 'agi', 'sta', 'int', 'spi'].every((k) => nonNeg(s[k])))) {
    err('hunterPets.stats', 'expected 60 levels of { hp, mana, armor, str, agi, sta, int, spi }');
  }
  const general = lines('hunterPets.general', hp.general);
  const fams = isObj(hp.families) ? hp.families : (err('hunterPets.families', 'expected { <family id>: family }'), {});
  const ranks = new Map<string, Set<number>>();
  for (const [id, f] of Object.entries(fams)) {
    const at = `hunterPets.families.${id}`;
    if (!isObj(f) || f.id !== Number(id) || !isStr(f.name) || !isStr(f.fr)) {
      err(at, 'expected { id (its key), name, fr, … }');
      continue;
    }
    if (!whole(f.skill) || !whole(f.passive) || !whole(f.food)) err(at, 'expected whole skill, passive and food');
    for (const k of ['dmgPct', 'armorPct', 'hpPct']) if (!(isNum(f[k]) && Math.abs(f[k]) < 100)) err(`${at}.${k}`, 'expected a percent');
    const s = f.scale;
    if (!isObj(s) || !(isNum(s.min) && s.min > 0 && isNum(s.max) && s.max >= s.min && whole(s.minLevel) && whole(s.maxLevel))) err(`${at}.scale`, 'expected { min, minLevel, max, maxLevel }');
    ranks.set(id, new Set([...general, ...lines(`${at}.lines`, f.lines)]));
  }
  for (const [id, c] of tamed) {
    const t = (c as Record<string, unknown>).tame;
    const at = `creatures.${id}.tame`;
    if (!isObj(t) || !whole(t.family) || !ranks.has(String(t.family))) {
      err(at, 'expected { family } of a hunterPets family');
      continue;
    }
    const known = ranks.get(String(t.family))!;
    if (t.spells != null && !(Array.isArray(t.spells) && t.spells.length && t.spells.every((x) => whole(x) && known.has(x)))) err(`${at}.spells`, 'expected ranks of its family’s lines');
  }
};
