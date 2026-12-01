import { QUEST_GOALS } from '../types.ts';

/*
 * The quests of the zones (types.ts QuestDef, QuestGoal), the objects and quest monsters they name, and the Hearthstone, checked as
 * strictly as the rest: every id resolves, the chains have no cycle and a zone's list never puts a quest before a prerequisite of the
 * same zone. Run by validateContent after all the others, from its context.
 */

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const isInt = (v: unknown, min = 0): v is number => typeof v === 'number' && Number.isInteger(v) && v >= min;
const isIdList = (v: unknown): v is string[] => Array.isArray(v) && v.length > 0 && v.every(isStr);

export interface QuestsContext {
  p: Obj;
  items: Obj;
  tables: Obj;
  creatures: Obj;
  reps: Obj;
  err: (path: string, what: string) => void;
}

export function validateQuests(c: QuestsContext): void {
  const { p, items, tables, creatures, reps, err } = c;
  const zones = Array.isArray(p.zones) ? p.zones.filter(isObj) : [];
  // The sides and their races.
  const races = new Map<string, string>();
  if (Array.isArray(p.races)) for (const r of p.races) if (isObj(r) && isStr(r.id) && isStr(r.faction)) races.set(r.id, r.faction);
  const sides = new Set<string>(Array.isArray(p.factions) ? p.factions.filter(isObj).map((f) => String(f.id)) : []);

  // The Hearthstone.
  const hs = p.hearthstone;
  if (!isObj(hs) || !isStr(hs.item) || !(hs.item in items) || !isInt(hs.cooldownMs, 1)) err('hearthstone', 'expected { item: an item of the world, cooldownMs: a positive whole number }');

  // The objects.
  const objects = isObj(p.objects) ? p.objects : {};
  if (!isObj(p.objects)) err('objects', 'expected an object (empty when no quest asks for one)');
  for (const [id, o] of Object.entries(objects)) {
    const at = `objects.${id}`;
    if (!isObj(o) || o.id !== id || !/^object:\d+$/.test(id) || !isStr(o.name)) {
      err(at, 'expected { id: "object:<entry>", name, display, size, loot? }');
      continue;
    }
    if (!isInt(o.display, 1)) err(`${at}.display`, 'expected a display id (a positive whole number)');
    if (!(typeof o.size === 'number' && o.size > 0)) err(`${at}.size`, 'expected a positive number');
    if (o.loot != null && !(isStr(o.loot) && o.loot in tables)) err(`${at}.loot`, `unknown loot table "${String(o.loot)}"`);
  }

  // Every quest, by id; the monsters each zone's quests may name.
  const quests = new Map<string, { zone: string; index: number; q: Obj }>();
  const mobsOf = new Map<string, Set<string>>();
  const allMobs = new Set<string>();
  for (const z of zones) {
    const zid = String(z.id);
    const mobs = new Set<string>();
    for (const m of Array.isArray(z.mobs) ? z.mobs : []) if (isObj(m) && isStr(m.id)) mobs.add(m.id);
    if (z.questMobs != null) {
      if (!Array.isArray(z.questMobs)) err(`zones.${zid}.questMobs`, 'expected a list');
      else z.questMobs.forEach((m, j) => {
        const at = `zones.${zid}.questMobs[${j}]`;
        if (!isObj(m) || !isStr(m.id) || !isStr(m.name) || !isStr(m.color)) return err(at, 'expected { id, name, color, level, … } like a monster');
        if (mobs.has(m.id)) err(`${at}.id`, `"${m.id}" is a monster of the zone already`);
        mobs.add(m.id);
        if (!new RegExp(`^npc:\\d+@${zid.replace('zone:', '')}$`).test(m.id)) err(`${at}.id`, `expected npc:<entry>@${zid.replace('zone:', '')}`);
        if (!isInt(m.display, 1)) err(`${at}.display`, 'expected a display id (a positive whole number)');
        if (!(Array.isArray(m.level) && m.level.length === 2 && isInt(m.level[0], 1) && isInt(m.level[1], m.level[0] as number))) err(`${at}.level`, 'expected [min, max]');
        if (!(Array.isArray(m.hp) && m.hp.length === 2 && isInt(m.hp[0], 1))) err(`${at}.hp`, 'expected [life at min level, life at max level]');
        if (!(isStr(m.loot) && m.loot in tables)) err(`${at}.loot`, `unknown loot table "${String(m.loot)}"`);
        const entry = /^(npc:\d+)@/.exec(m.id);
        if (entry && !(entry[1] in creatures)) err(`${at}.id`, `no creature "${entry[1]}" in the world's creatures`);
        if (m.hidden != null) {
          if (m.hidden !== true) err(`${at}.hidden`, 'expected true or nothing');
          // Never drawn: only a `use` target, never a monster to fight, loot or escort.
          else if (Array.isArray(z.quests) && z.quests.some((q) => isObj(q) && Array.isArray(q.goals) && q.goals.some((g) => isObj(g) && g.kind !== 'use' && JSON.stringify(g).includes(`"${m.id}"`))))
            err(`${at}.hidden`, 'a hidden creature (never drawn) may only be a use target');
        }
      });
    }
    mobsOf.set(zid, mobs);
    for (const m of mobs) allMobs.add(m);
  }
  for (const z of zones) {
    const zid = String(z.id);
    (Array.isArray(z.quests) ? z.quests : []).forEach((q, j) => {
      if (!isObj(q)) return;
      if (!isStr(q.id) || !/^quest:\d+$/.test(q.id)) return err(`zones.${zid}.quests[${j}].id`, 'expected "quest:<entry>"');
      if (quests.has(q.id)) return err(`zones.${zid}.quests[${j}].id`, `duplicate quest id "${q.id}"`);
      quests.set(q.id, { zone: zid, index: j, q });
    });
  }

  for (const [qid, { zone, index, q }] of quests) {
    const at = `zones.${zone}.quests[${index}] (${qid})`;
    const mobs = mobsOf.get(zone)!;
    // Who it is for.
    if (q.side != null && !(isStr(q.side) && (q.side === 'alliance' || q.side === 'horde') && sides.has(q.side))) err(`${at}.side`, `expected alliance or horde, got "${String(q.side)}"`);
    if (q.races != null) {
      const list = q.races;
      if (!isIdList(list) || new Set(list).size !== list.length) err(`${at}.races`, 'expected a list of race ids, each once');
      else {
        for (const r of list) if (!races.has(r)) err(`${at}.races`, `unknown race "${r}"`);
        else if (q.side != null && races.get(r) !== q.side) err(`${at}.races`, `"${r}" is not a race of ${String(q.side)}`);
        const side = q.side == null ? null : String(q.side);
        const whole = [...races].filter(([, f]) => side === null || f === side).length;
        if (side !== null && list.length >= whole) err(`${at}.races`, `all the races of ${side}: leave the list out`);
      }
    }
    // What it asks.
    if (!Array.isArray(q.goals)) err(`${at}.goals`, 'expected a list (empty for a quest that is only talked through)');
    else q.goals.forEach((g, k) => {
      const gt = `${at}.goals[${k}]`;
      if (!isObj(g) || !(QUEST_GOALS as readonly string[]).includes(String(g.kind))) return err(gt, `unknown goal "${isObj(g) ? String(g.kind) : String(g)}"`);
      const mob = (id: unknown, what: string) => {
        if (!isStr(id) || !mobs.has(id)) err(`${gt}.${what}`, `"${String(id)}" is no monster or quest monster of ${zone}`);
      };
      const item = (id: unknown) => {
        if (!isStr(id) || !(id in items)) err(`${gt}.item`, `unknown item "${String(id)}"`);
      };
      const summon = (v: unknown, at: string) => {
        if (v == null) return;
        if (!isObj(v) || !(v.by === 'quest' || v.by === 'item' || v.by === 'object' || v.by === 'mob')) return err(at, 'expected { by: quest, item, object or mob, id? }');
        if (v.by === 'quest') {
          if (v.id != null) err(at, 'a summon by the quest has no id');
        } else if (v.by === 'item') {
          if (!isStr(v.id) || !(v.id in items)) err(at, `unknown item "${String(v.id)}"`);
        } else if (v.by === 'object') {
          if (!isStr(v.id) || !(v.id in objects)) err(at, `unknown object "${String(v.id)}"`);
        } else if (!isStr(v.id) || !mobs.has(v.id)) err(at, `"${String(v.id)}" is no monster or quest monster of ${zone}`);
      };
      const count = () => {
        if (!isInt(g.count, 1)) err(`${gt}.count`, 'expected a positive whole number');
      };
      const chance = (v: unknown) => {
        if (!(typeof v === 'number' && v > 0 && v <= 1)) err(`${gt}.from`, `expected a chance in (0, 1], got ${String(v)}`);
      };
      switch (g.kind) {
        case 'kill':
          count();
          mob(g.target, 'target');
          if (g.credit != null) {
            if (!Array.isArray(g.credit) || !g.credit.length) err(`${gt}.credit`, 'expected a non-empty list');
            else for (const id of g.credit) mob(id, 'credit');
          }
          summon(g.summon, `${gt}.summon`);
          break;
        case 'loot':
          count();
          item(g.item);
          if (!Array.isArray(g.from) || !g.from.length) err(`${gt}.from`, 'expected the monsters that drop it');
          else for (const f of g.from) {
            if (!isObj(f)) err(`${gt}.from`, 'expected { mob, chance }');
            else {
              mob(f.mob, 'from');
              chance(f.chance);
              summon(f.summon, `${gt}.from.summon`);
            }
          }
          break;
        case 'gather':
          count();
          item(g.item);
          if (!Array.isArray(g.from) || !g.from.length) err(`${gt}.from`, 'expected the objects that give it');
          else for (const f of g.from) {
            if (!isObj(f)) err(`${gt}.from`, 'expected { object, chance }');
            else {
              if (!isStr(f.object) || !(f.object in objects)) err(`${gt}.from`, `unknown object "${String(f.object)}"`);
              chance(f.chance);
            }
          }
          break;
        case 'use':
          count();
          if (g.object != null && !(isStr(g.object) && g.object in objects)) err(`${gt}.object`, `unknown object "${String(g.object)}"`);
          if (g.target != null) mob(g.target, 'target');
          if (g.object != null && g.target != null) err(gt, 'a use goal names an object or a target, not both');
          summon(g.summon, `${gt}.summon`);
          break;
        case 'bring':
          count();
          item(g.item);
          if (g.via !== 'given' && g.via !== 'made' && g.via !== 'chain' && g.via !== 'vendor') err(`${gt}.via`, `expected given, made, chain or vendor, got "${String(g.via)}"`);
          if (g.price != null && !(g.via === 'vendor' && isInt(g.price, 1))) err(`${gt}.price`, 'expected copper (a positive whole number), on a vendor item');
          break;
        case 'explore':
          if (!isStr(g.name)) err(`${gt}.name`, 'expected a name');
          break;
        case 'escort':
          if (!isStr(g.npc) || !(g.npc in creatures)) err(`${gt}.npc`, `no creature "${String(g.npc)}" in the world's creatures`);
          break;
        case 'standing':
          if (!isStr(g.faction) || !(g.faction in reps)) err(`${gt}.faction`, `unknown reputation faction "${String(g.faction)}"`);
          if (!isInt(g.min, 1)) err(`${gt}.min`, 'expected points above Neutral (a positive whole number)');
          break;
      }
    });
    // Who ends it, what it gives and costs.
    if (q.ender != null && !isStr(q.ender)) err(`${at}.ender`, 'expected a name');
    if (q.enderLook != null) {
      const el = q.enderLook;
      if (q.ender == null) err(`${at}.enderLook`, 'a look needs an ender');
      else if (!isObj(el) || !isStr(el.race) || (el.gender !== 'm' && el.gender !== 'f')) err(`${at}.enderLook`, 'expected { race, gender }');
    }
    if (q.give != null) {
      const gv = q.give;
      if (!isObj(gv) || !isStr(gv.item) || !(gv.item in items) || !isInt(gv.count, 1)) err(`${at}.give`, 'expected { item: an item of the world, count > 0 }');
    }
    for (const k of ['cost', 'moneyMax'] as const) if (q[k] != null && !isInt(q[k], 1)) err(`${at}.${k}`, 'expected copper (a positive whole number)');
    if (q.group != null && q.group !== true) err(`${at}.group`, 'expected true');
    if (q.lines != null && !isIdList(q.lines)) err(`${at}.lines`, 'expected a list of texts');
    // Its chain.
    for (const k of ['prev', 'prevOne'] as const) {
      if (q[k] == null) continue;
      const list = q[k];
      if (!isIdList(list) || new Set(list).size !== list.length) err(`${at}.${k}`, 'expected a list of quest ids, each once');
      else for (const id of list) {
        if (!quests.has(id)) err(`${at}.${k}`, `unknown quest "${id}"`);
        else if (id === qid) err(`${at}.${k}`, 'a quest cannot need itself');
      }
    }
    if (q.breadcrumbFor != null && !(isStr(q.breadcrumbFor) && quests.has(q.breadcrumbFor))) err(`${at}.breadcrumbFor`, `unknown quest "${String(q.breadcrumbFor)}"`);
    if (q.exclusive != null && !(isStr(q.exclusive) && /^x:\d+$/.test(q.exclusive))) err(`${at}.exclusive`, 'expected "x:<group>"');
  }
  // An exclusive group has at least two quests.
  const groups = new Map<string, number>();
  for (const { q } of quests.values()) if (isStr(q.exclusive)) groups.set(q.exclusive, (groups.get(q.exclusive) ?? 0) + 1);
  for (const [g, n] of groups) if (n < 2) err('zones.quests.exclusive', `the group "${g}" has one quest only`);

  // No cycle among the prerequisites; a zone's list never puts a quest before a prerequisite of the same zone.
  const state = new Map<string, number>();
  const pre = (q: Obj): string[] => [...(Array.isArray(q.prev) ? (q.prev as string[]) : []), ...(Array.isArray(q.prevOne) ? (q.prevOne as string[]) : [])].filter((id) => quests.has(id));
  let cycle: string[] | null = null;
  const path: string[] = [];
  const visit = (id: string): void => {
    if (cycle) return;
    state.set(id, 1);
    path.push(id);
    for (const x of pre(quests.get(id)!.q)) {
      if (state.get(x) === 1) {
        cycle = [...path.slice(path.indexOf(x)), x];
        return;
      }
      if (!state.has(x)) visit(x);
      if (cycle) return;
    }
    path.pop();
    state.set(id, 2);
  };
  for (const id of quests.keys()) if (!state.has(id) && !cycle) visit(id);
  if (cycle) err('zones.quests', `the prerequisites loop: ${(cycle as string[]).join(' → ')}`);
  for (const [qid, { zone, index, q }] of quests) {
    for (const id of pre(q)) {
      const other = quests.get(id)!;
      if (other.zone === zone && other.index > index) err(`zones.${zone}.quests[${index}] (${qid})`, `comes before its prerequisite ${id} (position ${other.index})`);
    }
  }
}
