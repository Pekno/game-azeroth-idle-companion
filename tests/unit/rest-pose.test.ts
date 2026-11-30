import { describe, expect, it } from 'vitest';
import { CONTENT } from './helpers/content.ts';
import { mateSpec } from '../../src/render/actor.ts';
import { mealPose } from '../../src/render/rest-pose.ts';
import type { Meal } from '../../src/sim/road.ts';
import type { Mate } from '../../src/sim/types.ts';

/* One pose helper for every rest: the zone's camp and the dungeon's breaks. */

const mate = (over: Partial<Mate>): Mate =>
  ({ name: 'Test', cls: 'Guerrier', race: 'humain', gender: 'm', role: 'dps', hp: 100, mana: 100, me: false, ...over }) as Mate;
const meal = (food: number, drink: number): Meal => ({ food: { left: food, rate: 1 }, drink: { left: drink, rate: 1 } }) as Meal;
// Painted (no sheet): the sheets' timings are registered at boot only.
const spec = (m: Mate) => ({ ...mateSpec(CONTENT, m), sheet: undefined });

describe('mealPose', () => {
  it('the hero eats and drinks in turn, 2.6 s each, while both still give', () => {
    const m = mate({ me: true });
    const s = spec(m);
    expect(mealPose(s, m, meal(5, 5), false, 0, 0)[0]).toBe('eat');
    expect(mealPose(s, m, meal(5, 5), false, 2600, 0)[0]).toBe('drink');
    expect(mealPose(s, m, meal(5, 0), false, 2600, 0)[0]).toBe('eat');
    expect(mealPose(s, m, meal(0, 5), false, 0, 0)[0]).toBe('drink');
  });

  it('the hero with neither food nor drink sits', () => {
    const m = mate({ me: true });
    expect(mealPose(spec(m), m, meal(0, 0), false, 0, 0)).toEqual(['sit', 0]);
    expect(mealPose(spec(m), m, null, false, 0, 0)).toEqual(['sit', 0]);
  });

  it('a partner under 100 life eats, a mana user under 100 mana drinks, a full member sits', () => {
    const hurt = mate({ hp: 60 });
    expect(mealPose(spec(hurt), hurt, null, false, 0, 0)[0]).toBe('eat');
    const dry = mate({ role: 'heal', mana: 40 });
    expect(mealPose(spec(dry), dry, null, true, 0, 0)[0]).toBe('drink');
    expect(mealPose(spec(dry), dry, null, false, 0, 0)[0]).toBe('sit');
    const full = mate({});
    expect(mealPose(spec(full), full, null, true, 0, 0)).toEqual(['sit', 0]);
  });
});
