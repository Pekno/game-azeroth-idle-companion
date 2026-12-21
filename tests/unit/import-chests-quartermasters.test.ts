import { describe, expect, it } from 'vitest';
import { Cols } from '../../tools/import-cmangos/cols.ts';
import { chestTemplates, readLock } from '../../tools/import-cmangos/chests.ts';
import { quartermasters } from '../../tools/import-cmangos/quartermasters.ts';
import { writeGrid, type GridPoint } from '../../tools/import-cmangos/spawn-grid.ts';
import type { Table, Value } from '../../tools/import-cmangos/sql.ts';

/*
 * The importer's three new readers (issues #545, #516, #515), on small tables: which objects are treasure chests and what their lock asks, who is a faction's
 * quartermaster, and how the grid writes the chests' points (pools after the monsters' and nodes', a point with several possible chests). The real world is
 * tests/unit/content/chests-quartermasters.test.ts.
 */

const cols = (columns: string[], rows: Value[][]): Cols => new Cols({ columns, rows } as Table);
const lock = (Type: string, Index: string, Skill: string) => ({ ID: '1', Type, Index, Skill });

describe('a chest\'s lock (Lock.csv)', () => {
  it('reads the treasure lock with the Open slot as a chest nobody\'s lock stops', () => {
    expect(readLock(lock('0,2,2', '0,5,6', '0,0,0'), 1)).toEqual({ treasure: true });
  });

  it('reads a Pick Lock skill and a key item', () => {
    expect(readLock(lock('0,2,2,2', '0,1,5,6', '0,110,0,0'), 2)).toEqual({ treasure: true, lock: { pick: 110 } });
    expect(readLock(lock('1,2,2', '21762,5,6', '0,0,0'), 3)).toEqual({ treasure: true, lock: { key: 21762 } });
  });

  it('knows a node\'s lock for no chest\'s, and refuses a treasure lock it cannot read', () => {
    expect(readLock(lock('2,0', '3,0', '125,0'), 4)).toEqual({ treasure: false });
    expect(() => readLock(lock('0,2,2', '0,5,6', '0,50,0'), 5)).toThrow(/Open slot that asks the skill 50/);
    expect(() => readLock(lock('3,2', '9,6', '0,0'), 6)).toThrow(/slot of type 3/);
  });
});

describe('the chest templates', () => {
  const got = cols(
    ['entry', 'type', 'name', 'displayId', 'size', 'data0', 'data1', 'data6', 'data7', 'data8', 'mingold', 'maxgold'],
    [
      [10, 3, 'Solid Chest', 259, 1, 100, 1000, 0, 0, 0, 121, 208],
      [11, 3, 'Battered Footlocker', 260, 1.5, 101, 1001, 0, 0, 0, 0, 0],
      [12, 3, 'Quest Crate', 261, 1, 100, 1000, 0, 0, 77, 0, 0],
      [13, 3, 'Trapped Chest', 262, 1, 100, 1000, 0, 55, 0, 0, 0],
      [14, 3, 'Chest of Quest Items', 263, 1, 100, 1002, 0, 0, 0, 0, 0],
      [15, 3, 'Copper Vein', 264, 1, 102, 1003, 0, 0, 0, 0, 0],
      [16, 3, 'Scripted Chest', 265, 1, 100, 1000, 9, 0, 0, 0, 0],
      [17, 5, 'A Door', 266, 1, 100, 1000, 0, 0, 0, 0, 0],
      [18, 3, 'Ritual Candle', 267, 1, 100, 1004, 0, 0, 0, 0, 0],
      [19, 3, 'Horde Supply Crate', 268, 1, 100, 1005, 0, 0, 0, 0, 0],
    ],
  );
  const glt = cols(['entry', 'ChanceOrQuestChance', 'item', 'mincountOrRef'], [[1000, 20, 1, 1], [1001, 100, 1, 1], [1002, -100, 9, 1], [1003, 100, 1, 1], [1004, 100, 9, 1], [1005, 40, 1, 1], [1005, -100, 9, 1]]);
  const locks = {
    columns: ['ID', 'Type', 'Index', 'Skill'],
    rows: [
      { ID: '100', Type: '0,2,2', Index: '0,5,6', Skill: '0,0,0' },
      { ID: '101', Type: '0,2,2,2', Index: '0,1,5,6', Skill: '0,70,0,0' },
      { ID: '102', Type: '2,0', Index: '3,0', Skill: '65,0' },
    ],
  };

  it('keeps the type 3 objects with the treasure lock, no quest in them or in their loot, no trap, no script, and says why for the others', () => {
    const left: string[] = [];
    const out = chestTemplates(got, glt, locks, (e) => (e === 10 ? '  Solid Chest ' : ''), (item) => item === 9, (why) => left.push(why));
    expect([...out.keys()]).toEqual([10, 11]);
    expect(out.get(10)).toEqual({ entry: 10, name: 'Solid Chest', display: 259, size: 1, loot: 1000, coins: [121, 208] });
    expect(out.get(11)).toEqual({ entry: 11, name: 'Battered Footlocker', display: 260, size: 1.5, loot: 1001, lock: { pick: 70 } });
    expect(left).toHaveLength(6);
    expect(left.filter((w) => /quest \(a quest container\)/.test(w))).toHaveLength(1);
    expect(left.filter((w) => /trap or a scripted event/.test(w))).toHaveLength(2);
    expect(left.filter((w) => /quest items only/.test(w))).toHaveLength(3);
  });
});

