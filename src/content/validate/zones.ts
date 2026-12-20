import { isEliteRank, MOB_RANKS, MOB_SHAPES } from '../types.ts';
import { isObj, isStr, isNum, isStrList } from './context.ts';
import type { Obj, Validator } from './context.ts';

export const zones: Validator = (ctx) => {
  const { err, p, factionIds, raceIds, npcRaceIds, items, tables, creatures, reps, heldBy } = ctx;
  const range = (v: unknown, min: number): boolean =>
    Array.isArray(v) && v.length === 2 && v.every((x) => isNum(x) && x >= min) && (v[0] as number) <= (v[1] as number);

  /** A quest's reward: gear of the content's items (each with a slot) and bags, given or to choose one of, and food and drink. */
  function questReward(path: string, r: unknown, items: Obj): void {
    if (!isObj(r)) return err(path, 'expected { items?, choices?, food?, drink? }');
    for (const k of ['items', 'choices'] as const) {
      const list = r[k];
      if (list == null) continue;
      if (!Array.isArray(list) || list.length > 6 || !list.every(isStr)) {
        err(`${path}.${k}`, 'expected a list of at most 6 item ids');
        continue;
      }
      if (new Set(list).size !== list.length) err(`${path}.${k}`, 'expected distinct item ids');
      for (const id of list) {
        const it = items[id];
        if (!isObj(it)) err(`${path}.${k}`, `unknown item "${id}"`);
        else if (it.slot == null && it.kind !== 'bag') err(`${path}.${k}`, `"${id}" is neither gear (it has no slot) nor a bag`);
      }
    }
    for (const k of ['food', 'drink'] as const) if (r[k] != null && !(Number.isInteger(r[k]) && (r[k] as number) > 0)) err(`${path}.${k}`, 'expected a positive integer');
  }

  const zoneIds = new Set<string>();
  ctx.zoneIds = zoneIds;
  /** The zones' territory (those with a `side`; the others are contested). */
  const zoneSide = new Map<string, string>();
  ctx.zoneSide = zoneSide;
  if (!Array.isArray(p.zones) || !p.zones.length) err('zones', 'expected a non-empty list');
  else {
    const mobIds = new Set<string>();
    const nodeIds = new Set<string>();
    p.zones.forEach((z, i) => {
      const at = `zones[${i}]`;
      if (!isObj(z)) return err(at, 'expected an object');
      if (!isStr(z.id)) err(`${at}.id`, 'expected a string');
      else if (zoneIds.has(z.id)) err(`${at}.id`, `duplicate id "${z.id}"`);
      else zoneIds.add(z.id);
      if (!isStr(z.name)) err(`${at}.name`, 'expected a string');
      if (!isNum(z.minLevel) || !isNum(z.maxLevel) || z.minLevel < 1 || z.minLevel > z.maxLevel) err(at, 'bad level range');
      if (z.side != null) {
        if (!(isStr(z.side) && factionIds.has(z.side))) err(`${at}.side`, `unknown side "${String(z.side)}"`);
        else if (isStr(z.id)) zoneSide.set(z.id, z.side);
      }
      if (z.inn != null && !isStr(z.inn)) err(`${at}.inn`, 'expected a string');
      if (z.town != null && !isStr(z.town)) err(`${at}.town`, 'expected a string');
      if (z.map != null && !isStr(z.map)) err(`${at}.map`, 'expected an asset id');
      // Its reputation faction for each side: one of the content's, which lists it, and not the other side's.
      if (z.factions != null) {
        if (!isObj(z.factions)) err(`${at}.factions`, 'expected { side: a reputation faction }');
        else for (const [side, id] of Object.entries(z.factions)) {
          const f = reps[id as string];
          if (!factionIds.has(side)) err(`${at}.factions`, `unknown side "${side}"`);
          if (!isStr(id) || !isObj(f)) err(`${at}.factions.${side}`, `unknown reputation faction "${String(id)}"`);
          else if (!isStrList(f.zones) || !f.zones.includes(z.id as string)) err(`${at}.factions.${side}`, `"${id}" doesn’t list this zone`);
          else if (heldBy.has(id) && heldBy.get(id) !== side) err(`${at}.factions.${side}`, `"${id}" is ${heldBy.get(id)}'s`);
        }
      }
      // (A zone may have no quest at all: Deadwind Pass has none in the dump.)
      if (!Array.isArray(z.quests)) err(`${at}.quests`, 'expected a list');
      else z.quests.forEach((q, j) => {
        if (!isObj(q) || !isStr(q.name) || (q.level != null && !isNum(q.level)) || (q.minLevel != null && !isNum(q.minLevel))) err(`${at}.quests[${j}]`, 'expected { name, level?, minLevel? }');
        else {
          for (const k of ['xp', 'money'] as const) if (q[k] != null && !(isNum(q[k]) && (q[k] as number) >= 0)) err(`${at}.quests[${j}].${k}`, 'expected a number ≥ 0');
          if (q.rep != null) {
            if (!isObj(q.rep)) err(`${at}.quests[${j}].rep`, 'expected { reputation faction: points > 0 }');
            else for (const [id, v] of Object.entries(q.rep)) if (!isObj(reps[id]) || !(isNum(v) && (v as number) > 0)) err(`${at}.quests[${j}].rep`, `expected { reputation faction: points > 0 }, not "${id}": ${String(v)}`);
          }
        }
      });
      // The standing a quest asks: a faction of the content's, points over Neutral; such quests close the list.
      if (Array.isArray(z.quests)) z.quests.forEach((q, j) => {
        if (!isObj(q) || q.minRep == null) return;
        const mr = q.minRep as Record<string, unknown>;
        if (!isObj(mr) || !isStr(mr.faction) || !isObj(reps[mr.faction]) || !(Number.isInteger(mr.min) && (mr.min as number) > 0)) err(`${at}.quests[${j}].minRep`, 'expected { faction: a reputation faction, min: points > 0 }');
        const next = (z.quests as unknown[])[j + 1];
        if (isObj(next) && next.minRep == null) err(`${at}.quests[${j + 1}]`, 'a quest without a standing comes after one that asks one: those close the list');
      });
      // Its resource nodes (mining veins and herb bushes): the skill and the loot table they ask and give.
      const wholeAt = (v: unknown, min: number): boolean => isNum(v) && Number.isInteger(v) && v >= min;
      if (!Array.isArray(z.nodes)) err(`${at}.nodes`, 'expected a list (empty when the zone has none)');
      else z.nodes.forEach((n, j) => {
        const nt = `${at}.nodes[${j}]`;
        if (!isObj(n) || !isStr(n.id) || !isStr(n.name)) return err(nt, 'expected { id, name, prof, display, size, skill, loot, weight, uses }');
        if (nodeIds.has(n.id)) err(`${nt}.id`, `duplicate id "${n.id}"`);
        nodeIds.add(n.id);
        if (n.prof !== 'mining' && n.prof !== 'herbalism') err(`${nt}.prof`, `expected mining or herbalism, got "${String(n.prof)}"`);
        if (!wholeAt(n.display, 1)) err(`${nt}.display`, 'expected a display id (a positive whole number)');
        if (!(isNum(n.size) && n.size > 0)) err(`${nt}.size`, 'expected a positive number');
        if (!(wholeAt(n.skill, 0) && (n.skill as number) <= 300)) err(`${nt}.skill`, 'expected a whole skill from 0 to 300');
        if (!(isStr(n.loot) && n.loot in tables)) err(`${nt}.loot`, `unknown loot table "${String(n.loot)}"`);
        if (!(isNum(n.weight) && n.weight > 0)) err(`${nt}.weight`, 'expected a positive number');
        const u = n.uses;
        if (!(Array.isArray(u) && u.length === 2 && wholeAt(u[0], 1) && wholeAt(u[1], u[0] as number))) err(`${nt}.uses`, 'expected [min, max], whole numbers from 1, min at most max');
      });
      if (!Array.isArray(z.mobs) || !z.mobs.length) return err(`${at}.mobs`, 'expected a non-empty list');
      let normal = 0;
      z.mobs.forEach((m, j) => {
        const mt = `${at}.mobs[${j}]`;
        if (!isObj(m) || !isStr(m.id) || !isStr(m.name) || !isStr(m.color)) return err(mt, 'expected { id, name, color, level }');
        if (mobIds.has(m.id)) err(`${mt}.id`, `duplicate id "${m.id}"`);
        mobIds.add(m.id);
        if (!(Number.isInteger(m.display) && (m.display as number) > 0)) err(`${mt}.display`, 'expected a display id (a positive whole number)');
        if (!range(m.level, 1)) err(`${mt}.level`, 'expected [min, max]');
        if (m.rank != null && !MOB_RANKS.includes(m.rank as never)) err(`${mt}.rank`, `unknown rank "${String(m.rank)}"`);
        if (!isEliteRank(m.rank as never)) normal++;
        if (m.weight != null && !(isNum(m.weight) && m.weight > 0)) err(`${mt}.weight`, 'expected a positive number');
        if (m.respawn != null && !(Number.isInteger(m.respawn) && (m.respawn as number) > 0)) err(`${mt}.respawn`, 'expected a positive whole number of seconds');
        else if (m.respawn == null && (m.rank === 'rare' || m.rank === 'rareElite')) err(`${mt}.respawn`, 'a rare needs its respawn timer (seconds)');
        if (m.detect != null && !(Number.isInteger(m.detect) && (m.detect as number) > 0)) err(`${mt}.detect`, 'expected a positive whole number of yards');
        if (m.faction != null && !(Number.isInteger(m.faction) && (m.faction as number) >= 0)) err(`${mt}.faction`, 'expected a faction template id (a whole number)');
        if (m.aggro != null && !['alliance', 'horde', 'none'].includes(m.aggro as never)) err(`${mt}.aggro`, `expected "alliance", "horde" or "none", not "${String(m.aggro)}"`);
        if (m.assist != null && m.assist !== false) err(`${mt}.assist`, 'expected false, or nothing');
        if (m.call != null && !(Number.isInteger(m.call) && (m.call as number) >= 0)) err(`${mt}.call`, 'expected a whole number of yards');
        if (!range(m.gold, 0)) err(`${mt}.gold`, 'expected [min, max] copper');
        if (!range(m.hp, 1)) err(`${mt}.hp`, 'expected [life at min level, life at max level]');
        if (m.shape != null && !MOB_SHAPES.includes(m.shape as never)) err(`${mt}.shape`, `unknown shape "${String(m.shape)}"`);
        if (m.loot == null) err(`${mt}.loot`, 'expected a loot table id');
        else if (!(isStr(m.loot) && m.loot in tables)) err(`${mt}.loot`, `unknown loot table "${String(m.loot)}"`);
        if (m.skin != null && !(isStr(m.skin) && m.skin in tables)) err(`${mt}.skin`, `unknown loot table "${String(m.skin)}"`);
        // An imported monster (npc:<entry>@<zone>) has its creature's combat sheet.
        const entry = /^(npc:\d+)@/.exec(m.id);
        if (entry && !(entry[1] in creatures)) err(`${mt}.id`, `no creature "${entry[1]}" in the world's creatures`);
        if (entry && m.faction == null) err(`${mt}.faction`, 'an imported monster has its faction template id');
      });
      if (!normal) err(`${at}.mobs`, 'expected at least one monster that is not an elite');
      // Quest objectives point at this zone's monsters, of the right rank.
      if (Array.isArray(z.quests)) z.quests.forEach((q, j) => {
        if (!isObj(q)) return;
        const qt = `${at}.quests[${j}]`;
        if (q.giver != null && !isStr(q.giver)) err(`${qt}.giver`, 'expected a string');
        if (q.giverLook != null) {
          const gl = q.giverLook;
          if (!isObj(gl) || !isStr(gl.race) || !(raceIds.has(gl.race) || npcRaceIds.has(gl.race))) err(`${qt}.giverLook.race`, `expected a race of the base or of npcRaces, got "${isObj(gl) ? String(gl.race) : String(gl)}"`);
          else if (gl.gender !== 'm' && gl.gender !== 'f') err(`${qt}.giverLook.gender`, "expected 'm' or 'f'");
        }
        // Classic's texts and reward.
        if (q.text != null) {
          if (!isObj(q.text)) err(`${qt}.text`, 'expected { details?, objectives?, reward? }');
          else for (const k of ['details', 'objectives', 'reward'] as const) if (q.text[k] != null && !isStr(q.text[k])) err(`${qt}.text.${k}`, 'expected a string');
        }
        if (q.reward != null) questReward(`${qt}.reward`, q.reward, items);
      });
    });
  }
};

