import { describe, expect, it } from 'vitest';
import type { Content, LootRow } from '../../src/content/types.ts';
import { carriedCommission, commissionPlace, commissionPlaces, wornCommission } from '../../src/sim/commission.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { beginCatchUp, endCatchUp, playCatchUp } from '../../src/sim/offline.ts';
import { bestSlot, isUpgrade } from '../../src/sim/items.ts';
import { addBag, dressCommission, isJunk } from '../../src/sim/player.ts';
import type { Item } from '../../src/sim/types.ts';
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

describe('dressCommission', () => {
  const game = (s: Setup, zone: string): { g: Game; weak: Item; strong: Item; com: Item } => {
    const save = { ...trainedSave(s.content, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }) };
    const g = new Game({ seed: 3, content: s.content, save });
    g.player.level = 60;
    g.player.zone = zone;
    g.player.autoEquip = true;
    // Two real trinkets a warrior wears, the second worth more than the first.
    const probe = new Game({ seed: 3, content: s.content, save: { ...save } });
    probe.player.level = 60;
    const gains = Object.values(s.content.items)
      .filter((i) => i.slot === 'trinket' && i.id !== COMMISSION && (i.req ?? 0) <= 60)
      .map((i) => ({ i, gain: bestSlot(probe.player, i as Item, s.content)?.gain ?? 0 }))
      .filter((x) => x.gain > 0)
      .sort((a, b) => a.gain - b.gain);
    const weak = { ...gains[0].i } as Item;
    const strong = { ...gains[gains.length - 1].i } as Item;
    g.player.equipment.trinket = strong;
    g.player.equipment.trinket2 = weak;
    const com = { ...s.content.items[COMMISSION] } as Item;
    g.player.bag.push(com);
    return { g, weak, strong, com };
  };
  const other = (s: Setup) => s.content.zones.find((z) => z.id !== s.zone)!.id;

  it('wears the commission in place of the lower-worth trinket in a commission place, and swaps back elsewhere', () => {
    const s = setup();
    const { g, weak, strong, com } = game(s, s.zone);
    g.advance(CONFIG.tickMs);
    const eq = g.player.equipment;
    expect(Object.values(eq).map((x) => x?.id)).toContain(com.id);
    expect(Object.values(eq).map((x) => x?.id)).toContain(strong.id);
    expect(g.player.bag.map((x) => x.id)).toContain(weak.id);
    expect(isJunk(g, weak)).toBe(false);
    expect(isJunk(g, com)).toBe(false);
    g.player.zone = other(s);
    g.advance(CONFIG.tickMs);
    expect(Object.values(g.player.equipment).map((x) => x?.id)).toContain(weak.id);
    expect(g.player.bag.map((x) => x.id)).toContain(com.id);
  });

  it('does nothing with the option off, or during a fight', () => {
    const s = setup();
    const a = game(s, s.zone);
    a.g.player.autoEquip = false;
    dressCommission(a.g);
    expect(a.g.player.bag.map((x) => x.id)).toContain(a.com.id);
    const b = game(s, s.zone);
    b.g.zone.fight = { combat: { over: false } } as never;
    dressCommission(b.g);
    expect(b.g.player.bag.map((x) => x.id)).toContain(b.com.id);
    expect(b.g.player.equipment.trinket2?.id).toBe(b.weak.id);
  });

  it('in a dungeon run: stays worn where the tables want it, swaps back where they do not', () => {
    const s = setup();
    const want = s.content.dungeons.find((d) => d.id === s.dungeon)!;
    const not = s.content.dungeons.find((d) => d.id !== s.dungeon)!;
    const a = game(s, other(s));
    a.g.mode = 'dungeon';
    a.g.run = { dungeon: want } as never;
    dressCommission(a.g);
    expect(Object.values(a.g.player.equipment).map((x) => x?.id)).toContain(a.com.id);
    const b = game(s, s.zone);
    b.g.player.bag.length = 0;
    b.g.player.equipment.trinket2 = b.com;
    b.g.player.bag.push(b.weak);
    b.g.mode = 'dungeon';
    b.g.run = { dungeon: not } as never;
    dressCommission(b.g);
    expect(b.g.player.equipment.trinket2?.id).toBe(b.weak.id);
    expect(b.g.player.bag.map((x) => x.id)).toContain(b.com.id);
  });

  it('takes the commission off into a free cell when no trinket waits in the bag', () => {
    const s = setup();
    const { g, com } = game(s, other(s));
    g.player.bag.length = 0;
    g.player.equipment.trinket2 = com;
    dressCommission(g);
    expect(g.player.equipment.trinket2).toBeUndefined();
    expect(g.player.bag.map((x) => x.id)).toContain(com.id);
  });

  it('auto-equip leaves the worn commission alone in a commission place, and wears a better trinket in the other slot', () => {
    const s = setup();
    const { g, weak, strong, com } = game(s, s.zone);
    g.player.bag.length = 0;
    g.player.equipment.trinket = weak;
    g.player.equipment.trinket2 = com;
    const better = { ...strong, id: 'item:test-better' } as Item;
    addBag(g, better);
    expect(g.player.equipment.trinket2?.id).toBe(com.id);
    expect(g.player.equipment.trinket?.id).toBe(better.id);
    expect(g.player.bag.map((x) => x.id)).toContain(weak.id);
  });

  it('out of a commission place the same trinket takes the weaker slot as before', () => {
    const s = setup();
    const { g, weak, strong } = game(s, other(s));
    g.player.bag.length = 0;
    g.player.equipment.trinket = strong;
    g.player.equipment.trinket2 = weak;
    const better = { ...strong, id: 'item:test-better' } as Item;
    addBag(g, better);
    expect(g.player.equipment.trinket2?.id).toBe(better.id);
    expect(g.player.bag.map((x) => x.id)).toContain(weak.id);
  });

  it('isUpgrade with no locked slot answers as before', () => {
    const s = setup();
    const { g, strong } = game(s, s.zone);
    const items = Object.values(s.content.items).filter((i) => i.slot && (i.req ?? 0) <= 60).slice(0, 200) as Item[];
    for (const it of [strong, ...items]) {
      expect(isUpgrade(g.player, it, s.content, undefined, undefined)).toBe(isUpgrade(g.player, it, s.content));
      expect(isUpgrade(g.player, it, s.content, undefined, [])).toBe(isUpgrade(g.player, it, s.content));
    }
    expect(bestSlot(g.player, strong, s.content, undefined, ['trinket', 'trinket2'])).toBeNull();
  });
});

