import { describe, expect, it } from 'vitest';
import { CONTENT, bagNamed, bigBags, trainedSave } from './helpers/content.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { bagBlock, bagCells, bagGain, bagPrice, bagsNews, isBag, merchantBags, wearBag, wornBags } from '../../src/sim/bags.ts';
import { CONFIG } from '../../src/sim/config.ts';
import type { SimEvent } from '../../src/sim/events.ts';
import { Game } from '../../src/sim/game.ts';
import { autopilot, fingerprint, replay, simulate } from '../../src/sim/headless.ts';
import { openLoot, settleLoot } from '../../src/sim/loot-window.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { beginCatchUp, endCatchUp, playCatchUp } from '../../src/sim/offline.ts';
import { addBag, bagFull, bagPut, defaultSave, innSale, isJunk, isUp, wearable } from '../../src/sim/player.ts';
import { pricedFor } from '../../src/sim/rep.ts';
import { bagRoom, potionReserve } from '../../src/sim/road.ts';
import { money } from '../../src/sim/text.ts';
import type { ClassId, Item, Mate } from '../../src/sim/types.ts';
import { corpseLoot, type Pickup } from '../../src/sim/zone.ts';

/*
 * The bag slots (CONFIG.bags, sim/bags.ts): the room the worn bags add, a bag looted or rewarded worn at once (even into a full
 * bag) by « Équiper les améliorations », replacing the smallest, the options and the junk, the Town's goods vendor (« Acheter »,
 * the old bag sold back, the news), the hero's Need in a group, the lever (0 slots is the game before the bags) and the replay.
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

const lines = (ev: readonly SimEvent[]): string[] => ev.flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));
const chat = (g: Game): string[] => lines(g.takeEvents());

/** The Town window open (the vendor sells only there, like the innkeeper and the stables). */
const atTown = (g: Game) => {
  g.zone.shop = { t: 0 };
};

/** A ring the warrior keeps (for a later level): never junk, one cell of the bag. */
const keeper = (name: string, price = 1): Item => ({ name, quality: 'green', kind: 'ring', slot: 'ring', use: ['Guerrier'], level: 30, req: 30, price, stats: [{ stat: 'Force', v: 5 }] });
const keepers = (n: number): Item[] => Array.from({ length: n }, (_, i) => keeper(`Anneau ${i}`));

/** The vendor's bags (World.merchant), by their ids: 6, 8, 10 and 12 cells. */
const POUCH = 'item:4496';
const SATCHEL = 'item:4498';
const HEAVY = 'item:4497';
const SACK = 'item:4499';

/** Every slot of the game's bags worn with the same bag. */
const wearing = (name: string): Item[] => Array.from({ length: CONFIG.bags.slots }, () => bagNamed(name));

describe('the room', () => {
  it('is the backpack’s cells and the worn bags’, less the stone’s and the supplies’ (3 for a warrior, 5 for a druid: the mana potion takes a cell)', () => {
    const worn = [bagNamed('Small Red Pouch'), null, bagNamed('Large Red Sack'), null];
    for (const [cls, road] of [['Guerrier', 3], ['Druide', 5]] as const) {
      const bare = heroGame(1, cls);
      expect(bare.player.bags).toEqual(Array(CONFIG.bags.slots).fill(null));
      expect(bagCells(bare)).toBe(0);
      expect(bagRoom(bare)).toBe(CONFIG.player.bagSize - road);
      const g = heroGame(1, cls, { bags: worn });
      expect(wornBags(g).map((b) => b.name)).toEqual(['Small Red Pouch', 'Large Red Sack']);
      expect(bagCells(g)).toBe(16);
      expect(bagRoom(g)).toBe(CONFIG.player.bagSize + 16 - road);
    }
  });

  it('a bag is an item of kind bag with its cells; the gain is its cells less the smallest worn, all of them while a slot is empty', () => {
    const g = heroGame(2);
    const pouch = bagNamed('Small Red Pouch');
    expect([isBag(pouch), isBag(keeper('Anneau'))]).toEqual([true, false]);
    expect(bagGain(g, keeper('Anneau'))).toBeNull();
    expect(bagGain(g, pouch)).toBe(6);
    g.player.bags = [bagNamed('Red Leather Bag'), bagNamed('Red Leather Bag'), bagNamed('Red Leather Bag'), null];
    expect(bagGain(g, pouch)).toBe(6);
    g.player.bags = wearing('Red Leather Bag');
    expect([pouch, bagNamed('Green Leather Bag'), bagNamed('Large Red Sack')].map((b) => bagGain(g, b))).toEqual([-2, 0, 2]);
  });

  it('a worn bag is healed from the world and the ones that are not bags are dropped (createPlayer)', () => {
    const ring = keeper('Anneau');
    const g = heroGame(3, 'Guerrier', { bags: [{ ...bagNamed('Small Red Pouch'), slots: 99 }, ring, null] });
    // Three entries for four slots: the cells are the template’s, a ring is no bag, the last place is empty.
    expect(g.player.bags).toHaveLength(CONFIG.bags.slots);
    expect(g.player.bags.map((b) => b && [b.name, b.slots])).toEqual([['Small Red Pouch', 6], null, null, null]);
  });
});

