import { enOf } from '../names.ts';
import { AURA_KINDS, NO_MECHANICS, PROC_EVENTS, SPELL_MOD_OPS } from '../types.ts';
import { HANDS, ITEM_KINDS } from '../../sim/types.ts';
import { talentGate } from '../talent-rules.ts';
import type { TalentDef } from '../types/talents.ts';
import { isNum, isObj, isStr, whole } from './context.ts';
import type { Obj, Validator } from './context.ts';

/*
 * The talent trees (types/talents.ts): the tabs, the talents' grid, prerequisites, per-rank effect arrays, the spells they
 * name and the active talents' lines. A prerequisite sits in a lower tier or, three times in Classic, beside its talent (a horizontal arrow). A world without trees (the three fields empty or absent) is valid. Run last.
 */

const has = (list: readonly unknown[], v: unknown): boolean => list.includes(v);

export const validateTalents: Validator = (ctx) => {
  const { err, p, spells, cs } = ctx;
  const tabsRaw = p.talentTabs ?? [];
  const talentsRaw = p.talents ?? {};
  const pointsRaw = p.talentPoints ?? [];
  if (!Array.isArray(tabsRaw)) return err('talentTabs', 'expected a list of tabs');
  if (!isObj(talentsRaw)) return err('talents', 'expected { talent id: talent }');
  if (!Array.isArray(pointsRaw)) return err('talentPoints', 'expected a list of points by level');

  /* --- the points by level --- */
  if (pointsRaw.length) {
    const p0 = pointsRaw as unknown[];
    if (p0.length !== 61 || !p0.every((x) => whole(x) && x >= 0)) err('talentPoints', 'expected 61 whole numbers, one per level 0 to 60');
    else {
      const pts = p0 as number[];
      for (let i = 1; i < pts.length; i++) if (pts[i] < pts[i - 1]) err(`talentPoints[${i}]`, 'expected points that never go down');
      if (pts[9] !== 0 || pts[10] !== 1) err('talentPoints', 'expected 0 points at level 9 and 1 at level 10');
      if (pts[60] !== 51) err('talentPoints[60]', 'expected 51 points at level 60');
    }
  }

  /* --- the tabs --- */
  const tabs = new Map<number, Obj>();
  const orders = new Map<string, Set<unknown>>();
  tabsRaw.forEach((t, i) => {
    const at = `talentTabs[${i}]`;
    if (!isObj(t) || !whole(t.id)) return err(at, 'expected { id, cls, name, order, icon, bg }');
    if (tabs.has(t.id)) err(`${at}.id`, `duplicate tab ${t.id}`);
    tabs.set(t.id, t);
    if (!isStr(t.cls) || !ctx.classIds.has(t.cls)) err(`${at}.cls`, `expected a class of the base (got ${String(t.cls)})`);
    else {
      const set = orders.get(t.cls) ?? new Set();
      if (set.has(t.order)) err(`${at}.order`, `the class ${t.cls} has two tabs of order ${String(t.order)}`);
      set.add(t.order);
      orders.set(t.cls, set);
    }
    if (!isStr(t.name)) err(`${at}.name`, 'expected a name');
    if (!has([0, 1, 2], t.order)) err(`${at}.order`, 'expected 0, 1 or 2');
    if (!isStr(t.icon)) err(`${at}.icon`, 'expected an icon name');
    if (!isStr(t.bg) || t.bg !== t.bg.toLowerCase()) err(`${at}.bg`, 'expected a lower-case background name');
  });
  for (const [cls, set] of orders) {
    if (set.size !== 3 || ![0, 1, 2].every((o) => set.has(o))) err(`talentTabs.${cls}`, 'expected exactly three tabs, of orders 0, 1 and 2');
  }

  /* --- the talents --- */
  const talents = talentsRaw as Obj;
  const clsOfTab = (id: unknown): string | undefined => {
    const t = tabs.get(id as number);
    return t && isStr(t.cls) ? t.cls : undefined;
  };
  const cells = new Set<string>();
  const perRank = (at: string, key: string, v: unknown, n: number): void => {
    if (!Array.isArray(v) || v.length !== n || !v.every(isNum)) err(`${at}.${key}`, `expected ${n} numbers, one per rank`);
  };
  for (const [key, t] of Object.entries(talents)) {
    const at = `talents.${key}`;
    if (!isObj(t) || !whole(t.id)) {
      err(at, 'expected a talent with an id');
      continue;
    }
    if (String(t.id) !== key) err(`${at}.id`, `expected the key ${key}`);
    if (!tabs.has(t.tab as number)) err(`${at}.tab`, `expected a tab of talentTabs (got ${String(t.tab)})`);
    if (!(whole(t.tier) && t.tier >= 0 && t.tier <= 6)) err(`${at}.tier`, 'expected a tier from 0 to 6');
    if (!(whole(t.col) && t.col >= 0 && t.col <= 3)) err(`${at}.col`, 'expected a column from 0 to 3');
    const cell = `${String(t.tab)}/${String(t.tier)}/${String(t.col)}`;
    if (cells.has(cell)) err(at, `another talent already holds tab/tier/column ${cell}`);
    cells.add(cell);
    if (!isStr(t.name)) err(`${at}.name`, 'expected a name');
    if (!isStr(t.icon)) err(`${at}.icon`, 'expected an icon name');
    const ranks = Array.isArray(t.ranks) && t.ranks.every(whole) ? (t.ranks as number[]) : [];
    if (!ranks.length || ranks.length > 5) err(`${at}.ranks`, 'expected 1 to 5 spell ids');
    else if (new Set(ranks).size !== ranks.length) err(`${at}.ranks`, 'expected distinct spell ids');
    const n = ranks.length;

    if (t.req != null) {
      const r = t.req;
      const target = isObj(r) ? talents[String(r.talent)] : undefined;
      if (!isObj(r) || !isObj(target)) err(`${at}.req`, 'expected { talent, rank } naming a talent of the world');
      else if (target.tab !== t.tab) err(`${at}.req`, 'the prerequisite is in another tree');
      else {
        // Classic has three horizontal prerequisites (Improved Nature's Grasp, Improved Vampiric Embrace, Improved Curse of Exhaustion): the same tier, next to it.
        if (!(isNum(target.tier) && isNum(t.tier) && (target.tier < t.tier || (target.tier === t.tier && target.col !== t.col)))) err(`${at}.req`, 'the prerequisite must sit in a lower tier, or in the same tier in another column');
        const tn = Array.isArray(target.ranks) ? target.ranks.length : 0;
        if (r.rank !== tn) err(`${at}.req.rank`, `expected the prerequisite's last rank (${tn})`);
      }
    }

    /* effects */
    const fx = Array.isArray(t.fx) ? t.fx : (err(`${at}.fx`, 'expected a list'), []);
    const none = Array.isArray(t.none) ? t.none : t.none == null ? [] : (err(`${at}.none`, 'expected a list'), []);
    // An active talent (one with a line) has neither: the spell it grants is its effect.
    if (!fx.length && !none.length && t.line == null) err(at, 'expected effects or a no-mechanic reason (only an active talent, which grants a line, has neither)');
    for (const c of none) if (!has(NO_MECHANICS, c)) err(`${at}.none`, `unknown no-mechanic code "${String(c)}"`);
    fx.forEach((e: unknown, i: number) => {
      const et = `${at}.fx[${i}]`;
      if (!isObj(e)) return err(et, 'expected an effect');
      if (e.to != null && e.to !== 'pet') err(`${et}.to`, 'expected "pet"');
      if (e.forms != null && !whole(e.forms)) err(`${et}.forms`, 'expected a bitmask of forms');
      if (e.weapon != null && !(Array.isArray(e.weapon) && e.weapon.length && e.weapon.every(isStr))) err(`${et}.weapon`, 'expected a list of weapon kinds');
      switch (e.k) {
        case 'stat':
          if (!has(AURA_KINDS, e.aura)) err(`${et}.aura`, `unknown aura "${String(e.aura)}"`);
          perRank(et, 'v', e.v, n);
          break;
        case 'mod':
          if (!has(SPELL_MOD_OPS, e.op)) err(`${et}.op`, `unknown spell modifier "${String(e.op)}"`);
          if (!whole(e.fam)) err(`${et}.fam`, 'expected a spell family');
          if (!(typeof e.mask === 'string' && /^[0-9]+$/.test(e.mask) && BigInt(e.mask) > 0n)) err(`${et}.mask`, 'expected a decimal string of a non-zero integer');
          perRank(et, 'v', e.v, n);
          break;
        case 'proc':
          if (!has(PROC_EVENTS, e.on)) err(`${et}.on`, `unknown proc event "${String(e.on)}"`);
          if (e.chance != null) perRank(et, 'chance', e.chance, n);
          if (e.ppm != null) perRank(et, 'ppm', e.ppm, n);
          if (e.chance == null && e.ppm == null) err(et, 'expected a chance or a ppm');
          perRank(et, 'spell', e.spell, n);
          if (Array.isArray(e.spell)) for (const s of e.spell) if (!whole(s) || !(String(s) in spells)) err(`${et}.spell`, `the proc spell ${String(s)} is not in the world's spells`);
          if (e.mask != null && !(typeof e.mask === 'string' && /^[0-9]+$/.test(e.mask))) err(`${et}.mask`, 'expected a decimal string');
          if (e.cdMs != null && !(whole(e.cdMs) && e.cdMs >= 0)) err(`${et}.cdMs`, 'expected milliseconds');
          break;
        case 'script':
          if (!isStr(e.id)) err(`${et}.id`, 'expected a script id');
          perRank(et, 'v', e.v, n);
          if (e.v2 != null) perRank(et, 'v2', e.v2, n);
          if ((e.fam != null) !== (e.mask != null)) err(et, 'a script that names a family mask needs both fam and mask');
          if (e.fam != null && !whole(e.fam)) err(`${et}.fam`, 'expected a spell family');
          if (e.mask != null && !(typeof e.mask === 'string' && /^[0-9]+$/.test(e.mask) && BigInt(e.mask) > 0n)) err(`${et}.mask`, 'expected a decimal string of a non-zero integer');
          break;
        case 'wear':
          if (!(Array.isArray(e.kinds) && e.kinds.length > 0 && e.kinds.every((k) => isStr(k) && (ITEM_KINDS as readonly string[]).includes(k)))) err(`${et}.kinds`, 'expected a non-empty list of item kinds');
          if (!has(HANDS, e.hand)) err(`${et}.hand`, `expected one of ${HANDS.join(', ')}`);
          break;
        default:
          err(`${et}.k`, `unknown effect kind "${String(e.k)}"`);
      }
    });

    /* the active talent's line */
    if (t.line != null) {
      const cls = clsOfTab(t.tab);
      const c = cls ? cs[cls] : undefined;
      const lines = isObj(c) && Array.isArray(c.lines) ? (c.lines as Obj[]) : [];
      const l = lines.find((x) => isObj(x) && x.line === t.line);
      if (!l) err(`${at}.line`, `expected a spell line of the class ${String(cls)} (got ${String(t.line)})`);
      else if (l.talent !== t.id) err(`${at}.line`, `the line "${String(t.line)}" does not name this talent`);
    }
  }

  /* a line that names a talent is that talent's line, in its class */
  for (const [cls, c] of Object.entries(cs)) {
    if (!isObj(c) || !Array.isArray(c.lines)) continue;
    (c.lines as unknown[]).forEach((l, i) => {
      if (!isObj(l) || l.talent == null) return;
      const at = `classSpells.${cls}.lines[${i}].talent`;
      const t = talents[String(l.talent)];
      if (!isObj(t)) err(at, `expected a talent of the world (got ${String(l.talent)})`);
      else if (clsOfTab(t.tab) !== cls) err(at, 'the talent is in another class');
      else if (t.line !== l.line) err(at, `the talent's line is "${String(t.line)}", not "${String(l.line)}"`);
    });
  }

  /* a line filed under a tree: a tab of the same class */
  for (const [cls, c] of Object.entries(cs)) {
    if (!isObj(c) || !Array.isArray(c.lines)) continue;
    (c.lines as unknown[]).forEach((l, i) => {
      if (!isObj(l) || l.tree == null) return;
      if (clsOfTab(l.tree) !== cls) err(`classSpells.${cls}.lines[${i}].tree`, `expected a tab of the class ${cls} (got ${String(l.tree)})`);
    });
  }

  /* --- the suggested builds (classes.<cls>.hero.builds): each replays point by point --- */
  const total = Array.isArray(pointsRaw) && pointsRaw.length === 61 && whole(pointsRaw[60]) ? (pointsRaw[60] as number) : 51;
  const defs = talents as unknown as Record<number, TalentDef>;
  for (const [cls, c] of Object.entries(ctx.classes)) {
    if (!isObj(c) || !isObj(c.hero) || c.hero.builds == null) continue;
    const builds = c.hero.builds;
    const at = `classes.${cls}.hero.builds`;
    if (!isObj(builds)) {
      err(at, 'expected { role: [[picks]] }');
      continue;
    }
    // The class's talents by name (a name is unique within a class).
    const byName = new Map<string, TalentDef>();
    for (const t of Object.values(talents)) {
      if (!isObj(t) || !isStr(t.name) || clsOfTab(t.tab) !== cls) continue;
      if (byName.has(enOf(t as never))) err(`talents.${String(t.id)}.name`, `the class ${cls} has two talents named "${t.name}" (a build names a talent by its name)`);
      byName.set(enOf(t as never), t as unknown as TalentDef);
    }
    const roles: string[] = Array.isArray(c.hero.roles) ? (c.hero.roles as string[]) : [];
    for (const [role, variants] of Object.entries(builds)) {
      if (!roles.includes(role)) err(`${at}.${role}`, `"${role}" isn't one of the class's roles`);
      if (!Array.isArray(variants) || variants.length < 1 || variants.length > 3) {
        err(`${at}.${role}`, 'expected 1 to 3 variants');
        continue;
      }
      if (!byName.size) err(`${at}.${role}`, `the class ${cls} has no talent trees to build on`);
      variants.forEach((variant: unknown, v: number) => {
        const vt = `${at}.${role}[${v}]`;
        // A variant is its picks, or { picks, rotation }: the picks with the rotation its holder plays.
        const picks = isObj(variant) ? variant.picks : variant;
        if (isObj(variant) && Object.keys(variant).some((k) => k !== 'picks' && k !== 'rotation')) return err(vt, 'expected a list of picks or { picks, rotation }');
        if (!Array.isArray(picks) || !picks.length) return err(vt, 'expected a list of picks "Talent Name:n"');
        const ranks: Record<number, number> = {};
        let points = 0;
        for (const pick of picks) {
          const m = typeof pick === 'string' ? /^(.+):([1-5])$/.exec(pick) : null;
          if (!m) {
            err(vt, `the pick ${JSON.stringify(pick)} is not "Talent Name:n" (n from 1 to 5)`);
            return;
          }
          const def = byName.get(m[1]);
          if (!def) {
            err(vt, `the pick "${String(pick)}" names no talent of the class ${cls}`);
            return;
          }
          // Each point in turn: the tree's gate and the maximum rank.
          for (let k = 0; k < Number(m[2]); k++) {
            const have = ranks[def.id] ?? 0;
            if (have >= def.ranks.length) {
              err(vt, `the pick "${String(pick)}" goes past the talent's ${def.ranks.length} ranks`);
              return;
            }
            const gate = talentGate(defs, def, ranks);
            if (gate) {
              err(vt, `the pick "${String(pick)}" is not legal at point ${points + 1}: ${gate.kind === 'tier' ? `${gate.need} points are needed in its tree` : `its prerequisite is not at rank ${gate.rank}`}`);
              return;
            }
            ranks[def.id] = have + 1;
            points++;
          }
        }
        if (points !== total) err(vt, `expected ${total} points in all (got ${points})`);
        // The variant's rotation: lines of the class, none twice, none of them the posture, a talent's line only when the build grants it.
        if (isObj(variant) && variant.rotation !== undefined) {
          const rt = `${vt}.rotation`;
          const list = variant.rotation;
          if (!Array.isArray(list) || !list.length || !list.every(isStr)) return err(rt, 'expected a list of line names');
          if (new Set(list).size !== list.length) err(rt, 'a line twice');
          const lineObjs = (isObj(cs[cls]) && Array.isArray((cs[cls] as Obj).lines) ? (cs[cls] as Obj).lines : []) as unknown[];
          const lines = new Map(lineObjs.filter(isObj).map((l) => [l.line, l]));
          const hero = (c as Obj).hero as Obj;
          const posture: unknown[] = isObj(hero.posture) && Array.isArray(hero.posture.lines) ? hero.posture.lines : [];
          let granted = 0;
          for (const n of list as string[]) {
            const l = lines.get(n);
            if (!l) err(rt, `"${n}" is not a line of the class's spells`);
            else if (posture.includes(n)) err(rt, `"${n}" is the class's posture, picked once (sim/posture.ts), not a rotation line`);
            else if (l.talent != null && !ranks[l.talent as number]) err(rt, `"${n}" is granted by a talent the build does not take`);
            else if (l.talent != null) granted++;
          }
          // (Its holder plays it from their first talent line of it: a rotation without one would never play.)
          if (!granted) err(rt, 'expected at least one line a talent of the build grants (without one, the rotation of the role serves)');
        }
      });
    }
  }
};
