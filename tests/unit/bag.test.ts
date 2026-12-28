import { describe, expect, it } from 'vitest';
import { cloneContent, CONTENT, trainedSave } from './helpers/content.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, replay, simulate } from '../../src/sim/headless.ts';
import { bagFull, bagPut, countOf, defaultSave, isJunk, stackSize } from '../../src/sim/player.ts';
import { bagRoom } from '../../src/sim/road.ts';
import { money, plainText } from '../../src/sim/text.ts';
import type { ClassId, Item } from '../../src/sim/types.ts';
import { townPages } from '../../src/sim/towns.ts';
import { homeFull } from '../../src/sim/zone.ts';
import { homeTown } from '../../src/sim/zone/walk.ts';

/*
 * Selling only at the inn: the loot nobody keeps waits in the bag (stacked), a full bag makes room or leaves
 * things behind, the innkeeper buys it all back at night before the restock, and « Vendre » works only there.
 */

const MIN = 60_000;
const I = CONFIG.zone.inn;

const heroGame = (seed: number, cls: ClassId = 'Guerrier', over: Record<string, unknown> = {}) => {
  const save = trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls });
  const g = new Game({ content: CONTENT, seed, save: { ...save, ...over } });
  g.settings.invitePolicy = 'none';
  return g;
};

function runUntil(g: Game, done: () => boolean, max = 5 * MIN): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > max) throw new Error(`still waiting (phase ${g.zone.phase}, step ${g.zone.outing})`);
    g.step();
  }
}

const chat = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));

/**
 * The world's vendor trash: a gray template that stacks (Prowler Teeth…), one of its own for each name a
 * test gives (two names never share a stack), its price set by the test.
 */
const GRAYS = Object.values(CONTENT.items).filter((it) => it.quality === 'gray' && !it.slot && (it.stack ?? 1) >= 10 && !['Prowler Teeth', 'Broken Boar Tusk'].includes(it.name)).map((it) => it.id!);
const grayOf = new Map<string, string>();
const trash = (name: string, price: number): Item => {
  if (!grayOf.has(name)) grayOf.set(name, GRAYS[grayOf.size]);
  // The template takes the name too: a loaded bag reads its items' names from the world.
  const t = CONTENT.items[grayOf.get(name)!];
  t.name = name;
  return { ...structuredClone(t), price };
};
/** A trade good of the world: Linen Cloth, whose template stacks to 20. */
const linen = (): Item => structuredClone(CONTENT.items['item:2589']);
/** A ring the warrior keeps: for a later level. */
const keeper = (name: string, price = 1): Item => ({ name, quality: 'green', kind: 'ring', slot: 'ring', use: ['Guerrier'], level: 30, req: 30, price, stats: [{ stat: 'Force', v: 14 }, { stat: 'Endurance', v: 10 }] });
/** A ring no warrior can wear: junk. */
const foreign = (name: string, price = 50): Item => ({ name, quality: 'white', kind: 'ring', slot: 'ring', use: ['Mage'], level: 1, price, stats: [] });