describe('a bag looted', () => {
  it('is put on at once, into a full bag too: it needs no cell, it adds some', () => {
    const g = heroGame(4, 'Guerrier', { bag: keepers(13) });
    expect(bagFull(g)).toBe(true);
    chat(g);
    expect(bagPut(g, bagNamed('Small Red Pouch'))).toBe(0);
    const ev = g.takeEvents();
    expect(g.player.bags[0]).toMatchObject({ name: 'Small Red Pouch', slots: 6 });
    expect(g.player.bag).toHaveLength(13);
    expect(bagFull(g)).toBe(false);
    expect(lines(ev)).toContain('Tu équipes Small Red Pouch : +6 emplacements (22 en tout).');
    expect(ev).toContainEqual({ type: 'bagWorn', item: expect.objectContaining({ name: 'Small Red Pouch' }) });
  });

  it('through the loot window’s row (a click), « Tout ramasser » and the rule when its time is up', () => {
    const g = heroGame(5, 'Guerrier', { bag: keepers(13) });
    expect(openLoot(g, 'Coffre', 'chest', 0, [{ it: bagNamed('Small Red Pouch'), count: 1 }, { it: bagNamed('Red Leather Bag'), count: 1 }])).toBe(true);
    expect(g.dispatch({ type: 'loot', i: 0 })).toBe(true);
    expect(g.player.bags.map((b) => b?.name ?? null)).toEqual(['Small Red Pouch', null, null, null]);
    g.dispatch({ type: 'lootAll' });
    expect(g.loot).toBeNull();
    expect(g.player.bags.map((b) => b?.name ?? null)).toEqual(['Small Red Pouch', 'Red Leather Bag', null, null]);
    expect(g.player.bag).toHaveLength(13);
    // « Seulement l’utile »: the bag that adds cells is kept, the one that adds none is left on the corpse.
    g.player.bags = wearing('Red Leather Bag');
    g.dispatch({ type: 'setLootPolicy', policy: 'keep' });
    openLoot(g, 'Coffre', 'chest', 0, [{ it: bagNamed('Large Red Sack'), count: 1 }, { it: bagNamed('Small Red Pouch'), count: 1 }]);
    chat(g);
    settleLoot(g);
    expect(g.player.bags[0]!.name).toBe('Large Red Sack');
    expect(g.player.bag.map((it) => it.name)).not.toContain('Small Red Pouch');
    expect(chat(g)).toContain('Tu laisses Small Red Pouch.');
  });

  it('a quest’s reward (addBag) is put on too, and the item is announced', () => {
    const g = heroGame(6);
    chat(g);
    expect(addBag(g, bagNamed('Handmade Leather Bag'))).toBe(true);
    const ev = g.takeEvents();
    expect(g.player.bags[0]!.name).toBe('Handmade Leather Bag');
    expect(g.player.bag).toHaveLength(0);
    expect(ev.map((e) => e.type)).toEqual(expect.arrayContaining(['bagWorn', 'item']));
  });

  it('takes the place of the smallest worn bag, which goes into the bag as junk, bought back by the innkeeper at night', () => {
    const g = heroGame(7, 'Guerrier', { bags: [bagNamed('Small Red Pouch'), bagNamed('Small Red Pouch'), bagNamed('Red Leather Bag'), bagNamed('Large Red Sack')] });
    chat(g);
    expect(bagRoom(g)).toBe(13 + 30);
    expect(bagPut(g, bagNamed('Troll-hide Bag'))).toBe(0);
    expect(g.player.bags.map((b) => b!.name)).toEqual(['Troll-hide Bag', 'Small Red Pouch', 'Red Leather Bag', 'Large Red Sack']);
    expect(chat(g)).toContain('Tu équipes Troll-hide Bag : +8 emplacements (54 en tout).');
    expect(bagRoom(g)).toBe(13 + 38);
    const old = g.player.bag[0];
    expect(old.name).toBe('Small Red Pouch');
    expect(isJunk(g, old)).toBe(true);
    const gold = g.player.gold;
    expect(innSale(g)).toEqual({ n: 1, copper: old.price });
    expect(g.player.gold).toBe(gold + old.price);
    expect(g.player.bag).toHaveLength(0);
  });

  it('two of them at once (a row’s count) are worn one at a time; a bag no bigger takes a cell and is junk', () => {
    const g = heroGame(8, 'Guerrier', { bags: [null, null, bagNamed('Red Leather Bag'), bagNamed('Red Leather Bag')] });
    expect(bagPut(g, bagNamed('Small Red Pouch'), 3)).toBe(0);
    // Two empty slots took two of the three; the third is not bigger than the smallest worn (6): a cell, junk.
    expect(g.player.bags.map((b) => b!.slots)).toEqual([6, 6, 8, 8]);
    expect(g.player.bag.map((it) => it.name)).toEqual(['Small Red Pouch']);
    expect(isJunk(g, g.player.bag[0])).toBe(true);
    expect(isUp(g, g.player.bag[0])).toBe(false);
    // As big as the smallest is no bigger either.
    expect(bagGain(g, bagNamed('Small Red Pouch'))).toBe(0);
    expect(wearBag(g, bagNamed('Small Red Pouch'))).toBeNull();
    expect(g.player.bags.map((b) => b!.slots)).toEqual([6, 6, 8, 8]);
  });
});

