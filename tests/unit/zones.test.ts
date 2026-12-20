import { describe, expect, it } from 'vitest';
import { trainedSave } from './helpers/content.ts';
// This file pins the step with no spot (40 yards where the hero stands, the way home as the road walked out) or timings the real distances would move: it plays in a world with no positions.
import { NO_POSITIONS as CONTENT, flatGame as game, cloneFlat as cloneContent } from './helpers/no-positions.ts';
import { dollOf } from './helpers/gear.ts';
import { assertContent, validateContent } from '../../src/content/index.ts';
import type { Content, LootTable, MobDef } from '../../src/content/types.ts';
import { sanitizeV4, toSave } from '../../src/save/migrate.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, replay, simulate } from '../../src/sim/headless.ts';
import { bandGs, conOf, fullGreenGs, GEAR_FROM, grayLevel, recommendedGs, underGeared, xpFactor, zoneCon, zoneGs } from '../../src/sim/levels.ts';
import { gearDamageVs } from '../../src/sim/items.ts';
import { expectedDrops, groupOdds, rollLoot } from '../../src/sim/loot-table.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { createPlayer, defaultSave, gainXP } from '../../src/sim/player.ts';
import { Rng } from '../../src/sim/rng.ts';
import { createRun } from '../../src/sim/run.ts';
import { DEFAULT_SETTINGS, type Item } from '../../src/sim/types.ts';
import { mountK } from '../../src/sim/mount.ts';
import { questEntry } from '../../src/sim/quests.ts';
import { nextOffer } from '../../src/sim/zone/log.ts';
import { questsFor, eligibleMobs, encounterWeight, flightMarks, flightMarksOf, hearthBlocked, landed, legOf, planWork, suggestZone, townErrands, travelLeg, typicalFoe, travelLegOf, zoneGroupInit, zoneReset, type ZoneState } from '../../src/sim/zone.ts';


const MIN = 60_000;
/** Elwynn Forest (1-10), the human's start zone; Westfall (10-20) next to it; Darkshore (10-20) next to Teldrassil. */
const ELWYNN = 'zone:12';
const WESTFALL = 'zone:40';
const DARKSHORE = 'zone:148';

/*
 * The loot-table engine (CMaNGOS's semantics) on three small tables of known shape, laid over the world's: independent
 * rows, a stack, a quest row, a reference run `times` times, groups yielding one row at most (their 0-chance rows
 * sharing what the others leave), a reference filtered to one of its groups.
 */
const it0 = (name: string, over: Partial<Item> = {}): Item => ({ name, quality: 'white', kind: 'junk', use: [], level: 0, price: 5, stats: [], ...over });
const ENGINE_ITEMS: Record<string, Item> = {
  'item:10': it0('Queue d’essai', { quality: 'gray' }),
  'item:11': it0('Tissu d’essai', { kind: 'cloth', price: 10 }),
  'item:12': it0('Trophée d’essai', { price: 0 }),
  'item:20': it0('Lame d’essai', { quality: 'green', kind: 'sword', slot: 'weapon', hand: 'one', use: ['Guerrier'], level: 12 }),
  'item:21': it0('Tunique d’essai', { quality: 'green', kind: 'chest', slot: 'chest', use: ['Voleur'], level: 12 }),
  'item:22': it0('Robe d’essai', { quality: 'green', kind: 'chest', slot: 'chest', use: ['Mage'], level: 12 }),
  'item:23': it0('Anneau d’essai', { quality: 'blue', kind: 'ring', slot: 'ring', use: ['Druide'], level: 14 }),
  'item:24': it0('Bottes d’essai', { quality: 'green', kind: 'boots', slot: 'feet', use: ['Guerrier'], level: 12 }),
  'item:30': it0('Brassards d’essai', { quality: 'green', kind: 'bracers', slot: 'wrist', use: ['Voleur'], level: 11 }),
  'item:31': it0('Ceinture d’essai', { quality: 'green', kind: 'belt', slot: 'waist', use: ['Mage'], level: 11 }),
  'item:32': it0('Potion d’essai', { kind: 'potion', price: 25 }),
};
const ENGINE_TABLES: Record<string, LootTable> = {
  'test:1': { rows: [{ chance: 50, item: 'item:10' }, { chance: 20, item: 'item:11', min: 1, max: 3 }, { chance: 30, item: 'item:12', quest: true }, { chance: 10, ref: 'test:ref', times: 2 }] },
  'test:2': {
    rows: [{ chance: 100, ref: 'test:ref' }, { chance: 100, ref: 'test:ref', group: 2 }],
    groups: [[{ chance: 20, item: 'item:20' }, { chance: 0, item: 'item:21' }, { chance: 0, item: 'item:22' }], [{ chance: 30, item: 'item:23' }, { chance: 25, item: 'item:24' }]],
  },
  'test:ref': { groups: [[{ chance: 0, item: 'item:30' }, { chance: 0, item: 'item:31' }], [{ chance: 60, item: 'item:32' }]] },
};
const ENGINE: Content = (() => {
  const c = cloneContent();
  Object.assign(c.items, Object.fromEntries(Object.entries(ENGINE_ITEMS).map(([id, it]) => [id, { ...it, id }])));
  Object.assign(c.lootTables, ENGINE_TABLES);
  return assertContent(c);
})();

/** The first quest of the outing: the route starts at a giver's hub (a stop with no plan of its own), whose first offer is the quest the hero takes first. */
const firstQuest = (g: Game) => {
  const hub = g.zone.track.find((n) => n.kind === 'quest');
  return hub?.plan?.name ?? nextOffer(g, hub)?.name;
};

/** Jumps to the outing's last step, a plain fight. */
function lastStep(g: Game): void {
  const z = g.zone;
  z.outing = z.track.length - 1;
  z.track[z.outing] = { kind: 'fight' };
  z.task = null;
}
const clone = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;

/** A new human rogue (level 1, in Elwynn Forest). */
const elwynn = (seed: number, race = 'humain', over: Record<string, unknown> = {}) => {
  const save = { ...trainedSave(CONTENT, { name: 'Testeur', race, cls: 'Voleur' }), ...over };
  return { init: { seed, content: CONTENT, save }, g: new Game({ seed, content: CONTENT, save }) };
};