describe('what waits for the innkeeper', () => {
  it('junk is what the class can’t use or what is no better than the worn items; items for a later level stay', () => {
    const g = heroGame(1);
    expect(isJunk(g, trash('Croc ébréché', 10))).toBe(true);
    expect(isJunk(g, linen())).toBe(true);
    expect(isJunk(g, foreign('Anneau de mage'))).toBe(true);
    expect(isJunk(g, keeper('Anneau du futur'))).toBe(false);
  });

  it('a fight’s trash goes into the bag, and its gold only comes at the inn', () => {
    const g = heroGame(2, 'Guerrier', { gold: 0 });
    const lines: string[] = [];
    let gold = 0;
    runUntil(g, () => {
      lines.push(...chat(g));
      // Coins and quest money only: the trash isn't sold on the road.
      gold = g.player.gold;
      return g.player.bag.some((it) => it.quality === 'gray' && it.kind !== 'quest');
    });
    expect(lines.some((l) => l.startsWith('Tu ramasses '))).toBe(true);
    expect(lines.some((l) => l.startsWith('Tu revends'))).toBe(false);
    const value = g.player.bag.filter((it) => isJunk(g, it)).reduce((s, it) => s + it.price * countOf(it), 0);
    g.dispatch({ type: 'setInnShop', on: false });
    g.dispatch({ type: 'hearth' });
    // (An earlier night may have been: wait for this one.)
    runUntil(g, () => g.zone.phase === 'inn', 2 * MIN);
    runUntil(g, () => g.zone.shopDone, 2 * MIN);
    expect(chat(g).some((l) => l.startsWith('L’aubergiste te rachète ton butin : '))).toBe(true);
    expect(g.player.bag.some((it) => isJunk(g, it))).toBe(false);
    expect(g.player.gold).toBe(gold + value - g.zone.spent);
  });

  it('with no gold, the night’s sale still buys the supplies', () => {
    const bag = [{ ...trash('Croc ébréché', 40), count: 10 }];
    const g = heroGame(3, 'Guerrier', { gold: 0, bag, supplies: { food: 0, drink: 0 }, restock: { food: 5, drink: 0 } });
    Object.assign(g.zone, { phase: 'inn', t: I.hearthMs + I.stayMs * I.shopAt - 5 * CONFIG.tickMs, shopDone: false });
    runUntil(g, () => g.zone.shopDone);
    expect(g.player.supplies.food).toBe(5);
    expect(g.player.gold).toBe(400 - g.zone.spent);
    expect(g.player.bag).toHaveLength(0);
  });

  it('the night’s sale names each item it buys back in the chat, two stacks of one item as one', () => {
    const bag = [{ ...linen(), count: 20 }, foreign('Anneau de mage', 50), { ...linen(), count: 5 }, keeper('Anneau du futur')];
    const g = heroGame(7, 'Guerrier', { bag, restock: { food: 0, drink: 0 } });
    g.settings.innShop = false;
    Object.assign(g.zone, { phase: 'inn', t: I.hearthMs + I.stayMs * I.shopAt - 5 * CONFIG.tickMs, shopDone: false });
    g.takeEvents();
    runUntil(g, () => g.zone.shopDone);
    const lines = g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs] : []));
    const sale = lines.find((s) => plainText(s).startsWith('L’aubergiste te rachète'))!;
    expect(plainText(sale)).toBe(`L’aubergiste te rachète ton butin : [Linen Cloth] ×25 et [Anneau de mage] (${money(25 * linen().price + 50)}).`);
    // The link is the 25 sold, for its tooltip's price.
    expect(sale.flatMap((s) => (typeof s === 'string' ? [] : [countOf(s.item)]))).toEqual([25, 1]);
    expect(g.player.bag.map((it) => it.name)).toEqual(['Anneau du futur']);
  });
});

describe('stacks', () => {
  it('a template stacks to its size, then spills into a new slot; gear never stacks', () => {
    const g = heroGame(4);
    expect(stackSize(g, linen())).toBe(20);
    expect(bagPut(g, linen(), 15)).toBe(0);
    expect(bagPut(g, linen(), 10)).toBe(0);
    expect(g.player.bag.map(countOf)).toEqual([20, 5]);
    bagPut(g, keeper('Anneau'));
    bagPut(g, keeper('Anneau'));
    expect(g.player.bag).toHaveLength(4);
    expect(stackSize(g, keeper('Anneau'))).toBe(1);
  });

  it('a gray stacks by its template, to the template’s size', () => {
    const g = heroGame(5);
    // Prowler Teeth stack to 10, a Broken Boar Tusk to 5.
    const teeth = (): Item => structuredClone(CONTENT.items['item:777']);
    const tusk = (): Item => structuredClone(CONTENT.items['item:3171']);
    expect([stackSize(g, teeth()), stackSize(g, tusk())]).toEqual([10, 5]);
    bagPut(g, teeth());
    bagPut(g, teeth(), 3);
    bagPut(g, tusk());
    expect(g.player.bag.map((it) => [it.name, countOf(it), it.price])).toEqual([['Prowler Teeth', 4, 21], ['Broken Boar Tusk', 1, 6]]);
    expect(bagPut(g, teeth(), 7)).toBe(0);
    expect(g.player.bag.map(countOf)).toEqual([10, 1, 1]);
  });
});

