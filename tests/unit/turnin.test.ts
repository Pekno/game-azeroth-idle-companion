import { describe, expect, it, vi } from 'vitest';
import { CONTENT, dj, trainedSave } from './helpers/content.ts';
import { dollOf } from './helpers/gear.ts';
import { easyDungeon } from './helpers/fight.ts';
import { assertContent } from '../../src/content/index.ts';
import { attuneBlock, attunePrice } from '../../src/sim/attunement.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, replay, simulate, type PilotOptions } from '../../src/sim/headless.ts';
import { instantiate } from '../../src/sim/loot-table.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { bagFull, bagPut, countOf, defaultSave, innSale, isJunk, itemCount, removeItems } from '../../src/sim/player.ts';
import { bagRoom } from '../../src/sim/road.ts';
import { raidBlock } from '../../src/sim/raid.ts';
import { cmRank, gainReputation, killsRep } from '../../src/sim/reputation.ts';
import { createRun, type Run } from '../../src/sim/run.ts';
import { turnInBlock, turnInsOf } from '../../src/sim/turnin.ts';
import { homeFull } from '../../src/sim/zone.ts';

/*
 * Phase 2 of the reputation work: the dump's kill values from dungeons and raids (with MaxStanding), the emissary's turn-ins, the
 * materials kept at the cap, and the Naxxramas door.
 */

vi.setConfig({ testTimeout: 120_000 });

const R = CONFIG.reputation;
const MIN = 60_000;
const THORIUM = 'faction:59';
const DAWN = 'faction:529';
const ORE = 'item:11370';
const FIERY = 'item:17010';
const SCOURGE = 'item:12840';
/** The turn-ins by quest: ore (10 → 50), Fiery Core (1 → 200), Minion's Scourgestones (20 → 25). */
const T_ORE = 'turnin:6642';
const T_FIERY = 'turnin:6643';
const T_MINION = 'turnin:5402';
/** Searing Gorge (Thorium Brotherhood's), Western Plaguelands (Argent Dawn's). */
const GORGE = 'zone:51';
const WPL = 'zone:28';
const NAXX = 'raid:533';
/** A vendor-junk item no turn-in asks. */
const JUNK = Object.values(CONTENT.items).find((i) => i.kind === 'junk' && i.id && !CONTENT.turnIns.some((t) => t.items.some((x) => x.item === i.id)) && !(i.slot))?.id ?? 'item:2';

function hero(over: Record<string, unknown> = {}, race = 'nain', content = CONTENT): Game {
  const save = { ...trainedSave(content, { name: 'Testeur', race, gender: 'm', cls: 'Guerrier' }), level: 60, zone: GORGE, gold: 10_000_000, ...over };
  return new Game({ content, seed: 3, save });
}
/** A content where the human holds Diplomacy, a `rep` racial (the world's racials are not imported yet). */
const DIPLOMACY = { ...CONTENT, racials: { ...CONTENT.racials, humain: [{ id: 20599, name: 'Diplomacy', icon: 'x', kind: 'passive' as const, world: { what: 'rep' as const, v: 10 } }] } };
/** The Town window open (the emissary only takes things there). */
const atTown = (g: Game) => {
  g.zone.shop = { t: 0 };
};
const give = (g: Game, id: string, n: number) => {
  bagPut(g, instantiate(g.content, id)!, n);
};
const said = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));

describe('removeItems', () => {
  it('walks every stack of the item, partial ones included, and leaves the others alone', () => {
    const g = hero();
    const stack = g.content.items[ORE].stack ?? 1;
    expect(stack).toBeGreaterThan(1);
    // Three stacks of ore (full, full, partial) with a stack of something else between them.
    give(g, ORE, stack * 2 + 3);
    g.player.bag.splice(1, 0, instantiate(g.content, FIERY)!);
    const total = itemCount(g.player, ORE);
    expect(total).toBe(stack * 2 + 3);
    expect(g.player.bag.filter((b) => b.id === ORE)).toHaveLength(3);
    expect(removeItems(g.player, ORE, stack + 2)).toBe(stack + 2);
    expect(itemCount(g.player, ORE)).toBe(total - stack - 2);
    // The first stack went whole, the second lost two.
    expect(g.player.bag.filter((b) => b.id === ORE).map(countOf)).toEqual([stack - 2, 3]);
    expect(itemCount(g.player, FIERY)).toBe(1);
    // More than the bag holds: what it held came out, and the item is gone.
    expect(removeItems(g.player, ORE, 999)).toBe(stack + 1);
    expect(itemCount(g.player, ORE)).toBe(0);
    expect(g.player.bag.some((b) => b.id === ORE)).toBe(false);
    expect(removeItems(g.player, ORE, 5)).toBe(0);
    expect(itemCount(g.player, FIERY)).toBe(1);
  });
});