describe('levels', () => {
  it('gray level follows the genre’s rule', () => {
    expect([1, 5, 6, 18, 20, 39, 40, 59, 60].map(grayLevel)).toEqual([0, 0, 1, 12, 13, 31, 31, 47, 51]);
  });

  it('difficulty colors around a level-20 hero', () => {
    const cons = [13, 14, 17, 18, 22, 23, 24, 25].map((m) => conOf(20, m));
    expect(cons).toEqual(['gray', 'green', 'green', 'yellow', 'yellow', 'orange', 'orange', 'red']);
  });

  it('XP: none for gray, less below, more above (capped), fights even at even level', () => {
    expect(xpFactor(20, 20)).toBe(1);
    expect(xpFactor(20, 13)).toBe(0);
    expect(xpFactor(20, 19)).toBeCloseTo(1 - 1 / 11, 10);
    expect(xpFactor(20, 24)).toBeCloseTo(1.2, 10);
    expect(xpFactor(20, 30)).toBeCloseTo(1.2, 10);
  });

  it('a zone asks for a full doll of greens of its middle level, a dungeon for what a hero wears by then; under 70 % of the zone\'s, past 20, it reads one step harder', () => {
    expect(fullGreenGs(20)).toBe(243);
    expect(recommendedGs(20)).toBe(97);
    const z = { minLevel: 18, maxLevel: 22 };
    expect(zoneGs(z)).toBe(243);
    expect(bandGs(z)).toBe(97);
    // Up to 20 a fight costs what it always did: gear doesn't color the zone.
    expect(GEAR_FROM).toBe(20);
    expect(underGeared(0, z)).toBe(false);
    expect(zoneCon(20, z, 0)).toBe('yellow');
    const y = { minLevel: 28, maxLevel: 32 };
    expect(zoneGs(y)).toBe(364);
    expect(zoneCon(30, y, 364)).toBe('yellow');
    expect(zoneCon(30, y, 255)).toBe('yellow');
    expect(zoneCon(30, y, 254)).toBe('orange');
    expect(zoneCon(30, { minLevel: 24, maxLevel: 27 }, 0)).toBe('yellow');
    expect(zoneCon(30, { minLevel: 33, maxLevel: 36 }, 0)).toBe('red');
    expect(zoneCon(30, { minLevel: 35, maxLevel: 40 }, 0)).toBe('red');
    expect(zoneCon(30, { minLevel: 10, maxLevel: 20 }, 0)).toBe('gray');
    // What it means: monsters hit as much harder as the recommended gear's gearK is over the hero's (an empty doll: +34 %).
    const g = new Game({ content: CONTENT, seed: 1 });
    g.player.level = 20;
    g.player.equipment = {};
    expect(gearDamageVs(g.player, z, CONTENT)).toBeCloseTo(243 / (CONFIG.gear.perLevel * 20), 9);
    expect(Math.round(gearDamageVs(g.player, z, CONTENT) * 100)).toBe(34);
  });

  it('the hero stops at the level cap', () => {
    const g = new Game({ content: CONTENT, seed: 1, save: { ...defaultSave(CONTENT), level: CONFIG.levels.max } });
    gainXP(g, 3.5);
    expect(g.player.level).toBe(CONFIG.levels.max);
    expect(g.player.xp).toBe(0);
  });
});

describe('loot tables', () => {
  it('group odds: explicit chances in order, the rest shared by the 0-chance rows', () => {
    expect(groupOdds([{ chance: 20, item: 'a' }, { chance: 0, item: 'b' }, { chance: 0, item: 'c' }])).toEqual([0.2, 0.4, 0.4]);
    expect(groupOdds([{ chance: 70, item: 'a' }, { chance: 50, item: 'b' }])).toEqual([0.7, 0.30000000000000004]);
  });

  it('expected drops follow the structure: references, times, group filter, stacks, quest rows', () => {
    const one = Object.fromEntries(expectedDrops(ENGINE, 'test:1'));
    expect(one['item:10']).toBeCloseTo(0.5);
    expect(one['item:11']).toBeCloseTo(0.4); // 20 % × 2 on average
    expect(one['item:12']).toBeUndefined(); // quest row
    expect(one['item:30']).toBeCloseTo(0.1); // 10 % × 2 runs × 1/2
    expect(one['item:32']).toBeCloseTo(0.12);
    const two = Object.fromEntries(expectedDrops(ENGINE, 'test:2'));
    expect(two).toMatchObject({ 'item:20': 0.2, 'item:21': 0.4, 'item:22': 0.4, 'item:23': 0.3, 'item:24': 0.25 });
    expect(two['item:32']).toBeCloseTo(1.2); // the whole reference, then its group 2 alone
  });

  it('rolls match the expectation, and a group never gives two items', () => {
    const rng = new Rng(77);
    const N = 40_000;
    const count = new Map<string, number>();
    for (let i = 0; i < N; i++) {
      const drops = rollLoot(rng, ENGINE, 'test:2');
      const ids = drops.map((d) => d.id);
      expect(ids.filter((id) => ['item:20', 'item:21', 'item:22'].includes(id))).toHaveLength(1);
      expect(ids.filter((id) => ['item:23', 'item:24'].includes(id)).length).toBeLessThanOrEqual(1);
      for (const d of drops) count.set(d.id, (count.get(d.id) ?? 0) + d.count);
    }
    for (const [id, want] of expectedDrops(ENGINE, 'test:2')) expect((count.get(id) ?? 0) / N, id).toBeCloseTo(want, 1);
    const rng1 = new Rng(5);
    let stacks = 0;
    for (let i = 0; i < N; i++) for (const d of rollLoot(rng1, ENGINE, 'test:1')) if (d.id === 'item:11') stacks += d.count;
    expect(stacks / N).toBeCloseTo(0.4, 1);
  });

  it('CMaNGOS’s soft dedupe: an equal-chanced item already in the corpse is passed over half the time, and the draw goes on', () => {
    // A reference run twice to a two-row equal group: the second draw is the first's item half the time and keeps it half of those: a pair is 25 %, not 50 %.
    const content = {
      lootTables: {
        t: { rows: [{ chance: 100, ref: 'g', times: 2 }] },
        g: { groups: [[{ chance: 0, item: 'item:a' }, { chance: 0, item: 'item:b' }]] },
        one: { rows: [{ chance: 100, ref: 'solo', times: 2 }] },
        solo: { groups: [[{ chance: 0, item: 'item:a' }]] },
      },
    } as unknown as Content;
    const rng = new Rng(3);
    const N = 40_000;
    let pairs = 0;
    for (let i = 0; i < N; i++) {
      const ids = rollLoot(rng, content, 't').map((d) => d.id);
      expect(ids).toHaveLength(2);
      if (ids.length === 2 && ids[0] === ids[1]) pairs++;
    }
    expect(pairs / N).toBeCloseTo(0.25, 1);
    // A single row repeated: passed over half the time, and nothing left to draw: nothing.
    let twice = 0;
    for (let i = 0; i < N; i++) twice += rollLoot(rng, content, 'one').length;
    expect(twice / N).toBeCloseTo(1.5, 1);
  });

  it('with no repeat, the stream draws exactly what it drew before the dedupe (one int over the candidates)', () => {
    const content = { lootTables: { g: { groups: [[{ chance: 0, item: 'item:a' }, { chance: 0, item: 'item:b' }, { chance: 0, item: 'item:c' }]] } } } as unknown as Content;
    const a = new Rng(9);
    const b = new Rng(9);
    for (let i = 0; i < 100; i++) expect(rollLoot(a, content, 'g').map((d) => d.id)).toEqual([`item:${'abc'[b.int(3)]}`]);
  });

  it('a real table: Edwin VanCleef’s group gives one of its four items a roll, its quest row never', () => {
    const table = CONTENT.dungeons.find((d) => d.id === 'dungeon:36')!.bosses.find((b) => b.name === 'Edwin VanCleef')!.loot!;
    const group = ['item:5191', 'item:5193', 'item:5202', 'item:10399'];
    const want = expectedDrops(CONTENT, table);
    expect(group.map((id) => want.get(id))).toEqual([0.2, 0.3, 0.3, 0.2]);
    expect(want.get('item:3637')).toBeUndefined();
    const rng = new Rng(11);
    for (let i = 0; i < 2000; i++) {
      const ids = rollLoot(rng, CONTENT, table).map((d) => d.id);
      expect(ids.filter((id) => group.includes(id))).toHaveLength(1);
      expect(ids).not.toContain('item:3637');
    }
  });
});