describe('the faction quartermasters', () => {
  const T = (name: string): Cols =>
    ({
      npc_vendor: cols(['entry', 'item'], [[100, 5001], [100, 9], [101, 9]]),
      npc_vendor_template: cols(['entry', 'item'], [[7, 5002]]),
      creature_template: cols(['Entry', 'VendorTemplateId'], [[100, 0], [101, 0], [102, 7], [103, 0]]),
      creature_involvedrelation: cols(['id', 'quest'], [[103, 900], [104, 901], [100, 900]]),
    })[name]!;

  it('names who sells a faction\'s goods (a vendor\'s own list or its template\'s) and who ends a turn-in, each for its factions', () => {
    const out = quartermasters({
      goods: { 'faction:1': [{ item: 'item:5001' }], 'faction:2': [{ item: 'item:5002' }] },
      turnIns: [{ quest: 900, rep: [{ faction: 'faction:2' }, { faction: 'faction:1' }] }, { quest: 902, rep: [{ faction: 'faction:1' }] }],
      T,
    });
    expect(Object.fromEntries(out)).toEqual({
      100: { sells: ['faction:1'], takes: ['faction:1', 'faction:2'] },
      102: { sells: ['faction:2'], takes: [] },
      103: { sells: [], takes: ['faction:1', 'faction:2'] },
    });
  });
});

describe('the grid\'s chests', () => {
  const book = { limit: (k: string) => ({ 'pool:1': 2, 'pool:2': 1, 'pool:9': 3 })[k as 'pool:1'] ?? 0, parent: (k: string) => (k === 'pool:1' ? 'pool:2' : null), chance: (k: string) => (k === 'pool:1' ? 25 : 0) };
  const pt = (x: number, who: Array<[number, number]>, pool: string | null, respawn: [number, number] = [60, 60]): GridPoint => ({ x, y: 0, who, respawn, pool, chance: 0 });

  it('writes the chests after the monsters and nodes, their own pools after the others\', and a point with two possible chests as a set of its own', () => {
    const out = writeGrid([pt(1, [[0, 1]], 'pool:1')], [pt(2, [[0, 1]], 'pool:2')], book, 'z', [pt(3, [[0, 1]], 'pool:9', [300, 900]), pt(4, [[0, 0.5], [1, 0.5]], null), pt(5, [[1, 1]], 'pool:1')]);
    expect(out.pools).toEqual([[2, 1, 25], [1, -1, 0], [3, -1, 0]]);
    expect(out.chestSets).toEqual([[[0, 0.5], [1, 0.5]]]);
    expect(out.chests).toEqual([[-1, -1, 0, 60, 60, 4, 0], [0, 2, 0, 300, 900, 3, 0], [1, 0, 0, 60, 60, 5, 0]]);
    expect(out.sets).toBeUndefined();
  });

  it('leaves the zone as it was when it has no chest', () => {
    const out = writeGrid([], [pt(2, [[0, 1]], 'pool:2')], book, 'z');
    expect(out).toEqual({ mobs: [], nodes: [[0, 0, 0, 60, 60, 2, 0]], pools: [[1, -1, 0]] });
  });
});
