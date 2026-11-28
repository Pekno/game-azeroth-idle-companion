import { describe, expect, it } from 'vitest';
import { CONTENT } from './helpers/content.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { bestSlot, isUpgrade, roleFit } from '../../src/sim/items.ts';
import { itemValue, weightsAt, wornHit } from '../../src/sim/item-value.ts';
import { generateGear, wornItems } from '../../src/sim/mate-gear.ts';
import type { Item } from '../../src/sim/types.ts';

/*
 * Pawn's sum (item-value.ts): an item is worth its stats and equip effects times the spec's weights (CONFIG.weights, measured by
 * `npm run gear:weights`); a stat past a cap counts no more; one rule for the hero's upgrades and for the people's gear.
 */

const piece = (over: Partial<Item>): Item => ({
  name: 'Pièce du test', quality: 'blue', kind: 'chest', slot: 'chest', type: 'Tissu', use: [], level: 60, price: 10, stats: [], ...over,
});

type Row = { main: string; hit: number; spellHit: number; w: Record<string, number> };

describe('the weights table', () => {
  it('holds every class in every role the game plays, in every bracket, the main stat at 1, hit capped', () => {
    for (const [cls, def] of Object.entries(CONTENT.classes)) {
      if (!def.hero) continue;
      for (const role of def.hero.roles) {
        const spec = (CONFIG.weights.specs as unknown as Record<string, Record<number, Row>>)[`${cls}:${role}`];
        expect(spec, `${cls}:${role}`).toBeTruthy();
        for (const b of CONFIG.weights.brackets) {
          const row = spec[b];
          expect(row, `${cls}:${role}:${b}`).toBeTruthy();
          expect(row.w[row.main], `${cls}:${role}:${b} main`).toBe(1);
          expect(row.hit).toBeGreaterThanOrEqual(0);
          expect(row.hit).toBeLessThanOrEqual(14);
          for (const v of Object.values(row.w)) expect(v).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });

  it('interpolates between two brackets and keeps the end brackets', () => {
    const lo = weightsAt('Mage', 'dps', 40).w.spellCrit;
    const hi = weightsAt('Mage', 'dps', 50).w.spellCrit;
    const mid = weightsAt('Mage', 'dps', 45).w.spellCrit;
    expect(mid).toBeCloseTo((lo + hi) / 2, 6);
    expect(weightsAt('Mage', 'dps', 3).w.int).toBe(weightsAt('Mage', 'dps', 10).w.int);
  });
});

describe('itemValue', () => {
  it('a mage prefers the spell power piece to an equal-level Intellect and Spirit one', () => {
    const power = piece({ name: 'Couronne de puissance', slot: 'head', stats: [{ stat: 'Intelligence', v: 14 }], combat: { sp: 30 } });
    const priest = piece({ name: 'Couronne de prêtre', slot: 'head', stats: [{ stat: 'Intelligence', v: 14 }, { stat: 'Esprit', v: 12 }] });
    expect(itemValue(power, 'Mage', 'dps', 60)).toBeGreaterThan(itemValue(priest, 'Mage', 'dps', 60));
    const p = { cls: 'Mage' as const, role: 'dps' as const, level: 60, equipment: { head: priest } };
    expect(isUpgrade(p, power, CONTENT)).toBe(true);
    expect(bestSlot(p, power, CONTENT)!.gain).toBeGreaterThan(0);
  });

  it('a priest healer prefers healing and mana per 5 s to spell damage', () => {
    const heals = piece({ stats: [{ stat: 'Intelligence', v: 10 }], combat: { healing: 40, mp5: 6 } });
    const damage = piece({ stats: [{ stat: 'Intelligence', v: 10 }], combat: { sp: 40 } });
    expect(itemValue(heals, 'Prêtre', 'heal', 60)).toBeGreaterThan(itemValue(damage, 'Prêtre', 'heal', 60));
  });

  it('a warrior takes the weapon with more damage a second', () => {
    const slow = piece({ slot: 'weapon', kind: 'sword', hand: 'two', type: 'Épée', dmg: { min: 150, max: 250, speed: 3.4 } });
    const fast = piece({ slot: 'weapon', kind: 'sword', hand: 'two', type: 'Épée', dmg: { min: 190, max: 290, speed: 3.4 } });
    expect(itemValue(fast, 'Guerrier', 'dps', 60)).toBeGreaterThan(itemValue(slow, 'Guerrier', 'dps', 60));
  });

  it('hit stops counting past the cap the rest of the gear leaves', () => {
    const hit = piece({ slot: 'ring', combat: { hit: 2 } });
    const cap = weightsAt('Voleur', 'dps', 60).hit;
    expect(cap).toBeGreaterThan(2);
    const bare = itemValue(hit, 'Voleur', 'dps', 60, { hit: 0, spellHit: 0 });
    expect(bare).toBeGreaterThan(0);
    // Already at the cap: more hit is worth nothing; one point short: one of its two points counts.
    // (The item level's tie-break, 0.001 a level, is all that is left of it.)
    expect(itemValue(hit, 'Voleur', 'dps', 60, { hit: cap, spellHit: 0 })).toBeLessThan(0.1);
    expect(itemValue(hit, 'Voleur', 'dps', 60, { hit: cap - 1, spellHit: 0 })).toBeCloseTo(bare / 2, 1);
    expect(wornHit({ ring: hit, ring2: hit, head: piece({}) }, ['ring2'])).toEqual({ hit: 2, spellHit: 0 });
  });

  it('a stat the spec does not weigh adds nothing, and Stamina never weighs less than the floor', () => {
    const str = piece({ stats: [{ stat: 'Force', v: 30 }] });
    expect(itemValue(str, 'Mage', 'dps', 60)).toBeLessThan(0.1);
    expect(weightsAt('Mage', 'dps', 60).w.sta).toBeGreaterThanOrEqual(CONFIG.weights.staFloor);
  });

  it('is the one rule of the people: a stranger mage wears real spell power', () => {
    let sp = 0;
    const n = 20;
    for (let k = 0; k < n; k++) {
      const who = { name: `Mage ${k}`, cls: 'Mage' as const, role: 'dps' as const, level: 60 };
      for (const it of Object.values(wornItems(CONTENT, who, generateGear(CONTENT, who, 1.5)))) sp += (it.combat?.sp ?? 0) + Object.values(it.combat?.spBySchool ?? {}).reduce((a, b) => a + (b ?? 0), 0);
    }
    // (The Intellect-and-Spirit rule left a mage about 50.)
    expect(sp / n).toBeGreaterThan(80);
  });

  it('keeps the armor type as a fit factor: the heavier armor is whole, a lighter one costs a tank', () => {
    const robe = piece({ stats: [{ stat: 'Intelligence', v: 20 }], combat: { sp: 30 } });
    expect(roleFit(robe, CONTENT, 'Mage', 'dps', 60)).toBeGreaterThan(0.75);
    const leather = piece({ type: 'Cuir', stats: [{ stat: 'Force', v: 20 }, { stat: 'Endurance', v: 20 }] });
    const plate = { ...leather, type: 'Plaques' };
    expect(roleFit(plate, CONTENT, 'Guerrier', 'tank', 60)).toBeGreaterThan(roleFit(leather, CONTENT, 'Guerrier', 'tank', 60));
  });
});
