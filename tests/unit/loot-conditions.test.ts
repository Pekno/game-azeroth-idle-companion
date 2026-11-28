import { describe, expect, it } from 'vitest';
import type { LootCond, LootTable, World } from '../../src/content/types.ts';
import { CondFolder, commissionItems, emptyConditions, rowItems, settleRows, staticEnv, tableItems, undroppableGoals, unreferenced, type FoldEnv, type RawCond } from '../../tools/import-cmangos/loot-conditions.ts';
import { Cols } from '../../tools/import-cmangos/cols.ts';
import { WORLD } from './helpers/content.ts';

/*
 * The importer's loot conditions (#168, tools/import-cmangos/loot-conditions.ts): the dump's `conditions` folded into the world's trees
 * on small inline tables (every leaf type, the AND / OR / NOT and the reverse flag, the constants the world settles, the rows' pass at
 * the end), then the real world's result: the Cracked Silithid Carapace, the Argent Dawn Commission, the Unique count and the Four Horsemen (#157).
 */

const cond = (type: number, v: [number, number?, number?, number?] = [0], flags = 0): RawCond => ({ type, v: [v[0], v[1] ?? 0, v[2] ?? 0, v[3] ?? 0], flags });
const SKILLS = new Map([[164, 'blacksmithing'], [186, 'mining']]);
const env = (over: Partial<FoldEnv> = {}): FoldEnv => ({ hasItem: () => true, hasQuest: () => true, zoneOfArea: (a) => (a === 361 ? 'zone:361' : null), skills: SKILLS, commission: [12846, 13209], ...over });
const fold = (conds: Record<number, RawCond>, entry: number, e: Partial<FoldEnv> = {}) => new CondFolder(new Map(Object.entries(conds).map(([k, v]) => [Number(k), v])), env(e)).fold(entry);

