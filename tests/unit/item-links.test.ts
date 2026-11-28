import { describe, expect, it } from 'vitest';
import { fill } from '../../src/content/index.ts';
import { restock, tierItem, tierRef, tiersOf } from '../../src/sim/road.ts';
import { commaSegs, itemInLine, msg, plainText, type Seg } from '../../src/sim/text.ts';
import { CONTENT, game } from './helpers/content.ts';

/* The chat's lines keep the items they name as references: the UI turns them into links to the item's card (ui/item-card.ts). */

const items = (segs: readonly Seg[]): string[] => segs.flatMap((s) => (typeof s === 'string' ? [] : [s.item.id!]));

describe('an item named in a chat line', () => {
  const bread = tierItem(CONTENT, tiersOf(CONTENT, 'food')[0])!;

  it('every supply tier is a world item', () => {
    for (const k of ['food', 'drink', 'potion'] as const) for (const t of tiersOf(CONTENT, k)) expect(tierItem(CONTENT, t)?.name).toBe(t.name);
  });

  it('a conjured tier has no item: its line says its name', () => {
    const conjured = { level: 1, name: 'Conjured Muffin' };
    expect(tierItem(CONTENT, conjured)).toBeUndefined();
    expect(msg`Tu invoques 2 × ${tierRef(CONTENT, conjured)}.`).toEqual(['Tu invoques 2 × Conjured Muffin.']);
    expect(msg`${tierRef(CONTENT, tiersOf(CONTENT, 'food')[0])}`).toEqual([{ item: bread }]);
  });

  it('a bark’s {item} is a link, wherever it stands and however many times', () => {
    const line = fill('{who} : {item} ou {item} ?', { who: 'Zed' });
    expect(itemInLine(line, bread)).toEqual(['Zed : ', { item: bread }, ' ou ', { item: bread }, ' ?']);
    expect(itemInLine('{item}', bread)).toEqual([{ item: bread }]);
    expect(itemInLine('ninja…', bread)).toEqual(['ninja…']);
  });

  it('parts joined by commas keep their items', () => {
    const segs = commaSegs([msg`2 × ${bread}`, msg`3 × ${bread}`]);
    expect(plainText(segs)).toBe(`2 × [${bread.name}], 3 × [${bread.name}]`);
    expect(items(segs)).toEqual([bread.id, bread.id]);
  });

  it('the night’s restock links what it buys', () => {
    const g = game(1);
    g.player.gold = 100_000;
    g.player.restock.food = 4;
    g.player.supplies.food = 0;
    g.takeEvents();
    restock(g, ['food']);
    const line = g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs] : [])).find((s) => plainText(s).startsWith('Tu achètes à l’aubergiste'));
    expect(items(line!)).toEqual([bread.id]);
  });
});
