import { ACH_CATS, ACH_SUBS } from '../types.ts';
import { isObj, isStr, isNum, isStrList } from './context.ts';
import type { Validator } from './context.ts';

export const achievements: Validator = (ctx) => {
  const { err, p, factionIds, reps, zoneIds } = ctx;
  // The achievements: each criterion names things of the world.
  {
    /** Bosses of each instance (dungeons and raids), and the zones with at least one rare. */
    const bossCount = new Map<string, number>();
    for (const list of [p.dungeons, p.raids]) {
      if (Array.isArray(list)) for (const d of list) if (isObj(d) && isStr(d.id) && Array.isArray(d.bosses)) bossCount.set(d.id, d.bosses.length);
    }
    const rareZones = new Set<string>();
    if (Array.isArray(p.zones)) {
      for (const z of p.zones) {
        if (isObj(z) && isStr(z.id) && Array.isArray(z.mobs) && z.mobs.some((m) => isObj(m) && (m.rank === 'rare' || m.rank === 'rareElite'))) rareZones.add(z.id);
      }
    }
    const list = p.achievements;
    const ids = new Set<string>();
    const metas = new Map<string, string[]>();
    if (!Array.isArray(list) || !list.length) err('achievements', 'expected a non-empty list');
    else {
      for (const a of list) if (isObj(a) && isStr(a.id) && !ids.has(a.id)) ids.add(a.id);
      const zoneOk = (at: string, z: unknown) => { if (!(isStr(z) && zoneIds.has(z))) err(at, `unknown zone "${String(z)}"`); };
      const whole = (at: string, n: unknown) => { if (!(isNum(n) && Number.isInteger(n) && n >= 1)) err(at, 'expected a whole number of at least 1'); };
      const seen = new Set<string>();
      list.forEach((a, i) => {
        const at = `achievements[${i}]`;
        if (!isObj(a)) return err(at, 'expected an object');
        if (!isStr(a.id) || !a.id.startsWith('ach:')) err(`${at}.id`, 'expected « ach:<id> »');
        else if (seen.has(a.id)) err(`${at}.id`, `duplicate id "${a.id}"`);
        else seen.add(a.id);
        if (!isStr(a.title)) err(`${at}.title`, 'expected a string');
        if (!isStr(a.desc)) err(`${at}.desc`, 'expected a string');
        if (!(isNum(a.points) && Number.isInteger(a.points) && a.points >= 0)) err(`${at}.points`, 'expected a whole number ≥ 0');
        if (!isStr(a.icon)) err(`${at}.icon`, 'expected an icon name');
        if (!(isNum(a.order) && Number.isInteger(a.order) && a.order >= 0)) err(`${at}.order`, 'expected a whole number ≥ 0');
        if (!ACH_CATS.includes(a.cat as never)) err(`${at}.cat`, `unknown category "${String(a.cat)}"`);
        if (a.sub != null && !ACH_SUBS.includes(a.sub as never)) err(`${at}.sub`, `unknown continent "${String(a.sub)}"`);
        if (a.side != null && !(isStr(a.side) && factionIds.has(a.side))) err(`${at}.side`, `unknown side "${String(a.side)}"`);
        if (a.after != null && !(isStr(a.after) && ids.has(a.after) && a.after !== a.id)) err(`${at}.after`, `unknown achievement "${String(a.after)}"`);
        const c = a.crit;
        if (!isObj(c)) return err(`${at}.crit`, 'expected a criterion');
        const ct = `${at}.crit`;
        switch (c.t) {
          case 'level': if (!(isNum(c.n) && Number.isInteger(c.n) && c.n >= 2)) err(`${ct}.n`, 'expected a level'); break;
          case 'gold': case 'quests': case 'hk': whole(`${ct}.n`, c.n); break;
          case 'mount': if (c.tier !== 1 && c.tier !== 2) err(`${ct}.tier`, 'expected 1 or 2'); break;
          case 'tabard': break;
          case 'explore': zoneOk(`${ct}.zone`, c.zone); break;
          case 'lore':
            if (!isStrList(c.zones)) err(`${ct}.zones`, 'expected a non-empty list of zones');
            else c.zones.forEach((z, k) => zoneOk(`${ct}.zones[${k}]`, z));
            break;
          case 'boss':
            if (!Array.isArray(c.of) || !c.of.length) err(`${ct}.of`, 'expected a non-empty list of bosses');
            else c.of.forEach((b, k) => {
              const n = isObj(b) && isStr(b.inst) ? bossCount.get(b.inst) : undefined;
              if (n === undefined) err(`${ct}.of[${k}].inst`, `unknown instance "${String(isObj(b) ? b.inst : b)}"`);
              else if (!(isObj(b) && Number.isInteger(b.boss) && (b.boss as number) >= 0 && (b.boss as number) < n)) err(`${ct}.of[${k}].boss`, `expected an index below ${n}`);
            });
            break;
          case 'exalted': whole(`${ct}.n`, c.n); break;
          case 'exaltedWith':
            if (!isStrList(c.factions)) err(`${ct}.factions`, 'expected a non-empty list of factions');
            else c.factions.forEach((f, k) => { if (!isObj(reps[f])) err(`${ct}.factions[${k}]`, `unknown reputation faction "${f}"`); });
            break;
          case 'rares': if (!(isStr(c.zone) && rareZones.has(c.zone))) err(`${ct}.zone`, `"${String(c.zone)}" has no rare`); break;
          case 'rare':
            if (!isStrList(c.zones)) err(`${ct}.zones`, 'expected a non-empty list of zones');
            else c.zones.forEach((z, k) => { if (!rareZones.has(z)) err(`${ct}.zones[${k}]`, `"${z}" has no rare`); });
            break;
          case 'profession': if (!(isNum(c.n) && Number.isInteger(c.n) && c.n >= 1 && c.n <= 300)) err(`${ct}.n`, 'expected a skill from 1 to 300'); break;
          case 'meta':
            if (!isStrList(c.of)) err(`${ct}.of`, 'expected a non-empty list of achievements');
            else {
              c.of.forEach((m, k) => { if (!ids.has(m) || m === a.id) err(`${ct}.of[${k}]`, `unknown achievement "${m}"`); });
              if (isStr(a.id)) metas.set(a.id, c.of);
            }
            break;
          default: err(`${ct}.t`, `unknown criterion "${String(c.t)}"`);
        }
      });
      // A meta can't need itself, through the others.
      const state = new Map<string, 'open' | 'done'>();
      const loop = (id: string, path: string[]): string[] | null => {
        if (state.get(id) === 'done') return null;
        if (state.get(id) === 'open') return [...path.slice(path.indexOf(id)), id];
        state.set(id, 'open');
        for (const m of metas.get(id) ?? []) {
          const c = loop(m, [...path, id]);
          if (c) return c;
        }
        state.set(id, 'done');
        return null;
      };
      for (const id of metas.keys()) {
        const c = loop(id, []);
        if (c) {
          err('achievements', `a loop of metas (${c.join(' → ')})`);
          break;
        }
      }
    }
  }
};
