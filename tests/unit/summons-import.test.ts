import { describe, expect, it } from 'vitest';
import { Cols } from '../../tools/import-cmangos/cols.ts';
import { summonedStandIn, summonersOf } from '../../tools/import-cmangos/summons.ts';
import type { Value } from '../../tools/import-cmangos/sql.ts';

const table = (columns: string[], rows: Value[][]) => ({ columns, rows }) as ConstructorParameters<typeof Cols>[0];
const script = (rows: Value[][]) => table(['id', 'command', 'datalong'], rows);

function run(tables: Record<string, ConstructorParameters<typeof Cols>[0]>, items: Value[][] = []) {
  const itemRows = new Map<number, Value[]>(items.map((r) => [r[0] as number, r]));
  const itemCols = ['entry', 'spellid_1', 'spelltrigger_1'];
  const T = (name: string) => new Cols(name === 'item_template' ? table(itemCols, items) : tables[name]);
  return summonersOf(T, itemRows, new Set([100, 200]));
}

describe('who summons a creature', () => {
  it('reads a quest start script', () => {
    expect(run({ dbscripts_on_quest_start: script([[55, 10, 100], [56, 7, 100]]) }).get(100)).toEqual([{ by: 'quest', quest: 55 }]);
  });
  it('reads an object template and an object guid script', () => {
    const r = run({
      dbscripts_on_go_template_use: script([[7, 10, 100]]),
      dbscripts_on_go_use: script([[9001, 10, 100]]),
      gameobject: table(['guid', 'id'], [[9001, 8]]),
    });
    expect(r.get(100)).toEqual([{ by: 'object', object: 7 }, { by: 'object', object: 8 }]);
  });
  it('reads a goober event script', () => {
    const r = run({ dbscripts_on_event: script([[300, 10, 100]]), gameobject_template: table(['entry', 'type', 'data2'], [[12, 10, 300], [13, 3, 300]]) });
    expect(r.get(100)).toEqual([{ by: 'object', object: 12 }]);
  });
  it('reads EventAI summons and a death script as a mob', () => {
    const r = run({
      creature_ai_scripts: table(['creature_id', 'action1_type', 'action1_param1', 'action2_type', 'action2_param1', 'action3_type', 'action3_param1'], [[500, 12, 100, 0, 0, 0, 0], [501, 32, 200, 0, 0, 0, 0]]),
      dbscripts_on_creature_death: script([[502, 10, 100]]),
    });
    expect(r.get(100)).toEqual(expect.arrayContaining([{ by: 'mob', creature: 500 }, { by: 'mob', creature: 502 }]));
    expect(r.get(200)).toEqual([{ by: 'mob', creature: 501 }]);
  });
  it('reads a summon spell as the items that cast it', () => {
    const r = run({ spell_template: table(['Id', 'Effect1', 'EffectMiscValue1', 'Effect2', 'EffectMiscValue2', 'Effect3', 'EffectMiscValue3'], [[900, 41, 100, 0, 0, 0, 0]]) }, [[40, 900, 0], [41, 900, 1]]);
    expect(r.get(100)).toEqual([{ by: 'item', item: 40 }]);
  });
  it('reads a spell script and a sent event as the items that cast it', () => {
    const r = run({
      dbscripts_on_spell: script([[901, 10, 100]]),
      dbscripts_on_event: script([[301, 10, 200]]),
      spell_template: table(['Id', 'Effect1', 'EffectMiscValue1'], [[902, 61, 301]]),
    }, [[40, 901, 0], [42, 902, 0]]);
    expect(r.get(100)).toEqual([{ by: 'item', item: 40 }]);
    expect(r.get(200)).toEqual([{ by: 'item', item: 42 }]);
  });
  it('gives nothing for a creature nothing summons, and ignores unwanted ones', () => {
    const r = run({ dbscripts_on_quest_start: script([[55, 10, 999]]) });
    expect(r.get(100)).toBeUndefined();
    expect(r.size).toBe(0);
  });
});

describe('the summoned creature stand-in', () => {
  it('is one point of the smallest valid weight, with no respawn timer', () => {
    expect(summonedStandIn()).toEqual({ points: 1, weight: 0.001, respawn: 0 });
  });
});