describe('a zone of the world', () => {
  it('monsters are met by weight, within the hero’s level window; elites never by chance', () => {
    const z = CONTENT.zones.find((x) => x.id === ELWYNN)!;
    const W = CONFIG.levels.window;
    const L = 10;
    const list = eligibleMobs(z, L, false);
    // Every monster that is no elite and has a level within [7, 13]; Hogger (11), the zone's elite, apart.
    expect(list.map((m) => m.id)).toEqual(z.mobs.filter((m) => m.rank !== 'elite' && m.rank !== 'rareElite' && m.level[1] >= L + W[0] && m.level[0] <= L + W[1]).map((m) => m.id));
    expect(list.length).toBeGreaterThan(20);
    expect(eligibleMobs(z, L, true).map((m) => m.name)).toEqual(['Hogger']);
    // A zone gray to the hero (come back down to farm): its whole population up to the window's top, as it spawns there,
    // not only the closest (the Rift Spawn, 16-17); Sewer Beast (50) stays over a 30's window. Never an elite out of reach.
    // A zone still in color (Ashenvale, 18-30, for a 34) keeps the window.
    const ashenvale = CONTENT.zones.find((x) => x.id === 'zone:331')!;
    expect(eligibleMobs(ashenvale, 34, false).every((m) => m.level[1] >= 34 + W[0])).toBe(true);
    const ordinary = z.mobs.filter((m) => m.rank !== 'elite' && m.rank !== 'rareElite');
    expect(eligibleMobs(z, 30, false).map((m) => m.id)).toEqual(ordinary.filter((m) => m.level[0] <= 30 + W[1]).map((m) => m.id));
    expect(eligibleMobs(z, 30, false).map((m) => m.name)).not.toContain('Sewer Beast');
    expect(eligibleMobs(z, 60, false).length).toBeGreaterThan(20);
    // An odd creature in a 60's window (Durotar's Ratchet Bruiser, 57) is one among the zone's monsters, not all of them.
    const durotar = CONTENT.zones.find((x) => x.id === 'zone:14')!;
    expect(eligibleMobs(durotar, 60, false).length).toBeGreaterThan(20);
    expect(eligibleMobs(z, 5, true)).toEqual([]);
    expect(eligibleMobs(z, 60, true)).toEqual([]);
    // Under a zone: its lowest monsters (Westfall's 9-10s for a hero of 3).
    const westfall = CONTENT.zones.find((x) => x.id === WESTFALL)!;
    const low = Math.min(...westfall.mobs.filter((m) => m.rank !== 'elite' && m.rank !== 'rareElite').map((m) => m.level[0]));
    expect(eligibleMobs(westfall, 3, false).every((m) => m.level[0] === low)).toBe(true);
    // Each by its weight, × CONFIG.levels.near per level away from the hero (the mean over the levels it is met at: those
    // of the window).
    const k = CONFIG.levels.near;
    const want = (m: (typeof list)[number]) => {
      const lo = Math.max(m.level[0], L + W[0]);
      const hi = Math.min(m.level[1], L + W[1]);
      const ls = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
      return ((m.weight ?? 1) * ls.reduce((s, l) => s + k ** Math.abs(L - l), 0)) / ls.length;
    };
    for (const m of list) expect(encounterWeight(m, L), m.id).toBeCloseTo(want(m), 9);
    const rng = new Rng(3);
    const n = new Map<string, number>();
    for (let i = 0; i < 30_000; i++) {
      const m = rng.weighted(list, (x) => encounterWeight(x, L));
      n.set(m.id, (n.get(m.id) ?? 0) + 1);
    }
    const total = list.reduce((s, m) => s + want(m), 0);
    const top = list.reduce((a, b) => (want(b) > want(a) ? b : a));
    expect(n.get(top.id)! / 30_000).toBeCloseTo(want(top) / total, 2);
  });

  it('who you meet leans toward the hero’s level: in a wide zone, its bottom less than its middle', () => {
    const at = (level: [number, number]): MobDef => ({ id: `${level}`, name: 'x', level, color: '#000', display: 1, weight: 1, gold: [0, 0], hp: [1, 1], loot: 'empty' });
    // A hero of 18 in a 10-25 zone: a monster of 12-15 (met at 15) and one of 17-19, as common.
    expect(encounterWeight(at([12, 15]), 18)).toBeCloseTo(CONFIG.levels.near ** 3, 9);
    expect(encounterWeight(at([17, 19]), 18) / encounterWeight(at([12, 15]), 18)).toBeGreaterThan(1.9);
    // Above the hero too, by the same rule; a monster of the hero's level counts fully.
    expect(encounterWeight(at([21, 21]), 18)).toBeCloseTo(CONFIG.levels.near ** 3, 9);
    expect(encounterWeight(at([18, 18]), 18)).toBe(1);
    // Out of the window (a zone far under the hero): its weight alone, however far, so a 60 meets a zone as it spawns.
    expect(encounterWeight({ ...at([3, 4]), weight: 5 }, 60)).toBe(5);
    expect(encounterWeight({ ...at([50, 50]), weight: 1 }, 60)).toBe(1);
  });

  it('a level 60 back in a starting zone fights its gray monsters, for their own few coppers', () => {
    for (const zone of [ELWYNN, 'zone:1', 'zone:14']) {
      const g = game(7, { level: 60, xp: 0, zone });
      const { mob, level } = typicalFoe(g);
      expect(mob.level[1], zone).toBeLessThanOrEqual(12);
      expect(level).toBe(mob.level[1]);
    }
  });

  it('a hero starts in their race’s zone at level 1, quests run in order, loot comes from the tables', () => {
    const { g } = elwynn(4);
    expect(g.player).toMatchObject({ level: 1, zone: ELWYNN });
    const zd = g.zoneDef();
    // (On a route the outing starts at a giver's hub, and the hero works the log in walking order: the quest handed in first is a quest of the zone, not always the first of its list.)
    expect(g.zone.track[0].kind).toBe('quest');
    expect(elwynn(4, 'nain').g.player.zone).toBe('zone:1');
    g.settings.invitePolicy = 'none';
    const gold = g.player.gold;
    const chat: string[] = [];
    for (let t = 0; t < 10 * MIN; t += 1000) {
      simulate(g, 1000);
      for (const e of g.takeEvents()) if (e.type === 'chat') chat.push(e.segs.map((s) => (typeof s === 'string' ? s : `[${s.item.name}]`)).join(''));
    }
    expect(g.player.questsDone.length).toBeGreaterThan(3);
    // The name, before its reward: « Give Gerard a Drink. +… XP … »
    const finished = chat.filter((l) => l.startsWith('Quête terminée : ')).map((l) => l.slice(17).replace(/\. (\+|Rien).*$/, ''));
    // (The first of the list; the next ones as the chains open them.)
    expect(finished.length).toBeGreaterThanOrEqual(3);
    expect(zd.quests.some((q) => q.name === finished[0])).toBe(true);
    expect(g.player.gold).toBeGreaterThan(gold);
    // The tables' trash goes into the bag, and the innkeeper buys it back at night.
    expect(chat.some((l) => l.startsWith('Tu ramasses'))).toBe(true);
    expect(chat.some((l) => l.startsWith('L’aubergiste te rachète ton butin'))).toBe(true);
    const kept = [...g.player.bag, ...Object.values(g.player.equipment)].filter((it) => it?.id?.startsWith('item:'));
    expect(kept.length).toBeGreaterThan(0);
    // The quest rows drop only while the hero holds a quest that asks for the item (Classic's rule, v121): what only a quest row of
    // the zone's tables holds is picked up only if one of the zone's quests lists it.
    const asked = new Set(zd.quests.flatMap((q) => (q.goals ?? []).flatMap((x) => (x.kind === 'loot' || x.kind === 'gather' || x.kind === 'bring' ? [CONTENT.items[x.item].name] : []))));
    const questOnly = new Set<string>();
    for (const m of zd.mobs) for (const r of CONTENT.lootTables[m.loot!]?.rows ?? []) if (r.quest && r.item) questOnly.add(CONTENT.items[r.item]?.name ?? '');
    for (const m of zd.mobs) for (const id of expectedDrops(CONTENT, m.loot!).keys()) questOnly.delete(CONTENT.items[id].name);
    expect(questOnly.size).toBeGreaterThan(0);
    for (const name of questOnly) if (chat.some((l) => l.includes(`[${name}]`))) expect(asked.has(name), name).toBe(true);
  });

  it('a rare spawn is fought alone, even when a tank pulls two', () => {
    // Rares as common as the rest, so a few show before the hero outlevels the zone.
    const content = cloneContent();
    for (const m of content.zones.find((z) => z.id === ELWYNN)!.mobs) if (m.rank === 'rare') m.weight = 60;
    // (Seed 17: the rares of 20 minutes are few, 1 to 5 by seed; a seed the fights' draws left with none was changed, not the rule: 15 until the rogue's finisher cycle (#27) changed the estimate's pulls, 16 until the quest log (#24) changed the quests the pulls are drawn for.)
    const g = new Game({ seed: 17, content, save: { ...trainedSave(content, { name: 'Testeur', race: 'humain', cls: 'Voleur' }), level: 9 } });
    g.settings.invitePolicy = 'none';
    const tank = newMember(g, g.rng.zone, 'tank', true);
    Object.assign(tank, { temp: true, questsLeft: 99, affinity: 40 });
    // (A tank pulls two with a healer behind him: CONFIG.combat.pull.tankWithHealer.)
    const healer = newMember(g, g.rng.zone, 'heal', true);
    Object.assign(healer, { temp: true, questsLeft: 99, affinity: 40 });
    g.group.push(tank, healer);
    let rares = 0;
    let pairs = 0;
    // (40 min: the walk between two pulls is Classic's since #105, so fewer pulls a minute.)
    for (let t = 0; t < 40 * MIN && !(rares > 0 && pairs > 0); t += CONFIG.tickMs) {
      const before = g.zone.fight;
      // (The world's other players would take the rares down meanwhile, rares.ts stepOthers: they stay up here.)
      g.player.rareBack = {};
      g.step();
      const f = g.zone.fight;
      if (!f || f === before) continue;
      if (f.rank === 'rare') {
        rares++;
        expect(f.mobs).toBe(1);
      } else if (!f.elite) pairs += f.mobs === 2 ? 1 : 0;
    }
    expect(pairs).toBeGreaterThan(0);
    expect(rares).toBeGreaterThan(0);
  });

  it('a zone with no elite never offers an elite quest', () => {
    // Deadwind Pass (55-60): neither an elite nor a rare.
    // (A hunter in a doll of greens: the engine's fights are the monsters' own, and a rogue of level 55 dies in Deadwind
    // Pass more than it quests; the pet holds the hunter's blows.)
    const { g } = elwynn(2, 'nain', { cls: 'Chasseur', zone: 'zone:41', level: 55, equipment: dollOf(CONTENT, 'Chasseur', 55) });
    expect(g.zoneDef().mobs.some((m) => m.rank === 'elite' || m.rank === 'rareElite')).toBe(false);
    g.settings.invitePolicy = 'none';
    // (Deadwind Pass has no quest in the dump since v120: no made-up hunts either. Nothing to offer, so no elite quest, and no elite to fight.)
    expect(g.zoneDef().quests).toEqual([]);
    const kinds = new Set<string>();
    let elite = false;
    for (let t = 0; t < 10 * MIN; t += CONFIG.tickMs) {
      g.step();
      for (const n of g.zone.track) if (n.plan) kinds.add(n.plan.name);
      elite ||= !!g.zone.fight?.elite;
    }
    expect(g.zone.quests).toBe(0);
    expect(kinds.size).toBe(0);
    expect(elite).toBe(false);
  });
});

