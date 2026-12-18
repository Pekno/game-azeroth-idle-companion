import { describe, expect, it } from 'vitest';
import { rankOfRp, itemRank } from '../../src/sim/honor.ts';
import { equipAt, innSale } from '../../src/sim/player.ts';
import { equipMember } from '../../src/sim/guild.ts';
import { bgFactionHere, bgGoodBlock, bgGoods, buyBgGood, buyRank, markBlock, markHeld, markPays, markTurnIn, markTurnIns, quartermasterNews, rankBlock, rankShop } from '../../src/sim/quartermaster.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { CONTENT, cloneContent, game, saveWith } from './helpers/content.ts';
import { Game } from '../../src/sim/game.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { instantiate } from '../../src/sim/loot-table.ts';
import { nextGoals } from '../../src/sim/goals.ts';
import { autopilot } from '../../src/sim/headless.ts';
import { buildTowns } from '../../src/sim/towns.ts';
import { openShop } from '../../src/sim/zone/inn.ts';
import { factionPoints } from '../../src/sim/reputation.ts';
import { itemCount } from '../../src/sim/player.ts';
import { buffOf } from '../../src/sim/buffs.ts';
import { pricedFor } from '../../src/sim/rep.ts';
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

/* The Marks' turn-ins, the news and the goal (step 5). */

const AB = 'item:20559';
const WSG_MARK = 'item:20558';
const withMarks = (n: number, over: Record<string, unknown> = {}) => {
  const g = hero(0, over);
  const it = instantiate(CONTENT, AB)!;
  it.count = n;
  g.player.bag.push(it);
  return g;
};
const ONCE = 'pvpturnin:8396';
const AGAIN = 'pvpturnin:8398';

describe('markTurnIns', () => {
  it('lists the level’s quests of the side, the Marks only, the dump’s copies once', () => {
    const g = hero(0);
    const ids = markTurnIns(g).map((t) => t.id);
    expect(ids).toContain(ONCE);
    expect(ids).toContain(AGAIN);
    for (const t of markTurnIns(g)) {
      expect(t.side).toBe('alliance');
      expect(t.minLevel <= 60 && (t.maxLevel === undefined || t.maxLevel >= 60)).toBe(true);
    }
    const keys = markTurnIns(g).map((t) => JSON.stringify([t.items, t.rep, t.money ?? 0, t.repeatable]));
    expect(new Set(keys).size).toBe(keys.length);
    const low = game(7, { cls: 'Warrior', race: 'humain', level: 25 });
    expect(markTurnIns(low).every((t) => t.minLevel <= 25 && (t.maxLevel ?? 99) >= 25)).toBe(true);
  });

  it('asks only the Marks a battleground of the world gives', () => {
    const g = hero(0);
    const own = CONTENT.pvp!.turnIns.find((t) => t.id === ONCE)!;
    expect(markTurnIns(g)).toContain(own);
    const saved = own.items;
    try {
      own.items = [{ item: 'item:1', count: 3 }];
      expect(markTurnIns(g)).not.toContain(own);
    } finally {
      own.items = saved;
    }
    expect(CONTENT.pvp!.battlegrounds.map((b) => b.mark)).toContain(WSG_MARK);
  });
});