describe('the turn-ins', () => {
  it('are refused outside the Town, at another faction’s emissary, below the rank, and without the items', () => {
    const g = hero({ reputations: { [THORIUM]: 100 } });
    give(g, ORE, 12);
    expect(turnInBlock(g, T_ORE)).toMatch(/en ville/);
    expect(g.dispatch({ type: 'turnIn', id: T_ORE, n: 1 })).toBe(0);
    atTown(g);
    expect(turnInBlock(g, T_ORE)).toBeNull();
    // Another faction's turn-in at this emissary.
    expect(turnInBlock(g, T_MINION)).toMatch(/ne prend pas cela/);
    // A rank gate: « Gaining Acceptance » wants Amical (3 000) and stops before Honoré (9 000).
    give(g, 'item:18945', 4);
    expect(turnInBlock(g, 'turnin:7737')).toMatch(/plus de réputation/);
    g.player.reputations[THORIUM] = 3_000;
    expect(turnInBlock(g, 'turnin:7737')).toBeNull();
    g.player.reputations[THORIUM] = 9_000;
    expect(turnInBlock(g, 'turnin:7737')).toMatch(/trop haute/);
    // Missing items.
    expect(turnInBlock(g, T_FIERY)).toMatch(/Il te manque : 1 × Fiery Core/);
    // The unknown, and the zone without a faction.
    expect(turnInBlock(g, 'turnin:0')).toMatch(/ne prend pas/);
    const none = hero({ zone: 'zone:16' });
    atTown(none);
    expect(turnInBlock(none, T_ORE)).toMatch(/Aucune faction/);
  });

  it('hand in n times, clamped to the bags, across stacks, for the rank-gated reputation × Diplomacy; one chat line a press', () => {
    const g = hero({ reputations: { [THORIUM]: 100 } });
    const stack = g.content.items[ORE].stack ?? 1;
    give(g, ORE, stack + 5);
    atTown(g);
    g.takeEvents();
    const before = g.player.reputations[THORIUM];
    expect(g.dispatch({ type: 'turnIn', id: T_ORE, n: 1 })).toBe(1);
    expect(g.player.reputations[THORIUM] - before).toBe(50);
    expect(itemCount(g.player, ORE)).toBe(stack + 5 - 10);
    expect(said(g).filter((l) => /Tu remets 10 × Dark Iron Ore/.test(l))).toHaveLength(1);
    // « Tout »: as many as the bags hold (1 whole more here, with 5 left over).
    const left = itemCount(g.player, ORE);
    const times = Math.floor(left / 10);
    expect(g.dispatch({ type: 'turnIn', id: T_ORE, n: 9999 })).toBe(times);
    expect(itemCount(g.player, ORE)).toBe(left - 10 * times);
    expect(g.player.reputations[THORIUM] - before).toBe(50 * (1 + times));
    // Diplomacy (a `rep` racial of the race: a fixture, the world has none yet) adds its share.
    const h = hero({ reputations: { [THORIUM]: 100 } }, 'humain', DIPLOMACY);
    give(h, ORE, 10);
    atTown(h);
    h.dispatch({ type: 'turnIn', id: T_ORE, n: 1 });
    expect(h.player.reputations[THORIUM] - 100).toBe(Math.round(50 * (1 + CONFIG.racials.diplomacy.repPct / 100)));
  });

  it('pay nothing at Exalté and take nothing', () => {
    const g = hero({ reputations: { [THORIUM]: R.max } });
    give(g, ORE, 10);
    atTown(g);
    expect(turnInBlock(g, T_ORE)).toMatch(/déjà Exalté/);
    expect(g.dispatch({ type: 'turnIn', id: T_ORE, n: 1 })).toBe(0);
    expect(itemCount(g.player, ORE)).toBe(10);
  });

  it('the emissary lists a side’s own, each offer once', () => {
    const horde = hero({ zone: WPL }, 'orc');
    const alliance = hero({ zone: WPL });
    const dawnH = turnInsOf(horde, DAWN);
    const dawnA = turnInsOf(alliance, DAWN);
    // Eighteen quests pay the Argent Dawn: the dump's per-race copies are one offer.
    expect(CONTENT.turnIns.filter((t) => t.rep.some((r) => r.faction === DAWN)).length).toBeGreaterThan(dawnA.length);
    expect(dawnA.length).toBeGreaterThan(5);
    const keys = dawnA.map((t) => JSON.stringify([t.rep, t.items]));
    expect(new Set(keys).size).toBe(keys.length);
    for (const t of dawnH) expect(t.side).not.toBe('alliance');
    for (const t of dawnA) expect(t.side).not.toBe('horde');
    // An Alliance quest that pays two cities is none for the Horde.
    expect(turnInsOf(horde, 'faction:54')).toEqual([]);
  });
});