describe('« Équiper les améliorations » off', () => {
  it('a bag that adds cells waits in the bag, kept and an upgrade, until « Équiper »', () => {
    const g = heroGame(9);
    g.dispatch({ type: 'setAutoEquip', on: false });
    const pouch = bagNamed('Small Red Pouch');
    expect(bagPut(g, pouch)).toBe(0);
    expect(g.player.bags.every((b) => b === null)).toBe(true);
    const waiting = g.player.bag[0];
    expect(waiting.name).toBe('Small Red Pouch');
    expect([isJunk(g, waiting), isUp(g, waiting), wearable(g, waiting)]).toEqual([false, true, true]);
    expect(innSale(g).n).toBe(0);
    chat(g);
    g.dispatch({ type: 'equip', bagIndex: 0 });
    expect(g.player.bags[0]).toMatchObject({ name: 'Small Red Pouch' });
    expect(g.player.bag).toHaveLength(0);
    expect(chat(g)).toContain('Tu équipes Small Red Pouch : +6 emplacements (22 en tout).');
  });

  it('« Équiper » on a bag that adds nothing says so', () => {
    const g = heroGame(10, 'Guerrier', { bags: wearing('Red Leather Bag'), autoEquip: false });
    bagPut(g, bagNamed('Small Red Pouch'));
    expect(g.player.bag).toHaveLength(1);
    expect(wearable(g, g.player.bag[0])).toBe(false);
    chat(g);
    g.dispatch({ type: 'equip', bagIndex: 0 });
    expect(chat(g)).toContain('Tes sacs sont déjà aussi grands.');
    expect(g.player.bag).toHaveLength(1);
  });
});

