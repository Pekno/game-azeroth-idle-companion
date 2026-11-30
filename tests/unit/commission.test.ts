import { describe, expect, it } from 'vitest';
import type { Content, LootRow } from '../../src/content/types.ts';
import { carriedCommission, commissionPlace, commissionPlaces, wornCommission } from '../../src/sim/commission.ts';
import { Game } from '../../src/sim/game.ts';
import { cloneContent, trainedSave } from './helpers/content.ts';

/*
 * Where the Argent Dawn Commission is wanted (#34): the places whose loot tables reach a row with a `wears` condition, found through refs,
 * ignoring a leaf under a `not`. The world still folds type 10 as `holds`, so the tests put their own conditions in a clone of it.
 */

const COMMISSION = 'item:12846';

interface Setup {
  content: Content;
  zone: string;
  dungeon: string;
}

/** A clone with `cond:c` = wears the commission, on a row of a ref'd table of one zone mob and of one dungeon pack's table. */
function setup(cond: string = 'cond:c', wrap: (c: string) => Content['conditions'] = (c) => ({ [c]: { wears: COMMISSION } })): Setup {
  const content = cloneContent();
  content.conditions = wrap(cond);
  const row: LootRow = { chance: 100, item: COMMISSION, cond };
  const zone = content.zones.find((z) => z.mobs.length)!;
  const mobTable = zone.mobs[0].loot;
  content.lootTables['test:ref'] = { rows: [row] };
  content.lootTables[mobTable] = { ...content.lootTables[mobTable], rows: [...(content.lootTables[mobTable]?.rows ?? []), { chance: 100, ref: 'test:ref' }] };
  const dungeon = content.dungeons.find((d) => d.packs.some((p) => p.mobs.length))!;
  const packTable = dungeon.packs.find((p) => p.mobs.length)!.mobs[0].loot;
  content.lootTables[packTable] = { ...content.lootTables[packTable], rows: [...(content.lootTables[packTable]?.rows ?? []), row] };
  return { content, zone: zone.id, dungeon: dungeon.id };
}

describe('commissionPlaces', () => {
  it('holds the zone (through a ref) and the dungeon (a pack) whose tables ask for a worn item, and nothing else', () => {
    const s = setup();
    expect([...commissionPlaces(s.content)].sort()).toEqual([s.zone, s.dungeon].sort());
  });

  it('counts nothing for the same row under a not, or for a held item', () => {
    const negated = setup('cond:c', (c) => ({ [c]: { not: { wears: COMMISSION } } }));
    expect(commissionPlaces(negated.content).size).toBe(0);
    const held = setup('cond:c', (c) => ({ [c]: { holds: COMMISSION, count: 1 } }));
    expect(commissionPlaces(held.content).size).toBe(0);
  });

  it('is the same object on a second call, and survives a ref cycle', () => {
    const s = setup();
    s.content.lootTables['test:ref'].rows!.push({ chance: 100, ref: 'test:ref' });
    expect(commissionPlaces(s.content)).toBe(commissionPlaces(s.content));
    expect(commissionPlaces(s.content).has(s.zone)).toBe(true);
  });
});

describe('the hero against it', () => {
  const game = (s: Setup, zone: string): Game => {
    const save = { ...trainedSave(s.content, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }) };
    const g = new Game({ seed: 3, content: s.content, save });
    g.player.zone = zone;
    return g;
  };

  it('commissionPlace follows the zone the hero quests in', () => {
    const s = setup();
    expect(commissionPlace(game(s, s.zone))).toBe(true);
    expect(commissionPlace(game(s, s.content.zones.find((z) => z.id !== s.zone)!.id))).toBe(false);
  });

  it('wornCommission and carriedCommission tell the slot and the bag', () => {
    const s = setup();
    const g = game(s, s.zone);
    const it = { ...g.content.items[COMMISSION] } as never;
    expect(wornCommission(g)).toBeNull();
    expect(carriedCommission(g)).toBeNull();
    g.player.bag.push(it);
    expect(carriedCommission(g)).toBe(it);
    g.player.bag.length = 0;
    g.player.equipment.trinket2 = it;
    expect(wornCommission(g)).toBe('trinket2');
    expect(carriedCommission(g)).toBeNull();
  });
});
