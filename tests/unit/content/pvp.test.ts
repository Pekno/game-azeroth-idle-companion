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
const PVP_FACTIONS = ['faction:509', 'faction:510', 'faction:729', 'faction:730', 'faction:889', 'faction:890'];

describe('the PvP of the world (needs the import)', () => {
  it('holds the section, with exactly Alterac Valley, Warsong Gulch and Arathi Basin', () => {
    expect(CONTENT.pvp).toBeDefined();
    const [av, wsg, ab] = PVP().battlegrounds;
    expect(PVP().battlegrounds.map((b) => b.id)).toEqual(['bg:1', 'bg:2', 'bg:3']);
    expect([av.name, av.map, av.area, av.minLevel, av.maxLevel, av.minPlayers, av.maxPlayers]).toEqual(['Alterac Valley', 30, 2597, 51, 60, 20, 40]);
    expect([av.nodes, av.flags, av.mark]).toEqual([[], undefined, 'item:20560']);
    expect([wsg.av, ab.av]).toEqual([undefined, undefined]);
    expect([wsg.name, wsg.map, wsg.area, wsg.minLevel, wsg.maxLevel, wsg.minPlayers, wsg.maxPlayers]).toEqual(['Warsong Gulch', 489, 3277, 10, 60, 5, 10]);
    expect(wsg.nodes).toEqual([]);
    expect(wsg.flags).toBeDefined();
    expect([ab.name, ab.map, ab.area, ab.minLevel, ab.maxLevel, ab.minPlayers, ab.maxPlayers]).toEqual(['Arathi Basin', 529, 3358, 20, 60, 8, 15]);
    expect(ab.nodes.map((n) => n.name).sort()).toEqual(['Blacksmith', 'Farm', 'Gold Mine', 'Lumber Mill', 'Stables']);
  });

  it('holds Alterac Valley\u2019s eight towers, four a side, each with four bowmen and its marshal', () => {
    const av = PVP().battlegrounds[0].av!;
    expect(av.towers.map((t) => [t.id, t.side, t.name])).toEqual([
      [7, 'alliance', 'Dunbaldar South'], [8, 'alliance', 'Dunbaldar North'], [9, 'alliance', 'Icewing Bunker'], [10, 'alliance', 'Stoneheart Bunker'],
      [11, 'horde', 'Iceblood Tower'], [12, 'horde', 'Tower Point'], [13, 'horde', 'Frostwolf east Tower'], [14, 'horde', 'Frostwolf west Tower'],
    ]);
    for (const t of av.towers) expect(t.guards, t.name).toEqual([{ npc: t.side === 'alliance' ? 'npc:13358' : 'npc:13359', n: 4 }]);
    expect(av.towers.map((t) => t.marshal)).toEqual(['npc:14763', 'npc:14762', 'npc:14764', 'npc:14765', 'npc:14773', 'npc:14776', 'npc:14772', 'npc:14777']);
    for (const t of av.towers) {
      expect(CONTENT.creatures[t.marshal].name, t.name).toMatch(t.side === 'alliance' ? /Marshal$/ : /Warmaster$/);
      expect([CONTENT.creatures[t.marshal].level, CONTENT.creatures[t.marshal].rank]).toEqual([[60, 60], 'elite']);
    }
  });

  it('holds Alterac Valley\u2019s seven graveyards that change hands, three a side and Snowfall\u2019s (read from the core)', () => {
    const [bg] = PVP().battlegrounds;
    const av = bg.av!;
    expect(bg.graveyards.map((g) => g.id).sort((a, b) => a - b)).toEqual([169, 689, 690, 729, 749, 750, 751]);
    for (const g of bg.graveyards) expect(g.side, String(g.id)).toBeUndefined();
    expect(av.graveyards.map((g) => g.id).sort((a, b) => a - b)).toEqual([169, 689, 690, 729, 749, 750, 751]);
    // BattleGroundAV.h avNodeDefaults: Stormpike Aid Station, Stormpike and Stonehearth are the Alliance's, Iceblood, Frostwolf and Frostwolf Relief Hut the Horde's, Snowfall nobody's.
    expect(Object.fromEntries(av.graveyards.map((g) => [g.id, g.holder]))).toEqual({ 751: 'alliance', 689: 'alliance', 729: 'alliance', 169: null, 749: 'horde', 690: 'horde', 750: 'horde' });
  });

  it('holds Alterac Valley\u2019s generals and captains, with their casts', () => {
    const av = PVP().battlegrounds[0].av!;
    expect([av.generals.alliance.npc, av.generals.horde.npc, av.captains.alliance.npc, av.captains.horde.npc]).toEqual(['npc:11948', 'npc:11946', 'npc:11949', 'npc:11947']);
    const c = (k: string) => CONTENT.creatures[k];
    expect([c('npc:11948').name, c('npc:11946').name, c('npc:11949').name, c('npc:11947').name]).toEqual(['Vanndar Stormpike', "Drek'Thar", 'Captain Balinda Stonehearth', 'Captain Galvangar']);
    expect([c('npc:11948').level, c('npc:11948').hp, c('npc:11948').rank]).toEqual([[62, 62], [161850, 161850], 'elite']);
    expect([c('npc:11947').level, c('npc:11947').hp, c('npc:11949').hp]).toEqual([[61, 61], [125760, 125760], [100600, 100600]]);
    // The dump's EventAI is the casts: no written boss list is needed.
    for (const k of ['npc:11948', 'npc:11946', 'npc:11949', 'npc:11947']) expect(c(k).casts?.length, k).toBeGreaterThan(0);
    for (const side of ['alliance', 'horde'] as const) for (const part of [av.generals[side], av.captains[side]]) expect(part.map.every((n) => n >= 0 && n <= 1)).toBe(true);
  });

  it('holds the bowmen, marshals and warmasters as creatures of the world, and no other Alterac Valley creature', () => {
    const named = ['npc:11946', 'npc:11947', 'npc:11948', 'npc:11949', 'npc:13358', 'npc:13359', 'npc:14762', 'npc:14763', 'npc:14764', 'npc:14765', 'npc:14772', 'npc:14773', 'npc:14776', 'npc:14777'];
    for (const k of named) expect(CONTENT.creatures[k], k).toBeDefined();
    for (const k of ['npc:13358', 'npc:13359']) expect([CONTENT.creatures[k].level, CONTENT.creatures[k].rank, CONTENT.creatures[k].casts?.length]).toEqual([[59, 60], 'normal', 1]);
    expect(PVP().battlegrounds[0].av!.towers.length).toBe(8);
    expect(CONTENT.creatures['npc:13080'], 'an Irondeep Guard (a mine\u2019s ground troop)').toBeUndefined();
  });

  it('holds the six battleground factions, goods for the Arathi Basin and Alterac Valley ones', () => {
    const f = PVP().factions;
    expect(Object.keys(f).sort()).toEqual(PVP_FACTIONS);
    expect([f['faction:730'].side, f['faction:730'].battleground, f['faction:729'].side, f['faction:729'].battleground]).toEqual(['alliance', 'bg:1', 'horde', 'bg:1']);
    // Two supply officers a side, one inside the battleground and one outside: `vendor` is the lowest entry.
    expect([f['faction:730'].vendor, f['faction:730'].sellers]).toEqual([13216, [13216, 13217]]);
    expect([f['faction:729'].vendor, f['faction:729'].sellers]).toEqual([13218, [13218, 13219]]);
    expect([f['faction:509'].sellers, f['faction:510'].sellers]).toEqual([undefined, undefined]);
    const byRank = (id: string): Record<number, number> => f[id].goods.reduce<Record<number, number>>((m, g) => ((m[g.rank] = (m[g.rank] ?? 0) + 1), m), {});
    expect(byRank('faction:729')).toEqual({ 4: 1, 5: 10, 6: 6, 7: 12 });
    // Both hold the 15 goods the dump lets both sides' officers sell but names Stormpike's standing for (issue #383): the Frostwolf's at the same rank and price.
    expect(byRank('faction:730')).toEqual({ 4: 1, 5: 10, 6: 6, 7: 12 });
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

  it('takes only the Warsong, Arathi and Alterac marks, which are items of the world, one battleground\u2019s each', () => {
    for (const mark of ['item:20558', 'item:20559', 'item:20560']) expect(CONTENT.items[mark], mark).toBeDefined();
    expect(PVP().turnIns.length).toBeGreaterThan(0);
    for (const t of PVP().turnIns) {
      for (const s of t.items) expect(['item:20558', 'item:20559', 'item:20560'], t.id).toContain(s.item);
      expect(new Set(t.items.map((s) => s.item)).size, t.id).toBe(1);
    }
    // « For Great Honor » (8367, 8371, 8385, 8388) asks one mark of each: left out.
    expect(PVP().turnIns.filter((t) => t.items[0].item === 'item:20560').map((t) => t.quest)).toEqual([8369, 8375, 8383, 8387]);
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

/** Alterac Valley's parts on the world's own creatures: eight towers (four a side) with a guard and a marshal each, seven graveyards (ids 1..7), a captain and a general a side. */
function avSection(a: Record<string, any>): Record<string, any> {
  const npcs = Object.keys(a.creatures);
  const spot = { at: [10, 20], map: [0.5, 0.5] };
  const towers = Array.from({ length: 8 }, (_, k) => ({ id: 7 + k, name: `Tower ${k}`, side: k < 4 ? 'alliance' : 'horde', ...spot, guards: [{ npc: npcs[0], n: 4 }], marshal: npcs[1 + k] }));
  return {
    towers,
    graveyards: [1, 2, 3, 4, 5, 6, 7].map((id) => ({ id, holder: id === 4 ? null : id < 4 ? 'alliance' : 'horde' })),
    captains: { alliance: { ...spot, npc: npcs[10] }, horde: { ...spot, npc: npcs[11] } },
    generals: { alliance: { ...spot, npc: npcs[12] }, horde: { ...spot, npc: npcs[13] } },
  };
}

/** The small section plus a bg:1 that has Alterac Valley's parts, its two factions and two sellers a side. */
function withAv(): Record<string, any> {
  const a = withPvp();
  const spot = { at: [10, 20], map: [0.5, 0.5] };
  a.pvp.battlegrounds.unshift({
    id: 'bg:1', bg: 1, map: 401, area: 3001, name: 'Valley', minLevel: 51, maxLevel: 60, minPlayers: 20, maxPlayers: 40, mark: Object.keys(a.items)[4],
    factions: { alliance: 'faction:101', horde: 'faction:102' }, start: { alliance: spot, horde: spot },
    graveyards: [1, 2, 3, 4, 5, 6, 7].map((id) => ({ id, name: `Yard ${id}`, ...spot })), nodes: [], buffs: [], av: avSection(a),
  });
  a.pvp.factions['faction:101'] = { id: 'faction:101', name: 'Allies of 1', side: 'alliance', battleground: 'bg:1', vendor: 100, goods: [] };
  a.pvp.factions['faction:102'] = { id: 'faction:102', name: 'Horde of 1', side: 'horde', battleground: 'bg:1', goods: [] };
  return a;
}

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
    ['neither nodes, flags nor av', (a) => { delete a.pvp.battlegrounds[0].flags; }, /battlegrounds\[0\]: expected nodes, flags or av/],
    ['Alterac Valley\u2019s parts on another battleground', (a) => { a.pvp.battlegrounds[0].av = avSection(a); }, /battlegrounds\[0\]\.av: Alterac Valley's parts belong to bg:1 alone/],
    ['a faction with a second seller of the other side', (a) => { a.pvp.factions['faction:301'].sellers = [100, 200]; }, /factions\.faction:301\.sellers\[1\]: a alliance faction at a horde vendor/],
    ['sellers whose lowest is not the vendor', (a) => { a.pvp.vendors[101] = { id: 101, name: 'Second', side: 'alliance' }; a.pvp.vendors[99] = { id: 99, name: 'Lower', side: 'alliance' }; a.pvp.factions['faction:301'].sellers = [99, 100]; }, /factions\.faction:301\.sellers: expected `vendor` to be the lowest/],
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

describe('the Alterac Valley validation', () => {
  it('accepts the section with Alterac Valley\u2019s parts (no nodes, no flags) and a faction with two sellers', () => {
    const a = withAv();
    expect(pvpErrors(a)).toBe('');
    a.pvp.vendors[101] = { id: 101, name: 'Second', side: 'alliance' };
    a.pvp.factions['faction:101'].sellers = [100, 101];
    expect(pvpErrors(a)).toBe('');
  });

  const av: Array<[string, (a: Record<string, any>) => void, RegExp]> = [
    ['seven towers', (a) => { a.pvp.battlegrounds[0].av.towers.pop(); }, /av\.towers: expected 8 towers, 4 a side \(got 7: 4 Alliance, 3 Horde\)/],
    ['five Alliance towers and three Horde', (a) => { a.pvp.battlegrounds[0].av.towers[4].side = 'alliance'; }, /av\.towers: expected 8 towers, 4 a side \(got 8: 5 Alliance, 3 Horde\)/],
    ['a tower with no side', (a) => { delete a.pvp.battlegrounds[0].av.towers[0].side; }, /towers\[0\]\.side: expected alliance or horde/],
    ['a duplicate tower id', (a) => { a.pvp.battlegrounds[0].av.towers[1].id = 7; }, /towers\[1\]\.id: duplicate id 7/],
    ['a tower off its picture', (a) => { a.pvp.battlegrounds[0].av.towers[0].map = [1.5, 0.5]; }, /towers\[0\]: expected \{ at/],
    ['a tower with no guard', (a) => { a.pvp.battlegrounds[0].av.towers[0].guards = []; }, /towers\[0\]\.guards: expected at least one kind of guard/],
    ['a guard that is no creature', (a) => { a.pvp.battlegrounds[0].av.towers[0].guards[0].npc = 'npc:999999999'; }, /towers\[0\]\.guards\[0\]\.npc: expected a creature of the world/],
    ['no guard at all', (a) => { a.pvp.battlegrounds[0].av.towers[0].guards[0].n = 0; }, /towers\[0\]\.guards\[0\]\.n: expected a whole count/],
    ['a marshal that is no creature', (a) => { a.pvp.battlegrounds[0].av.towers[3].marshal = 'npc:999999999'; }, /towers\[3\]\.marshal: expected a creature of the world/],
    ['six graveyards', (a) => { a.pvp.battlegrounds[0].av.graveyards.pop(); }, /av\.graveyards: expected the 7 graveyards that change hands \(got 6\)/],
    ['a graveyard that is none of the battleground\u2019s', (a) => { a.pvp.battlegrounds[0].av.graveyards[0].id = 99; }, /graveyards\[0\]\.id: expected an id of the battleground's graveyards/],
    ['a graveyard twice', (a) => { a.pvp.battlegrounds[0].av.graveyards[1].id = 1; }, /graveyards\[1\]\.id: duplicate id 1/],
    ['a graveyard held by nobody in particular', (a) => { a.pvp.battlegrounds[0].av.graveyards[0].holder = 'neutral'; }, /graveyards\[0\]\.holder: expected alliance, horde or null/],
    ['a captain that is no creature', (a) => { a.pvp.battlegrounds[0].av.captains.horde.npc = 'npc:999999999'; }, /av\.captains\.horde\.npc: expected a creature of the world/],
    ['a general with no side\u2019s entry', (a) => { delete a.pvp.battlegrounds[0].av.generals.alliance; }, /av\.generals\.alliance: expected \{ at/],
    ['a captain off its picture', (a) => { a.pvp.battlegrounds[0].av.captains.alliance.at = [Infinity, 0]; }, /av\.captains\.alliance: expected \{ at/],
    ['no captains at all', (a) => { delete a.pvp.battlegrounds[0].av.captains; }, /av\.captains: expected a creature for each side/],
    ['an av that is no object', (a) => { a.pvp.battlegrounds[0].av = 3; }, /battlegrounds\[0\]\.av: expected \{ towers, graveyards, captains, generals \}/],
    ['one seller', (a) => { a.pvp.factions['faction:101'].sellers = [100]; }, /factions\.faction:101\.sellers: expected at least two sellers/],
    ['a seller twice', (a) => { a.pvp.factions['faction:101'].sellers = [100, 100]; }, /factions\.faction:101\.sellers: duplicate seller/],
    ['a seller that is unknown', (a) => { a.pvp.factions['faction:101'].sellers = [100, 4242]; }, /factions\.faction:101\.sellers\[1\]: expected a key of pvp\.vendors/],
  ];

  it.each(av)('reports %s', (_name, mutate, expected) => {
    const a = withAv();
    mutate(a);
    expect(pvpErrors(a)).toMatch(expected);
  });
});