describe('the Town’s goods vendor', () => {
  it('sells the world’s bags, fewest cells first, at the hero’s reputation rank price, and no other', () => {
    const g = heroGame(11, 'Guerrier', { gold: 1_000_000 });
    expect(merchantBags(g).map((b) => [b.id, b.price])).toEqual(CONTENT.merchant.bags.map((b) => [b.item, b.price]));
    expect(merchantBags(g).map((b) => b.item.slots)).toEqual([6, 8, 10, 12]);
    g.player.rep = 95;
    expect(bagPrice(g, POUCH)).toBe(pricedFor(g, 500));
    expect(bagPrice(g, POUCH)).toBe(400);
    expect(bagPrice(g, 'item:805')).toBe(0);
  });

  it('refuses a bag he does not sell, one that adds nothing, one the hero cannot pay, and anything away from the Town', () => {
    const g = heroGame(12, 'Guerrier', { gold: 100 });
    expect(bagBlock(g, 'item:805')).toBe('Le marchand ne vend pas cet objet.');
    expect(bagBlock(g, POUCH)).toBe(`Il te faut ${money(500)}.`);
    g.player.gold = 10_000;
    expect(bagBlock(g, POUCH)).toBe('Le marchand est en ville : passe la nuit à l’auberge.');
    chat(g);
    expect(g.dispatch({ type: 'buyBag', item: POUCH })).toBe(false);
    expect(chat(g)).toEqual(['Le marchand est en ville : passe la nuit à l’auberge.']);
    expect(g.player.gold).toBe(10_000);
    atTown(g);
    expect(bagBlock(g, POUCH)).toBeNull();
    g.player.bags = bigBags();
    expect(bagBlock(g, POUCH)).toBe('Tes sacs sont déjà aussi grands.');
    expect(g.dispatch({ type: 'buyBag', item: POUCH })).toBe(false);
    expect(g.player.gold).toBe(10_000);
    expect(g.player.bags.map((b) => b!.name)).toEqual(Array(CONFIG.bags.slots).fill('Onyxia Hide Backpack'));
  });

  it('a bag bought is worn at once, even with « Équiper les améliorations » off: the gold paid at the rank’s rate, the loot log', () => {
    const g = heroGame(13, 'Guerrier', { gold: 10_000, autoEquip: false });
    g.player.rep = 95;
    atTown(g);
    chat(g);
    expect(g.dispatch({ type: 'buyBag', item: POUCH })).toBe(true);
    expect(g.player.gold).toBe(10_000 - 400);
    expect(g.player.bags[0]).toMatchObject({ id: POUCH, name: 'Small Brown Pouch', slots: 6 });
    expect(g.player.bag).toHaveLength(0);
    expect(bagRoom(g)).toBe(13 + 6);
    expect(chat(g)).toEqual([`Tu achètes Small Brown Pouch (${money(400)}).`, 'Tu équipes Small Brown Pouch : +6 emplacements (22 en tout).']);
    expect(g.lootLog[0]).toMatchObject({ who: 'Toi', how: 'Marchand', item: { name: 'Small Brown Pouch' } });
  });

  it('with the slots full, the smallest worn bag is replaced and sold back to him on the spot at its sell price', () => {
    const g = heroGame(14, 'Guerrier', { gold: 10_000, bags: [bagNamed('Small Red Pouch'), bagNamed('Small Red Pouch'), bagNamed('Red Leather Bag'), bagNamed('Large Red Sack')] });
    atTown(g);
    chat(g);
    const pouch = g.player.bags[0]!;
    expect(g.dispatch({ type: 'buyBag', item: SATCHEL })).toBe(true);
    expect(g.player.bags.map((b) => b!.name)).toEqual(['Brown Leather Satchel', 'Small Red Pouch', 'Red Leather Bag', 'Large Red Sack']);
    // Paid 25 pa, got 2 pa 50 pc back; the old bag is not in the bag, it went back.
    expect(g.player.gold).toBe(10_000 - 2500 + pouch.price);
    expect(g.player.bag).toHaveLength(0);
    expect(g.player.stats.goldSold).toBe(pouch.price);
    expect(chat(g)).toEqual([
      `Tu achètes Brown Leather Satchel (${money(2500)}).`,
      'Tu équipes Brown Leather Satchel : +2 emplacements (48 en tout).',
      `Le marchand te reprend Small Red Pouch (${money(pouch.price)}).`,
    ]);
  });

  it('the pilot buys the bag that adds the most cells it can pay (bags option), at the Town only', () => {
    const g = heroGame(15, 'Guerrier', { gold: 30_000 });
    autopilot(g, { bags: true });
    expect(g.player.bags[0]).toBeNull();
    atTown(g);
    autopilot(g, { bags: true });
    expect(g.player.bags[0]).toMatchObject({ id: HEAVY });
    expect(g.journal.map((j) => j.cmd)).toContainEqual({ type: 'buyBag', item: HEAVY });
    // The gold left buys the next ones, a tick each (an empty slot takes the whole of a bag), then nothing adds cells.
    for (let k = 0; k < 6; k++) autopilot(g, { bags: true });
    expect(g.player.bags.map((b) => b && b.slots)).toEqual([10, 8, 8, 8]);
  });
});

