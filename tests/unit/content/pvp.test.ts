import { describe, expect, it } from 'vitest';
import { CONTENT } from '../helpers/content.ts';
import { validateContent } from '../../../src/content/index.ts';
import { loose } from './shared.ts';

/*
 * Classic's PvP in the world (issue #237, tools/import-cmangos: the `pvp` section): the two battlegrounds, the rank gear, the battleground
 * factions and the Marks' quests; and their validation (validate/pvp.ts). The first block reads the real world and waits for the import to
 * have written the section; the second validates a small section made by hand, on a clone, and needs no import.
 */

const PVP = (): NonNullable<typeof CONTENT.pvp> => CONTENT.pvp!;
const PVP_FACTIONS = ['faction:509', 'faction:510', 'faction:889', 'faction:890'];

describe('the PvP of the world (needs the import)', () => {
  it('holds the section, with exactly Warsong Gulch and Arathi Basin', () => {
    expect(CONTENT.pvp).toBeDefined();
    const [wsg, ab] = PVP().battlegrounds;
    expect(PVP().battlegrounds.map((b) => b.id)).toEqual(['bg:2', 'bg:3']);
    expect([wsg.name, wsg.map, wsg.area, wsg.minLevel, wsg.maxLevel, wsg.minPlayers, wsg.maxPlayers]).toEqual(['Warsong Gulch', 489, 3277, 10, 60, 5, 10]);
    expect(wsg.nodes).toEqual([]);
    expect(wsg.flags).toBeDefined();
    expect([ab.name, ab.map, ab.area, ab.minLevel, ab.maxLevel, ab.minPlayers, ab.maxPlayers]).toEqual(['Arathi Basin', 529, 3358, 20, 60, 8, 15]);
    expect(ab.nodes.map((n) => n.name).sort()).toEqual(['Blacksmith', 'Farm', 'Gold Mine', 'Lumber Mill', 'Stables']);
  });

  it('has no Alterac Valley anywhere', () => {
    const text = JSON.stringify(PVP());
    expect(PVP().battlegrounds.some((b) => b.id === 'bg:1')).toBe(false);
    expect(text).not.toContain('item:20560');
    expect(text).not.toMatch(/faction:729|faction:730/);
  });

  it('holds the four battleground factions, goods only for the Arathi Basin two', () => {
    const f = PVP().factions;
    expect(Object.keys(f).sort()).toEqual(PVP_FACTIONS);
    expect([f['faction:509'].side, f['faction:509'].battleground]).toEqual(['alliance', 'bg:3']);
    expect([f['faction:510'].side, f['faction:510'].battleground]).toEqual(['horde', 'bg:3']);
    expect([f['faction:889'].side, f['faction:889'].battleground]).toEqual(['horde', 'bg:2']);
    expect([f['faction:890'].side, f['faction:890'].battleground]).toEqual(['alliance', 'bg:2']);
    expect(f['faction:509'].goods.length).toBeGreaterThan(0);
    expect(f['faction:510'].goods.length).toBeGreaterThan(0);
    expect(f['faction:889'].goods).toEqual([]);
    expect(f['faction:890'].goods).toEqual([]);
  });

  it('sells rank gear to both sides, from the same number of quartermasters', () => {
    const goods = PVP().rankGoods;
    for (const side of ['alliance', 'horde'] as const) {
      const mine = goods.filter((g) => g.side === side);
      expect(mine.length, side).toBeGreaterThan(0);
      for (const g of mine) expect(g.rank).toBeGreaterThanOrEqual(1), expect(g.rank).toBeLessThanOrEqual(14);
    }
    const quartermasters = (side: string): number => new Set(goods.filter((g) => g.side === side).map((g) => g.vendor)).size;
    expect(quartermasters('alliance')).toBe(5);
    expect(quartermasters('horde')).toBe(5);
  });

  it('takes only the Warsong and Arathi marks, which are items of the world', () => {
    for (const mark of ['item:20558', 'item:20559']) expect(CONTENT.items[mark], mark).toBeDefined();
    expect(PVP().turnIns.length).toBeGreaterThan(0);
    for (const t of PVP().turnIns) for (const s of t.items) expect(['item:20558', 'item:20559'], t.id).toContain(s.item);
  });

  it('keeps the battleground factions out of what the sim plays', () => {
    for (const id of PVP_FACTIONS) {
      expect(CONTENT.reputations[id], id).toBeUndefined();
      expect(CONTENT.factionGoods[id], id).toBeUndefined();
    }
    const asked = CONTENT.turnIns.flatMap((t) => [...t.rep.map((r) => r.faction), t.minRep?.faction, t.maxRep?.faction]);
    for (const id of PVP_FACTIONS) expect(asked, id).not.toContain(id);
    expect(CONTENT.turnIns.some((t) => t.id.startsWith('pvpturnin:'))).toBe(false);
  });

  it('validates', () => {
    expect(validateContent(CONTENT).filter((e) => e.startsWith('pvp'))).toEqual([]);
  });
});

