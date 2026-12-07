import { describe, expect, it } from 'vitest';
import { validateContent } from '../../src/content/index.ts';
import { questObjectDisplays, zoneDisplays } from '../../src/content/displays.ts';
import type { QuestDef, ZoneDef } from '../../src/content/types.ts';
import { ITEM_KINDS } from '../../src/sim/types.ts';
import { chainQuests, sideOfRaces } from '../../tools/import-cmangos/quests.ts';
import { Cols } from '../../tools/import-cmangos/cols.ts';
import { cloneContent, CONTENT } from './helpers/content.ts';

/*
 * The quests as the importer plans them (v120, tools/import-cmangos/quests.ts): sides, the dump's own objectives, chains, the creatures,
 * objects and items they bring. On the real world, as the rest of the content tests.
 */

const zone = (id: number): ZoneDef => CONTENT.zones.find((z) => z.id === `zone:${id}`)!;
const all = CONTENT.zones.flatMap((z) => z.quests.map((q) => ({ q, z })));
const byId = new Map(all.map((x) => [x.q.id!, x]));
const named = (z: ZoneDef, name: string): QuestDef[] => z.quests.filter((q) => q.name === name);
/** A quest's goals as the planner wrote them, without the positions the import adds afterwards (t, tests/unit/content/quest-places.test.ts). */
const planned = (goals: QuestDef['goals']): unknown[] => (goals ?? []).map((g) => { const { at: _at, ...rest } = g as typeof g & { at?: unknown }; return rest; });

describe('RequiredRaces → a side and its races', () => {
  it('reads the masks: 0 and both sides are everyone, a side, a strict subset of it', () => {
    expect(sideOfRaces(0)).toEqual({});
    expect(sideOfRaces(255)).toEqual({});
    expect(sideOfRaces(77)).toEqual({ side: 'alliance' });
    expect(sideOfRaces(178)).toEqual({ side: 'horde' });
    expect(sideOfRaces(1 | 64)).toEqual({ side: 'alliance', races: ['humain', 'gnome'] });
    expect(sideOfRaces(2)).toEqual({ side: 'horde', races: ['orc'] });
    expect(sideOfRaces(16 | 128)).toEqual({ side: 'horde', races: ['mort-vivant', 'troll'] });
  });

  it('gives the starting zones to their own side only, and the neutral ones to both', () => {
    for (const id of [12, 1, 141]) expect(zone(id).quests.every((q) => q.side === 'alliance'), zone(id).name).toBe(true);
    for (const id of [14, 215, 85]) expect(zone(id).quests.every((q) => q.side === 'horde'), zone(id).name).toBe(true);
    const barrens = zone(17).quests;
    expect(barrens.some((q) => q.side === 'horde')).toBe(true);
    expect(barrens.some((q) => !q.side)).toBe(true);
    // Every race list is of the quest's side, and a strict subset of it.
    const sideOf = new Map(CONTENT.races.map((r) => [r.id, r.faction]));
    for (const { q } of all) {
      if (!q.races) continue;
      expect(q.side, q.name).toBeDefined();
      for (const r of q.races) expect(sideOf.get(r), `${q.name} ${r}`).toBe(q.side);
      expect(q.races.length, q.name).toBeLessThan(CONTENT.races.filter((r) => r.faction === q.side).length);
    }
  });
});

