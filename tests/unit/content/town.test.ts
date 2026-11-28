import { describe, expect, it } from 'vitest';
import { CONTENT } from '../helpers/content.ts';
import { validateContent } from '../../../src/content/index.ts';
import { loose } from './shared.ts';

describe('the world’s innkeepers', () => {
  it('sell each tier with what it restores and over how long, from their spells: Classic’s tooltips', () => {
    for (const k of ['food', 'drink'] as const) {
      for (const t of CONTENT.supplies[k]) {
        expect(t.heal, `${k}: ${t.name}`).toBeGreaterThan(0);
        expect(t.seconds, `${k}: ${t.name}`).toBeGreaterThanOrEqual(18);
      }
    }
    expect(CONTENT.supplies.food.map((t) => [t.level, t.heal, t.seconds])).toEqual([[1, 61, 18], [5, 243, 21], [15, 552, 24], [25, 874, 27], [35, 1392, 30], [45, 2148, 30]]);
    expect(CONTENT.supplies.drink.map((t) => t.heal)).toEqual([151, 436, 835, 1344, 1992, 2934]);
    expect(CONTENT.supplies.food[0].name).toBe('Tough Hunk of Bread');
    // Each is an item of the world, named alike: its own icon, the bread's, the water's (the bag's, the shop's).
    expect(CONTENT.supplies.food.map((t) => t.item)).toEqual(['item:4540', 'item:4541', 'item:4542', 'item:4544', 'item:4601', 'item:8950']);
    expect(CONTENT.supplies.drink.map((t) => t.item)).toEqual(['item:159', 'item:1179', 'item:1205', 'item:1708', 'item:1645', 'item:8766']);
    for (const k of ['food', 'drink'] as const) for (const t of CONTENT.supplies[k]) expect(CONTENT.items[t.item!], t.name).toMatchObject({ name: t.name });
  });

  it('sell Classic’s healing potions, the config’s six, with their numbers from the dump and their world item', () => {
    // Minor to Major Healing Potion: level, copper, the heal's range (EffectBasePoints1 + dice to + EffectDieSides1), the 2 min category cooldown.
    expect(CONTENT.supplies.potion.map((t) => [t.name, t.level, t.price, t.heal, t.healMax, t.cooldownMs, t.item])).toEqual([
      ['Minor Healing Potion', 1, 20, 70, 90, 120000, 'item:118'],
      ['Lesser Healing Potion', 3, 100, 140, 180, 120000, 'item:858'],
      ['Healing Potion', 12, 300, 280, 360, 120000, 'item:929'],
      ['Greater Healing Potion', 21, 500, 455, 585, 120000, 'item:1710'],
      ['Superior Healing Potion', 35, 1000, 700, 900, 120000, 'item:3928'],
      ['Major Healing Potion', 45, 4000, 1050, 1750, 120000, 'item:13446'],
    ]);
    // Each is an item of the world (the bag's icon, the looted ones of the line), and none is food or a look-alike.
    for (const t of CONTENT.supplies.potion) expect(CONTENT.items[t.item!], t.name).toMatchObject({ name: t.name, kind: 'potion', req: t.level });
    expect(CONTENT.supplies.potion.map((t) => t.name).join()).not.toMatch(/Discolored|Combat|Alterac|Healthstone/);
  });

  it('are checked: every tier is an item of the world; a potion tier carries its price, its heal range and its cooldown, the meals none of these', () => {
    const p = loose();
    delete p.supplies.potion;
    expect(validateContent(p).join(' ')).toMatch(/supplies\.potion: expected a non-empty list/);
    const q = loose();
    q.supplies.potion[0].price = 0;
    q.supplies.potion[1].healMax = 1;
    q.supplies.potion[2].cooldownMs = 0;
    q.supplies.potion[3].item = 'item:0';
    q.supplies.food[0].cooldownMs = 1000;
    delete q.supplies.drink[0].item;
    const errors = validateContent(q).join(' ');
    expect(errors).toMatch(/supplies\.potion\[0\]\.price: expected copper/);
    expect(errors).toMatch(/supplies\.potion\[1\]\.healMax: expected points \(at least heal\)/);
    expect(errors).toMatch(/supplies\.potion\[2\]\.cooldownMs: expected game ms/);
    expect(errors).toMatch(/supplies\.potion\[3\]\.item: expected an item of the world/);
    expect(errors).toMatch(/supplies\.food\[0\]: healMax, cooldownMs and sold are a potion’s/);
    expect(errors).toMatch(/supplies\.drink\[0\]\.item: expected an item of the world/);
  });
});