describe('CondFolder: the leaves', () => {
  it('reads the team as a side, and anything else as never met', () => {
    const c = { 1: cond(6, [469]), 2: cond(6, [67]), 3: cond(6, [14]) };
    expect(fold(c, 1).folded).toEqual({ side: 'alliance' });
    expect(fold(c, 2).folded).toEqual({ side: 'horde' });
    expect(fold(c, 3).folded).toBe(false);
  });

  it('maps a skill line to the game\'s profession, at least 1, and a line the game has none for is never met', () => {
    const c = { 1: cond(7, [164, 1]), 2: cond(7, [186, 230]), 3: cond(7, [129, 1]), 4: cond(7, [164, 0]) };
    expect(fold(c, 1).folded).toEqual({ skill: 'blacksmithing', min: 1 });
    expect(fold(c, 2).folded).toEqual({ skill: 'mining', min: 230 });
    expect(fold(c, 3)).toEqual({ folded: false, never: ['skill line 129, no profession of the game'] });
    expect(fold(c, 4).folded).toEqual({ skill: 'blacksmithing', min: 1 });
  });

  it('reads the item conditions as held counts, and the negations as not', () => {
    const c = { 1: cond(2, [100, 3]), 2: cond(23, [100, 1]), 3: cond(16, [100, 1]), 4: cond(24, [100, 2]), 5: cond(2, [100, 1], 1) };
    expect(fold(c, 1).folded).toEqual({ holds: 'item:100', count: 3 });
    expect(fold(c, 2).folded).toEqual({ holds: 'item:100', count: 1 });
    expect(fold(c, 3).folded).toEqual({ not: { holds: 'item:100', count: 1 } });
    expect(fold(c, 4).folded).toEqual({ not: { holds: 'item:100', count: 2 } });
    expect(fold(c, 5).folded).toEqual({ not: { holds: 'item:100', count: 1 } });
  });

  it('never holds an item the world lacks, and a negation of it is always true', () => {
    const c = { 1: cond(2, [100, 1]), 2: cond(2, [100, 1], 1), 3: cond(2, [100, 0]) };
    const e = { hasItem: (x: number) => x !== 100 };
    expect(fold(c, 1, e).folded).toBe(false);
    expect(fold(c, 2, e).folded).toBe(true);
    expect(fold(c, 3, e).folded).toBe(true);
  });

  it('reads the Argent Dawn Commission as holding one of the items that give the aura the world has', () => {
    const c = { 1: cond(10) };
    expect(fold(c, 1).folded).toEqual({ any: [{ holds: 'item:12846', count: 1 }, { holds: 'item:13209', count: 1 }] });
    expect(fold(c, 1, { hasItem: (x) => x === 12846 }).folded).toEqual({ holds: 'item:12846', count: 1 });
    expect(fold(c, 1, { hasItem: () => false }).folded).toBe(false);
  });

  it('reads the quest states, and a quest the world drops is never taken nor rewarded', () => {
    const c = { 1: cond(8, [5]), 2: cond(9, [5]), 3: cond(22, [5]), 4: cond(9, [5, 1]) };
    expect(fold(c, 1).folded).toEqual({ quest: 'quest:5', state: 'rewarded' });
    expect(fold(c, 2).folded).toEqual({ quest: 'quest:5', state: 'taken' });
    expect(fold(c, 3).folded).toEqual({ quest: 'quest:5', state: 'none' });
    const gone = { hasQuest: () => false };
    expect(fold(c, 1, gone).folded).toBe(false);
    expect(fold(c, 2, gone).folded).toBe(false);
    expect(fold(c, 3, gone).folded).toBe(true);
    const f = new CondFolder(new Map(Object.entries(c).map(([k, v]) => [Number(k), v])), env());
    f.fold(2);
    f.fold(4);
    expect([...f.takenWithValue2]).toEqual([5]);
  });

  it('resolves an area to the zone whose own id it is, in or not in', () => {
    const c = { 1: cond(4, [361]), 2: cond(4, [361, 1]), 3: cond(4, [9999]) };
    expect(fold(c, 1).folded).toEqual({ zone: 'zone:361' });
    expect(fold(c, 2).folded).toEqual({ not: { zone: 'zone:361' } });
    expect(fold(c, 3)).toEqual({ folded: false, never: ['area 9999, no zone of the world'] });
  });

  it('never meets a player aura, a PvP rank, an instance script or a holiday', () => {
    const c = { 1: cond(1, [17961]), 2: cond(11, [0, 5]), 3: cond(18, [2]), 4: cond(12, [8]) };
    for (const e of [1, 2, 3, 4]) expect(fold(c, e).folded).toBe(false);
    expect(fold(c, 1).never).toEqual(['a player or target aura']);
    expect(fold(c, 2).never).toEqual(['a PvP rank']);
  });
});