describe('the zones’ quests', () => {
  it('are not deduplicated by title: a chain keeps its parts, each with its id', () => {
    expect(all.length).toBeGreaterThan(1500);
    expect(new Set(all.map((x) => x.q.id)).size).toBe(all.length);
    expect(all.every(({ q }) => /^quest:\d+$/.test(q.id!))).toBe(true);
    // The Legend of Stalvan has its parts in Duskwood (the ones the game can play), each after its predecessor.
    const stalvan = named(zone(10), 'The Legend of Stalvan');
    expect(stalvan.length).toBeGreaterThan(5);
    const at = new Map(zone(10).quests.map((q, i) => [q.id, i]));
    for (const q of stalvan) for (const p of q.prev ?? []) if (at.has(p)) expect(at.get(p)!, q.id).toBeLessThan(at.get(q.id)!);
  });

  it('carry the dump’s objectives, not a rolled one; Deadwind Pass has none left', () => {
    expect(zone(41).quests).toEqual([]);
    for (const { q } of all) {
      expect('kind' in q, q.name).toBe(false);
      expect(Array.isArray(q.goals), q.name).toBe(true);
    }
    // Wolves Across the Border: 8 Tough Wolf Meat, dropped by the wolves of Elwynn at 80 %.
    const wolves = byId.get('quest:33')!.q;
    expect(planned(wolves.goals)).toEqual([{ kind: 'loot', item: 'item:750', count: 8, from: [{ mob: 'npc:69@12', chance: 0.8 }, { mob: 'npc:299@12', chance: 0.8 }] }]);
    expect(CONTENT.items['item:750'].kind).toBe('quest');
    // Kobold Camp Cleanup: 10 Kobold Vermin.
    expect(planned(byId.get('quest:7')!.q.goals)).toEqual([{ kind: 'kill', target: 'npc:6@12', count: 10 }]);
    // Every kind of goal appears somewhere, and the quests with none are talk quests with an ender or the giver to see.
    const kinds = new Set(all.flatMap(({ q }) => (q.goals ?? []).map((g) => g.kind)));
    for (const k of ['kill', 'loot', 'gather', 'use', 'bring', 'explore', 'escort', 'standing']) expect(kinds.has(k as never), k).toBe(true);
    expect(all.some(({ q }) => !q.goals!.length)).toBe(true);
  });

  it('can all be done in their zone: every monster is the zone’s or a quest monster of it, every object a world object', () => {
    for (const z of CONTENT.zones) {
      const ids = new Set([...z.mobs, ...(z.questMobs ?? [])].map((m) => m.id));
      for (const q of z.quests) {
        for (const g of q.goals ?? []) {
          if (g.kind === 'kill') for (const m of [g.target, ...(g.credit ?? [])]) expect(ids.has(m), `${q.name} ${m}`).toBe(true);
          if (g.kind === 'loot') for (const f of g.from) expect(ids.has(f.mob), `${q.name} ${f.mob}`).toBe(true);
          if (g.kind === 'gather') for (const f of g.from) expect(CONTENT.objects[f.object], `${q.name} ${f.object}`).toBeDefined();
        }
      }
      // Quest monsters are no pull monsters.
      for (const m of z.questMobs ?? []) expect(z.mobs.some((x) => x.id === m.id), m.id).toBe(false);
    }
    expect(all.some(({ z }) => z.questMobs?.length)).toBe(true);
    expect(Object.keys(CONTENT.objects).length).toBeGreaterThan(100);
    expect(questObjectDisplays(CONTENT).length).toBeGreaterThan(100);
    // The quest monsters’ looks are drawn with their zone’s.
    const z = CONTENT.zones.find((x) => x.questMobs?.length)!;
    for (const m of z.questMobs!) expect(zoneDisplays(z)).toContain(m.display);
  });

  it('keep the chains as data: prerequisites in order, exclusive groups whole, breadcrumbs, cross-zone links', () => {
    for (const { q, z } of all) {
      for (const p of [...(q.prev ?? []), ...(q.prevOne ?? [])]) {
        const other = byId.get(p)!;
        expect(other, `${q.name} ← ${p}`).toBeDefined();
        if (other.z === z) expect(z.quests.indexOf(other.q), q.name).toBeLessThan(z.quests.indexOf(q));
      }
    }
    expect(all.some(({ q }) => q.prev?.some((p) => byId.get(p)!.z.id !== byId.get(q.id!)!.z.id))).toBe(true);
    // Escape Through Force and Escape Through Stealth: the two quests of an exclusive group, both kept; Trek to Ashenvale waits for either.
    const force = byId.get('quest:994')!.q;
    const stealth = byId.get('quest:995')!.q;
    expect([force.exclusive, stealth.exclusive]).toEqual(['x:994', 'x:994']);
    expect(byId.get('quest:990')!.q.prevOne).toEqual(['quest:994', 'quest:995']);
    // Westbrook Garrison Needs Help! is a breadcrumb for Report to Goldshire.
    expect(byId.get('quest:239')!.q.breadcrumbFor).toBe('quest:11');
    // The quests that ask a standing come last in their zone.
    for (const z of CONTENT.zones) {
      const first = z.quests.findIndex((q) => q.minRep);
      if (first >= 0) expect(z.quests.slice(first).every((q) => q.minRep), z.name).toBe(true);
    }
  });

  it('have an escort, a place to find, a cost, a different ender, a group flag', () => {
    expect(planned(byId.get('quest:945')!.q.goals)).toEqual([{ kind: 'escort', npc: 'npc:3584' }]);
    expect(CONTENT.creatures['npc:3584']).toBeDefined();
    expect(planned(byId.get('quest:62')!.q.goals)).toEqual([{ kind: 'explore', name: 'Scout through the Fargodeep Mine' }]);
    expect(byId.get('quest:5514')!.q.cost).toBe(150000);
    expect(all.filter(({ q }) => q.ender).length).toBeGreaterThan(300);
    for (const { q } of all) if (q.ender) expect(q.giver === q.ender, q.name).toBe(false);
    expect(all.filter(({ q }) => q.group).length).toBeGreaterThan(100);
    expect(all.filter(({ q }) => q.moneyMax).length).toBeGreaterThan(1000);
  });
});