describe('a full bag', () => {
  /** A warrior's 13 free slots, each a different trash at 10, 11 … 22 copper. */
  const full = () => {
    const g = heroGame(6, 'Guerrier', { bag: Array.from({ length: 13 }, (_, i) => trash(`Débris ${i}`, 10 + i)) });
    expect(bagRoom(g)).toBe(13);
    expect(bagFull(g)).toBe(true);
    chat(g);
    return g;
  };

  it('throws away the cheapest junk for something worth more', () => {
    const g = full();
    expect(bagPut(g, trash('Gemme fêlée', 50))).toBe(0);
    expect(g.player.bag.map((it) => it.name)).toContain('Gemme fêlée');
    expect(g.player.bag.map((it) => it.name)).not.toContain('Débris 0');
    expect(chat(g)).toContain('Sac plein : tu jettes Débris 0 pour prendre Gemme fêlée.');
  });

  it('leaves behind what is worth no more than the cheapest junk', () => {
    const g = full();
    expect(bagPut(g, trash('Caillou', 5), 2)).toBe(2);
    expect(g.player.bag).toHaveLength(13);
    expect(chat(g)).toContain('Sac plein : tu laisses Caillou ×2.');
  });

  it('something the hero keeps beats any junk; a bag of keepers leaves even costly junk behind', () => {
    const g = full();
    expect(bagPut(g, keeper('Anneau du futur', 1))).toBe(0);
    expect(g.player.bag.map((it) => it.name)).toContain('Anneau du futur');
    const kept = heroGame(7, 'Guerrier', { bag: Array.from({ length: 13 }, (_, i) => keeper(`Anneau ${i}`)) });
    expect(bagPut(kept, trash('Gemme', 10_000))).toBe(1);
  });

  it('still tops up a stack with room', () => {
    const g = full();
    g.player.bag[5] = { ...linen(), count: 18 };
    expect(bagPut(g, linen(), 2)).toBe(0);
    expect(countOf(g.player.bag[5])).toBe(20);
  });
});

describe('selling by hand', () => {
  it('only to the innkeeper, while the window is open; a stack sells whole', () => {
    const g = heroGame(8, 'Guerrier', { gold: 0, bag: [{ ...trash('Croc ébréché', 7), count: 3 }] });
    expect(g.dispatch({ type: 'sell', bagIndex: 0 })).toBe(false);
    expect(g.player.gold).toBe(0);
    expect(chat(g)).toContain('L’aubergiste n’est pas là : on lui vend son butin à l’auberge.');
    g.zone.shop = { t: 0 };
    expect(g.dispatch({ type: 'sell', bagIndex: 0 })).toBe(true);
    expect(g.player.gold).toBe(21);
    expect(g.player.bag).toHaveLength(0);
  });
});