export const worldMap: Validator = (ctx) => {
  const { err, p, zoneIds } = ctx;
  {
    const m = p.worldMap;
    if (!isObj(m) || !isStrList(m.rows) || !isObj(m.legend)) err('worldMap', 'expected { rows, legend }');
    else {
      if (new Set(m.rows.map((r) => r.length)).size !== 1) err('worldMap.rows', 'rows must all have the same length');
      for (const [ch, z] of Object.entries(m.legend)) {
        if ([...ch].length !== 1 || ch === '.' || ch === '#') err('worldMap.legend', `bad cell char "${ch}" (one char, not "." or "#")`);
        if (!isStr(z) || !zoneIds.has(z)) err(`worldMap.legend.${ch}`, `unknown zone "${String(z)}"`);
      }
      for (const ch of new Set(m.rows.join(''))) if (ch !== '.' && ch !== '#' && !(ch in m.legend)) err('worldMap.rows', `char "${ch}" is not in the legend`);
      if (m.labels != null && !(Array.isArray(m.labels) && m.labels.every((l) => isObj(l) && isStr(l.text) && isNum(l.x) && isNum(l.y)))) {
        err('worldMap.labels', 'expected [{ text, x, y }]');
      }
      if (m.art != null && !isStr(m.art)) err('worldMap.art', 'expected an asset id');
    }
  }
};