/** A valid section of the smallest size, on items the world has today (not the marks: they come with the import). */
function withPvp(): Record<string, any> {
  const a = loose();
  const [mark1, mark2, gear, goodItem] = Object.keys(a.items);
  const spot = { at: [10, 20], map: [0.5, 0.5] };
  const bg = (n: number, mark: string, extra: Record<string, unknown>): Record<string, unknown> => ({
    id: `bg:${n}`, bg: n, map: 400 + n, area: 3000 + n, name: `Field ${n}`, minLevel: 10, maxLevel: 60, minPlayers: 5, maxPlayers: 10, mark,
    factions: { alliance: `faction:${n}01`, horde: `faction:${n}02` },
    start: { alliance: spot, horde: spot },
    graveyards: [{ id: 1, name: 'Graveyard', ...spot }],
    nodes: [], buffs: [{ kind: 'speed', ...spot }], ...extra,
  });
  a.pvp = {
    battlegrounds: [bg(2, mark1, { flags: { alliance: spot, horde: spot } }), bg(3, mark2, { nodes: [{ id: 5, name: 'Mill', ...spot }] })],
    vendors: {
      100: { id: 100, name: 'Ally Quartermaster', title: 'Armor Quartermaster', side: 'alliance' },
      200: { id: 200, name: 'Horde Quartermaster', side: 'horde' },
    },
    rankGoods: [{ item: gear, rank: 3, side: 'alliance', price: 100, vendor: 100 }],
    factions: {
      'faction:201': { id: 'faction:201', name: 'Allies of 2', side: 'alliance', battleground: 'bg:2', goods: [] },
      'faction:202': { id: 'faction:202', name: 'Horde of 2', side: 'horde', battleground: 'bg:2', goods: [] },
      'faction:301': { id: 'faction:301', name: 'Allies of 3', side: 'alliance', battleground: 'bg:3', vendor: 100, goods: [{ item: goodItem, rank: 4, price: 50 }] },
      'faction:302': { id: 'faction:302', name: 'Horde of 3', side: 'horde', battleground: 'bg:3', goods: [] },
    },
    turnIns: [{ id: 'pvpturnin:9001', quest: 9001, name: 'Marks', side: 'alliance', minLevel: 20, items: [{ item: mark2, count: 3 }], rep: [{ faction: 'faction:301', value: 100 }], repeatable: true, ender: 100 }],
  };
  // The factions' own keys: bg 2 -> 201/202, bg 3 -> 301/302.
  a.pvp.battlegrounds[0].factions = { alliance: 'faction:201', horde: 'faction:202' };
  a.pvp.battlegrounds[1].factions = { alliance: 'faction:301', horde: 'faction:302' };
  return a;
}

const pvpErrors = (a: Record<string, any>): string => validateContent(a).filter((e) => e.startsWith('pvp')).join('\n');

