import { describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { playQuest } from './helpers/quest-play.ts';
import { questNamed } from './helpers/quests.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { autopilot } from '../../src/sim/headless.ts';
import { newMember } from '../../src/sim/members.ts';
import { bagFull, bagPut, innSale, isJunk, itemCount } from '../../src/sim/player.ts';
import { instantiate } from '../../src/sim/loot-table.ts';
import { isForQuest, keptForQuest, questKeep, questNeeds, takeBlock } from '../../src/sim/quest-items.ts';
import { questsLeft } from '../../src/sim/quests.ts';
import type { Item } from '../../src/sim/types.ts';
import { corpseLoot, giveUp, goalLine, planQuest, type Pickup } from '../../src/sim/zone.ts';

/*
 * Quest items in the bag, Classic's rule (v121). Taking a quest needs room (its given item, a cell for each item line without a stack)
 * and the gold of the vendor's item and of its cost; without them « Accepter » is refused and, when the offer runs out, the quest is put
 * off (Player.questsLater) and comes back once the hero can take it. Quest items are never junk, never rolled for, taken away at the
 * turn-in; a quest given up keeps what was collected and loses its given item.
 */

const ELWYNN = 'zone:12';
const WOLVES = 33;
const GOLDSHIRE = 54;
const GERARD = 16;
const MEAT = 'item:750';

/** A ring the warrior keeps for a later level: not junk, so it fills a cell for good. */
const keeper = (n: number): Item => ({ name: `Anneau du futur ${n}`, quality: 'green', kind: 'ring', slot: 'ring', use: ['Guerrier'], level: 30, req: 30, price: 1, stats: [{ stat: 'Force', v: 14 }, { stat: 'Endurance', v: 10 }] });

/** Fills the bag to its last cell with keepers. */
function fill(g: Game): void {
  for (let i = 0; !bagFull(g); i++) bagPut(g, keeper(i), 1, true);
}

/** The frame of the offer is open (the giver walked up). */
const offered = (g: Game): boolean => g.zone.phase === 'event' && g.zone.event?.kind === 'offer';

const chat = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));

function runTo(g: Game, done: () => boolean, max = 10 * 60_000): void {
  for (let t = 0; !done(); t += CONFIG.tickMs) {
    if (t > max) throw new Error(`still waiting (phase ${g.zone.phase}, event ${g.zone.event?.kind}, step ${g.zone.outing})`);
    g.step();
  }
}