describe('CondFolder: the trees', () => {
  it('folds an AND of the non-zero values, an OR and a NOT, flattening and dropping what is settled', () => {
    const c = {
      1: cond(6, [469]),
      2: cond(8, [7]),
      3: cond(9, [7]),
      10: cond(-1, [1, 2]),
      11: cond(-2, [10, 3]),
      12: cond(-3, [1]),
      13: cond(-1, [1, 2, 3]),
      14: cond(-1, [10, 3]),
    };
    expect(fold(c, 10).folded).toEqual({ all: [{ side: 'alliance' }, { quest: 'quest:7', state: 'rewarded' }] });
    expect(fold(c, 11).folded).toEqual({ any: [{ all: [{ side: 'alliance' }, { quest: 'quest:7', state: 'rewarded' }] }, { quest: 'quest:7', state: 'taken' }] });
    expect(fold(c, 12).folded).toEqual({ not: { side: 'alliance' } });
    expect(fold(c, 13).folded).toEqual({ all: [{ side: 'alliance' }, { quest: 'quest:7', state: 'rewarded' }, { quest: 'quest:7', state: 'taken' }] });
    // A nested AND of an AND is one AND.
    expect(fold(c, 14).folded).toEqual({ all: [{ side: 'alliance' }, { quest: 'quest:7', state: 'rewarded' }, { quest: 'quest:7', state: 'taken' }] });
  });

  it('settles a tree by the constants in it: one false leaf kills an AND, one true leaf an OR, a NOT flips', () => {
    const c = { 1: cond(6, [469]), 2: cond(1, [5]), 3: cond(22, [9]), 10: cond(-1, [1, 2]), 11: cond(-2, [1, 2]), 12: cond(-3, [2]), 13: cond(-1, [1, 3]), 14: cond(-2, [1, 3]) };
    const gone = { hasQuest: () => false };
    expect(fold(c, 10).folded).toBe(false);
    expect(fold(c, 11).folded).toEqual({ side: 'alliance' });
    expect(fold(c, 12).folded).toBe(true);
    expect(fold(c, 13, gone).folded).toEqual({ side: 'alliance' });
    expect(fold(c, 14, gone).folded).toBe(true);
  });

  it('reverses a node with flag 1, an AND included, and a double negation cancels', () => {
    const c = { 1: cond(6, [469]), 2: cond(6, [67]), 10: cond(-1, [1, 2], 1), 11: cond(-3, [10]) };
    expect(fold(c, 10).folded).toEqual({ not: { all: [{ side: 'alliance' }, { side: 'horde' }] } });
    expect(fold(c, 11).folded).toEqual({ all: [{ side: 'alliance' }, { side: 'horde' }] });
  });

  it('reads the dump\'s Cracked Silithid Carapace condition (556)', () => {
    const c = { 552: cond(2, [5877, 1], 1), 553: cond(8, [1147]), 554: cond(9, [1147]), 555: cond(-2, [553, 554]), 556: cond(-1, [552, 555]) };
    expect(fold(c, 556).folded).toEqual({ all: [{ not: { holds: 'item:5877', count: 1 } }, { any: [{ quest: 'quest:1147', state: 'rewarded' }, { quest: 'quest:1147', state: 'taken' }] }] });
    // With the quest out of the world no copy can drop at all.
    expect(fold(c, 556, { hasQuest: () => false }).folded).toBe(false);
  });

  it('classifies a row by the leaf kinds of its raw tree, whatever it folds to', () => {
    const c = { 1: cond(6, [469]), 2: cond(8, [7]), 3: cond(2, [5, 1]), 10: cond(-1, [1, 2, 3]), 11: cond(1, [3]) };
    const f = new CondFolder(new Map(Object.entries(c).map(([k, v]) => [Number(k), v])), env({ hasQuest: () => false }));
    expect(f.kind(10)).toBe('item+quest+side');
    expect(f.kind(11)).toBe('other');
  });

  it('refuses a condition that is not in the dump', () => {
    expect(() => fold({ 1: cond(-1, [2, 7]), 2: cond(6, [469]) }, 1)).toThrow(/loot condition 7 is not in the dump/);
  });

  it('judges a never met in the static environment whatever the world keeps, and the others not', () => {
    const c = { 1: cond(7, [129, 1]), 2: cond(2, [100, 1]), 3: cond(8, [1]), 4: cond(4, [361]), 5: cond(4, [17]) };
    const f = new CondFolder(new Map(Object.entries(c).map(([k, v]) => [Number(k), v])), staticEnv(SKILLS, new Set([361]), []));
    expect(f.fold(1).folded).toBe(false);
    expect(f.fold(2).folded).toEqual({ holds: 'item:100', count: 1 });
    expect(f.fold(3).folded).toEqual({ quest: 'quest:1', state: 'rewarded' });
    expect(f.fold(4).folded).toEqual({ zone: 'zone:361' });
    expect(f.fold(5).folded).toBe(false);
  });
});

describe('commissionItems', () => {
  it('lists the items whose equip spell gives a commission aura', () => {
    const it = new Cols({
      columns: ['entry', 'spellid_1', 'spelltrigger_1', 'spellid_2', 'spelltrigger_2'],
      rows: [[12846, 17670, 1, 0, 0], [13209, 23930, 1, 0, 0], [5, 17670, 0, 0, 0], [6, 1, 1, 29113, 1], [7, 99, 1, 0, 0]],
    });
    expect(commissionItems(it)).toEqual([6, 12846, 13209]);
  });
});