describe('markTurnIn', () => {
  it('pays the reputation and the money, a repeatable one as often as the Marks go with « Tout »', () => {
    const g = withMarks(9);
    const before = factionPoints(g, 'faction:509');
    expect(markHeld(g, markTurnIns(g).find((t) => t.id === AGAIN)!)).toBe(3);
    expect(markTurnIn(g, AGAIN, 99)).toBe(3);
    expect(itemCount(g.player, AB)).toBe(0);
    expect(factionPoints(g, 'faction:509') - before).toBe(markPays(g, markTurnIns(g).find((t) => t.id === AGAIN)!)[0]!.points * 3);
    expect(markTurnIn(g, AGAIN, 1)).toBe(0);
    expect(markBlock(g, AGAIN)).toBe('Il te manque 3 marques.');
  });

  it('a non-repeatable offer handed in is gone through its dump copies too', () => {
    const content = cloneContent();
    const a = content.pvp!.turnIns.find((t) => t.id === ONCE)!;
    content.pvp!.turnIns.push({ ...a, id: 'pvpturnin:copy' });
    const g = new Game({ seed: 3, content, save: saveWith({ cls: 'Guerrier', level: 60 }) });
    g.player.marksDone.push(ONCE);
    expect(markTurnIns(g).map((t) => t.id)).not.toContain('pvpturnin:copy');
  });

  it('a non-repeatable one is handed in once, pays its money, and stays gone after a reload', () => {
    const g = withMarks(9);
    const gold = g.player.gold;
    expect(markTurnIn(g, ONCE, 5)).toBe(1);
    expect(g.player.gold).toBe(gold + 9000);
    expect(itemCount(g.player, AB)).toBe(6);
    expect(g.player.marksDone).toEqual([ONCE]);
    expect(markTurnIns(g).map((t) => t.id)).not.toContain(ONCE);
    expect(markBlock(g, ONCE)).toBe('L’intendant ne prend pas cela.');
    const again = game(7, sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player))), defaultSave(CONTENT)));
    expect(again.player.marksDone).toEqual([ONCE]);
    expect(markTurnIns(again).map((t) => t.id)).not.toContain(ONCE);
  });

  it('refuses with a reason: the Marks, the Town, a faction already Exalté', () => {
    const g = withMarks(2);
    expect(markBlock(g, AGAIN)).toBe('Il te manque 1 marque.');
    const full = withMarks(3);
    expect(markBlock(full, AGAIN)).toBeNull();
    full.zone.shop = null;
    expect(markBlock(full, AGAIN)).toBe('L’intendant est en ville : passe la nuit à l’auberge.');
    full.zone.shop = { t: 0 };
    full.player.reputations['faction:509'] = CONFIG.reputation.max;
    expect(markBlock(full, AGAIN)).toBe('Tu es déjà Exalté : rien à gagner ici.');
    expect(markTurnIn(full, AGAIN, 1)).toBe(0);
  });
});

describe('the news and the goal', () => {
  it('names the buyable rank goods and the payable quests, null with neither', () => {
    const none = hero(0, { gold: 0 });
    expect(quartermasterNews(none)).toBeNull();
    expect(nextGoals(none, 'w').find((x) => x.id === 'quartermaster')).toBeUndefined();
    const marks = withMarks(3, { gold: 0 });
    expect(quartermasterNews(marks)).toMatch(/^quartermaster:\|pvpturnin:/);
    const rich = hero(RP[12]!);
    expect(quartermasterNews(rich)).toMatch(/^quartermaster:item:/);
  });

  it('opens the Town window once a session for each key', () => {
    const g = withMarks(3, { gold: 0 });
    const shop = () => g.zone.shop;
    // The quartermaster stands in the capitals only (issue #502): the night is spent in one.
    g.zone.phase = 'inn';
    g.zone.town = buildTowns(CONTENT).find((t) => t.kind === 'city' && (!t.side || t.side === 'horde'))!.id;
    openShop(g, true);
    expect(shop()?.quartermaster).toBe(true);
    g.zone.shop = null;
    openShop(g, true);
    expect(shop()?.quartermaster).toBeFalsy();
  });

  it('says one goal line for the tab', () => {
    const g = withMarks(3, { gold: 0 });
    const goal = nextGoals(g, 'w').find((x) => x.id === 'quartermaster');
    expect(goal?.text).toMatch(/^Intendant : tu as de quoi remettre 3 × .*Mark of Honor\.$/);
    expect(goal?.to).toEqual({ kind: 'town', tab: 'quartermaster' });
    const rich = hero(RP[12]!);
    expect(nextGoals(rich, 'w').find((x) => x.id === 'quartermaster')?.text).toMatch(/^Intendant : .* est à ta portée \(grade \d+\)\.$/);
  });
});

describe('the pilot', () => {
  it('with the option, hands in the Marks; off, nothing', () => {
    const g = withMarks(3);
    autopilot(g, { quartermaster: true });
    g.advance(100);
    expect(itemCount(g.player, AB)).toBe(0);
    const off = withMarks(3);
    autopilot(off, {});
    off.advance(100);
    expect(itemCount(off.player, AB)).toBe(3);
  });
});

/* The Arathi Basin faction's goods at the emissary (step 6). */