describe('taking a quest needs room', () => {
  it('counts what a quest asks: Wolves Across the Border one cell, Report to Goldshire its documents, Give Gerard a Drink a drink and 5 copper', () => {
    const g = playQuest(CONTENT, ELWYNN, WOLVES, { level: 8, until: () => true }).g;
    expect(questNeeds(g, questNamed(CONTENT, ELWYNN, 'Wolves Across the Border'))).toEqual({ cells: 1, gold: 0 });
    expect(questNeeds(g, questNamed(CONTENT, ELWYNN, 'Report to Goldshire'))).toEqual({ cells: 1, gold: 0 });
    expect(questNeeds(g, questNamed(CONTENT, ELWYNN, 'Give Gerard a Drink'))).toEqual({ cells: 1, gold: 5 });
    // A stack of the item with room takes none: the meat already in the bag is the line's stack.
    bagPut(g, instantiate(CONTENT, MEAT)!, 2, true);
    expect(questNeeds(g, questNamed(CONTENT, ELWYNN, 'Wolves Across the Border')).cells).toBe(0);
    expect(takeBlock(g, questNamed(CONTENT, ELWYNN, 'Wolves Across the Border'))).toBeNull();
  });

  it('a full bag: « Accepter » is refused with the reason; the frame runs out and the quest is put off, its objective skipped', () => {
    let g!: Game;
    const p = playQuest(CONTENT, ELWYNN, WOLVES, {
      level: 8,
      before: (x) => {
        g = x;
        fill(x);
      },
      until: (x) => offered(x),
    });
    expect(p.g).toBe(g);
    const def = questNamed(CONTENT, ELWYNN, 'Wolves Across the Border');
    expect(takeBlock(g, def)).toBe('Ton sac est plein : il faut 1 place pour cette quête.');
    chat(g);
    expect(g.dispatch({ type: 'acceptQuest' })).toBe(false);
    expect(chat(g)).toContain('Ton sac est plein : il faut 1 place pour cette quête.');
    expect(offered(g)).toBe(true);
    expect(g.zone.task).toBeNull();
    // The time runs out.
    runTo(g, () => !offered(g));
    expect(g.zone.task).toBeNull();
    expect(g.player.questsLater).toEqual([WOLVES]);
    expect(g.player.stats.questsPutOff).toBe(1);
    expect(chat(g).some((l) => l.startsWith('« Wolves Across the Border » attendra : Ton sac est plein'))).toBe(true);
    // (Its objective step finds nothing to work and is passed: the quest is no longer in the log.)
    expect(g.zone.log).toEqual([]);
    runTo(g, () => g.zone.outing === 3);
    expect(g.player.questsDone).not.toContain(WOLVES);
    expect(g.player.questsGiven).toEqual([]);
  });

  it('it waits behind the rest of the zone’s list while the bag is full, and is back in its place once there is room, then it is taken and done', () => {
    let g!: Game;
    playQuest(CONTENT, ELWYNN, WOLVES, {
      level: 8,
      before: (x) => {
        g = x;
        fill(x);
      },
      until: (x) => x.zone.outing === 3,
    });
    const def = questNamed(CONTENT, ELWYNN, 'Wolves Across the Border');
    const waiting = questsLeft(g).indexOf(def);
    expect(g.player.questsLater).toEqual([WOLVES]);
    const others = questsLeft(g).filter((q) => q !== def).length;
    // (Behind every quest of the list that isn't given up or asking a standing.)
    expect(waiting).toBeGreaterThanOrEqual(others - questsLeft(g).filter((q) => q.minRep).length - g.player.questsGiven.length);
    // Room: back in its place (the list's order), and it plays.
    g.player.bag.pop();
    expect(takeBlock(g, def)).toBeNull();
    expect(questsLeft(g).indexOf(def)).toBeLessThanOrEqual(waiting);
    const plan = planQuest(g, def);
    Object.assign(g.zone, { track: [{ kind: 'quest', plan }, { kind: 'objective', plan }, { kind: 'fight' }, { kind: 'fight' }, { kind: 'fight' }], outing: 0, task: null, phase: 'wait', t: 0, event: null });
    runTo(g, () => g.player.questsDone.includes(WOLVES), 30 * 60_000);
    expect(g.player.questsLater).toEqual([]);
  });

  it('an active player destroys an item to make room, and « Accepter » takes the quest (the pilot never does)', () => {
    let g!: Game;
    playQuest(CONTENT, ELWYNN, WOLVES, { level: 8, before: (x) => void ((g = x), fill(x)), until: (x) => offered(x) });
    expect(g.dispatch({ type: 'acceptQuest' })).toBe(false);
    const n = g.player.bag.length;
    expect(g.dispatch({ type: 'destroyItem', bagIndex: 0 })).toBe(true);
    expect(g.player.bag).toHaveLength(n - 1);
    expect(g.dispatch({ type: 'destroyItem', bagIndex: 99 })).toBe(false);
    expect(takeBlock(g, questNamed(CONTENT, ELWYNN, 'Wolves Across the Border'))).toBeNull();
    expect(g.dispatch({ type: 'acceptQuest' })).toBe(true);
    expect(g.zone.log[0]?.plan.name).toBe('Wolves Across the Border');
    expect(g.journal.some((j) => j.cmd.type === 'destroyItem')).toBe(true);
    // The pilot, with a full bag, only waits: no item is destroyed.
    let h!: Game;
    playQuest(CONTENT, ELWYNN, WOLVES, { level: 8, before: (x) => void ((h = x), fill(x)), until: (x) => x.zone.outing === 3 });
    expect(h.journal.some((j) => j.cmd.type === 'destroyItem')).toBe(false);
    expect(h.player.questsLater).toEqual([WOLVES]);
  });

  it('no gold for the vendor’s item: put off the same way (« Il te faut 5 pc pour cette quête. »)', () => {
    let g!: Game;
    playQuest(CONTENT, ELWYNN, GERARD, { level: 2, over: { gold: 0 }, before: (x) => void (g = x), until: (x) => offered(x) });
    const def = questNamed(CONTENT, ELWYNN, 'Give Gerard a Drink');
    expect(takeBlock(g, def)).toBe('Il te faut 5 pc pour cette quête.');
    expect(g.dispatch({ type: 'acceptQuest' })).toBe(false);
    runTo(g, () => !offered(g));
    expect(g.player.questsLater).toEqual([GERARD]);
    expect(itemCount(g.player, 'item:159')).toBe(0);
  });
});