describe('what the quests bring into the world', () => {
  it('quest items (the dump’s class 12) are kind « quest »; the Hearthstone keeps Classic’s hour', () => {
    expect(ITEM_KINDS).toContain('quest');
    expect(CONTENT.hearthstone).toEqual({ item: 'item:6948', cooldownMs: 3_600_000 });
    expect(CONTENT.items['item:6948']).toBeDefined();
    const questItems = Object.values(CONTENT.items).filter((i) => i.kind === 'quest');
    expect(questItems.length).toBeGreaterThan(600);
    for (const { q } of all) {
      for (const g of q.goals ?? []) if ('item' in g) expect(CONTENT.items[g.item], `${q.name} ${g.item}`).toBeDefined();
    }
  });

  it('read ExperienceMultiplier and the no-XP flag onto the creatures', () => {
    const odd = Object.values(CONTENT.creatures).filter((c) => c.xpK !== undefined);
    expect(odd.length).toBeGreaterThan(100);
    for (const c of odd) expect(c.xpK, c.id).not.toBe(1);
    expect(odd.some((c) => c.xpK === 0)).toBe(true);
    expect(CONTENT.creatures['npc:6'].xpK).toBeUndefined();
  });
});

describe('validation of the quests', () => {
  type Loose = Record<string, any>;
  const loose = (): Loose => cloneContent() as unknown as Loose;
  const q = (p: Loose, id: string): any => p.zones.flatMap((z: any) => z.quests).find((x: any) => x.id === id);

  it('refuses a goal that points nowhere, a loop and a quest before its prerequisite', () => {
    const p = loose();
    q(p, 'quest:33').goals[0].from[0].mob = 'npc:1@12';
    q(p, 'quest:33').goals[0].count = 0;
    q(p, 'quest:7').goals[0].target = 'npc:6@14';
    q(p, 'quest:33').side = 'both';
    q(p, 'quest:994').prev = ['quest:995'];
    q(p, 'quest:995').prev = ['quest:994'];
    const errors = validateContent(p).join('\n');
    expect(errors).toContain('quest:33');
    expect(errors).toContain('is no monster or quest monster of zone:12');
    expect(errors).toContain('goals[0].count: expected a positive whole number');
    expect(errors).toContain('side: expected alliance or horde');
    expect(errors).toContain('the prerequisites loop');
  });

  it('refuses a prerequisite after its quest in the same zone, an unknown quest, a lone exclusive group', () => {
    const p = loose();
    const list = p.zones.find((z: any) => z.id === 'zone:12').quests;
    const i = list.findIndex((x: any) => x.id === 'quest:33');
    list[i].prev = [list[list.length - 1].id];
    q(p, 'quest:7').prevOne = ['quest:999999'];
    q(p, 'quest:34').exclusive = 'x:1';
    const errors = validateContent(p).join('\n');
    expect(errors).toContain('comes before its prerequisite');
    expect(errors).toContain('unknown quest "quest:999999"');
    expect(errors).toContain('the group "x:1" has one quest only');
  });

  it('checks a goal’s summon: its kind and the id it names', () => {
    const item = Object.keys(CONTENT.items)[0];
    const object = Object.keys(CONTENT.objects)[0];
    const ok = loose();
    q(ok, 'quest:7').goals[0].summon = { by: 'quest' };
    expect(validateContent(ok)).toEqual([]);
    q(ok, 'quest:7').goals[0].summon = { by: 'item', id: item };
    expect(validateContent(ok)).toEqual([]);
    q(ok, 'quest:7').goals[0].summon = { by: 'object', id: object };
    expect(validateContent(ok)).toEqual([]);
    q(ok, 'quest:7').goals[0].summon = { by: 'mob', id: 'npc:6@12' };
    expect(validateContent(ok)).toEqual([]);
    const p = loose();
    q(p, 'quest:7').goals[0].summon = { by: 'spell' };
    expect(validateContent(p).join('\n')).toContain('quest:7');
    expect(validateContent(p).join('\n')).toContain('goals[0].summon: expected { by');
    q(p, 'quest:7').goals[0].summon = { by: 'object', id: 'object:nope' };
    expect(validateContent(p).join('\n')).toContain('unknown object "object:nope"');
    q(p, 'quest:7').goals[0].summon = { by: 'item', id: 'item:nope' };
    expect(validateContent(p).join('\n')).toContain('unknown item "item:nope"');
    q(p, 'quest:7').goals[0].summon = { by: 'mob', id: 'npc:1@12' };
    expect(validateContent(p).join('\n')).toContain('is no monster or quest monster of zone:12');
  });

  it('allows a zone with no quest, and wants the objects and the Hearthstone', () => {
    const p = loose();
    expect(p.zones.find((z: any) => z.id === 'zone:41').quests).toEqual([]);
    expect(validateContent(p)).toEqual([]);
    delete p.hearthstone;
    p.objects['object:1'] = { id: 'object:2', name: '', display: 0, size: 0 };
    const errors = validateContent(p).join('\n');
    expect(errors).toContain('hearthstone: expected');
    expect(errors).toContain('objects.object:1');
  });
});