describe('settleRows', () => {
  const tables = (): Record<string, LootTable> => ({
    'creature:1': { rows: [{ chance: 100, item: 'item:1', cond: 'cond:10' }, { chance: 50, item: 'item:2', cond: 'cond:11' }, { chance: 20, item: 'item:3', cond: 'cond:12' }, { chance: 10, item: 'item:4' }] },
    'creature:2': { rows: [{ chance: 100, ref: 'ref:1', cond: 'cond:10' }], groups: [[{ chance: 0, item: 'item:5', cond: 'cond:11' }, { chance: 0, item: 'item:6' }]] },
    'creature:3': { rows: [{ chance: 100, item: 'item:9', cond: 'cond:11' }] },
  });
  const conds = { 1: cond(6, [469]), 10: cond(-3, [1]), 11: cond(8, [7]), 12: cond(-2, [1, 14]), 14: cond(-3, [1]) };
  const folder = (e: Partial<FoldEnv>) => new CondFolder(new Map(Object.entries(conds).map(([k, v]) => [Number(k), v])), env(e));

  it('drops the cond of a row that is always true, leaves a row that never is out, keeps the rest and writes only the kept trees', () => {
    const t = tables();
    const report = emptyConditions();
    const before = rowItems(t);
    // The quest is out of the world: « rewarded » is never met; 12 = (alliance NOT side) OR … is a real tree.
    const out = settleRows(t, folder({ hasQuest: () => false }), report);
    expect(out).toEqual({ 'cond:10': { not: { side: 'alliance' } }, 'cond:12': { any: [{ side: 'alliance' }, { not: { side: 'alliance' } }] } });
    expect(t['creature:1'].rows).toEqual([{ chance: 100, item: 'item:1', cond: 'cond:10' }, { chance: 20, item: 'item:3', cond: 'cond:12' }, { chance: 10, item: 'item:4' }]);
    expect(t['creature:2'].rows).toEqual([{ chance: 100, ref: 'ref:1', cond: 'cond:10' }]);
    expect(t['creature:2'].groups).toEqual([[{ chance: 0, item: 'item:6' }]]);
    // A table whose every row is out has no rows left.
    expect(t['creature:3']).toEqual({});
    expect(report.late).toEqual({ "quest 7 the world doesn't keep": 3 });
    expect(report.kept).toEqual({ side: 3 });
    expect(report.conditions).toBe(2);
    // Items 2, 5 and 9 lost their only rows, and the reason is kept per item.
    const after = rowItems(t);
    expect([...before].filter((x) => !after.has(x)).sort()).toEqual(['item:2', 'item:5', 'item:9']);
    expect(report.why['item:2']).toBe("quest 7 the world doesn't keep");
  });

  it('runs again on a world that lost items: a row already settled stays settled, the counts follow what is left', () => {
    const t = tables();
    const report = emptyConditions();
    settleRows(t, folder({ hasQuest: () => false }), report);
    const again = settleRows(t, folder({ hasQuest: () => false }), report);
    expect(Object.keys(again).sort()).toEqual(['cond:10', 'cond:12']);
    expect(report.kept).toEqual({ side: 3 });
    expect(report.late).toEqual({ "quest 7 the world doesn't keep": 3 });
  });

  it('finds the items nothing mentions any more, quoted ids only', () => {
    const sections = { zones: [{ quests: [{ goals: [{ item: 'item:125530' }], reward: { items: ['item:7'] } }] }], disenchant: { 'item:9': {} } };
    expect(unreferenced(['item:12553', 'item:125530', 'item:7', 'item:9', 'item:70'], sections)).toEqual(['item:12553', 'item:70']);
  });

  it('counts a condition the world settles as true, and strips it', () => {
    const t: Record<string, LootTable> = { 'creature:1': { rows: [{ chance: 100, item: 'item:1', cond: 'cond:20' }] } };
    const report = emptyConditions();
    const f = new CondFolder(new Map([[20, cond(22, [7])]]), env({ hasQuest: () => false }));
    expect(settleRows(t, f, report)).toEqual({});
    expect(t['creature:1'].rows).toEqual([{ chance: 100, item: 'item:1' }]);
    expect(report.alwaysTrue).toBe(1);
  });
});