describe('travel', () => {
  it('takes the hero to the zone after the current fight, as a flight from the Town, and replays from the journal', () => {
    // At 10, Westfall's band: its first quests are open to them (levels.ts questOpensAt).
    const { g, init } = elwynn(6, 'humain', { level: 10 });
    g.dispatch({ type: 'setInvitePolicy', policy: 'none' });
    simulate(g, MIN);
    expect(g.dispatch({ type: 'travel', zoneId: 'nope' })).toBe(false);
    expect(g.dispatch({ type: 'travel', zoneId: ELWYNN })).toBe(false);
    expect(g.dispatch({ type: 'travel', zoneId: WESTFALL })).toBe(true);
    g.takeEvents();
    // Leg by leg (travelLegOf), the hero's zone as each one starts, the Town window, the chat and the events.
    const legs: string[] = [];
    const zones: string[] = [];
    const lines: string[] = [];
    const events = new Set<string>();
    let shopTicks = 0;
    let from = -1;
    for (let t = 0; t < MIN && !(g.player.zone === WESTFALL && g.zone.phase === 'wait'); t += CONFIG.tickMs) {
      g.step();
      if (g.zone.phase === 'travel') {
        if (from < 0) from = g.time;
        const { leg } = travelLegOf(g);
        if (legs.at(-1) !== leg) {
          legs.push(leg);
          zones.push(g.player.zone);
        }
        if (g.zone.shop) shopTicks++;
      }
      for (const e of g.takeEvents()) {
        if (from < 0 && e.type !== 'travel') continue;
        events.add(e.type === 'inn' ? `inn:${e.leg}` : e.type);
        if (e.type === 'chat' && typeof e.segs[0] === 'string') lines.push(e.segs[0]);
      }
    }
    expect(legs).toEqual(['hearth', 'town', 'fly', 'land', 'back']);
    // The zone switches at the landing, at the destination's Town.
    expect(zones).toEqual([ELWYNN, ELWYNN, ELWYNN, WESTFALL, WESTFALL]);
    // Its window opens every time (no « Ouvrir la boutique chaque nuit »), the flight waiting for it, as the night does.
    expect(g.settings.innShop).toBe(false);
    expect(shopTicks * CONFIG.tickMs).toBe(CONFIG.zone.inn.shopMs);
    // ≈ 26 s: the hearthstone, the Town, the flight, the landing, the window's 8 s, the walk in.
    const M = flightMarksOf(g);
    expect(Math.abs(g.time - from - (M.end + CONFIG.zone.inn.shopMs))).toBeLessThanOrEqual(2 * CONFIG.tickMs);
    expect(g.zone).toMatchObject({ phase: 'wait', travel: null, shop: null, outing: 0, shopDone: true });
    expect(lines).toContain('Tu utilises ta pierre de foyer pour rejoindre le maître de vol : direction Westfall (niveau 10 à 20).');
    expect(lines).toContain('Tu t’envoles vers Westfall à dos de gryphon.');
    expect(lines.some((l) => l.startsWith('Tu arrives : Westfall.'))).toBe(true);
    // The flight is no night at the inn (the offline report counts those as outings); its errands are the landing's.
    expect([...events].filter((e) => e.startsWith('inn'))).toEqual([]);
    for (const e of ['travel', 'arrivedZone', 'errands', 'shop']) expect(events.has(e), e).toBe(true);
    expect(firstQuest(g)).toBe(CONTENT.zones.find((z) => z.id === WESTFALL)!.quests[0].name);
    simulate(g, MIN);
    expect(fingerprint(replay({ ...init, save: clone(init.save) }, g.journal, g.tick))).toBe(fingerprint(g));
  });

  it('the flight’s legs: the hearthstone, the Town, the flight, the landing, the walk in; on a mount, the flight and the walk are shorter', () => {
    const I = CONFIG.zone.inn;
    const F = CONFIG.zone.flight;
    const fly = CONFIG.zone.travelMs;
    const M = flightMarks(fly, I.walkMs);
    expect(M).toEqual({ town: I.hearthMs, fly: I.hearthMs + F.townMs, land: I.hearthMs + F.townMs + fly, back: I.hearthMs + F.townMs + fly + F.landMs, end: I.hearthMs + F.townMs + fly + F.landMs + I.walkMs });
    const at = (t: number, flyMs = fly, walkMs = I.walkMs) => travelLeg({ t } as ZoneState, flyMs, walkMs);
    expect(at(0)).toEqual({ leg: 'hearth', p: 0 });
    expect(at(M.town - 1).leg).toBe('hearth');
    expect(at(M.town)).toEqual({ leg: 'town', p: 0 });
    expect(at(M.town + F.townMs / 2)).toEqual({ leg: 'town', p: 0.5 });
    expect(at(M.fly)).toEqual({ leg: 'fly', p: 0 });
    expect(at(M.fly + fly / 4)).toEqual({ leg: 'fly', p: 0.25 });
    expect(at(M.land - 1).leg).toBe('fly');
    expect(at(M.land)).toEqual({ leg: 'land', p: 0 });
    expect(at(M.land + F.landMs * F.shopAt).p).toBeCloseTo(F.shopAt, 9);
    expect(at(M.back)).toEqual({ leg: 'back', p: 0 });
    expect(at(M.end)).toEqual({ leg: 'back', p: 1 });
    expect(at(M.end + 5000)).toEqual({ leg: 'back', p: 1 });
    // The epic mount: the flight and the walk in go by twice as fast (mount.ts travelMsOf, walkBackMs), not the Towns.
    const g = new Game({ content: CONTENT, seed: 1 });
    expect(flightMarksOf(g)).toEqual(M);
    g.player.mount = 2;
    const k = mountK(g);
    expect(k).toBe(2);
    const N = flightMarksOf(g);
    expect(N).toEqual(flightMarks(fly / k, I.walkMs / k));
    expect([N.town, N.fly, N.land - N.fly, N.back - N.land, N.end - N.back]).toEqual([M.town, M.fly, fly / 2, F.landMs, I.walkMs / 2]);
    g.zone.phase = 'travel';
    g.zone.t = N.fly + fly / 4;
    expect(travelLegOf(g)).toEqual({ leg: 'fly', p: 0.5 });
    expect(legOf(g)).toEqual({ leg: 'fly', p: 0.5 });
    g.zone.phase = 'wait';
    expect(legOf(g)).toBeNull();
  });

  it('on the way, another zone changes the flight’s destination, not back to the zone left; landed, « Rester ici » does nothing and another zone flies again from this Town', () => {
    const { g, init } = elwynn(6, 'orc');
    g.dispatch({ type: 'setInvitePolicy', policy: 'none' });
    const home = g.player.zone;
    expect(g.dispatch({ type: 'travel', zoneId: DARKSHORE })).toBe(true);
    const lines: string[] = [];
    const run = (done: () => boolean) => {
      for (let t = 0; !done(); t += CONFIG.tickMs) {
        if (t > MIN) throw new Error(`still waiting (phase ${g.zone.phase}, ${travelLegOf(g).leg})`);
        g.step();
        for (const e of g.takeEvents()) if (e.type === 'chat' && typeof e.segs[0] === 'string') lines.push(e.segs[0]);
      }
    };
    run(() => g.zone.phase === 'travel' && travelLegOf(g).leg === 'town');
    // Before take-off: the departure zone is refused (it would read as landed, with no landing), another zone is taken (the route is planned again).
    expect(g.dispatch({ type: 'travel', zoneId: home })).toBe(false);
    expect(g.zone.travel).toMatchObject({ to: DARKSHORE });
    for (const e of g.takeEvents()) if (e.type === 'chat' && typeof e.segs[0] === 'string') lines.push(e.segs[0]);
    expect(lines.at(-1)).toBe('Tu es déjà en route pour Darkshore : attends d’atterrir.');
    expect(g.dispatch({ type: 'travel', zoneId: DARKSHORE })).toBe(false);
    expect(g.dispatch({ type: 'travel', zoneId: WESTFALL })).toBe(true);
    expect(g.zone.travel).toMatchObject({ to: WESTFALL });
    // On the way (the flyer is off, or the walk, the boat): the way is flown, it is not changed.
    run(() => g.zone.phase === 'travel' && travelLegOf(g).leg === 'fly');
    expect(g.dispatch({ type: 'travel', zoneId: DARKSHORE })).toBe(false);
    for (const e of g.takeEvents()) if (e.type === 'chat' && typeof e.segs[0] === 'string') lines.push(e.segs[0]);
    expect(lines.at(-1)).toBe('Tu es déjà en route pour Westfall : attends d’arriver.');
    // Landed: the destination's Town, the hearthstone still put away until the walk in ends.
    run(() => landed(g));
    expect(g.player.zone).toBe(WESTFALL);
    expect(g.zone).toMatchObject({ phase: 'travel', shop: null, shopDone: false });
    expect(travelLegOf(g).leg).toBe('land');
    expect(hearthBlocked(g)).toBe('Tu es en route pour une autre zone.');
    expect(g.dispatch({ type: 'hearth' })).toBe(false);
    expect(g.zone.hearth).toBe(false);
    expect(g.dispatch({ type: 'travel', zoneId: WESTFALL })).toBe(false);
    // Its window: then a third zone shuts it, and the group goes back to the flight master, its errands to come there.
    run(() => !!g.zone.shop);
    expect(g.zone.shopDone).toBe(true);
    expect(g.dispatch({ type: 'travel', zoneId: DARKSHORE })).toBe(true);
    expect(g.zone).toMatchObject({ phase: 'travel', travel: { to: DARKSHORE }, t: flightMarksOf(g).town, shopDone: false, shop: null });
    expect(landed(g)).toBe(false);
    for (const e of g.takeEvents()) if (e.type === 'chat' && typeof e.segs[0] === 'string') lines.push(e.segs[0]);
    expect(lines.at(-1)).toBe('Tu repars : direction Darkshore.');
    run(() => g.player.zone === DARKSHORE && g.zone.phase === 'wait');
    expect(g.zone.travel).toBeNull();
    expect(fingerprint(replay({ ...init, save: clone(init.save) }, g.journal, g.tick))).toBe(fingerprint(g));
  });

  it('a mount bought at the arrival window: the landing goes on from the window’s moment, not from where the shorter marks put the clock', () => {
    const { g } = elwynn(7, 'orc');
    g.dispatch({ type: 'setInvitePolicy', policy: 'none' });
    expect(g.dispatch({ type: 'travel', zoneId: WESTFALL })).toBe(true);
    const run = (done: () => boolean) => {
      for (let t = 0; !done(); t += CONFIG.tickMs) {
        if (t > MIN) throw new Error(`still waiting (phase ${g.zone.phase}, ${travelLegOf(g).leg})`);
        g.step();
      }
    };
    run(() => !!g.zone.shop);
    const F = CONFIG.zone.flight;
    expect(travelLegOf(g).leg).toBe('land');
    // The stables at the arrival Town: the epic mount halves the flight's marks under the frozen clock.
    g.player.level = 60;
    g.player.gold = 20_000_000;
    expect(g.dispatch({ type: 'buyMount', tier: 2 })).toBe(true);
    expect(mountK(g)).toBe(2);
    expect(g.zone.shop).not.toBeNull();
    g.dispatch({ type: 'closeShop' });
    const { leg, p } = travelLegOf(g);
    expect(leg).toBe('land');
    expect(Math.abs(p - F.shopAt)).toBeLessThan(0.01);
    run(() => g.zone.phase === 'wait');
    expect(g.zone.travel).toBeNull();
    expect(g.player.zone).toBe(WESTFALL);
  });

  it('called into a dungeon mid-flight: the trip goes on at the same mark; landed before the window, its errands done on the way in and not again', () => {
    const flying = (leg: string) => {
      const { g } = elwynn(6, 'humain', { level: 10 });
      g.dispatch({ type: 'setInvitePolicy', policy: 'none' });
      g.dispatch({ type: 'travel', zoneId: WESTFALL });
      for (let t = 0; !(g.zone.phase === 'travel' && travelLegOf(g).leg === leg); t += CONFIG.tickMs) {
        if (t > MIN) throw new Error(`no ${leg} leg`);
        g.step();
      }
      return g;
    };
    // What queue.ts enterDungeon and run.ts backToZone do.
    const g = flying('fly');
    townErrands(g);
    expect(g.zone.shopDone).toBe(false);
    const at = g.zone.t;
    zoneReset(g);
    expect(g.zone).toMatchObject({ phase: 'travel', t: at });
    expect(g.zone.travel).not.toBeNull();
    for (let t = 0; g.zone.travel && t < MIN; t += CONFIG.tickMs) g.step();
    expect(g.player.zone).toBe(WESTFALL);
    expect(g.zone.travel).toBeNull();
    expect(firstQuest(g)).toBe(CONTENT.zones.find((z) => z.id === WESTFALL)!.quests[0].name);
    const h = flying('land');
    expect(h.zone.shop).toBeNull();
    townErrands(h);
    expect(h.zone.shopDone).toBe(true);
    zoneReset(h);
    expect(h.zone).toMatchObject({ phase: 'travel', shop: null, shopDone: true });
    for (let t = 0; h.zone.travel && t < MIN; t += CONFIG.tickMs) h.step();
    expect(h.player.zone).toBe(WESTFALL);
    expect(h.zone).toMatchObject({ travel: null, shop: null });
  });

  it('zone partners stay behind, the companion comes along', () => {
    const g = new Game({ content: CONTENT, seed: 3 });
    g.player.guild.members.push({ name: 'Bouclidur', cls: 'Guerrier', race: 'nain', gender: 'm', role: 'tank', level: 18, loyalty: 60, gs: 150, xp: 0, traits: [], online: true, nextToggle: 1e9, dkp: 0, pace: 1 });
    g.player.companion = 'Bouclidur';
    zoneGroupInit(g);
    const temp = newMember(g, g.rng.zone, 'heal', true);
    Object.assign(temp, { temp: true, questsLeft: 5, affinity: 40 });
    g.group.push(temp);
    g.dispatch({ type: 'travel', zoneId: DARKSHORE });
    for (let t = 0; t < MIN && g.player.zone !== DARKSHORE; t += CONFIG.tickMs) g.step();
    expect(g.group.map((m) => m.name)).toContain('Bouclidur');
    expect(g.group.map((m) => m.name)).not.toContain(temp.name);
  });

  it('a trip asked at the inn leaves from its door at dawn: no second hearthstone, no walk back; the new zone starts a fresh outing', () => {
    const g = new Game({ content: CONTENT, seed: 3 });
    g.settings.invitePolicy = 'none';
    lastStep(g);
    for (let t = 0; t < MIN && g.zone.phase !== 'inn'; t += CONFIG.tickMs) g.step();
    expect(g.zone.phase).toBe('inn');
    g.takeEvents();
    g.dispatch({ type: 'travel', zoneId: DARKSHORE });
    const lines: string[] = [];
    const inns: string[] = [];
    const drain = () => {
      for (const e of g.takeEvents()) {
        if (e.type === 'inn') inns.push(e.leg);
        if (e.type === 'chat' && typeof e.segs[0] === 'string') lines.push(e.segs[0]);
      }
    };
    drain();
    expect(lines).toEqual(['Tu prendras le vol pour Darkshore dès que possible.']);
    simulate(g, CONFIG.zone.inn.hearthMs + CONFIG.zone.inn.stayMs - 200);
    drain();
    expect(g.zone.phase).toBe('inn');
    for (let t = 0; t < MIN && g.zone.phase !== 'travel'; t += CONFIG.tickMs) g.step();
    drain();
    expect(g.zone.phase).toBe('travel');
    // The Town leg, past the inn's door: the hearthstone was the night's.
    const { leg, p } = travelLegOf(g);
    expect(leg).toBe('town');
    expect(p).toBeCloseTo(CONFIG.zone.flight.fromTownAt, 2);
    expect(lines).toContain('Bien reposé, tu rejoins le maître de vol : direction Darkshore (niveau 10 à 20).');
    expect(lines.some((l) => l.includes('repars en chasse'))).toBe(false);
    expect(g.group[0].hp).toBe(100);
    g.zone.outing = 4;
    for (let t = 0; t < MIN && !(g.player.zone === DARKSHORE && g.zone.phase === 'wait'); t += CONFIG.tickMs) g.step();
    drain();
    expect(g.player.zone).toBe(DARKSHORE);
    expect(g.zone.outing).toBe(0);
    // The night's stay, and nothing more: no walk back out, the flight no night.
    expect(inns).toEqual(['stay']);
  });

  it('is refused in a dungeon', () => {
    const g = new Game({ content: CONTENT, seed: 1 });
    const mates = [meMate(g, 'dps'), ...(['tank', 'heal', 'dps', 'dps'] as const).map((r) => newMember(g, g.rng.queue, r, true))];
    g.run = createRun(g, CONTENT.dungeons.find((d) => d.id === 'dungeon:36')!, 7, mates, false);
    g.mode = 'dungeon';
    expect(g.dispatch({ type: 'travel', zoneId: DARKSHORE })).toBe(false);
  });

  it('« Voyager automatiquement vers la meilleure zone »: off for a new hero; off, the hero stays; on, they set off by themselves once over the band', () => {
    const outgrown = (seed: number) => {
      const save = { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }), level: 11 };
      const g = new Game({ content: CONTENT, seed, save });
      g.dispatch({ type: 'setInvitePolicy', policy: 'none' });
      return g;
    };
    // A new hero stays where he starts until the player says otherwise (the owner, 2026-12-16; on by default from 2026-12-13 to then).
    expect(DEFAULT_SETTINGS.autoTravel).toBe(false);
    expect(new Game({ content: CONTENT, seed: 5 }).settings.autoTravel).toBe(false);
    const stay = outgrown(5);
    stay.dispatch({ type: 'setAutoTravel', on: false });
    expect(stay.settings.autoTravel).toBe(false);
    simulate(stay, MIN);
    expect(stay.player.zone).toBe(ELWYNN);
    const go = outgrown(5);
    go.dispatch({ type: 'setAutoTravel', on: true });
    const want = planWork(go).zone.id;
    const lines: string[] = [];
    let first: { kind: string; by?: string } | undefined;
    for (let t = 0; t < 2 * MIN && go.player.zone === ELWYNN; t += CONFIG.tickMs) {
      go.step();
      first ??= go.zone.travel?.route?.legs.find((l) => l.kind !== 'walk' && l.kind !== 'wait');
      for (const e of go.takeEvents()) if (e.type === 'chat' && typeof e.segs[0] === 'string') lines.push(e.segs[0]);
    }
    // Where the planner sends him (plan.ts: the zone whose work pays most an hour, the way there priced) is a zone of his band, not Elwynn.
    const dest = go.player.zone;
    expect(dest).toBe(want);
    expect(dest).not.toBe(ELWYNN);
    expect(CONTENT.zones.find((z) => z.id === dest)!.minLevel).toBeLessThanOrEqual(11);
    // Elwynn still holds some work for a level 11, but another zone pays more: the planner's reason is `go`, and the line says a better zone, never « trop facile » (`leave` is the next test's).
    expect(go.zone.lastPlan?.why).toBe('go');
    expect(lines.some((l) => l.startsWith('Une meilleure zone t’attend ailleurs que Elwynn Forest'))).toBe(true);
    expect(lines.some((l) => l.includes('trop facile'))).toBe(false);
    // The line names the way the route takes first: the zeppelin or the boat when it rides, else the flight master.
    const way = first?.kind === 'ride' ? (first.by === 'zeppelin' ? 'le zeppelin' : 'le bateau') : 'le maître de vol';
    const dep = lines.find((l) => l.startsWith('Une meilleure zone'))!;
    expect(dep).toContain(`pour rejoindre ${way}`);
    if (way !== 'le maître de vol') expect(dep).not.toContain('maître de vol');
    // Within the band, it stays; and the journal replays the option.
    simulate(go, 2 * MIN);
    expect(go.player.zone).toBe(dest);
    const init = { seed: 5, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }), level: 11 } };
    expect(fingerprint(replay(init, go.journal, go.tick))).toBe(fingerprint(go));
  });

  it('a hero who outgrew the zone is told it is too easy (the planner\'s `leave`)', () => {
    const save = { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Guerrier' }), level: 20 };
    const g = new Game({ content: CONTENT, seed: 5, save });
    g.dispatch({ type: 'setInvitePolicy', policy: 'none' });
    g.dispatch({ type: 'setAutoTravel', on: true });
    const lines: string[] = [];
    for (let t = 0; t < 2 * MIN && g.player.zone === ELWYNN; t += CONFIG.tickMs) {
      g.step();
      for (const e of g.takeEvents()) if (e.type === 'chat' && typeof e.segs[0] === 'string') lines.push(e.segs[0]);
    }
    expect(g.player.zone).not.toBe(ELWYNN);
    expect(g.zone.lastPlan?.why).toBe('leave');
    expect(lines.some((l) => l.startsWith('Elwynn Forest est trop facile pour toi'))).toBe(true);
  });

  it('suggests the zone that fits the hero', () => {
    const g = new Game({ content: CONTENT, seed: 1 });
    g.player.level = 24;
    // The Barrens (10-25, the Horde's) is the human's last pick: Redridge Mountains (contested) goes first.
    expect(suggestZone(g).id).toBe('zone:44');
    g.player.level = 40;
    expect(suggestZone(g).id).toBe('zone:45');
  });

  it('a hero whose gear falls short of a zone that fits is sent to one it reaches, else the easiest, never out of their level', () => {
    // At 28: Ashenvale and Duskwood (18-30, 292 recommended) and the Wetlands (20-30, 304) have no quest left for a hero who did
    // theirs; Hillsbrad (20-30, 304) has 2 open to them and Thousand Needles (25-35, 364) the most (5).
    const g = new Game({ content: CONTENT, seed: 1 });
    g.player.level = 28;
    g.player.questsDone = ['zone:331', 'zone:10', 'zone:11'].flatMap((id) => questsFor(g, CONTENT.zones.find((z) => z.id === id)!).map(questEntry)).sort((x, y) => x - y);
    const withGs = (gs: number) => {
      g.player.equipment = gs ? { chest: { name: 'Essai', quality: 'green', kind: 'chest', slot: 'chest', use: [], level: gs, price: 1, stats: [] } } : {};
      expect(g.gearScore()).toBe(gs);
      return suggestZone(g).id;
    };
    expect(withGs(400)).toBe('zone:400');
    // 220 reaches 70 % of Hillsbrad's and the Wetlands' 304 (213), not of the Needles' 364 (255): Hillsbrad, the most quests open of those.
    expect(withGs(220)).toBe('zone:267');
    // Nothing reached: the easiest, quests done or not (Ashenvale and Duskwood share the lowest band).
    expect(['zone:331', 'zone:10']).toContain(withGs(0));
  });
});

