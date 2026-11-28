import { describe, expect, it } from 'vitest';
import type { Item } from '../../src/sim/types.ts';
import { itemFit } from '../../src/ui/tooltip.ts';
import { CONTENT, game } from './helpers/content.ts';

/*
 * The tooltip's fit line (ui/tooltip.ts itemFit, #103): an item nobody wears (a quest item, a trade good, junk) gets none, as
 * in the client, where it read « Ta classe ne peut pas le porter » (short label « Inutilisable »). Gear still gets its line.
 */

/** A world item by its name, as the bag holds it (its template with its id). */
function named(name: string): Item {
  const hit = Object.entries(CONTENT.items).find(([, t]) => t.name === name);
  if (!hit) throw new Error(`No world item named ${name}`);
  return { ...hit[1], id: hit[0] } as Item;
}

describe('the tooltip’s fit line', () => {
  const g = game(1);

  it('says nothing of an item with no equip slot', () => {
    // A quest item, a gray item sold to the innkeeper, a trade good.
    const items = [named('Red Burlap Bandana'), named('Broken Boar Tusk'), named('Linen Cloth')];
    expect(items.map((it) => [it.kind, it.quality, it.slot ?? null])).toEqual([
      ['quest', expect.any(String), null],
      ['junk', 'gray', null],
      ['junk', 'white', null],
    ]);
    for (const it of items) expect(itemFit(g, it), it.name).toBeNull();
  });

  it('still says how a piece of gear fits', () => {
    const worn = Object.values(g.player.equipment).find((x) => x)!;
    expect(itemFit(g, worn)?.[0]).toBe('Équipé');
    const other = { ...worn };
    expect(itemFit(g, other)).not.toBeNull();
  });
});