describe('the materials kept at the cap', () => {
  it('are sold as ever until the hero sets a faction’s aside (keepFor), then the innkeeper leaves that faction’s (a few stacks of each); below 60, junk as ever', () => {
    const g = hero();
    const stack = g.content.items[ORE].stack ?? 1;
    give(g, ORE, stack * 4);
    const ore = g.player.bag.filter((b) => b.id === ORE);
    expect(ore).toHaveLength(4);
    // The default: nothing is kept, everything is junk, whatever the standing.
    expect(g.player.keepFor).toEqual([]);
    expect(ore.map((b) => isJunk(g, b))).toEqual([true, true, true, true]);
    expect(isJunk(g, instantiate(g.content, SCOURGE)!)).toBe(true);
    // Toggled on for the Thorium Brotherhood: its ore stays, the Argent Dawn's Scourgestones still sell.
    g.dispatch({ type: 'keepFor', faction: THORIUM, on: true });
    expect(g.player.keepFor).toEqual([THORIUM]);
    expect(ore.map((b) => isJunk(g, b))).toEqual([false, false, false, true]);
    const sale = innSale(g);
    expect(sale.n).toBe(stack);
    expect(itemCount(g.player, ORE)).toBe(stack * 3);
    // An item no turn-in asks is junk still; a freshly looted stack of ore the bag can hold is kept.
    const trash = instantiate(g.content, JUNK)!;
    expect(isJunk(g, trash)).toBe(true);
    expect(isJunk(g, instantiate(g.content, SCOURGE)!)).toBe(true);
    g.dispatch({ type: 'keepFor', faction: DAWN, on: true });
    expect(isJunk(g, instantiate(g.content, SCOURGE)!)).toBe(false);
    // Off again: sold again. An unknown faction is no entry.
    g.dispatch({ type: 'keepFor', faction: THORIUM, on: false });
    g.dispatch({ type: 'keepFor', faction: 'faction:0', on: true });
    expect(g.player.keepFor).toEqual([DAWN]);
    expect(isJunk(g, g.player.bag.find((b) => b.id === ORE)!)).toBe(true);
    g.dispatch({ type: 'keepFor', faction: THORIUM, on: true });
    // Below the cap nothing is kept.
    const low = hero({ level: 59, keepFor: [THORIUM] });
    give(low, ORE, stack);
    expect(isJunk(low, low.player.bag.find((b) => b.id === ORE)!)).toBe(true);
    expect(innSale(low).n).toBe(stack);
    // Exalté with the faction it feeds: nothing to keep it for.
    const done = hero({ reputations: { [THORIUM]: R.max }, keepFor: [THORIUM] });
    give(done, ORE, 5);
    expect(isJunk(done, done.player.bag.find((b) => b.id === ORE)!)).toBe(true);
  });

  it('a bag full of them is no reason to go home (homeFull counts junk only), a junk stack among them is', () => {
    const g = hero({ keepFor: [THORIUM, DAWN] });
    g.player.hearthWhenFull = true;
    g.player.bag.length = 0;
    const mats = [ORE, FIERY, SCOURGE, 'item:11382', 'item:17011', 'item:12841', 'item:12843'];
    for (let k = 0; k < R.turnIn.keepStacks; k++) for (const id of mats) g.player.bag.push(instantiate(g.content, id)!);
    expect(g.player.bag.length).toBeGreaterThanOrEqual(bagRoom(g));
    expect(g.player.bag.every((b) => !isJunk(g, b))).toBe(true);
    expect(bagFull(g)).toBe(true);
    expect(homeFull(g)).toBe(false);
    g.player.bag[0] = instantiate(g.content, JUNK)!;
    expect(homeFull(g)).toBe(true);
  });

  it('a level-59 hero’s bag and gold are the same with or without turn-ins in the world', () => {
    const noTurnIns = structuredClone(CONTENT);
    noTurnIns.turnIns = [];
    const run = (content: typeof CONTENT) => {
      const g = hero({ level: 59, zone: GORGE }, 'nain', content);
      give(g, ORE, 30);
      give(g, FIERY, 3);
      give(g, SCOURGE, 40);
      simulate(g, 25 * MIN, { loot: 'take' });
      return { fp: fingerprint(g), bag: g.player.bag.map((i) => `${i.name}×${countOf(i)}`), gold: g.player.gold };
    };
    const a = run(CONTENT);
    const b = run(noTurnIns);
    expect(a.gold).toBe(b.gold);
    expect(a.bag).toEqual(b.bag);
    expect(a.fp).toBe(b.fp);
    // (And the mats were sold, at 59.)
    expect(a.bag.some((l) => l.startsWith('Dark Iron Ore'))).toBe(false);
  });
});

