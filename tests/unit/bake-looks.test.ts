import { describe, expect, it } from 'vitest';
import { parseLookKey } from '../../src/content/displays.ts';
import { lookCounts, weaponsOfModel } from '../../tools/bake-models/models.ts';

describe('the bake tool and the looks', () => {
  it('holds the weapons of its own look: 123.0.456 has only an off hand', () => {
    expect(weaponsOfModel({ equip: parseLookKey('123.0.456').equip })).toEqual({ '17': 456 });
    expect(weaponsOfModel({ equip: parseLookKey('123.45.0').equip })).toEqual({ '16': 45 });
    expect(weaponsOfModel({ equip: parseLookKey('123.45.67').equip })).toEqual({ '16': 45, '17': 67 });
    expect(weaponsOfModel({ equip: parseLookKey('123').equip })).toEqual({});
  });

  it('counts the looks against the files', () => {
    const c = lookCounts(['1', '2', '2.5.0', '3.0.9'], ['1.png', '2.png', '7.png', '3.0.8.png', 'x.txt']);
    expect(c).toEqual({ looks: 4, armed: 2, displays: 3, sheets: 4, missing: ['2.5.0', '3.0.9'], orphans: ['3.0.8', '7'], ratio: 4 / 3 });
  });
});