describe('what the vendor has new for the hero', () => {
  it('the biggest bag that adds cells and that the hero can pay; nothing without gold or without a gain', () => {
    // (With « Acheter chaque nuit un plus grand sac » off: on, the night buys the bag by itself and there is no news.)
    const g = heroGame(16, 'Guerrier', { gold: 400, autoBag: false });
    expect(bagsNews(g)).toBeNull();
    for (const [gold, id] of [[500, POUCH], [3000, SATCHEL], [25_000, HEAVY], [200_000, SACK]] as const) {
      g.player.gold = gold;
      expect(bagsNews(g), String(gold)).toBe(`bag:${id}`);
    }
    g.player.bags = bigBags();
    expect(bagsNews(g)).toBeNull();
  });

  it('opens the Town window on his tab, once a session for each bag', () => {
    const g = heroGame(17, 'Guerrier', { gold: 5000, autoBag: false });
    expect(g.settings.innShop).toBe(false);
    const night = () => {
      Object.assign(g.zone, { phase: 'inn', t: I.hearthMs + I.stayMs * I.shopAt - 5 * CONFIG.tickMs, shopDone: false });
      runUntil(g, () => g.zone.shopDone);
    };
    night();
    expect(g.zone.shop).toMatchObject({ merchant: true, stables: false, registrar: false });
    expect(g.zone.registrar).toContain(`bag:${SATCHEL}`);
    // The same night again: nothing new, the window stays shut.
    g.dispatch({ type: 'closeShop' });
    night();
    expect(g.zone.shop).toBeNull();
    // A bag the hero buys makes the rest of them news only if a bigger one becomes payable.
    g.player.gold = 30_000;
    night();
    expect(g.zone.shop).toMatchObject({ merchant: true });
    expect(g.zone.registrar).toContain(`bag:${HEAVY}`);
  });

  it('a hero with no use for a bag gets no window', () => {
    const g = heroGame(18, 'Guerrier', { gold: 100_000, bags: bigBags() });
    Object.assign(g.zone, { phase: 'inn', t: I.hearthMs + I.stayMs * I.shopAt - 5 * CONFIG.tickMs, shopDone: false });
    runUntil(g, () => g.zone.shopDone);
    expect(g.zone.shop).toBeNull();
  });
});