describe('chains from the dump’s columns', () => {
  const qt = new Cols({
    columns: ['entry', 'PrevQuestId', 'NextQuestId', 'ExclusiveGroup', 'BreadcrumbForQuestId'],
    rows: [
      [1, 0, 2, 0, 0], // 1 → 2
      [2, 0, 0, 0, 0],
      [3, 0, 5, 7, 0], // 3 and 4 are an exclusive group that leads to 5 (any one)
      [4, 0, 5, 7, 0],
      [5, 0, 0, 0, 6], // 5 is a breadcrumb for 6
      [6, -2, 0, 0, 0], // 6 needs 2 held
      [7, 99, 0, 0, 0], // 7’s prerequisite is in no zone
      [8, 0, 9, -3, 0], // 8 and 10 are « all of » for 9
      [9, 0, 0, 0, 0],
      [10, 0, 9, -3, 0],
    ],
  });
  const kept = new Map([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((e) => [e, 1]));
  // Listed in the wrong order on purpose: 2 before 1, 6 first.
  const order = new Map([[1, [6, 2, 1, 3, 4, 5, 7, 8, 9, 10]]]);

  it('puts the prerequisites before what needs them, keeps the groups and drops what points outside', () => {
    const r = chainQuests(qt, kept, new Map(), order, new Set(), new Map());
    expect(r.links.get(2)!.prev).toEqual([1]);
    expect(r.links.get(6)!.prev).toEqual([2]);
    expect(r.links.get(5)!.prevOne).toEqual([3, 4]);
    expect(r.links.get(5)!.prev).toBeUndefined();
    expect(r.links.get(3)!.exclusive).toBe(7);
    expect(r.links.get(4)!.exclusive).toBe(7);
    expect(r.links.get(9)!.prev).toEqual([8, 10]);
    expect(r.links.get(9)!.exclusive).toBeUndefined();
    expect(r.links.get(5)!.breadcrumbFor).toBe(6);
    expect(r.links.get(7)!.prev).toBeUndefined();
    expect(r.stats.droppedOutside).toBe(1);
    const at = (e: number) => r.order.get(1)!.indexOf(e);
    expect(at(1)).toBeLessThan(at(2));
    expect(at(2)).toBeLessThan(at(6));
    expect(at(3)).toBeLessThan(at(5));
    expect(at(8)).toBeLessThan(at(9));
    expect(at(10)).toBeLessThan(at(9));
  });

  it('puts a quest after the quest whose item it needs, and refuses a needs edge that closes a cycle', () => {
    const r = chainQuests(qt, kept, new Map(), order, new Set(), new Map(), new Map([[1, [9]]]));
    expect(r.links.get(1)!.prev).toEqual([9]);
    const at = (e: number) => r.order.get(1)!.indexOf(e);
    expect(at(9)).toBeLessThan(at(1));
    expect(at(1)).toBeLessThan(at(2));
    // Two quests needing each other's item are a cycle.
    expect(() => chainQuests(qt, kept, new Map(), order, new Set(), new Map(), new Map([[1, [9]], [9, [1]]]))).toThrow(/cycle/);
  });
});
