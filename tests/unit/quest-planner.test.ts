import { describe, expect, it } from 'vitest';
import { Cols } from '../../tools/import-cmangos/cols.ts';
import { QuestPlanner, type QuestPlan } from '../../tools/import-cmangos/quests.ts';
import type { Value } from '../../tools/import-cmangos/sql.ts';
import type { Summoner } from '../../tools/import-cmangos/summons.ts';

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

describe('the planner keeps quests whose creature is summoned in the zone', () => {
  function summonPlanner(opts: { zone?: number; summoners: Summoner[]; objectZones?: number[]; mobZone?: number; src?: number; mobOk?: boolean }) {
    const qt = new Cols({
      columns: ['entry', 'ReqCreatureOrGOId1', 'ReqCreatureOrGOCount1', 'ReqSpellCast1', 'SrcItemId'],
      rows: [[1, 900, 1, 0, opts.src ?? 0]],
    });
    const empty = new Cols(undefined);
    const ct = new Cols({ columns: ['Entry', 'KillCredit1', 'KillCredit2', 'UnitFlags', 'NpcFlags', 'LootId'], rows: [[900, 0, 0, 0, 0, 0], [901, 0, 0, 0, 0, 0]] });
    const p = new QuestPlanner({
      T: () => empty,
      qt,
      ct,
      it: empty,
      got: empty,
      templates: new Map<number, Value[]>([[900, [900, 0, 0, 0, 0, 0]], [901, [901, 0, 0, 0, 0, 0]]]),
      itemRows: new Map(),
      candidates: new Map([[1, opts.zone ?? 10]]),
      creatureZones: new Map(opts.mobZone ? [[901, new Set([opts.mobZone])]] : []),
      creatureInstance: new Set(),
      creatureAnywhere: new Set(opts.mobZone ? [901] : []),
      mobOk: opts.mobOk === false ? (e) => e !== 900 : () => true,
      objectOk: () => true,
      seasonal: new Set(),
      neverMet: new Set(),
      blocked: new Map(),
      mobId: (e, z) => `npc:${e}@${z}`,
      summoners: new Map([[900, opts.summoners]]),
    });
    p.setObjects(new Map((opts.objectZones ?? []).map((z) => [77, new Set([z])] as const)), new Set([77]));
    return p;
  }

  it('keeps a kill quest whose start script summons the creature', () => {
    const p = summonPlanner({ summoners: [{ by: 'quest', quest: 1 }] });
    const plan = p.run().get(1) as QuestPlan;
    expect(plan.goals).toEqual([{ kind: 'kill', target: 'npc:900@10', count: 1, summon: { by: 'quest' } }]);
    expect(plan.summoned).toEqual([900]);
  });

  it('keeps it when an object spawned in the zone summons it', () => {
    const p = summonPlanner({ summoners: [{ by: 'object', object: 77 }], objectZones: [10] });
    const plan = p.run().get(1) as QuestPlan;
    expect(plan.goals).toEqual([{ kind: 'kill', target: 'npc:900@10', count: 1, summon: { by: 'object', id: 'object:77' } }]);
  });

  it('keeps it when an item the quest gives, or a creature of the zone, summons it', () => {
    const byItem = summonPlanner({ summoners: [{ by: 'item', item: 55 }], src: 55 });
    expect((byItem.run().get(1) as QuestPlan).goals[0]).toMatchObject({ summon: { by: 'item', id: 'item:55' } });
    const byMob = summonPlanner({ summoners: [{ by: 'mob', creature: 901 }], mobZone: 10 });
    expect((byMob.run().get(1) as QuestPlan).goals[0]).toMatchObject({ summon: { by: 'mob', id: 'npc:901@10' } });
  });

  it('leaves it out when the summoning object stands in another zone', () => {
    const p = summonPlanner({ summoners: [{ by: 'object', object: 77 }], objectZones: [11] });
    expect(p.run().has(1)).toBe(false);
    expect(p.left.get(1)).toBe('a creature to kill: summoned (no spawn point)');
  });

  it('leaves it out when the world cannot draw the creature, or nothing summons it', () => {
    const p = summonPlanner({ summoners: [{ by: 'quest', quest: 1 }], mobOk: false });
    expect(p.run().has(1)).toBe(false);
    const none = summonPlanner({ summoners: [] });
    expect(none.run().has(1)).toBe(false);
  });
});