describe('Group Loot', () => {
  /** A level-18 hero with one partner of the road (a mage), like group-loot.test. */
  function party(over: Record<string, unknown> = {}): { g: Game; mate: Mate } {
    const g = new Game({ content: CONTENT, seed: 3, save: { ...defaultSave(CONTENT), level: 18, zone: 'zone:40', ...over } });
    g.settings.invitePolicy = 'none';
    const mate = { ...newMember(g, g.rng.queue, 'dps', true), cls: 'mage' as const, traits: [], temp: true };
    g.group = [g.group[0] ?? meMate(g, g.hero.style), mate];
    return { g, mate };
  }
  const corpses = (g: Game, it: Item, n: number): Pickup[] =>
    Array.from({ length: n }, () => {
      const pickup: Pickup = [];
      corpseLoot(g, [{ it, count: 1 }], pickup);
      return pickup;
    });

  it('the hero Needs a bag that adds cells (a partner never does) and wins it as theirs', () => {
    const { g } = party();
    const backpack = bagNamed("Traveler's Backpack");
    expect(backpack.quality).toBe('green');
    const won = corpses(g, backpack, 20);
    expect(won.every((p) => p.length === 1 && p[0].won)).toBe(true);
  });

  it('a bag that adds nothing is greed: everyone rolls, the hero wins about half and it is for the innkeeper', () => {
    const { g, mate } = party({ bags: bigBags() });
    const lootLines: string[] = [];
    const picks = corpses(g, bagNamed("Traveler's Backpack"), 200);
    lootLines.push(...chat(g));
    const mine = picks.filter((p) => p.length).length;
    expect(mine).toBeGreaterThan(70);
    expect(mine).toBeLessThan(130);
    expect(picks.every((p) => p.every((d) => !d.won))).toBe(true);
    expect(lootLines.filter((l) => l === `${mate.name} remporte : Traveler's Backpack (Cupidité).`).length).toBe(200 - mine);
  });
});

describe('the bags in a save at the boot', () => {
  const stack = (n: number) => Array.from({ length: n }, (_, i) => keeper(`Anneau ${i}`, 10 + i));

  it('fitBag sells the extra items of a save, the cheapest first, only what the worn bags do not hold', () => {
    const bare = heroGame(19, 'Guerrier', { bag: stack(20), gold: 0 });
    expect(bare.player.bag).toHaveLength(13);
    expect(bare.player.gold).toBe(10 + 11 + 12 + 13 + 14 + 15 + 16);
    const roomy = heroGame(19, 'Guerrier', { bag: stack(20), gold: 0, bags: [bagNamed('Large Red Sack'), bagNamed('Large Red Sack'), null, null] });
    expect(roomy.player.bag).toHaveLength(20);
    expect(roomy.player.gold).toBe(0);
  });

  it('an off-hand item a class can’t hold (a mage’s dagger) goes back into the bag if the worn bags make room for it', () => {
    const dagger: Item = { name: 'Dague de main gauche', quality: 'white', kind: 'dagger', slot: 'offhand', hand: 'off', use: ['Mage'], level: 1, price: 500, stats: [] };
    const hold = (bags: Array<Item | null>) => heroGame(20, 'Mage', { bag: stack(16), bags, equipment: { offhand: dagger } }).player.bag.map((it) => it.name);
    // The backpack's 16 cells hold the 16 items already: no room for the dagger without a bag.
    expect(hold([null, null, null, null])).not.toContain('Dague de main gauche');
    expect(hold([bagNamed('Large Red Sack'), null, null, null])).toContain('Dague de main gauche');
  });
});

describe('a bag worn during an absence', () => {
  it('counts among the items kept in the report', () => {
    const report = (withBag: boolean) => {
      const g = heroGame(21, 'Guerrier');
      const run = beginCatchUp(g, 2 * MIN)!;
      if (withBag) bagPut(g, bagNamed('Small Red Pouch'));
      playCatchUp(run);
      return endCatchUp(run);
    };
    const plain = report(false);
    const worn = report(true);
    expect(worn.items.white - plain.items.white).toBe(1);
  });
});

describe('the lever: no bag slots is the game before the bags', () => {
  const slots = (n: number, play: () => void): void => {
    const config = CONFIG.bags as { slots: number };
    const was = config.slots;
    config.slots = n;
    try {
      play();
    } finally {
      config.slots = was;
    }
  };

  it('no place to wear one: a bag is junk in a cell, none is bought, none is saved', () => {
    slots(0, () => {
      const g = heroGame(22, 'Guerrier', { gold: 1_000_000, bags: [bagNamed('Small Red Pouch')] });
      expect(g.player.bags).toEqual([]);
      expect(bagRoom(g)).toBe(CONFIG.player.bagSize - 3);
      const pouch = bagNamed('Small Red Pouch');
      expect(bagGain(g, pouch)).toBe(0);
      expect(bagPut(g, pouch)).toBe(0);
      expect(g.player.bag).toHaveLength(1);
      expect(isJunk(g, g.player.bag[0])).toBe(true);
      expect(isUp(g, g.player.bag[0])).toBe(false);
      atTown(g);
      expect(bagsNews(g)).toBeNull();
      expect(g.dispatch({ type: 'buyBag', item: POUCH })).toBe(false);
      expect(toSave(g.player).bags).toEqual([]);
      expect(sanitizeV4({ bags: [bagNamed('Small Red Pouch')] }, defaultSave(CONTENT)).bags).toEqual([]);
    });
  });
});