describe('the PvP validation', () => {
  it('accepts a world with no pvp, and a valid small section', () => {
    const a = loose();
    delete a.pvp;
    expect(validateContent(a)).toEqual([]);
    expect(validateContent(withPvp())).toEqual([]);
  });

  const cases: Array<[string, (a: Record<string, any>) => void, RegExp]> = [
    ['a battleground id that is not bg:<bg>', (a) => { a.pvp.battlegrounds[0].id = 'bg:9'; }, /battlegrounds\[0\]\.id: expected "bg:<bg>"/],
    ['a duplicate battleground', (a) => { a.pvp.battlegrounds[1].bg = 2; a.pvp.battlegrounds[1].id = 'bg:2'; }, /battlegrounds\[1\]\.id: duplicate battleground "bg:2"/],
    ['levels the wrong way round', (a) => { a.pvp.battlegrounds[0].minLevel = 61; }, /battlegrounds\[0\]\.minLevel: expected 1 <= minLevel <= maxLevel/],
    ['no players', (a) => { a.pvp.battlegrounds[0].minPlayers = 0; }, /battlegrounds\[0\]\.minPlayers/],
    ['more minimum than maximum players', (a) => { a.pvp.battlegrounds[0].minPlayers = 11; }, /battlegrounds\[0\]\.minPlayers/],
    ['a mark that is no item', (a) => { a.pvp.battlegrounds[0].mark = 'item:999999999'; }, /battlegrounds\[0\]\.mark: expected an item of the world/],
    ['a faction that is not in pvp.factions', (a) => { a.pvp.battlegrounds[0].factions.horde = 'faction:777'; }, /battlegrounds\[0\]\.factions\.horde: expected a key of pvp\.factions/],
    ['a faction of the other side', (a) => { a.pvp.battlegrounds[0].factions.horde = 'faction:201'; }, /battlegrounds\[0\]\.factions\.horde: expected a faction of the horde side/],
    ['a faction of another battleground', (a) => { a.pvp.battlegrounds[0].factions.horde = 'faction:302'; }, /battlegrounds\[0\]\.factions\.horde: expected a faction of bg:2/],
    ['a map position outside the picture', (a) => { a.pvp.battlegrounds[0].start.horde.map = [1.2, 0.5]; }, /battlegrounds\[0\]\.start\.horde: expected \{ at/],
    ['a position that is not finite', (a) => { a.pvp.battlegrounds[0].graveyards[0].at = [Infinity, 1]; }, /battlegrounds\[0\]\.graveyards\[0\]: expected \{ at/],
    ['no graveyard', (a) => { a.pvp.battlegrounds[0].graveyards = []; }, /battlegrounds\[0\]\.graveyards: expected at least one graveyard/],
    ['a duplicate graveyard id', (a) => { a.pvp.battlegrounds[0].graveyards.push({ ...a.pvp.battlegrounds[0].graveyards[0] }); }, /graveyards\[1\]\.id: duplicate id 1/],
    ['neither nodes nor flags', (a) => { delete a.pvp.battlegrounds[0].flags; }, /battlegrounds\[0\]: expected nodes or flags/],
    ['a flag with one side only', (a) => { delete a.pvp.battlegrounds[0].flags.horde; }, /battlegrounds\[0\]\.flags\.horde/],
    ['a node with no name', (a) => { a.pvp.battlegrounds[1].nodes[0].name = ''; }, /battlegrounds\[1\]\.nodes\[0\]\.name: expected a name/],
    ['a duplicate node id', (a) => { a.pvp.battlegrounds[1].nodes.push({ ...a.pvp.battlegrounds[1].nodes[0] }); }, /nodes\[1\]\.id: duplicate id 5/],
    ['a buff of an unknown kind', (a) => { a.pvp.battlegrounds[0].buffs[0].kind = 'haste'; }, /buffs\[0\]\.kind: expected speed, food or berserk/],
    ['a vendor whose key is not its id', (a) => { a.pvp.vendors[100].id = 101; }, /pvp\.vendors\.100: expected \{ id \(its key\)/],
    ['a vendor with no name', (a) => { a.pvp.vendors[100].name = ''; }, /pvp\.vendors\.100\.name/],
    ['a vendor of no side', (a) => { a.pvp.vendors[200].side = 'neutral'; }, /pvp\.vendors\.200\.side/],
    ['a rank good that is no item', (a) => { a.pvp.rankGoods[0].item = 'item:999999999'; }, /rankGoods\[0\]\.item: expected an item of the world/],
    ['a rank of 0', (a) => { a.pvp.rankGoods[0].rank = 0; }, /rankGoods\[0\]\.rank: expected a rank from 1 to 14/],
    ['a rank of 15', (a) => { a.pvp.rankGoods[0].rank = 15; }, /rankGoods\[0\]\.rank/],
    ['a negative price', (a) => { a.pvp.rankGoods[0].price = -1; }, /rankGoods\[0\]\.price/],
    ['a rank good at an unknown vendor', (a) => { a.pvp.rankGoods[0].vendor = 4242; }, /rankGoods\[0\]\.vendor: expected a key of pvp\.vendors/],
    ['a rank good at a vendor of the other side', (a) => { a.pvp.rankGoods[0].vendor = 200; }, /rankGoods\[0\]\.vendor: a alliance good at a horde vendor/],
    ['the same rank good twice at a vendor', (a) => { a.pvp.rankGoods.push({ ...a.pvp.rankGoods[0] }); }, /rankGoods\[1\]: duplicate/],
    ['a faction whose key is not its id', (a) => { a.pvp.factions['faction:201'].id = 'faction:999'; }, /pvp\.factions\.faction:201: expected \{ id \(its key/],
    ['a faction id that is not faction:<n>', (a) => { a.pvp.factions.mine = { ...a.pvp.factions['faction:201'], id: 'mine' }; }, /pvp\.factions\.mine: expected \{ id/],
    ['a faction of an unknown battleground', (a) => { a.pvp.factions['faction:201'].battleground = 'bg:9'; }, /factions\.faction:201\.battleground: expected a battleground of pvp/],
    ['a faction already in reputations', (a) => { a.reputations['faction:201'] = a.reputations[Object.keys(a.reputations)[0]]; }, /pvp\.factions\.faction:201: is also a key of reputations/],
    ['a faction vendor that is unknown', (a) => { a.pvp.factions['faction:301'].vendor = 4242; }, /factions\.faction:301\.vendor: expected a key of pvp\.vendors/],
    ['a faction vendor of the other side', (a) => { a.pvp.factions['faction:301'].vendor = 200; }, /factions\.faction:301\.vendor: a alliance faction at a horde vendor/],
    ['goods with no vendor', (a) => { delete a.pvp.factions['faction:301'].vendor; }, /factions\.faction:301\.goods: a faction with goods needs a vendor/],
    ['a good that is no item', (a) => { a.pvp.factions['faction:301'].goods[0].item = 'item:999999999'; }, /goods\[0\]\.item: expected an item of the world/],
    ['a good below Friendly', (a) => { a.pvp.factions['faction:301'].goods[0].rank = 3; }, /goods\[0\]\.rank: expected a standing from 4/],
    ['a good above Exalted', (a) => { a.pvp.factions['faction:301'].goods[0].rank = 8; }, /goods\[0\]\.rank/],
    ['a good with a negative price', (a) => { a.pvp.factions['faction:301'].goods[0].price = -5; }, /goods\[0\]\.price/],
    ['a good twice', (a) => { const g = a.pvp.factions['faction:301'].goods; g.push({ ...g[0] }); }, /goods\[1\]\.item: duplicate good/],
    ['a turn-in id that is not pvpturnin:<quest>', (a) => { a.pvp.turnIns[0].id = 'turnin:9001'; }, /turnIns\[0\]\.id: expected "pvpturnin:<quest>"/],
    ['a turn-in twice', (a) => { a.pvp.turnIns.push({ ...a.pvp.turnIns[0] }); }, /turnIns\[1\]\.id: duplicate turn-in/],
    ['a turn-in that takes nothing', (a) => { a.pvp.turnIns[0].items = []; }, /turnIns\[0\]\.items: expected at least one mark/],
    ['a turn-in that takes an item that is no mark', (a) => { a.pvp.turnIns[0].items[0].item = Object.keys(a.items)[2]; }, /turnIns\[0\]\.items\[0\]: expected the Mark of Honor/],
    ['a turn-in that takes none of a mark', (a) => { a.pvp.turnIns[0].items[0].count = 0; }, /turnIns\[0\]\.items\[0\]\.count/],
    ['a turn-in paying an unknown faction', (a) => { a.pvp.turnIns[0].rep[0].faction = 'faction:21'; }, /turnIns\[0\]\.rep\[0\]: expected a faction of pvp\.factions/],
    ['a turn-in paying the other side’s faction', (a) => { a.pvp.turnIns[0].rep[0].faction = 'faction:302'; }, /turnIns\[0\]\.rep\[0\]\.faction: a alliance quest paying a horde faction/],
    ['a turn-in paying nothing', (a) => { a.pvp.turnIns[0].rep[0].value = 0; }, /turnIns\[0\]\.rep\[0\]\.value: expected a positive value/],
    ['a turn-in with negative money', (a) => { a.pvp.turnIns[0].money = -1; }, /turnIns\[0\]\.money/],
    ['a turn-in for level 0', (a) => { a.pvp.turnIns[0].minLevel = 0; }, /turnIns\[0\]\.minLevel/],
    ['a turn-in whose max level is under its min', (a) => { a.pvp.turnIns[0].maxLevel = 10; }, /turnIns\[0\]\.maxLevel/],
    ['a turn-in at an unknown ender', (a) => { a.pvp.turnIns[0].ender = 4242; }, /turnIns\[0\]\.ender: expected a key of pvp\.vendors/],
    ['a turn-in at an ender of the other side', (a) => { a.pvp.turnIns[0].ender = 200; }, /turnIns\[0\]\.ender: a alliance quest at a horde creature/],
    ['a section that is not an object', (a) => { a.pvp = []; }, /^pvp: expected \{ battlegrounds/],
  ];

  it.each(cases)('reports %s', (_name, mutate, expected) => {
    const a = withPvp();
    mutate(a);
    expect(pvpErrors(a)).toMatch(expected);
  });
});