describe('the dump’s kill reputation in the dungeons and the raids', () => {
  it('a rank cap reads as CMaNGOS’s: 4 pays through Amical and stops at Honoré', () => {
    const g = hero({ zone: WPL });
    expect([0, 3_000, 9_000, 21_000, 42_000].map(cmRank)).toEqual([3, 4, 5, 6, 7]);
    expect(gainReputation(g, DAWN, 10, 4)).toBe(10);
    g.player.reputations[DAWN] = 8_999;
    expect(gainReputation(g, DAWN, 10, 4)).toBe(10);
    expect(g.player.reputations[DAWN]).toBe(9_009);
    expect(gainReputation(g, DAWN, 10, 4)).toBe(0);
    expect(gainReputation(g, DAWN, 10, 5)).toBe(10);
    expect(gainReputation(g, DAWN, 10)).toBe(10);
  });

  it('a creature pays its factions unsplit × Diplomacy, kill by kill, capped; the other side’s and unkept factions pay nothing', () => {
    // Scholomance's Argent Dawn creatures.
    const d = dj('dungeon:289');
    const mob = d.packs.flatMap((p) => p.mobs).find((m) => CONTENT.creatures[m.id].repOnKill?.some((r) => r.faction === DAWN))!;
    const entry = CONTENT.creatures[mob.id].repOnKill!.find((r) => r.faction === DAWN)!;
    const g = hero({ zone: WPL });
    const paid = killsRep(g, [{ id: mob.id, n: 3 }]);
    expect(paid.get(DAWN)).toBe(3 * entry.value);
    expect(said(g).filter((l) => /réputation auprès d’Argent Dawn/.test(l))).toHaveLength(1);
    const h = hero({ zone: WPL }, 'humain', DIPLOMACY);
    expect(killsRep(h, [{ id: mob.id, n: 1 }]).get(DAWN)).toBe(Math.round(entry.value * (1 + CONFIG.racials.diplomacy.repPct / 100)));
    // A cap reached mid-pack stops the rest.
    const c = hero({ zone: WPL, reputations: { [DAWN]: 8_999 } });
    const capped = CONTENT.creatures[mob.id].repOnKill!.find((r) => r.faction === DAWN)!.cap;
    c.player.reputations[DAWN] = capped >= 5 ? 8_999 : 2_999;
    if (capped <= 5) {
      killsRep(c, [{ id: mob.id, n: 50 }]);
      expect(cmRank(c.player.reputations[DAWN] - entry.value)).toBeLessThanOrEqual(capped);
    }
    // A closed (the other side's) city pays nothing.
    const horde = hero({ zone: WPL }, 'orc');
    const cityKill = Object.entries(CONTENT.creatures).find(([, c]) => c.repOnKill?.some((r) => r.faction === 'faction:72'));
    if (cityKill) expect(killsRep(horde, [{ id: cityKill[0], n: 1 }]).get('faction:72')).toBeUndefined();
  });

  /** A hero at 60 clears a dungeon whose creatures fall in a blow (the kills are the dump's): the points it paid, by faction. */
  function clear(dungeonId: string, start: Record<string, number> = {}): Record<string, number> {
    const content = assertContent(easyDungeon(CONTENT, dungeonId));
    const g = new Game({ content, seed: 11, save: { ...trainedSave(content, { name: 'Testeur', race: 'nain', gender: 'm', cls: 'Guerrier' }), level: 60, equipment: dollOf(CONTENT, 'Guerrier', 60, 'green', 'tank'), zone: WPL, reputations: { ...start } } });
    const mates = [meMate(g, 'dps'), ...(['tank', 'heal', 'dps', 'dps'] as const).map((role) => newMember(g, g.rng.queue, role, true))];
    const d = dj(dungeonId);
    g.run = createRun(g, d, 700, mates, false);
    g.mode = 'dungeon';
    const r: Run = g.run;
    for (let t = 0; t < 40 * MIN && !r.summary; t += 1000) simulate(g, 1000, { kickNinjas: true });
    expect(r.summary).toBe('done');
    const out: Record<string, number> = {};
    for (const [f, v] of Object.entries(g.player.reputations)) out[f] = v - (start[f] ?? 0);
    return out;
  }

  it('a full clear of Scholomance and of Stratholme pays the dump’s values (reported)', () => {
    const rows: string[] = [];
    for (const id of ['dungeon:289', 'dungeon:329']) {
      const got = clear(id);
      rows.push(`${id} ${dj(id).name}: ${JSON.stringify(got)}`);
      // Everything it pays is the Argent Dawn's.
      expect(got[DAWN] ?? 0).toBeGreaterThan(0);
      // The sum of what the creatures of its route are worth at a hero with no standing, under their caps.
      const d = dj(id);
      let max = 0;
      for (const p of d.packs) for (const m of p.mobs) for (const r of CONTENT.creatures[m.id].repOnKill ?? []) if (r.faction === DAWN) max += r.value * m.n;
      for (const b of d.bosses) for (const r of CONTENT.creatures[b.id].repOnKill ?? []) if (r.faction === DAWN) max += r.value;
      // A boss's adds (`BossDef.adds`, issue #231) are pulled with it and fall with it.
      for (const b of d.bosses) for (const a of b.adds ?? []) for (const r of CONTENT.creatures[a.id].repOnKill ?? []) if (r.faction === DAWN) max += r.value * a.n;
      expect(got[DAWN]).toBeLessThanOrEqual(max);
    }
    console.log(`full clears:\n${rows.join('\n')}`);
  });
});

