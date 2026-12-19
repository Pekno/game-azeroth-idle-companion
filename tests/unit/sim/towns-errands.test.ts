import { describe, expect, it } from 'vitest';
import { CONTENT, game } from '../helpers/content.ts';
import { openShop, startInn } from '../../../src/sim/zone/inn.ts';
import { goTown } from '../../../src/sim/zone/travel.ts';
import { repairBill } from '../../../src/sim/forge.ts';
import { learnable } from '../../../src/sim/trainer.ts';
import { buildTowns, townById, townPages } from '../../../src/sim/towns.ts';
import type { Item } from '../../../src/sim/types.ts';

/* The night's errands follow the town's pages (issue #502). */

const hero = (race: string, zone: string, cls = 'Guerrier') => game(1, { race, cls, zone } as never);
const worn = (): Item => ({ name: 'Plastron usé', kind: 'chest', slot: 'chest', quality: 'green', level: 18, price: 2000, maxDur: 100, dcost: 23, dur: 20 }) as never;
const errandsOf = (g: ReturnType<typeof hero>) => {
  g.takeEvents();
  openShop(g);
  return g.takeEvents().find((e) => e.type === 'errands') as { repaired: number; trained: number } | undefined;
};

describe("the night's errands", () => {
  it('repair nothing at a town with no Forge', () => {
    const g = hero('orc', 'zone:14');
    const town = buildTowns(CONTENT).find((t) => t.kind === 'flight' && !townPages(g, t).includes('forge'));
    expect(town).toBeTruthy();
    g.player.autoRepair = true;
    g.player.gold = 100_000;
    g.player.equipment.chest = worn();
    expect(repairBill(g)).toBeGreaterThan(0);
    g.zone.phase = 'inn';
    g.zone.town = town!.id;
    const ev = errandsOf(g);
    expect(ev?.repaired).toBe(0);
    expect(g.player.gold).toBe(100_000);
    expect(g.player.equipment.chest!.dur).toBe(20);
  });

  it('repair at a town with a Forge', () => {
    const g = hero('orc', 'zone:14');
    const town = buildTowns(CONTENT).find((t) => t.kind === 'inn' && t.zone === 'zone:14' && townPages(g, t).includes('forge'));
    g.player.autoRepair = true;
    g.player.gold = 100_000;
    g.player.equipment.chest = worn();
    g.zone.phase = 'inn';
    g.zone.town = town!.id;
    expect(errandsOf(g)?.repaired).toBeGreaterThan(0);
  });

  it('train nothing at a town with no trainer', () => {
    const g = hero('orc', 'zone:14');
    g.player.level = 20;
    g.player.gold = 1_000_000;
    g.settings.autoTrain = true;
    expect(learnable(g).length).toBeGreaterThan(0);
    const town = buildTowns(CONTENT).find((t) => t.kind === 'flight' && !townPages(g, t).includes('trainer'))!;
    g.zone.phase = 'inn';
    g.zone.town = town.id;
    expect(errandsOf(g)?.trained).toBe(0);
    expect(g.player.gold).toBe(1_000_000);
  });

  it('open no window in a town with no page', () => {
    const g = hero('human', 'zone:12');
    const town = buildTowns(CONTENT).find((t) => townPages(g, t).length === 0 && (!t.side || t.side === 'alliance'));
    expect(town).toBeTruthy();
    g.zone.phase = 'inn';
    g.zone.town = town!.id;
    g.zone.townAsk = 'forge';
    openShop(g, true);
    expect(g.zone.shop).toBeNull();
  });

  it('send the night to Orgrimmar for the guild from Durotar', () => {
    const g = hero('orc', 'zone:14');
    expect(goTown(g, 'guild')).toBe(true);
    startInn(g, 'end');
    const t = townById(CONTENT, g.zone.town!)!;
    expect(townPages(g, t)).toContain('guild');
    expect(t.name).toBe('Orgrimmar');
  });

  it('send the night to Stormwind City for the guild from Elwynn Forest', () => {
    const g = hero('human', 'zone:12');
    expect(goTown(g, 'guild')).toBe(true);
    startInn(g, 'end');
    const t = townById(CONTENT, g.zone.town!)!;
    expect(townPages(g, t)).toContain('guild');
    expect(t.name).toBe('Stormwind City');
  });

  it('open nothing at another zone\'s town when the night has no route there', () => {
    const g = hero('orc', 'zone:141');
    g.player.autoRepair = true;
    g.player.gold = 100_000;
    g.player.equipment.chest = worn();
    startInn(g, 'end');
    if (g.zone.town) return; // a route exists: the night is at a real town, other tests cover it
    g.takeEvents();
    openShop(g, true);
    expect(g.zone.shop).toBeNull();
    expect(g.player.gold).toBe(100_000);
    expect(g.player.equipment.chest!.dur).toBe(20);
  });
});