describe('zone save', () => {
  it('keeps the zone and the quests done; an unknown zone falls back to the race’s start', () => {
    const { g } = elwynn(1);
    g.player.questsDone = [5, 8, 783];
    const s = sanitizeV4(JSON.parse(JSON.stringify(toSave(g.player))), defaultSave(CONTENT));
    expect(s).toMatchObject({ zone: ELWYNN, questsDone: [5, 8, 783] });
    expect(sanitizeV4({ ...s, questsDone: [9, -3, 'x', 2.7, 9, 4] }, defaultSave(CONTENT)).questsDone).toEqual([4, 9]);
    expect(createPlayer(CONTENT, { ...s, zone: 'nope', race: 'nain' }).zone).toBe('zone:1');
  });
});

describe('the validator', () => {
  it('catches broken loot tables, start zones and maps', () => {
    const bad = cloneContent();
    const vancleef = bad.dungeons.find((d) => d.id === 'dungeon:36')!.bosses.find((b) => b.name === 'Edwin VanCleef')!.loot!;
    bad.lootTables[vancleef].groups![0].push({ chance: 0, item: 'item:999999' });
    bad.lootTables['loop:a'] = { rows: [{ chance: 50, ref: 'loop:b' }] };
    bad.lootTables['loop:b'] = { rows: [{ chance: 50, ref: 'loop:a' }] };
    bad.lootTables[vancleef].groups![0].push({ chance: 60, item: 'item:5191' });
    bad.hero.startZone.humain = 'nope';
    bad.worldMap.rows[0] = `x${bad.worldMap.rows[0].slice(1)}`;
    (bad.worldMap as unknown as Record<string, unknown>).art = 7;
    (bad.zones[0] as unknown as Record<string, unknown>).map = '';
    const errors = validateContent(bad).join('\n');
    expect(errors).toContain('unknown item "item:999999"');
    expect(errors).toMatch(/reference cycle: loop:a → loop:b → loop:a/);
    expect(errors).toContain('over 100');
    expect(errors).toContain('unknown zone "nope"');
    expect(errors).toContain('char "x" is not in the legend');
    expect(errors).toMatch(/worldMap\.art: expected an asset id/);
    expect(errors).toMatch(/zones\[0\]\.map: expected an asset id/);
  });
});

