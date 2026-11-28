import { describe, expect, it } from 'vitest';
import { CONTENT } from '../helpers/content.ts';
import { validateContent } from '../../../src/content/index.ts';
import { Game } from '../../../src/sim/game.ts';
import { planQuest } from '../../../src/sim/zone.ts';
import { loose } from './shared.ts';

describe('the content', () => {
  it('the world’s quests carry their goals (v120) and planQuest builds the plan from them (v121): no rolled objective, each line named', () => {
    expect(CONTENT.zones.every((z) => z.quests.every((q) => Array.isArray(q.goals) && !('kind' in q) && !('target' in q)))).toBe(true);
    const g = new Game({ seed: 3, content: CONTENT });
    const zd = g.zoneDef();
    for (const q of zd.quests.slice(0, 40)) {
      const plan = planQuest(g, q);
      expect(plan.name).toBe(q.name);
      expect(plan.goals, q.name).toEqual(q.goals ?? []);
      expect(plan.names, q.name).toHaveLength(plan.goals.length);
      expect(plan.names.every((n) => typeof n === 'string' && n.length > 0), q.name).toBe(true);
      expect(plan.ender, q.name).toBe(q.ender ?? q.giver ?? 'un voyageur');
    }
  });

  it('checks a quest’s reward (gear of the world’s items, food and drink), its giver and its texts', () => {
    const p = loose();
    const qs = p.zones[0].quests;
    // Linen Cloth has no slot and is no bag; the rest is gear.
    qs[0].reward = { items: ['item:404', 'item:2589'], food: 0 };
    qs[1].reward = { choices: ['item:12988', 'item:12988'], drink: 2.5 };
    qs[2].reward = { items: ['item:12988', 'item:12988', 'item:2059', 'item:1121', 'item:12985', 'item:12996', 'item:12979'] };
    qs[0].giver = 3;
    qs[1].text = { details: 7 };
    qs[2].text = 'Bonjour';
    p.zones[1].quests[0].reward = [];
    const errors = validateContent(p).join('\n');
    expect(errors).toMatch(/zones\[0\]\.quests\[0\]\.reward\.items: unknown item "item:404"/);
    expect(errors).toMatch(/zones\[0\]\.quests\[0\]\.reward\.items: "item:2589" is neither gear \(it has no slot\) nor a bag/);
    expect(errors).toMatch(/zones\[0\]\.quests\[0\]\.reward\.food: expected a positive integer/);
    expect(errors).toMatch(/zones\[0\]\.quests\[1\]\.reward\.choices: expected distinct item ids/);
    expect(errors).toMatch(/zones\[0\]\.quests\[1\]\.reward\.drink: expected a positive integer/);
    expect(errors).toMatch(/zones\[0\]\.quests\[2\]\.reward\.items: expected a list of at most 6 item ids/);
    expect(errors).toMatch(/zones\[0\]\.quests\[0\]\.giver: expected a string/);
    expect(errors).toMatch(/zones\[0\]\.quests\[1\]\.text\.details: expected a string/);
    expect(errors).toMatch(/zones\[0\]\.quests\[2\]\.text: expected \{ details\?, objectives\?, reward\? \}/);
    expect(errors).toMatch(/zones\[1\]\.quests\[0\]\.reward: expected \{ items\?, choices\?, food\?, drink\? \}/);
  });

  it('checks the standing a quest asks (Classic’s RequiredMinRepFaction): a faction of the world’s, those quests last', () => {
    // The world's: Silithus ends on the Cenarion Circle's quests, at Friendly then Revered (the Plaguelands' Argent Dawn mantle exchanges are left out: nothing in their chain gives the items they ask).
    const sil = CONTENT.zones.find((z) => z.id === 'zone:1377')!;
    expect(sil.quests.slice(-4).map((q) => q.minRep)).toEqual([3000, 3000, 21_000, 21_000].map((min) => ({ faction: 'faction:609', min })));
    // In every zone the quests that ask a standing come last.
    for (const z of CONTENT.zones) {
      const first = z.quests.findIndex((q) => q.minRep);
      if (first >= 0) expect(z.quests.slice(first).every((q) => q.minRep), z.name).toBe(true);
    }
    // No quest of the world asks a standing with a faction it doesn't keep: the AQ ring chain (Brood of Nozdormu) is gone.
    for (const z of CONTENT.zones) for (const q of z.quests) if (q.minRep) expect(CONTENT.reputations[q.minRep.faction], q.name).toBeDefined();
    expect(Object.values(CONTENT.items).some((it) => it.name === 'Signet Ring of the Bronze Dragonflight')).toBe(false);
    const p = loose();
    const qs = p.zones[0].quests;
    qs[0].minRep = { faction: 'faction:910', min: 0 };
    qs[1].minRep = { faction: 'faction:529', min: 3000 };
    const errors = validateContent(p).join('\n');
    expect(errors).toContain('zones[0].quests[0].minRep: expected { faction: a reputation faction, min: points > 0 }');
    expect(errors).not.toContain('zones[0].quests[1]: a quest without');
    expect(errors).toContain('zones[0].quests[2]: a quest without a standing comes after one that asks one: those close the list');
  });
});

describe('the world’s quests', () => {
  it('each has its reward, Classic’s, of the world’s gear; most carry their text and their giver', () => {
    const quests = CONTENT.zones.flatMap((z) => z.quests);
    expect(quests.length).toBeGreaterThan(500);
    let gear = 0;
    for (const q of quests) {
      expect(q.reward, q.name).toBeDefined();
      // Gear with a slot on the doll, or a bag.
      for (const id of [...(q.reward!.items ?? []), ...(q.reward!.choices ?? [])]) expect(CONTENT.items[id]?.slot !== undefined || CONTENT.items[id]?.kind === 'bag', `${q.name}: ${id}`).toBe(true);
      if (q.reward!.items?.length || q.reward!.choices?.length) gear++;
    }
    // Classic gives gear for a good share of its quests, and nearly all of them say something.
    expect(gear / quests.length).toBeGreaterThan(0.15);
    expect(quests.filter((q) => q.text?.details).length / quests.length).toBeGreaterThanOrEqual(0.8);
    expect(quests.filter((q) => q.giver).length / quests.length).toBeGreaterThanOrEqual(0.8);
  });
});
