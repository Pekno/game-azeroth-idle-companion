import { describe, expect, it } from 'vitest';
import { Cols } from '../../tools/import-cmangos/cols.ts';
import { QuestPlanner, type QuestPlan } from '../../tools/import-cmangos/quests.ts';
import type { Value } from '../../tools/import-cmangos/sql.ts';

/*
 * The importer's quest planner on synthetic tables (tools/import-cmangos/quests.ts): a quest whose item another kept quest of its zone
 * rewards comes after that quest (`needs`), never in a cycle.
 */

interface Q {
  entry: number;
  req?: number;
  rew?: number;
}

function planner(quests: Q[], zones: Record<number, number>, items: number[], made?: { spell: number; item: number; user: number }) {
  const qt = new Cols({
    columns: ['entry', 'ReqItemId1', 'ReqItemCount1', 'RewItemId1'],
    rows: quests.map((q) => [q.entry, q.req ?? 0, 1, q.rew ?? 0]),
  });
  const it = new Cols({ columns: ['entry', 'spellid_1', 'spelltrigger_1'], rows: items.map((e) => [e, e === made?.user ? made.spell : 0, 0]) });
  const empty = new Cols(undefined);
  const spells = new Cols({ columns: ['Id', 'Effect1', 'EffectItemType1'], rows: made ? [[made.spell, 24, made.item]] : [] });
  const T = (name?: string): Cols => (name === 'spell_template' ? spells : empty);
  const itemRows = new Map<number, Value[]>(items.map((e) => [e, [e, e === made?.user ? made.spell : 0, 0]]));
  const p = new QuestPlanner({
    T,
    qt,
    ct: empty,
    it,
    got: empty,
    templates: new Map(),
    itemRows,
    candidates: new Map(quests.map((q) => [q.entry, zones[q.entry]])),
    creatureZones: new Map(),
    creatureInstance: new Set(),
    creatureAnywhere: new Set(),
    mobOk: () => true,
    objectOk: () => true,
    seasonal: new Set(),
    neverMet: new Set(),
    blocked: new Map(),
    mobId: (e, z) => `npc:${e}@${z}`,
  });
  return p;
}

describe('the planner follows the chain for rewarded items', () => {
  it('keeps a quest whose item a kept quest of its zone rewards, after it', () => {
    const p = planner([{ entry: 1, rew: 500 }, { entry: 2, req: 500 }], { 1: 10, 2: 10 }, [500]);
    const plans = p.run();
    expect(plans.has(1)).toBe(true);
    const b = plans.get(2) as QuestPlan;
    expect(b.needs).toEqual([1]);
    expect(b.goals).toEqual([{ kind: 'bring', item: 'item:500', count: 1, via: 'chain' }]);
  });

  it('leaves it out when the rewarding quest is in another zone', () => {
    const p = planner([{ entry: 1, rew: 500 }, { entry: 2, req: 500 }], { 1: 11, 2: 10 }, [500]);
    const plans = p.run();
    expect(plans.has(2)).toBe(false);
    expect(p.left.get(2)).toBe('an item rewarded by a quest outside the chain');
  });

  it('leaves it out when the rewarding quest is itself left out', () => {
    const p = planner([{ entry: 1, rew: 500, req: 999 }, { entry: 2, req: 500 }], { 1: 10, 2: 10 }, [500, 999]);
    const plans = p.run();
    expect(plans.has(1)).toBe(false);
    expect(plans.has(2)).toBe(false);
    expect(p.left.get(2)).toBe('an item rewarded by a quest outside the chain');
  });

  it('never keeps two quests that reward each other’s item', () => {
    const p = planner([{ entry: 1, rew: 500, req: 600 }, { entry: 2, rew: 600, req: 500 }], { 1: 10, 2: 10 }, [500, 600]);
    const plans = p.run();
    expect(plans.has(1) && plans.has(2)).toBe(false);
  });
});

describe('the planner follows the chain for made items', () => {
  const made = { spell: 50, item: 700, user: 600 };
  it('keeps a quest whose item is made from a kept quest’s reward, after it', () => {
    const p = planner([{ entry: 1, rew: 600 }, { entry: 2, req: 700 }], { 1: 10, 2: 10 }, [600, 700], made);
    const plans = p.run();
    const b = plans.get(2) as QuestPlan;
    expect(b.needs).toEqual([1]);
    expect(b.goals).toEqual([{ kind: 'bring', item: 'item:700', count: 1, via: 'made' }]);
  });

  it('leaves it out when that quest is in another zone', () => {
    const p = planner([{ entry: 1, rew: 600 }, { entry: 2, req: 700 }], { 1: 11, 2: 10 }, [600, 700], made);
    const plans = p.run();
    expect(plans.has(2)).toBe(false);
    expect(p.left.get(2)).toBe('an item rewarded by a quest outside the chain (to make it)');
  });
});