export const zoneAreas: Validator = (ctx) => {
  const { err, p } = ctx;
  // The zones' map areas: what « Explore <zone> » asks to discover.
  if (Array.isArray(p.zones)) {
    p.zones.forEach((z, i) => {
      if (!isObj(z)) return;
      const at = `zones[${i}].areas`;
      if (!Array.isArray(z.areas) || !z.areas.length) return err(at, 'expected a non-empty list');
      const seen = new Set<string>();
      z.areas.forEach((a, k) => {
        if (!isObj(a) || !isStr(a.id) || !/^area:\d+$/.test(a.id) || !isStr(a.name)) return err(`${at}[${k}]`, 'expected { id: « area:<AreaTable id> », name }');
        if (seen.has(a.id)) err(`${at}[${k}].id`, `duplicate id "${a.id}"`);
        seen.add(a.id);
      });
    });
  }
};

export const flyers: Validator = (ctx) => {
  const { err, p } = ctx;
  // The flyers: the base words each one the world uses, and every zone gives both sides one.
  {
    const names: Obj = isObj(p.flyerNames) ? p.flyerNames : {};
    if (!isObj(p.flyerNames)) err('flyerNames', 'expected { npc id: { name, masters } }');
    for (const [id, f] of Object.entries(names)) if (!isObj(f) || !isStr(f.name) || !f.name || !isStr(f.masters) || !f.masters) err(`flyerNames.${id}`, 'expected { name, masters } strings');
    const have = new Set<string>();
    if (!Array.isArray(p.flyers) || !p.flyers.length) err('flyers', 'expected a non-empty list');
    else p.flyers.forEach((f, i) => {
      const at = `flyers[${i}]`;
      if (!isObj(f) || !isStr(f.id) || !/^npc:\d+$/.test(f.id) || !isStr(f.name) || !isNum(f.display) || !Number.isInteger(f.display) || f.display <= 0) return err(at, 'expected { id: « npc:<entry> », name, display }');
      if (have.has(f.id)) err(`${at}.id`, `duplicate id "${f.id}"`);
      have.add(f.id);
      if (!(f.id in names)) err(`${at}.id`, `"${f.id}" (${f.name}) has no French name in the base's flyerNames`);
    });
    if (Array.isArray(p.zones)) p.zones.forEach((z, i) => {
      if (!isObj(z)) return;
      const fl = z.flyers;
      for (const side of ['alliance', 'horde']) {
        const id = isObj(fl) ? fl[side] : undefined;
        if (!isStr(id) || !have.has(id)) err(`zones[${i}].flyers.${side}`, `expected a flyer of the world, got "${String(id)}"`);
      }
    });
  }
};

export const townRaces: Validator = (ctx) => {
  const { err, p, npcRaceIds, raceDefs } = ctx;
  // Each zone's real service NPCs per side: the side's races (or the npcRaces), as spawn points.
  if (Array.isArray(p.zones)) p.zones.forEach((z, i) => {
    if (!isObj(z)) return;
    const at = `zones[${i}].townRaces`;
    if (!isObj(z.townRaces)) return err(at, 'expected { alliance, horde } maps of race id to spawn points');
    for (const side of ['alliance', 'horde']) {
      const m = z.townRaces[side];
      if (!isObj(m)) {
        err(`${at}.${side}`, 'expected a map of race id to spawn points (empty when nobody)');
        continue;
      }
      const ok = new Set([...raceDefs.filter((r) => r.faction === side).map((r) => r.id as string), ...npcRaceIds]);
      for (const [race, n] of Object.entries(m)) {
        if (!ok.has(race)) err(`${at}.${side}.${race}`, `"${race}" is no race of the ${side} nor of npcRaces`);
        if (!isNum(n) || !Number.isInteger(n) || n <= 0) err(`${at}.${side}.${race}`, 'expected a positive integer');
      }
    }
  });
};
