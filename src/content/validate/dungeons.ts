import { LAYOUT_H, LAYOUT_W, MOB_SHAPES } from '../types.ts';
import { isObj, isStr, isNum } from './context.ts';
import type { Obj, Validator } from './context.ts';
import { checkLayout } from './layout.ts';

export const instances: Validator = (ctx) => {
  const { err, p, tables, creatures, zoneIds } = ctx;
  // Dungeons and raids: their bosses and packs (with their loot table, body and level), their map.
  const look = (v: unknown, path: string) => {
    const l = v as { shape?: unknown; color?: unknown; display?: unknown } | null;
    if (!l || !MOB_SHAPES.includes(l.shape as never)) err(`${path}.shape`, `unknown shape "${String(l?.shape)}"`);
    if (!l || !isStr(l.color) || !/^#[0-9a-f]{6}$/i.test(l.color)) err(`${path}.color`, 'expected a #rrggbb color');
    if (!l || !(Number.isInteger(l.display) && (l.display as number) > 0)) err(`${path}.display`, 'expected a display id (a positive whole number)');
  };
  /** A boss ({ name, loot, level, look }) or a pack ({ name, mobs: [{ loot, n }], level, look }). */
  /** A list of { id, loot, n, skin? }: a pack's monsters, a boss's adds. */
  const mobList = (list: unknown[], path: string, floors = 0, pack = false): void =>
    list.forEach((m, k) => {
      const mp = `${path}[${k}]`;
      if (!isObj(m)) return err(mp, 'expected { id, loot, n }');
      if (!(isStr(m.id) && m.id in creatures)) err(`${mp}.id`, `unknown creature "${String(m.id)}"`);
      if (!(isStr(m.loot) && m.loot in tables)) err(`${mp}.loot`, `unknown loot table "${String(m.loot)}"`);
      if (!(Number.isInteger(m.n) && (m.n as number) >= 1)) err(`${mp}.n`, 'expected a whole count of 1 or more');
      if (m.skin != null && !(isStr(m.skin) && m.skin in tables)) err(`${mp}.skin`, `unknown skinning table "${String(m.skin)}"`);
      if (pack) {
        const ok = Array.isArray(m.at) && m.at.length === m.n && m.at.every((q) => Array.isArray(q) && q.length === 3 && isNum(q[0]) && q[0] >= 0 && q[0] <= LAYOUT_W && isNum(q[1]) && q[1] >= 0 && q[1] <= LAYOUT_H && Number.isInteger(q[2]) && q[2] >= 0 && q[2] < floors);
        if (!ok) err(`${mp}.at`, 'expected one [x, y, floor] per monster (n of them), on the layout');
      }
    });
  const foe = (v: unknown, path: string, pack = false, floors = 0): void => {
    if (!isObj(v) || !isStr(v.name)) return err(path, pack ? 'expected { name, mobs, level, look }' : 'expected { name, loot, level, look }');
    if (!pack && !(isStr(v.id) && v.id in creatures)) err(`${path}.id`, `unknown creature "${String(v.id)}"`);
    if (pack) {
      if (!Array.isArray(v.mobs)) err(`${path}.mobs`, 'expected a list of { id, loot, n }');
      else mobList(v.mobs, `${path}.mobs`, floors, true);
    } else if (v.loot == null) err(`${path}.loot`, 'expected a loot table id');
    else if (!(isStr(v.loot) && v.loot in tables)) err(`${path}.loot`, `unknown loot table "${String(v.loot)}"`);
    if (!pack && v.adds != null) {
      if (!Array.isArray(v.adds)) err(`${path}.adds`, 'expected a list of { id, loot, n }');
      else mobList(v.adds, `${path}.adds`);
    }
    if (pack && v.whole != null && v.whole !== true) err(`${path}.whole`, 'expected true (a pack pulled whole) or nothing');
    if (!pack && v.skin != null && !(isStr(v.skin) && v.skin in tables)) err(`${path}.skin`, `unknown skinning table "${String(v.skin)}"`);
    if (v.look == null) err(`${path}.look`, 'expected a look'); else look(v.look, `${path}.look`);
    if (!(isNum(v.level) && v.level >= 1)) err(`${path}.level`, 'expected a level');
  };
  const instanceIds = new Set<string>();
  /** What dungeons and raids share: id, name, levels, theme, entrance zone, bosses, packs, map. */
  const instance = (d: Obj, at: string, bosses: [number, number]): void => {
    if (!isStr(d.id)) err(`${at}.id`, 'expected a string');
    else if (instanceIds.has(d.id)) err(`${at}.id`, `duplicate id "${d.id}"`);
    else instanceIds.add(d.id);
    if (!isStr(d.name)) err(`${at}.name`, 'expected a string');
    if (!isStr(d.theme)) err(`${at}.theme`, 'expected a theme id');
    if (!isNum(d.minLevel) || !isNum(d.maxLevel) || d.minLevel > d.maxLevel) err(at, 'bad level range');
    if (d.zone != null && !(isStr(d.zone) && zoneIds.has(d.zone))) err(`${at}.zone`, `unknown zone "${String(d.zone)}"`);
    const [lo, hi] = bosses;
    if (!Array.isArray(d.bosses) || d.bosses.length < lo || d.bosses.length > hi) err(`${at}.bosses`, `expected ${lo} to ${hi} bosses`);
    else d.bosses.forEach((b, k) => foe(b, `${at}.bosses[${k}]`));
    if (d.draws != null) {
      const n = Array.isArray(d.bosses) ? d.bosses.length : 0;
      const seen = new Set<number>();
      if (!Array.isArray(d.draws)) err(`${at}.draws`, 'expected a list of boss index groups');
      else d.draws.forEach((gr, k) => {
        if (!Array.isArray(gr) || gr.length < 2 || !gr.every((x) => Number.isInteger(x) && x >= 0 && x < n && !seen.has(x as number) && (seen.add(x as number), true))) err(`${at}.draws[${k}]`, 'expected two or more boss indexes, each in one group');
      });
    }
    const floors = isObj(d.layout) && Array.isArray(d.layout.floors) ? d.layout.floors.length : 0;
    if (!Array.isArray(d.packs)) err(`${at}.packs`, 'expected a list');
    else d.packs.forEach((x, k) => foe(x, `${at}.packs[${k}]`, true, floors));
    if (d.patrols != null) {
      const nPacks = Array.isArray(d.packs) ? d.packs.length : 0;
      const nBosses = Array.isArray(d.bosses) ? d.bosses.length : 0;
      const inFrame = (q: unknown) => isObj(q) && isNum(q.x) && q.x >= 0 && q.x <= LAYOUT_W && isNum(q.y) && q.y >= 0 && q.y <= LAYOUT_H && Number.isInteger(q.f) && (q.f as number) >= 0 && (q.f as number) < floors;
      if (!Array.isArray(d.patrols)) err(`${at}.patrols`, 'expected a list');
      else d.patrols.forEach((v, k) => {
        const pp = `${at}.patrols[${k}]`;
        if (!isObj(v) || !isStr(v.name) || !v.name) return err(pp, 'expected { name, mobs, level, look, path, near }');
        if (!Array.isArray(v.mobs) || !v.mobs.length) err(`${pp}.mobs`, 'expected a list of { id, loot, n }');
        else mobList(v.mobs, `${pp}.mobs`);
        if (v.look == null) err(`${pp}.look`, 'expected a look'); else look(v.look, `${pp}.look`);
        if (!(isNum(v.level) && v.level >= 1)) err(`${pp}.level`, 'expected a level');
        if (!Array.isArray(v.path) || v.path.length < 2) err(`${pp}.path`, 'expected 2 points or more');
        else v.path.forEach((q, j) => { if (!inFrame(q)) err(`${pp}.path[${j}]`, 'expected a point on a floor of the layout'); });
        if (!Array.isArray(v.near)) err(`${pp}.near`, 'expected a list of { t, ref, yd }');
        else v.near.forEach((n, j) => {
          const np = `${pp}.near[${j}]`;
          if (!isObj(n) || (n.t !== 'pack' && n.t !== 'boss')) return err(np, 'expected { t: "pack" | "boss", ref, yd }');
          const max = n.t === 'pack' ? nPacks : nBosses;
          if (!(Number.isInteger(n.ref) && (n.ref as number) >= 0 && (n.ref as number) < max)) err(`${np}.ref`, `expected an index into the ${n.t === 'pack' ? 'packs' : 'bosses'}`);
          if (!(isNum(n.yd) && n.yd >= 0)) err(`${np}.yd`, 'expected a distance in yards (0 or more)');
        });
      });
    }
    if (d.layout == null) err(`${at}.layout`, 'expected its map (floors, route, graveyard)');
    else checkLayout(d.layout, `${at}.layout`, Array.isArray(d.packs) ? d.packs.length : 0, Array.isArray(d.bosses) ? d.bosses.length : 0, err);
  };
  if (!Array.isArray(p.dungeons) || !p.dungeons.length) err('dungeons', 'expected a non-empty list');
  else {
    p.dungeons.forEach((d, i) => {
      const at = `dungeons[${i}]`;
      if (!isObj(d)) return err(at, 'expected an object');
      // A dungeon's bosses are the client's encounters (the owner, 2026-11-23): Blackrock Depths has 32 (The Seven's seven, the Ring of Law's six drawn).
      instance(d, at, [1, 40]);
      if (d.wing != null && !isStr(d.wing)) err(`${at}.wing`, 'expected a string');
      if (d.size != null && !(Number.isInteger(d.size) && (d.size as number) >= 1)) err(`${at}.size`, 'expected a number of players');
    });
  }

  if (!Array.isArray(p.raids)) err('raids', 'expected a list');
  else p.raids.forEach((r, i) => {
    const at = `raids[${i}]`;
    if (!isObj(r)) return err(at, 'expected an object');
    instance(r, at, [1, 20]);
    if (!(Number.isInteger(r.size) && (r.size as number) >= 1)) err(`${at}.size`, 'expected a number of players');
    if (r.lockout !== 'week') err(`${at}.lockout`, 'expected "week"');
  });
};