describe('what a quest item is in the bag', () => {
  /** A hero holding Wolves Across the Border, three pieces of meat in the bag. */
  function holding(): Game {
    const p = playQuest(CONTENT, ELWYNN, WOLVES, { level: 8, until: (g) => !!g.zone.task && itemCount(g.player, MEAT) >= 3 });
    return p.g;
  }

  it('is never sold by the innkeeper while the quest is held, nor thrown away to make room', () => {
    const g = holding();
    const meat = g.player.bag.find((it) => it.id === MEAT)!;
    expect(meat.kind).toBe('quest');
    expect(isJunk(g, meat)).toBe(false);
    // The cheapest junk goes first, a full bag; the meat never does.
    const junk = (n: number): Item => ({ name: `Camelote ${n}`, quality: 'gray', kind: 'junk', use: [], level: 1, price: 50, stats: [] });
    for (let i = 0; !bagFull(g); i++) bagPut(g, i === 0 ? junk(i) : keeper(i), 1, true);
    const sword: Item = { name: 'Épée du test', quality: 'blue', kind: 'sword', slot: 'weapon', use: ['Guerrier'], level: 8, price: 100, stats: [{ stat: 'Force', v: 9 }] };
    g.takeEvents();
    bagPut(g, sword, 1, true);
    expect(chat(g).some((l) => l.startsWith('Sac plein : tu jettes '))).toBe(true);
    expect(g.player.bag.some((it) => it.id === MEAT)).toBe(true);
    const before = itemCount(g.player, MEAT);
    innSale(g);
    expect(itemCount(g.player, MEAT)).toBe(before);
  });

  it('is never rolled for by the group: it is the hero’s', () => {
    const g = holding();
    const mate = newMember(g, g.rng.zone, 'tank', true);
    Object.assign(mate, { temp: true });
    g.group.push(mate);
    const blue: Item = { ...instantiate(CONTENT, MEAT)!, quality: 'blue' };
    const pickup: Pickup = [];
    g.takeEvents();
    corpseLoot(g, [{ it: blue, count: 1 }], pickup);
    expect(pickup.map((d) => [d.it.id, d.count])).toEqual([[MEAT, 1]]);
    expect(chat(g).some((l) => /Besoin|Cupidité|reçoit/.test(l))).toBe(false);
  });

  it('a quest given up keeps what was collected, and counts it when the quest is taken again', () => {
    const g = holding();
    const have = itemCount(g.player, MEAT);
    expect(have).toBeGreaterThanOrEqual(3);
    giveUp(g, g.zone.task!, 'essai');
    expect(g.zone.task).toBeNull();
    expect(g.player.questsGiven).toEqual([WOLVES]);
    expect(itemCount(g.player, MEAT)).toBe(have);
    // Until CONFIG.zone.quest.backLevels levels are gained the quest does not come back, and its items are the bag's ordinary ones (a stuck hero's bag does not fill with them);
    // once it is back, they are kept for it again: not junk, the quest being given up, not done.
    const meat = () => g.player.bag.find((it) => it.id === MEAT)!;
    expect(keptForQuest(g, meat())).toBe(false);
    g.player.level += CONFIG.zone.quest.backLevels;
    expect(keptForQuest(g, meat())).toBe(true);
    expect(isJunk(g, meat())).toBe(false);
    // Taken again: the line starts where the bag is.
    const plan = planQuest(g, questNamed(CONTENT, ELWYNN, 'Wolves Across the Border'));
    Object.assign(g.zone, { track: [{ kind: 'quest', plan }, { kind: 'objective', plan }, { kind: 'fight' }, { kind: 'fight' }], outing: 0, task: null, phase: 'wait', t: 0, event: null });
    runTo(g, () => !!g.zone.task);
    expect(goalLine(g, g.zone.task!, 0)).toBe(`Tough Wolf Meat : ${Math.min(8, have)}/8`);
  });

  it('a quest given up loses its given item (Classic); the turn-in takes the items it asked, with the given one', () => {
    const p = playQuest(CONTENT, ELWYNN, GOLDSHIRE, { level: 6, until: (g) => !!g.zone.task });
    expect(itemCount(p.g.player, 'item:745')).toBe(1);
    giveUp(p.g, p.g.zone.task!, 'essai');
    expect(itemCount(p.g.player, 'item:745')).toBe(0);
    // Done at the ender: the documents leave the bag with the quest (quest-kinds.test.ts); a quest item no held quest wants is an ordinary bag item again.
    const done = playQuest(CONTENT, ELWYNN, GOLDSHIRE, { level: 6 });
    expect(done.done).toBe(true);
    expect(itemCount(done.g.player, 'item:745')).toBe(0);
    expect(done.g.player.questGot[GOLDSHIRE]).toBeUndefined();
  });

  it('a quest’s kills are kept from one outing to the next (Player.questGot), and a reload keeps them', () => {
    const p = playQuest(CONTENT, ELWYNN, 7, { level: 6, until: (g) => !!g.zone.task && g.zone.task.got[0] >= 3 });
    const g = p.g;
    expect(g.player.questGot[7]?.[0]).toBeGreaterThanOrEqual(3);
    // The outing ends: the task goes, the count stays.
    g.zone.task = null;
    expect(g.player.questGot[7][0]).toBeGreaterThanOrEqual(3);
    const again = new Game({ seed: 2, content: CONTENT, save: JSON.parse(JSON.stringify(Object.assign({}, g.player, { stats: g.player.stats }))) });
    expect(again.player.questGot[7]).toEqual(g.player.questGot[7]);
    // Autopilot untouched: nothing here destroys an item.
    autopilot(g, { quests: 'now' });
    expect(g.journal.some((j) => j.cmd.type === 'destroyItem')).toBe(false);
  });
});