describe('the quests\' loot goals', () => {
  it('finds a goal no mob of it drops any more, through references and groups', () => {
    const lootTables: Record<string, LootTable> = {
      empty: {},
      'creature:1': { rows: [{ chance: 10, ref: 'ref:1' }] },
      'ref:1': { groups: [[{ chance: 0, item: 'item:7' }]] },
      'creature:2': { rows: [{ chance: 50, item: 'item:8' }] },
    };
    expect([...tableItems(lootTables)('creature:1')]).toEqual(['item:7']);
    const mob = (id: string, loot: string) => ({ id, loot });
    const zones = [
      {
        mobs: [mob('npc:1@z', 'creature:1'), mob('npc:2@z', 'creature:2')],
        quests: [
          { id: 'quest:1', name: 'ok', goals: [{ kind: 'loot', item: 'item:7', count: 1, from: [{ mob: 'npc:1@z', chance: 0.1 }] }] },
          { id: 'quest:2', name: 'stuck', goals: [{ kind: 'loot', item: 'item:7', count: 1, from: [{ mob: 'npc:2@z', chance: 0.1 }] }] },
          { id: 'quest:3', name: 'gather', goals: [{ kind: 'gather', item: 'item:8', count: 1, from: [{ object: 'object:1', chance: 1 }] }] },
        ],
      },
    ] as unknown as World['zones'];
    const objects = { 'object:1': { id: 'object:1', loot: 'creature:1' } } as unknown as World['objects'];
    expect(undroppableGoals({ zones, lootTables, objects })).toEqual([{ quest: 'quest:2', name: 'stuck', item: 'item:7' }, { quest: 'quest:3', name: 'gather', item: 'item:8' }]);
  });
});

/* ---------- the real world ---------- */

const world = WORLD as World;
const rowsOf = (t: LootTable) => [...(t.rows ?? []), ...(t.groups ?? []).flat()];

describe('the world\'s loot conditions', () => {
  it('has the condition of the Cracked Silithid Carapace on Thousand Needles\' silithids (issue #168)', () => {
    expect(world.conditions['cond:556']).toEqual({
      all: [{ not: { holds: 'item:5877', count: 1 } }, { any: [{ quest: 'quest:1147', state: 'rewarded' }, { quest: 'quest:1147', state: 'taken' }] }],
    });
    for (const id of [4130, 4131, 4132, 4133]) {
      const mob = world.zones.flatMap((z) => z.mobs).find((m) => m.id.startsWith(`npc:${id}@`));
      expect(mob, `creature ${id}`).toBeDefined();
      const row = rowsOf(world.lootTables[mob!.loot]).find((r) => r.item === 'item:5877');
      expect(row?.cond, `creature ${id}`).toBe('cond:556');
    }
    expect(world.items['item:5877'].unique).toBe(1);
  });

  it('keeps every condition a row names, and only those', () => {
    const used = new Set<string>();
    for (const t of Object.values(world.lootTables)) for (const r of rowsOf(t)) if (r.cond) used.add(r.cond);
    expect([...used].sort()).toEqual(Object.keys(world.conditions).sort());
    expect(used.size).toBeGreaterThan(15);
  });

  it('reads the commission as holding the Argent Dawn Commission, and the sides, professions and areas the dump gates rows by', () => {
    expect(world.conditions['cond:237']).toEqual({ holds: 'item:12846', count: 1 });
    expect(world.conditions['cond:3']).toEqual({ side: 'horde' });
    expect(world.conditions['cond:4']).toEqual({ side: 'alliance' });
    expect(world.conditions['cond:198']).toEqual({ skill: 'blacksmithing', min: 1 });
    expect(world.conditions['cond:673']).toEqual({ zone: 'zone:17' });
    const walk = (c: LootCond, out: Set<string>): void => {
      if ('all' in c) c.all.forEach((x) => walk(x, out));
      else if ('any' in c) c.any.forEach((x) => walk(x, out));
      else if ('not' in c) walk(c.not, out);
      else out.add(Object.keys(c)[0]);
    };
    const kinds = new Set<string>();
    for (const c of Object.values(world.conditions)) walk(c, kinds);
    expect([...kinds].sort()).toEqual(['holds', 'quest', 'side', 'skill', 'zone']);
  });

  it('leaves out the rows a player aura or an instance script gates, and never lets a row name a condition it lacks', () => {
    for (const t of Object.values(world.lootTables)) for (const r of rowsOf(t)) if (r.cond) expect(world.conditions[r.cond], r.cond).toBeDefined();
  });

  it('has no kept quest whose loot goal nothing drops: the 17 the conditions left without a source are out of the world, with the items only they or the rows brought', () => {
    expect(undroppableGoals(world)).toEqual([]);
    const quests = new Set(world.zones.flatMap((z) => z.quests.map((q) => q.id)));
    for (const q of [5882, 4103, 5887, 4108, 5218, 5221, 5224, 5227, 4801, 4802, 4803, 4804, 4805, 4806, 4807, 8301, 8302]) expect(quests.has(`quest:${q}`), `quest ${q}`).toBe(false);
    // The Cracked Silithid Carapace's quest and the corrupted drops' holders stay what they were.
    expect(quests.has('quest:1148')).toBe(true);
    // Timbermaw Hold's quests are Winterspring's (config questZones 1769): Winterfall Activity gates the Winterfall Spirit Beads, so Beads for Salfa stays.
    expect(quests.has('quest:8464') && quests.has('quest:8469')).toBe(true);
    // The four level-59 pieces behind a quest the world doesn't keep, and the quest items nothing gives or asks any more, are gone, with their disenchant entries.
    for (const id of ['item:12553', 'item:12554', 'item:12556', 'item:12557', 'item:11515', 'item:13354']) {
      expect(world.items[id], id).toBeUndefined();
      expect(world.disenchant[id], id).toBeUndefined();
    }
    // No cauldron or Salfa turn-in is left asking for what cannot drop.
    expect(world.turnIns.map((t) => t.id)).not.toContain('turnin:5218');
  });

  it('gives the items their Unique count (item_template.maxcount, at least 1)', () => {
    const unique = Object.values(world.items).filter((i) => i.unique !== undefined);
    expect(unique.length).toBeGreaterThan(500);
    expect(unique.every((i) => Number.isInteger(i.unique) && i.unique! >= 1)).toBe(true);
  });
});

