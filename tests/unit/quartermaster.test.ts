import { describe, expect, it } from 'vitest';
import { rankOfRp, itemRank } from '../../src/sim/honor.ts';
import { equipAt, innSale } from '../../src/sim/player.ts';
import { equipMember } from '../../src/sim/guild.ts';
import { buyRank, rankBlock, rankShop } from '../../src/sim/quartermaster.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { CONTENT, game } from './helpers/content.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { instantiate } from '../../src/sim/loot-table.ts';
import type { GuildMember } from '../../src/sim/types.ts';

/* The rank shop and the rank asked at each equip (issue #243, step 4). */

const RP = CONFIG.honor.ranks.map((r) => r.min);
const hero = (rp: number, over: Record<string, unknown> = {}) => {
  const g = game(7, { cls: 'Warrior', race: 'humain', level: 60, gold: 10_000_000, honor: { week: '', kills: 0, points: 0, rp, best: 0, last: null }, ...over } as never);
  g.zone.shop = { t: 0 };
  return g;
};
const dearest = (g: ReturnType<typeof hero>) => rankShop(g)[rankShop(g).length - 1]!;

describe('rankShop', () => {
  it('lists only the side’s wearable goods, once each, by rank then price', () => {
    const g = hero(RP[5]!);
    const rows = rankShop(g);
    expect(rows.length).toBeGreaterThan(5);
    expect(new Set(rows.map((r) => r.good.item)).size).toBe(rows.length);
    for (const r of rows) {
      expect(r.good.side).toBe('alliance');
      expect(r.item.slot).toBeTruthy();
    }
    for (let i = 1; i < rows.length; i++) expect(rows[i]!.rank >= rows[i - 1]!.rank).toBe(true);
    const horde = game(7, { cls: 'Warrior', race: 'orc', level: 60 });
    expect(rankShop(horde).every((r) => r.good.side === 'horde')).toBe(true);
  });
});

describe('buyRank', () => {
  it('takes the dump’s price and wears the piece when it is an upgrade', () => {
    const g = hero(RP[12]!);
    const row = rankShop(g).find((r) => r.rank <= 13 && rankBlock(g, r.good.item) === null)!;
    const gold = g.player.gold;
    expect(buyRank(g, row.good.item)).toBe(true);
    expect(g.player.gold).toBe(gold - row.price);
    const owned = [...g.player.bag, ...Object.values(g.player.equipment)].some((i) => i?.id === row.good.item);
    expect(owned).toBe(true);
  });

  it('refuses with a reason each time', () => {
    const g = hero(0);
    const top = dearest(g);
    expect(rankBlock(g, top.good.item)).toMatch(/^Grade \d+ requis \(/);
    expect(rankBlock(g, 'item:1')).toBe('L’intendant ne vend pas cela.');
    const rich = hero(RP[13]!);
    const row = rankShop(rich)[0]!;
    rich.player.gold = 0;
    expect(rankBlock(rich, row.good.item)).toMatch(/^Il te faut /);
    rich.player.gold = 10_000_000;
    rich.zone.shop = null;
    expect(rankBlock(rich, row.good.item)).toBe('L’intendant est en ville : passe la nuit à l’auberge.');
    rich.zone.shop = { t: 0 };
    expect(rankBlock(rich, row.good.item)).toBeNull();
    expect(buyRank(hero(0), top.good.item)).toBe(false);
  });
});

describe('a rank lost', () => {
  it('keeps the worn piece, refuses its copy in the bag, never sells it, and wears it again with the rank back', () => {
    const g = hero(RP[12]!);
    const row = rankShop(g).filter((r) => r.rank >= 8).find((r) => itemRank(CONTENT, r.good.item) >= 8)!;
    const it = instantiate(CONTENT, row.good.item)!;
    // The copy waits in the bag: the rank drops under it.
    g.player.honor.rp = 0;
    g.player.honor.last = null;
    expect(rankOfRp(g.player.honor.rp)).toBe(0);
    g.player.bag.push(it);
    equipAt(g, g.player.bag.indexOf(it));
    expect(g.player.bag).toContain(it);
    expect(Object.values(g.player.equipment).includes(it)).toBe(false);
    g.zone.shop = { t: 0 };
    innSale(g);
    expect(g.player.bag).toContain(it);
    g.player.honor.rp = RP[12]!;
    equipAt(g, g.player.bag.indexOf(it));
    const worn = Object.values(g.player.equipment).includes(it);
    expect(worn || !g.player.bag.includes(it)).toBe(true);
    // A reload keeps a worn piece whatever the rank.
    if (worn) {
      g.player.honor.rp = 0;
      const again = game(7, sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player))), defaultSave(CONTENT)));
      expect(Object.values(again.player.equipment).some((i) => i?.id === it.id)).toBe(true);
    }
  });
});

describe('a guild member', () => {
  it('is never handed a rank good', () => {
    const g = hero(RP[12]!);
    const row = rankShop(g)[0]!;
    const it = instantiate(CONTENT, row.good.item)!;
    const m = { name: 'Thalorik', cls: 'Warrior', role: 'tank', level: 60 } as unknown as GuildMember;
    expect(equipMember(g, m, it)).toBe(false);
  });
});