describe('only the copies a quest still asks are kept (#164)', () => {
  // Weapons of Choice (the Barrens, horde, 24) asks one of each: ordinary white weapons that drop with or without the quest.
  const BARRENS = 'zone:17';
  const CHOICE = 893;
  const STABBER = 'item:5093';
  const WAND = 'item:5092';
  const SHIELD = 'item:5094';
  const choice = () => questNamed(CONTENT, BARRENS, 'Weapons of Choice');

  /** An orc warrior of 30 in the Barrens, in blue gear of his level, with Weapons of Choice put off. */
  function orc(): Game {
    const save = { ...trainedSave(CONTENT, { name: 'Testeur', race: 'orc', cls: 'Guerrier' }), zone: BARRENS, level: 30, equipment: dollOf(CONTENT, 'Guerrier', 30, 'blue') };
    const g = new Game({ seed: 3, content: CONTENT, save });
    g.settings.invitePolicy = 'none';
    g.player.questsLater = [CHOICE];
    return g;
  }
  const put = (g: Game, id: string, n = 1): void => {
    for (let i = 0; i < n; i++) bagPut(g, instantiate(CONTENT, id)!, 1, true);
  };
  const copies = (g: Game, id: string): Item[] => g.player.bag.filter((it) => it.id === id);

  it('a put-off quest keeps the first copy it asks; the others are ordinary items the innkeeper buys', () => {
    const g = orc();
    put(g, STABBER, 3);
    expect(questKeep(g, STABBER)).toBe(1);
    const [first, ...rest] = copies(g, STABBER);
    expect(keptForQuest(g, first)).toBe(true);
    expect(isJunk(g, first)).toBe(false);
    for (const it of rest) {
      expect(keptForQuest(g, it)).toBe(false);
      expect(isJunk(g, it)).toBe(true);
    }
    // A copy in the loot window (not in the bag yet) is past the count too: « Seulement l'utile » leaves it on the corpse.
    expect(isJunk(g, instantiate(CONTENT, STABBER)!)).toBe(true);
    const sale = innSale(g);
    expect(sale.n).toBe(2);
    expect(itemCount(g.player, STABBER)).toBe(1);
    expect(isJunk(g, copies(g, STABBER)[0])).toBe(false);
  });

  it('a full bag throws a copy past the count away for an item it keeps, never the one the quest asks', () => {
    const g = orc();
    put(g, STABBER, 2);
    // Rings for a near later level (33 for a 30): kept, so the copies past the count are the only junk.
    for (let i = 0; !bagFull(g); i++) bagPut(g, { ...keeper(i), level: 34, req: 33 }, 1, true);
    g.takeEvents();
    bagPut(g, { ...keeper(99), level: 34, req: 33 }, 1, true);
    const lines = chat(g);
    expect(lines.some((l) => l.startsWith('Sac plein : tu jettes Razormane Backstabber')), lines.join(' | ')).toBe(true);
    expect(itemCount(g.player, STABBER)).toBe(1);
  });

  it('a quest never taken keeps none; one collected on an earlier outing keeps its count', () => {
    const g = orc();
    put(g, STABBER, 1);
    g.player.questsLater = [];
    expect(questKeep(g, STABBER)).toBe(0);
    expect(isJunk(g, copies(g, STABBER)[0])).toBe(true);
    // Collected on an earlier outing (Player.questGot): kept the same.
    g.player.questGot[CHOICE] = [];
    expect(questKeep(g, STABBER)).toBe(1);
    expect(isJunk(g, copies(g, STABBER)[0])).toBe(false);
  });

  it('the quest in hand counts once, though it shares its record with Player.questGot', () => {
    const p = playQuest(CONTENT, BARRENS, CHOICE, { level: 24, race: 'orc', until: (g) => !!g.zone.task });
    const g = p.g;
    expect(g.player.questGot[CHOICE]).toBeDefined();
    expect(questKeep(g, STABBER)).toBe(1);
    expect(questKeep(g, WAND)).toBe(1);
    expect(questKeep(g, SHIELD)).toBe(1);
  });

  it('the group rolls for a copy past the count: the hero’s alone only while the quest in hand still needs it', () => {
    const p = playQuest(CONTENT, BARRENS, CHOICE, { level: 24, race: 'orc', until: (g) => !!g.zone.task });
    const g = p.g;
    const copy = instantiate(CONTENT, STABBER)!;
    expect(itemCount(g.player, STABBER)).toBe(0);
    expect(isForQuest(g, copy)).toBe(true);
    // One already waits in the loot window (this fight's drops): the next is an ordinary drop.
    expect(isForQuest(g, copy, 1)).toBe(false);
    put(g, STABBER);
    expect(isForQuest(g, copy)).toBe(false);
    // A class-12 quest item stays the hero's whatever the count.
    expect(isForQuest(g, instantiate(CONTENT, MEAT)!)).toBe(true);
  });

  it('a quest-starting item past the one its quest gives is junk (Cracked Silithid Carapace, #168: the dump drops it on every kill)', () => {
    const save = { ...trainedSave(CONTENT, { name: 'Testeur', race: 'orc', cls: 'Guerrier' }), zone: 'zone:400', level: 32 };
    const g = new Game({ seed: 3, content: CONTENT, save });
    const CARAPACE = 'item:5877';
    put(g, CARAPACE, 3);
    expect(copies(g, CARAPACE).every((it) => isJunk(g, it))).toBe(true);
    g.player.questGot[1148] = [];
    expect(copies(g, CARAPACE).map((it) => isJunk(g, it))).toEqual([false, true, true]);
  });

  it('the loop of #164 is broken: a bag full of copies past the count is sold at night, and the put-off quest can be taken', () => {
    const g = orc();
    for (let i = 0; !bagFull(g); i++) put(g, i % 2 ? WAND : STABBER);
    expect(takeBlock(g, choice())).toMatch(/^Ton sac est plein/);
    innSale(g);
    expect(itemCount(g.player, STABBER)).toBe(1);
    expect(itemCount(g.player, WAND)).toBe(1);
    expect(takeBlock(g, choice())).toBeNull();
  });
});