describe('the Naxxramas door', () => {
  const dawn = (points: number, over: Record<string, unknown> = {}) => hero({ zone: WPL, reputations: { [DAWN]: points }, ...over });

  it('the raid refuses a hero without the rank, then without the attunement, naming what is missing', () => {
    const raid = CONTENT.raids.find((r) => r.id === NAXX)!;
    const g = dawn(0);
    expect(raidBlock(g, raid, 'w1')).toMatch(/Naxxramas : il faut être Honoré auprès d’Argent Dawn/);
    g.player.reputations[DAWN] = 9_000;
    expect(raidBlock(g, raid, 'w1')).toMatch(/harmonisation à l’émissaire d’Argent Dawn \(60 po à Honoré, 30 po à Révéré, gratuit à Exalté\)/);
    g.player.attuned.push(NAXX);
    expect(raidBlock(g, raid, 'w1') ?? '').not.toMatch(/harmonisation|Honoré auprès/);
    // The other raids have no door.
    const mc = CONTENT.raids.find((r) => r.id === 'raid:409')!;
    expect(raidBlock(dawn(0), mc, 'w1') ?? '').not.toMatch(/harmonisation|auprès/);
  });

  it('is bought at the Argent Dawn’s emissary: refused below Honoré, away from the Town, at another emissary, or short of gold', () => {
    const g = dawn(8_999);
    atTown(g);
    expect(attuneBlock(g, NAXX)).toMatch(/Il faut être Honoré/);
    expect(g.dispatch({ type: 'buyAttunement', raidId: NAXX })).toBe(false);
    g.player.reputations[DAWN] = 9_000;
    g.zone.shop = null;
    expect(attuneBlock(g, NAXX)).toMatch(/en ville/);
    atTown(g);
    g.player.gold = 599_999;
    expect(attuneBlock(g, NAXX)).toMatch(/Il te faut 60/);
    g.player.gold = 600_000;
    expect(attuneBlock(g, NAXX)).toBeNull();
    // Another faction's zone: no.
    const far = hero({ zone: GORGE, reputations: { [DAWN]: 9_000 } });
    atTown(far);
    expect(attuneBlock(far, NAXX)).toMatch(/Seul l’émissaire d’Argent Dawn/);
    // No door, no attunement.
    expect(attuneBlock(g, 'raid:409')).toMatch(/pas d’harmonisation/);
  });

  it('costs 60 po at Honoré, 30 po at Révéré and nothing at Exalté, once', () => {
    for (const [points, price] of [[9_000, 600_000], [21_000, 300_000], [42_000, 0]] as const) {
      const g = dawn(points, { gold: 700_000 });
      atTown(g);
      expect(attunePrice(g, NAXX)).toBe(price);
      expect(g.dispatch({ type: 'buyAttunement', raidId: NAXX })).toBe(true);
      expect(g.player.gold).toBe(700_000 - price);
      expect(g.player.attuned).toEqual([NAXX]);
      expect(g.dispatch({ type: 'buyAttunement', raidId: NAXX })).toBe(false);
      expect(g.player.gold).toBe(700_000 - price);
    }
    // A hero already Exalté with no gold at all can still take it.
    const broke = dawn(R.max, { gold: 0 });
    atTown(broke);
    expect(broke.dispatch({ type: 'buyAttunement', raidId: NAXX })).toBe(true);
  });

  it('the autopilot buys it when told to, and not otherwise', () => {
    const run = (pilot: PilotOptions) => {
      const g = dawn(9_000, { gold: 700_000 });
      atTown(g);
      simulate(g, 1000, pilot);
      return g.player.attuned;
    };
    expect(run({})).toEqual([]);
    expect(run({ attune: true })).toEqual([NAXX]);
  });
});