describe('« Rentrer quand le sac est plein »', () => {
  const fullAt = (on: boolean, bag: Item[]) => {
    const g = heroGame(9, 'Guerrier', { bag, hearthWhenFull: on });
    Object.assign(g.zone, { phase: 'wait', t: 0 });
    chat(g);
    g.step();
    return g;
  };
  const junk = () => Array.from({ length: 13 }, (_, i) => trash(`Débris ${i}`, 10 + i));

  it('on by default (#481, a route has no length to end it); off: the outing goes on', () => {
    expect(heroGame(9).player.hearthWhenFull).toBe(true);
    expect(fullAt(false, junk()).zone.phase).toBe('wait');
  });

  it('on: home by hearthstone once the bag is full of junk', () => {
    const g = fullAt(true, junk());
    expect(g.zone.phase).toBe('inn');
    expect(chat(g).some((l) => l.startsWith('Sac plein : tu utilises ta pierre de foyer pour rentrer à '))).toBe(true);
  });

  it('a bag full of what the hero keeps doesn’t send them home: the inn wouldn’t empty it', () => {
    const g = fullAt(true, Array.from({ length: 13 }, (_, i) => keeper(`Anneau ${i}`)));
    expect(homeFull(g)).toBe(false);
    expect(g.zone.phase).toBe('wait');
  });

  /** An orc of 45 at the Horde's Thorium Point, where nobody buys, his bag full of junk. */
  const thorium = (content = CONTENT): Game => {
    const save = trainedSave(content, { name: 'Testeur', race: 'orc', cls: 'Guerrier' });
    const g = new Game({ content, seed: 9, save: { ...save, level: 45, zone: 'zone:51', gold: 100_000, bag: junk() } });
    g.settings.invitePolicy = 'none';
    return g;
  };

  it('where nobody buys, the night is spent at the nearest town that does (#630: the Horde\'s Thorium Point, 635 nights an hour with the same full bag)', () => {
    const g = thorium();
    const home = homeTown(g)!;
    expect(townPages(g, home).some((p) => ['inn', 'merchant', 'forge'].includes(p))).toBe(false);
    runUntil(g, () => g.zone.phase === 'inn');
    expect(g.zone.town).not.toBe(home.id);
    expect(g.zone.trainMs).toBeGreaterThan(0);
    runUntil(g, () => g.zone.phase !== 'inn', 60 * MIN);
    expect(g.player.zone).toBe('zone:51');
    expect(homeFull(g)).toBe(false);
  });

  it('a night that could not empty it is not asked again before a step is played (#630)', () => {
    const content = cloneContent();
    // (Nobody buys anywhere.)
    for (const z of content.zones) for (const p of z.people ?? []) p.roles = p.roles.filter((r) => r === 'flight');
    const g = thorium(content);
    runUntil(g, () => g.zone.phase === 'inn');
    runUntil(g, () => g.zone.phase !== 'inn', 60 * MIN);
    expect(homeFull(g)).toBe(true);
    const done = g.zone.outing;
    runUntil(g, () => g.zone.outing > done || g.zone.phase === 'inn', 60 * MIN);
    expect(g.zone.phase).not.toBe('inn');
  });
});

describe('the save', () => {
  it('keeps stacks and the setting; an older save has the default, on', () => {
    const g = heroGame(10, 'Guerrier', { bag: [{ ...linen(), count: 7 }], hearthWhenFull: false });
    const s = sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player))), defaultSave(CONTENT));
    expect(s.hearthWhenFull).toBe(false);
    expect(s.bag[0].count).toBe(7);
    const odd = sanitizeV4({ ...toSave(g.player), bag: [{ ...linen(), count: 1e9 }, { ...linen(), count: -3 }], hearthWhenFull: 'x' }, defaultSave(CONTENT));
    expect(odd.bag.map((it) => it.count)).toEqual([CONFIG.bag.maxCount, undefined]);
    expect(odd.hearthWhenFull).toBe(true);
  });
});

describe('the bag replays', () => {
  it('a journal with the setting and a sale', () => {
    const save = trainedSave(CONTENT, { name: 'Testeur', race: 'orc', cls: 'Guerrier' });
    const g = new Game({ content: CONTENT, seed: 14, save: { ...save } });
    g.dispatch({ type: 'setInvitePolicy', policy: 'none' });
    g.dispatch({ type: 'setHearthWhenFull', on: true });
    simulate(g, 30_000);
    g.dispatch({ type: 'hearth' });
    for (let t = 0; t < 2 * MIN && !g.zone.shop; t += CONFIG.tickMs) g.step();
    if (g.player.bag.length) g.dispatch({ type: 'sell', bagIndex: 0 });
    g.dispatch({ type: 'closeShop' });
    simulate(g, 3 * MIN);
    const again = replay({ seed: 14, content: CONTENT, save: { ...save } }, g.journal, g.tick);
    expect(fingerprint(again)).toBe(fingerprint(g));
  });
});