describe('the bags replay', () => {
  it('a journal with a purchase at the Town', () => {
    const save = { ...trainedSave(CONTENT, { name: 'Testeur', race: 'orc', cls: 'Guerrier' }), gold: 300_000, autoBag: false, settings: { ...defaultSave(CONTENT).settings, innShop: true } };
    const live = new Game({ content: CONTENT, seed: 31, save });
    live.dispatch({ type: 'setInvitePolicy', policy: 'none' });
    let bought = false;
    // (180 minutes since step 9 of #481: the first outing is a route, longer than the rolled track's first night.)
    for (let t = 0; t < 180 * MIN && !bought; t += CONFIG.tickMs) {
      if (live.zone.shop) {
        bought = live.dispatch({ type: 'buyBag', item: SACK }) === true;
        live.dispatch({ type: 'buyBag', item: SATCHEL });
        live.dispatch({ type: 'closeShop' });
      }
      live.step();
    }
    expect(bought).toBe(true);
    simulate(live, 2 * MIN);
    // (#481: the route's quests may have paid a bag first, so the sack is somewhere in the bags, not first: the replay below is the point.)
    expect(live.player.bags.map((b) => b?.slots)).toContain(12);
    const again = replay({ seed: 31, content: CONTENT, save }, live.journal, live.tick);
    expect(fingerprint(again)).toBe(fingerprint(live));
    expect(again.player.bags.map((b) => b?.name)).toEqual(live.player.bags.map((b) => b?.name));
  });
});