describe('determinism', () => {
  it('replays a session with turn-ins and an attunement exactly', () => {
    const bag = [{ ...instantiate(CONTENT, SCOURGE)!, count: 60 }, { ...instantiate(CONTENT, 'item:12841')!, count: 20 }];
    const save = {
      ...trainedSave(CONTENT, { name: 'Testeur', race: 'nain', gender: 'm', cls: 'Guerrier' }),
      level: 60, equipment: dollOf(CONTENT, 'Guerrier', 60, 'green', 'tank'), zone: WPL, gold: 1_000_000, reputations: { [DAWN]: 9_000 }, bag,
      settings: { ...defaultSave(CONTENT).settings, innShop: true },
    };
    const live = new Game({ content: CONTENT, seed: 5, save });
    let done = false;
    for (let t = 0; t < 40 * MIN && !done; t += CONFIG.tickMs) {
      if (live.zone.shop) {
        live.dispatch({ type: 'turnIn', id: T_MINION, n: 1 });
        live.dispatch({ type: 'turnIn', id: 'turnin:5403', n: 9999 });
        live.dispatch({ type: 'buyAttunement', raidId: NAXX });
        live.dispatch({ type: 'closeShop' });
        done = true;
      }
      live.step();
    }
    expect(done).toBe(true);
    simulate(live, 2 * MIN);
    expect(live.player.attuned).toEqual([NAXX]);
    // (Seed 5: its kills in these two minutes add rep on top of the 9,000; the hero is dressed since a pull carries its cooldowns, #67: the naked warrior no longer killed in them.)
    expect(live.player.reputations[DAWN]).toBeGreaterThan(9_000);
    expect(live.journal.map((j) => j.cmd.type)).toEqual(expect.arrayContaining(['turnIn', 'buyAttunement']));
    const again = replay({ seed: 5, content: CONTENT, save }, live.journal, live.tick);
    expect(fingerprint(again)).toBe(fingerprint(live));
    expect(again.player.attuned).toEqual([NAXX]);
  });
});