describe('the Seal of the Dawn and the absence', () => {
  it('bestSlot takes the commission and the Seal of the Dawn for a level-60 hero, and their req never makes it null', () => {
    const content = cloneContent();
    const g = new Game({ seed: 3, content, save: trainedSave(content, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }) });
    g.player.level = 60;
    // (The world keeps only the commission of the items giving the aura: the Seal of the Dawn is its clone here.)
    content.items['item:13209'] = { ...content.items[COMMISSION], id: 'item:13209', name: 'Seal of the Dawn' } as Item;
    for (const id of [COMMISSION, 'item:13209']) {
      const it = { ...content.items[id] } as Item;
      expect(it.slot).toBe('trinket');
      expect(bestSlot(g.player, it, content)).not.toBeNull();
    }
  });

  it('the dungeons played in absence drop a worn-gated item only to a hero who wears the commission', () => {
    // (A purple one, so the catch-up's count by quality tells it: the dungeons' trash drops none of its own at this level.)
    const SCOURGE = Object.values(cloneContent().items).find((i) => i.quality === 'purple' && !i.slot)!.id as string;
    const play = (carry: boolean): number => {
      const s = setup();
      const content = s.content;
      const tables = new Set<string>();
      for (const d of content.dungeons) for (const p of d.packs) for (const m of p.mobs) tables.add(m.loot);
      for (const t of tables) content.lootTables[t] = { ...content.lootTables[t], rows: [...(content.lootTables[t]?.rows ?? []), { chance: 100, item: SCOURGE, cond: 'cond:c' }] };
      const g = new Game({ seed: 11, content, save: trainedSave(content, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }) });
      g.player.level = 60;
      g.player.autoEquip = true;
      g.settings.awayDungeons = true;
      g.settings.innShop = false;
      if (carry) g.player.bag.push({ ...content.items[COMMISSION] } as Item);
      // (Heard in the chat: the gated row drops at 100 %, so every pull of a hero who wears the commission says the item.)
      let heard = 0;
      const say = g.say.bind(g);
      g.say = ((line: unknown, ...rest: unknown[]) => {
        if (JSON.stringify(line)?.includes(SCOURGE)) heard++;
        return (say as (...a: unknown[]) => unknown)(line, ...rest);
      }) as typeof g.say;
      const run = beginCatchUp(g, 3 * 60 * 60_000)!;
      playCatchUp(run);
      endCatchUp(run);
      return heard;
    };
    expect(play(false)).toBe(0);
    expect(play(true)).toBeGreaterThan(0);
  }, 60_000);
});