describe('the world’s dungeons and raids', () => {
  const all = [...CONTENT.dungeons, ...CONTENT.raids];

  it('every boss and pack drops from a table of the world, every item of it known', () => {
    expect(CONTENT.dungeons).toHaveLength(25);
    expect(CONTENT.raids).toHaveLength(7);
    for (const d of all) {
      expect(d.layout, d.id).toBeDefined();
      const tables = [...d.bosses.map((b) => [b.name, b.loot] as const), ...(d.packs ?? []).flatMap((p) => p.mobs.map((m) => [p.name, m.loot] as const))];
      for (const [name, loot] of tables) {
        expect(CONTENT.lootTables?.[loot], `${d.id}: ${name}`).toBeTruthy();
        for (const id of expectedDrops(CONTENT, loot).keys()) expect(CONTENT.items?.[id], `${d.id}: ${name} drops ${id}`).toBeDefined();
      }
    }
  });

  it('most bosses drop gear, and each dungeon is entered from one of the world’s zones', () => {
    // A green or better with a slot, half a kill or more: a few bosses of the dump have next to nothing (their tables say so).
    const gear = (table: string) => [...expectedDrops(CONTENT, table, () => true)].reduce((s, [id, n]) => s + (CONTENT.items![id].slot && !['gray', 'white'].includes(CONTENT.items![id].quality) ? n : 0), 0);
    const bosses = CONTENT.dungeons.flatMap((d) => d.bosses);
    expect(bosses.filter((b) => gear(b.loot!) >= 0.5).length / bosses.length).toBeGreaterThan(0.75);
    for (const d of CONTENT.dungeons) expect(d.zone && CONTENT.zones.some((z) => z.id === d.zone), d.id).toBe(true);
  });
});