describe('the night buys a bigger bag by itself (issue #27)', () => {
  /** The night's business at the Town, the window left shut (« Ouvrir la boutique chaque nuit » is off). */
  const night = (g: Game) => {
    Object.assign(g.zone, { phase: 'inn', t: I.hearthMs + I.stayMs * I.shopAt - 5 * CONFIG.tickMs, shopDone: false });
    runUntil(g, () => g.zone.shopDone);
  };
  /** A warrior fed and carrying no potion to buy, the rule on (it is off by default): the night's only purchase is the bag. */
  const fed = (seed: number, over: Record<string, unknown> = {}) => heroGame(seed, 'Guerrier', { supplies: { food: 5, drink: 0, potion: 0, mana: 0 }, autoBag: true, ...over });

  it('is off by default and set by the command: the rule is journaled, saved and kept', () => {
    const g = heroGame(40, 'Guerrier');
    expect(g.player.autoBag).toBe(false);
    g.dispatch({ type: 'setAutoBag', on: true });
    expect(g.player.autoBag).toBe(true);
    expect(toSave(g.player).autoBag).toBe(true);
    expect(g.journal.map((j) => j.cmd)).toContainEqual({ type: 'setAutoBag', on: true });
    g.dispatch({ type: 'setAutoBag', on: false });
    expect(g.player.autoBag).toBe(false);
  });

  it('buys the biggest bag that adds cells and leaves the potions’ reserve in the purse, wears it at once and says so in one line; the Town window stays shut', () => {
    const g = fed(41);
    const reserve = potionReserve(g);
    expect(reserve).toBeGreaterThan(0);
    const price = bagPrice(g, SATCHEL);
    g.player.gold = reserve + price;
    chat(g);
    night(g);
    // The Satchel (8 cells) is the biggest the purse pays above the reserve (the Heavy Pouch and the Sack cost more).
    expect(g.player.bags[0]).toMatchObject({ id: SATCHEL, slots: 8 });
    expect(g.player.gold).toBe(reserve);
    expect(g.zone.shop).toBeNull();
    expect(g.zone.bagsSpent).toBe(price);
    expect(g.lootLog[0]).toMatchObject({ who: 'Toi', how: 'Marchand', item: { name: 'Brown Leather Satchel' } });
    const said = chat(g).filter((l) => l.includes('Satchel'));
    expect(said).toEqual([`Le marchand te vend Brown Leather Satchel (${money(price)}) : +8 emplacements (${CONFIG.player.bagSize + 8} en tout).`]);
    // No news is made of it (it is bought), and a copper short of the reserve buys nothing.
    expect(bagsNews(g)).toBeNull();
    const poor = fed(42);
    poor.player.gold = potionReserve(poor) + bagPrice(poor, POUCH) - 1;
    night(poor);
    expect(poor.player.bags.every((b) => b === null)).toBe(true);
    expect(poor.zone.bagsSpent).toBe(0);
  });

  it('wears it in the smallest worn bag’s place, the old one sold back to the vendor; a bag that adds nothing is not bought', () => {
    const g = fed(43, { bags: [bagNamed('Small Red Pouch'), bagNamed('Small Red Pouch'), bagNamed('Red Leather Bag'), bagNamed('Large Red Sack')] });
    const pouch = g.player.bags[0]!;
    const reserve = potionReserve(g);
    g.player.gold = reserve + bagPrice(g, SATCHEL);
    chat(g);
    night(g);
    expect(g.player.bags.map((b) => b!.name)).toEqual(['Brown Leather Satchel', 'Small Red Pouch', 'Red Leather Bag', 'Large Red Sack']);
    expect(g.player.gold).toBe(reserve + pouch.price);
    expect(g.player.bag).toHaveLength(0);
    expect(chat(g).filter((l) => l.includes('Satchel'))).toEqual([`Le marchand te vend Brown Leather Satchel (${money(bagPrice(g, SATCHEL))}) : +2 emplacements (${CONFIG.player.bagSize + bagCells(g)} en tout), il te reprend Small Red Pouch (${money(pouch.price)}).`]);
    // Every slot already holds the biggest: nothing to buy, whatever the gold.
    const big = fed(44, { gold: 10_000_000, bags: bigBags() });
    night(big);
    expect(big.player.gold).toBe(10_000_000);
  });

  it('with the rule off nothing is bought, and the old news stands: the window opens once on his tab when a bigger bag becomes payable', () => {
    const g = fed(45, { autoBag: false });
    g.player.gold = 200_000;
    expect(bagsNews(g)).toBe(`bag:${SACK}`);
    night(g);
    expect(g.player.bags.every((b) => b === null)).toBe(true);
    expect(g.zone.shop).toMatchObject({ merchant: true });
  });

  it('replays exactly: a night’s purchase is the same in the live game and in its replay', () => {
    // (The hero starts at the inn: this test plays the first outings of the zone from there, not from the starting valley's spot of a hero made now, whose first quests and first nights come in another order, #285, 2026-12-08.)
    const save = { ...trainedSave(CONTENT, { name: 'Testeur', race: 'orc', cls: 'Guerrier' }), startBind: null, gold: 300_000, settings: { ...defaultSave(CONTENT).settings, innShop: false } };
    const live = new Game({ content: CONTENT, seed: 33, save });
    live.dispatch({ type: 'setInvitePolicy', policy: 'none' });
    // (Issue #10: a fleer is off screen for 7 s of its run, so the first night, and the bag bought in it, comes later than in 30 min.)
    // (Issue #298: the quest trips shift this hero's quest order, and the bag, the reward of the level 7 « Carry Your Weight » in Durotar, which the hero worn at its hand-in, comes at about 250 min instead of 70: the window is 300 min, the loop stops at the first bag.)
    for (let t = 0; t < 300 * MIN && live.player.bags.every((b) => b === null); t += CONFIG.tickMs) live.step();
    expect(live.player.bags.some((b) => b !== null)).toBe(true);
    simulate(live, 2 * MIN);
    const again = replay({ seed: 33, content: CONTENT, save }, live.journal, live.tick);
    expect(fingerprint(again)).toBe(fingerprint(live));
    expect(again.player.bags.map((b) => b?.name)).toEqual(live.player.bags.map((b) => b?.name));
    expect(again.player.gold).toBe(live.player.gold);
  });
});