describe('the Four Horsemen (#157)', () => {
  const raid = world.raids.find((r) => r.id === 'raid:533')!;
  const horsemen = [16062, 16063, 16064, 16065];

  it('are four bosses of Naxxramas in a row, the chest on the last of them', () => {
    expect(raid.bosses).toHaveLength(18);
    const at = raid.bosses.map((b, i) => (horsemen.includes(Number(b.id.slice(4))) ? i : -1)).filter((i) => i >= 0);
    expect(at).toHaveLength(4);
    expect(at[3] - at[0]).toBe(3);
    const four = at.map((i) => raid.bosses[i]);
    expect(four.slice(0, 3).map((b) => b.loot)).toEqual(['empty', 'empty', 'empty']);
    expect(four[3].loot).toBe('gobject:181366');
  });

  it('drop the Four Horsemen Chest\'s table: its reference, its group and the Splinter of Atiesh at 30 %', () => {
    const t = world.lootTables['gobject:181366'];
    expect(t.rows).toContainEqual({ chance: 30, item: 'item:22726' });
    expect(t.rows?.some((r) => r.ref === 'ref:12002')).toBe(true);
    expect(t.groups?.flat().length).toBeGreaterThan(0);
  });

  it('cast their own spells: Holy Wrath, Meteor, Righteous Fire, each Shield Wall at 50 % and 20 %, Berserk', () => {
    const casts = (entry: number) => world.creatures[`npc:${entry}`].casts!;
    expect(casts(16063).find((c) => c.spell === 28883)).toMatchObject({ initial: [12000, 12000], repeat: [15000, 15000], target: 'random' });
    expect(casts(16064).find((c) => c.spell === 28884)).toMatchObject({ initial: [20000, 20000], repeat: [20000, 20000], target: 'victim' });
    expect(casts(16062).find((c) => c.spell === 28882)).toMatchObject({ initial: [15000, 15000], repeat: [15000, 15000], target: 'victim' });
    for (const e of horsemen) {
      const walls = casts(e).filter((c) => c.spell === 29061);
      expect(walls.map((c) => c.hp)).toEqual([[0, 50], [0, 20]]);
      expect(walls.every((c) => c.once && c.target === 'self')).toBe(true);
      expect(casts(e).find((c) => c.spell === 26662)).toMatchObject({ initial: [2000000, 2000000], repeat: [300000, 300000], target: 'self' });
    }
  });
});