const LEAGUE = 'faction:509';
const at = (zone: string, points: number, over: Record<string, unknown> = {}) => {
  const g = game(7, { cls: 'Warrior', race: 'humain', level: 60, gold: 10_000_000, zone, ...over } as never);
  g.player.reputations[LEAGUE] = points;
  g.zone.shop = { t: 0 };
  return g;
};
const HIGHLANDS = CONTENT.zones.find((z) => z.name === 'Arathi Highlands')!.id;
const NEUTRAL = CONFIG.reputation.ranks[1].min;
const EXALTED = CONFIG.reputation.max;

describe('bgFactionHere and bgGoods', () => {
  it('is the League of Arathor in the Arathi Highlands for an alliance hero, null elsewhere and for a Warsong faction', () => {
    expect(bgFactionHere(at(HIGHLANDS, 0))?.id).toBe(LEAGUE);
    expect(bgFactionHere(at(HIGHLANDS, 0, { race: 'orc' }))?.id).toBe('faction:510');
    const other = CONTENT.zones.find((z) => z.id !== HIGHLANDS && z.name !== 'Arathi Highlands')!.id;
    expect(bgFactionHere(at(other, 0))).toBeNull();
    const wsg = CONTENT.pvp!.factions['faction:890']!;
    expect(wsg.goods.length).toBe(0);
    expect(Object.keys(CONFIG.bg.officers)).not.toContain(wsg.id);
  });

  it('lists the usable goods by rank, a piece of another class greyed', () => {
    const g = at(HIGHLANDS, EXALTED);
    const list = bgGoods(g, bgFactionHere(g)!);
    expect(list.length).toBeGreaterThan(10);
    for (let i = 1; i < list.length; i++) expect(list[i]!.good.rank >= list[i - 1]!.good.rank).toBe(true);
    expect(list.every((x) => x.item.slot || buffOf(CONTENT, x.good.item))).toBe(true);
    expect(list.some((x) => x.other)).toBe(true);
    expect(list.some((x) => !x.other)).toBe(true);
  });
});

describe('buyBgGood', () => {
  const wearable = (g: ReturnType<typeof at>) => bgGoods(g, bgFactionHere(g)!).find((x) => x.item.slot && !x.other)!;

  it('buys at the reputation rate with the standing, wearing an upgrade', () => {
    const g = at(HIGHLANDS, EXALTED);
    const row = wearable(g);
    expect(row.price).toBe(pricedFor(g, row.good.price));
    const gold = g.player.gold;
    expect(bgGoodBlock(g, row.good.item)).toBeNull();
    expect(g.dispatch({ type: 'buyBgGood', item: row.good.item, n: 1 })).toBe(true);
    expect(gold - g.player.gold).toBe(row.price);
    const owned = [...g.player.bag, ...Object.values(g.player.equipment)].some((i) => i?.id === row.good.item);
    expect(owned).toBe(true);
  });

  it('is refused below the standing, away from the Town, for another class’s piece and with no gold', () => {
    const g = at(HIGHLANDS, NEUTRAL);
    const row = bgGoods(g, bgFactionHere(g)!).find((x) => x.item.slot && !x.other && x.rank !== 'amical' && x.rank !== 'neutre')!;
    expect(bgGoodBlock(g, row.good.item)).toMatch(/^Il faut être .+ auprès de la League of Arathor\.$|^Il faut être .+ auprès /);
    expect(buyBgGood(g, row.good.item)).toBe(false);
    const rich = at(HIGHLANDS, EXALTED);
    rich.zone.shop = null;
    expect(bgGoodBlock(rich, row.good.item)).toMatch(/en ville/);
    rich.zone.shop = { t: 0 };
    const other = bgGoods(rich, bgFactionHere(rich)!).find((x) => x.other)!;
    expect(bgGoodBlock(rich, other.good.item)).toBe('Ta classe ne peut pas porter cela.');
    rich.player.gold = 0;
    expect(bgGoodBlock(rich, row.good.item)).toMatch(/^Il te faut /);
    expect(bgGoodBlock(rich, 'item:1')).toBe('L’émissaire ne vend pas cela.');
  });

  it('sells nothing in another zone', () => {
    const other = CONTENT.zones.find((z) => z.id !== HIGHLANDS)!.id;
    const g = at(other, EXALTED);
    expect(bgGoodBlock(g, 'item:20226')).toMatch(/Aucune faction/);
  });
});
