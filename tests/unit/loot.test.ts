import { describe, expect, it, vi } from 'vitest';
import { CONTENT, dj } from './helpers/content.ts';
import { easyDungeon } from './helpers/fight.ts';
import { veteranSave } from './helpers/gear.ts';
import { assertContent } from '../../src/content/index.ts';
import { dungeonById } from '../../src/content/index.ts';
import { expectedDrops } from '../../src/sim/loot-table.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { repairBill, repairGear, repairPrice } from '../../src/sim/forge.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, replay, simulate, type PilotOptions } from '../../src/sim/headless.ts';
import { choose, needCost, spawnRoll } from '../../src/sim/loot.ts';
import { meMate, newMember } from '../../src/sim/members.ts';
import { defaultSave } from '../../src/sim/player.ts';
import { decayRep, incidentSlots, priceK, repRank, rollBonus, startPatience, strangerNeed } from '../../src/sim/rep.ts';
import { restock, supplyCost, supplyPrice } from '../../src/sim/road.ts';
import { createRun, repText, type Run } from '../../src/sim/run.ts';
import { itemRepairCost } from '../../src/sim/scale.ts';
import type { Item, Mate, Player } from '../../src/sim/types.ts';

/*
 * Phase D of the loop audit: the incident budget, the group's bonus (« Prime du groupe »), the reputation's ranks with
 * their perks and their decay, the cohesion of a patient group, and the roll policies.
 */

const MIN = 60_000;
// (The prime tests play a hundred whole runs of the engine's fights: about 10 s alone, up to three times that in the
// full suite, whose workers outnumber the cores.)
vi.setConfig({ testTimeout: 60_000 });
const L = CONFIG.loot;
const PAT = L.patience;
/** The default hero at level 18 in Westfall (a new hero can't queue yet). */
const VETERAN = { ...defaultSave(CONTENT), role: 'heal' as const, level: 18, zone: 'zone:40' };
/** The Deadmines (16-21), Westfall's dungeon. */
const DEADMINES = dj('dungeon:36');
/** The content where its creatures are harmless and fall in a blow: these tests are about the run around the fights (the fights are the engine's: sim.test.ts, run-fight.test.ts). */
const EASY = assertContent(easyDungeon(CONTENT, DEADMINES.id));
const cloneContent = () => structuredClone(EASY);

/** A game already inside a run of the Deadmines, with four strangers (clean unless `traits`). */
/** A bag full of supplies: the breaks between pulls cost the hero no reputation (an empty one does, CONFIG.dungeon.unprepared). */
const PACKED = { food: 400, drink: 400, potion: 0, mana: 0 };

function inRun(seed = 1, rep = 60, clean = true): { g: Game; r: Run } {
  const g = new Game({ content: EASY, seed, save: { ...VETERAN, rep, supplies: PACKED } });
  const roles = ['tank', 'heal', 'dps', 'dps'] as const;
  const mates = [meMate(g, 'dps'), ...roles.map((role) => newMember(g, g.rng.queue, role, clean))];
  g.run = createRun(g, DEADMINES, 700 + seed, mates, false);
  g.mode = 'dungeon';
  return { g, r: g.run };
}

const item = (over: Partial<Item>): Item => ({ name: 'Objet test', quality: 'blue', kind: 'mace', slot: 'weapon', use: ['Druide'], level: 40, price: 100, stats: [], ...over });

const chat = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : s.item.name)).join('')] : []));

/** Steps the run to its summary (the ninjas kicked, as the idle player does), 150 game minutes at most (a run is Classic's length). */
function finish(g: Game, r: Run, pilot: PilotOptions = { kickNinjas: true }): void {
  for (let t = 0; t < 150 * MIN && !r.summary; t += 1000) simulate(g, 1000, pilot);
  expect(r.summary).toBe('done');
}

describe('the incident budget', () => {
  it('one slot drawn when the run starts, on one of its fights, by the rules; the same seed, the same plan', () => {
    let filled = 0;
    const N = 300;
    for (let seed = 1; seed <= N; seed++) {
      const { r } = inRun(seed, 60, false);
      const again = inRun(seed, 60, false).r;
      expect(again.incidents).toEqual(r.incidents);
      expect(r.incidents.length).toBeLessThanOrEqual(1);
      for (const x of r.incidents) {
        const node = r.map.route[x.at];
        expect(['pack', 'boss']).toContain(node.t);
        expect(x.played).toBe(false);
        if (x.inc === 'dc') expect(node.t).toBe('boss');
        if (x.inc === 'leeroy') expect([node.t, r.map.route[x.at + 1]?.t]).toEqual(['pack', 'pack']);
        if (x.inc === 'leeroy' || x.inc === 'gear' || x.inc === 'afk') expect(r.mates.some((m) => m.traits.includes(x.inc as never))).toBe(true);
      }
      filled += r.incidents.length;
    }
    // ≈ CONFIG.dungeon.incidentPerRun of the runs.
    expect(filled / N).toBeGreaterThan(CONFIG.dungeon.incidentPerRun - 0.08);
    expect(filled / N).toBeLessThan(CONFIG.dungeon.incidentPerRun + 0.08);
  });

  it('plays once, on its fight’s first try, and no fight has another', () => {
    for (const seed of [2, 3, 5, 8, 13, 21]) {
      const { g, r } = inRun(seed, 60, false);
      const plan = r.incidents.map((x) => ({ ...x }));
      const seen: Array<{ at: number; inc: string | null; att: number }> = [];
      let last = r.fight;
      for (let t = 0; t < 150 * MIN && !r.summary; t += CONFIG.tickMs) {
        g.step();
        if (r.kickOffer) g.dispatch({ type: 'voteKick' });
        for (const roll of g.rolls) if (!roll.choices.Toi) g.dispatch({ type: 'roll', rollId: roll.id, choice: 'pass' });
        if (r.fight && r.fight !== last) seen.push({ at: r.i, inc: r.fight.inc, att: r.att });
        last = r.fight;
      }
      expect(r.summary, `seed ${seed}`).toBe('done');
      const played = seen.filter((f) => f.inc);
      expect(played.length, `seed ${seed}`).toBe(plan.length);
      for (const [k, f] of played.entries()) expect(f).toMatchObject({ at: plan[k].at, att: 0 });
      expect(r.incidents.every((x) => x.played)).toBe(true);
    }
  });

  it('a bad rank gets one more slot', () => {
    expect(incidentSlots(inRun(1, 60).g)).toBe(1);
    expect(incidentSlots(inRun(1, 30).g)).toBe(2);
    expect(incidentSlots(inRun(1, 5).g)).toBe(2);
    let two = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const { r } = inRun(seed, 10, false);
      expect(r.incidents.length).toBeLessThanOrEqual(2);
      if (r.incidents.length === 2) {
        two++;
        expect(r.incidents[0].at).not.toBe(r.incidents[1].at);
      }
    }
    expect(two).toBeGreaterThan(5);
  });

  it('a session with a run replays exactly, its incidents included', () => {
    const init = { seed: 32, content: CONTENT, save: veteranSave(CONTENT) };
    const live = new Game(init);
    simulate(live, 12 * MIN, { queue: { roles: ['dps'], random: true, dungeons: [] }, recruit: true, rolls: 'aggressive' });
    live.dispatch({ type: 'setRollPolicy', policy: 'fair' });
    simulate(live, 6 * MIN, { queue: { roles: ['dps'], random: true, dungeons: [] }, recruit: true });
    expect(live.player.trips).toBeGreaterThan(0);
    expect(live.journal.some((j) => j.cmd.type === 'setRollPolicy')).toBe(true);
    const again = replay(init, live.journal, live.tick);
    expect(fingerprint(again)).toBe(fingerprint(live));
  });
});

describe('the group’s bonus (« Prime du groupe »)', () => {
  it('a clean run with a patient group: the group thanks the hero, +1 reputation, sometimes an item of a boss’s table for them alone, never one that fell', () => {
    const table = new Set(DEADMINES.bosses.flatMap((b) => [...expectedDrops(CONTENT, b.loot).keys()]));
    let withItem = 0;
    let without = 0;
    for (let seed = 1; seed <= 40 && !(withItem && without); seed++) {
      const { g, r } = inRun(seed);
      const rep0 = g.player.rep;
      chat(g);
      finish(g, r);
      // A group that lost patience on the way (a pack's rolls, a wipe) gets no bonus: that is the next test's.
      if (r.abuses || r.patience < L.prime.patience) continue;
      expect(r.prime).not.toBeNull();
      expect(r.prime!.rep).toBe(L.prime.rep);
      const lines = chat(g).filter((l) => l.startsWith('Le groupe te remercie'));
      expect(lines).toHaveLength(1);
      // The clear's and the prime's reputation, less a few seconds' drift.
      expect(g.player.rep).toBeGreaterThan(rep0 + CONFIG.dungeon.clearRep + L.prime.rep - 0.01);
      if (r.prime!.item) {
        withItem++;
        const it = r.prime!.item;
        expect(r.won).toContain(it);
        // An item of one of the bosses' tables that did not fall in the run: with a slot, green or better.
        expect(table.has(it.id!), it.name).toBe(true);
        expect(r.dropped.has(it.id!), it.name).toBe(false);
        expect(it.slot).toBeDefined();
        expect(['green', 'blue', 'purple']).toContain(it.quality);
        expect(lines[0]).toContain(it.name);
        expect(g.lootLog.some((e) => e.item === it && e.how === 'Prime du groupe')).toBe(true);
      } else {
        without++;
        expect(lines[0]).toBe(`Le groupe te remercie : +${repText(L.prime.rep)} de réputation.`);
      }
    }
    expect(withItem).toBeGreaterThan(0);
    expect(without).toBeGreaterThan(0);
  });

  it('no bonus after a Need that cost the group patience, even a patient one', () => {
    const { g, r } = inRun(3);
    // A usable item that is no upgrade: −10 patience, the group still at 90.
    const weak = item({ quality: 'white', level: 1 });
    spawnRoll(g, weak);
    g.dispatch({ type: 'roll', rollId: g.rolls[0].id, choice: 'need' });
    expect(r.abuses).toBe(1);
    expect(r.patience).toBe(PAT.start + PAT.needNotUpgrade);
    chat(g);
    finish(g, r);
    expect(r.patience).toBeGreaterThanOrEqual(L.prime.patience);
    expect(r.prime).toBeNull();
    expect(chat(g).some((l) => l.startsWith('Le groupe te remercie'))).toBe(false);
  });

  /**
   * A Deadmines whose bosses' tables are `tables` (by boss index; the others drop nothing), two bluish items for the druid
   * made. Validated here, once: the tests play a hundred runs on it, and validating the world a run doubled their time.
   */
  const withBosses = (tables: Record<number, string>, make: (c: ReturnType<typeof cloneContent>) => void) => {
    const content = cloneContent();
    for (const id of ['item:900001', 'item:900002']) {
      content.items[id] = { id, name: id === 'item:900001' ? 'Bâton A' : 'Bâton B', quality: 'blue', kind: 'staff', slot: 'weapon', hand: 'two', use: ['Druide'], level: 24, price: 900, stats: [] };
    }
    make(content);
    const dm = dungeonById(content, DEADMINES.id);
    dm.bosses.forEach((b, k) => (b.loot = tables[k] ?? 'empty'));
    dm.packs.forEach((p) => (p.mobs = p.mobs.map((m) => ({ ...m, loot: 'empty' }))));
    // (The bosses' adds, the monsters CMaNGOS links to them, roll their own tables beside the boss's: they drop nothing here either.)
    dm.bosses.forEach((b) => b.adds && (b.adds = b.adds.map((m) => ({ ...m, loot: 'empty' }))));
    return { content: assertContent(content), dm };
  };
  const primeOf = (content: ReturnType<typeof cloneContent>, dm: typeof DEADMINES, seed: number, over?: (g: Game) => void) => {
    const g = new Game({ seed, content, save: { ...VETERAN, supplies: PACKED } });
    over?.(g);
    const mates: Mate[] = [meMate(g, 'dps'), ...(['tank', 'heal', 'dps', 'dps'] as const).map((role) => newMember(g, g.rng.queue, role, true))];
    const r = (g.run = createRun(g, dm, 900 + seed, mates, false));
    g.mode = 'dungeon';
    // To its summary (a group that voted the hero out, or never finished, is none of these tests' business).
    for (let t = 0; t < 150 * MIN && !r.summary; t += 1000) simulate(g, 1000, { kickNinjas: true });
    return { g, r, done: r.summary === 'done' };
  };

  it('the prime is never a copy: not what fell in the run, not what the hero wears or carries', () => {
    // Boss 0: one of two staves a kill (the other stays in the pool).
    const { content, dm } = withBosses({ 0: 'test:pair' }, (c) => {
      c.lootTables['test:pair'] = { groups: [[{ chance: 0, item: 'item:900001' }, { chance: 0, item: 'item:900002' }]] };
    });
    let primes = 0;
    for (let seed = 1; seed <= 100; seed++) {
      const { g, r, done } = primeOf(content, dm, seed);
      if (!done) continue;
      expect(r.dropped.size).toBe(1);
      const it = r.prime?.item;
      if (!it) continue;
      primes++;
      expect(['item:900001', 'item:900002']).toContain(it.id);
      expect(r.dropped.has(it.id!)).toBe(false);
      expect([...r.dropped][0]).not.toBe(it.id);
      expect([...g.player.bag, ...Object.values(g.player.equipment)].filter((x) => x?.id === it.id)).toHaveLength(1);
    }
    expect(primes).toBeGreaterThan(5);
    // The hero wears A: whatever falls, the prime is never A, and an empty pool gives a procedural item.
    for (let seed = 1; seed <= 40; seed++) {
      const wear = (g: Game) => (g.player.equipment.weapon = structuredClone(content.items['item:900001']));
      const { r, done } = primeOf(content, dm, seed, wear);
      if (done && r.prime?.item?.id) {
        expect(r.prime.item.id).toBe('item:900002');
        expect(r.dropped.has('item:900002')).toBe(false);
      }
    }
  });

  it('the prime may come from a boss other than the last', () => {
    // Boss 0 and boss 1 each drop one of two staves a kill; the last boss and the others drop nothing.
    const { content, dm } = withBosses({ 0: 'test:first', 1: 'test:second' }, (c) => {
      for (const id of ['item:900003', 'item:900004']) c.items[id] = { ...c.items['item:900001'], id, name: `Bâton ${id}` };
      c.lootTables['test:first'] = { groups: [[{ chance: 0, item: 'item:900001' }, { chance: 0, item: 'item:900002' }]] };
      c.lootTables['test:second'] = { groups: [[{ chance: 0, item: 'item:900003' }, { chance: 0, item: 'item:900004' }]] };
    });
    expect(dm.bosses[dm.bosses.length - 1].loot).toBe('empty');
    const from = new Set<number>();
    for (let seed = 1; seed <= 150; seed++) {
      const { r, done } = primeOf(content, dm, seed);
      if (!done || !r.prime?.item) continue;
      const id = r.prime.item.id!;
      expect(['item:900001', 'item:900002', 'item:900003', 'item:900004']).toContain(id);
      expect(r.dropped.has(id)).toBe(false);
      from.add(Number(id.slice(-1)) <= 2 ? 0 : 1);
    }
    // Both bosses' items turn up, neither of them the last's.
    expect([...from].sort()).toEqual([0, 1]);
  });

  it('an empty pool gives the procedural item of the dungeon’s top level', () => {
    // Every boss drops nothing: nothing to draw from.
    const { content, dm } = withBosses({}, () => {});
    let got = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const { r, done } = primeOf(content, dm, seed);
      const it = r.prime?.item;
      if (!done || !it) continue;
      got++;
      expect(content.items[it.id ?? '']).toBeUndefined();
      expect(it.level).toBe(DEADMINES.maxLevel);
    }
    expect(got).toBeGreaterThan(0);
  });
});

describe('reputation’s ranks', () => {
  it('five ranks at 0, 20, 40, 70 and 90', () => {
    const at = (rep: number) => repRank(rep).name;
    expect([0, 19.99, 20, 39.9, 40, 69.9, 70, 89.9, 90, 100].map(at)).toEqual([
      'Ninja notoire', 'Ninja notoire', 'Douteux', 'Douteux', 'Correct', 'Correct', 'Fiable', 'Fiable', 'Exemplaire', 'Exemplaire',
    ]);
  });

  it('drifts back toward 60 by 1 an hour of game time, never across it', () => {
    const p = { rep: 80 } as Player;
    decayRep(p, 3_600_000);
    expect(p.rep).toBeCloseTo(80 - CONFIG.rep.decayPerHour, 9);
    p.rep = 60.4;
    decayRep(p, 3_600_000);
    expect(p.rep).toBe(60);
    decayRep(p, 3_600_000);
    expect(p.rep).toBe(60);
    p.rep = 30;
    decayRep(p, 2 * 3_600_000);
    expect(p.rep).toBeCloseTo(30 + 2 * CONFIG.rep.decayPerHour, 9);
    p.rep = 59.9;
    decayRep(p, 3_600_000);
    expect(p.rep).toBe(60);
    // In the game, whatever the hero does: an hour of questing without a dungeon costs 3 points; silent.
    const g = new Game({ content: CONTENT, seed: 2, save: { ...VETERAN, rep: 75 } });
    g.settings.invitePolicy = 'none';
    simulate(g, 60 * MIN);
    expect(CONFIG.rep.decayPerHour).toBe(3);
    expect(g.player.rep).toBeCloseTo(72, 6);
    expect(repRank(g.player.rep).name).toBe('Fiable');
  });

  it('the rolls: +10 Fiable, +20 Exemplaire, only against a stranger', () => {
    const rolled = (rep: number, choice: 'need' | 'greed', guild = false) => {
      const { g, r } = inRun(4, rep);
      if (guild) for (const m of r.mates) if (!m.me) m.guild = true;
      spawnRoll(g, item({ use: r.mates.map((m) => m.cls) }));
      const roll = g.rolls[0];
      for (const m of r.mates) if (!m.me) roll.choices[m.name] = choice;
      g.dispatch({ type: 'roll', rollId: roll.id, choice });
      chat(g);
      g.step();
      expect(roll.done).toBe(true);
      const mine = chat(g).find((l) => l.startsWith(`Jet de ${choice === 'need' ? 'Besoin' : 'Cupidité'} : `) && l.includes(' par toi'))!;
      return { line: mine, v: Number(/: (\d+) pour/.exec(mine)![1]) };
    };
    expect(rollBonus(inRun(1, 75).g)).toBe(10);
    expect(rollBonus(inRun(1, 95).g)).toBe(20);
    expect(rollBonus(inRun(1, 60).g)).toBe(0);
    const fiable = rolled(75, 'need');
    expect(fiable.line).toContain('(+10 Fiable)');
    expect(fiable.v).toBeGreaterThan(10);
    const best = rolled(95, 'greed');
    expect(best.line).toContain('(+20 Exemplaire)');
    expect(best.v).toBeGreaterThan(20);
    // Same seed, same draw: the bonus on top of it.
    expect(rolled(95, 'need').v).toBe(rolled(60, 'need').v + 20);
    expect(rolled(60, 'need').line).not.toContain('(+');
    // Among guild members only, no bonus.
    expect(rolled(95, 'need', true).line).not.toContain('(+');
  });

  it('the strangers’ Need on what they can use: more for a bad rank, less against a good one’s Need', () => {
    const at = (rep: number) => inRun(1, rep).g;
    const N = L.npc.needIfUsable;
    expect([strangerNeed(at(60), false), strangerNeed(at(60), true)]).toEqual([N, N]);
    expect(strangerNeed(at(75), false)).toBe(N);
    expect(strangerNeed(at(75), true)).toBeCloseTo(N * 0.85, 9);
    expect(strangerNeed(at(95), true)).toBeCloseTo(N * 0.7, 9);
    expect(strangerNeed(at(30), false)).toBe(0.9);
    expect(strangerNeed(at(10), true)).toBe(1);
  });

  it('a bad rank starts with a warier group', () => {
    expect([startPatience(inRun(1, 60).g), startPatience(inRun(1, 30).g), startPatience(inRun(1, 10).g)]).toEqual([100, 90, 80]);
    expect(inRun(1, 30).r.patience).toBe(90);
  });

  it('the prices at the Town: −10 % Fiable, −20 % Exemplaire, +20 % Douteux, +40 % Ninja notoire', () => {
    const town = (rep: number) => {
      const g = new Game({ content: CONTENT, seed: 1, save: { ...VETERAN, rep, gold: 100_000 } });
      g.settings.invitePolicy = 'none';
      return g;
    };
    expect([95, 75, 60, 30, 10].map((rep) => priceK(town(rep)))).toEqual([0.8, 0.9, 1, 1.2, 1.4]);
    for (const rep of [95, 75, 60, 30, 10]) {
      const g = town(rep);
      const base = supplyPrice(g.content, 'food', g.player.level);
      expect(supplyCost(g, 'food')).toBe(Math.max(1, Math.round(base * priceK(g))));
      // The night's restock pays that price.
      g.player.supplies.food = 0;
      const gold = g.player.gold;
      restock(g);
      expect(gold - g.player.gold).toBe(g.player.restock.food * supplyCost(g, 'food'));
      // So does the Forge.
      const worn: Item = item({ name: 'Plastron usé', kind: 'chest', slot: 'chest', quality: 'green', level: 18, price: 2000, maxDur: 100, dcost: 23, dur: 50 });
      g.player.equipment.chest = worn;
      expect(repairPrice(g, worn)).toBe(Math.trunc(200 * priceK(g)));
      expect(repairPrice(g, worn)).toBe(itemRepairCost(g.content, worn, priceK(g)));
      const bill = repairBill(g);
      const before = g.player.gold;
      expect(repairGear(g, true)).toMatchObject({ short: false });
      expect(before - g.player.gold).toBe(bill);
    }
    expect(supplyCost(town(10), 'food')).toBeGreaterThan(supplyCost(town(95), 'food'));
  });
});

describe('the cohesion of a patient group', () => {
  it('patience at 80 or more: the party hits harder (combat.mods.cohesion), the same draws', () => {
    const first = (patience: number) => {
      const { g, r } = inRun(6);
      r.patience = patience;
      for (let t = 0; t < MIN && !r.fight; t += CONFIG.tickMs) g.step();
      return r.fight!.combat.units.get('hero')!.base.damageDone.all ?? 0;
    };
    expect(first(80) - first(79)).toBeCloseTo(CONFIG.combat.mods.cohesion.damageDone, 9);
    expect(first(100)).toBe(first(80));
  });
});

describe('the roll policies', () => {
  it('a Need on what the class can’t use: the group’s line links the item', () => {
    const barks = EASY.barks.needUnusable;
    EASY.barks.needUnusable = ['{who} : sérieux, Besoin sur {item} ?'];
    try {
      const { g } = inRun();
      const it = item({ use: ['Guerrier'] });
      spawnRoll(g, it);
      g.takeEvents();
      choose(g, g.rolls[g.rolls.length - 1].id, 'need');
      g.advance(L.reactMs.patience + 100);
      const line = g.takeEvents().flatMap((e) => (e.type === 'chat' && e.cat === 'party' ? [e.segs] : [])).find((x) => x.some((s) => typeof s !== 'string'));
      expect(line).toContainEqual({ item: it });
    } finally {
      EASY.barks.needUnusable = barks;
    }
  });

  it('a Need’s cost: on an item the class can’t use, on a non-upgrade, once the hero won too many', () => {
    const { g, r } = inRun();
    expect(needCost(g, item({ use: ['Guerrier'] }))).toEqual({ patience: PAT.needUnusable, rep: L.rep.needUnusable });
    expect(needCost(g, item({ quality: 'white', level: 1 }))).toEqual({ patience: PAT.needNotUpgrade, rep: L.rep.needNotUpgrade });
    expect(needCost(g, item({}))).toEqual({ patience: 0, rep: 0 });
    r.lastWon = PAT.tooManyAt;
    expect(needCost(g, item({}))).toEqual({ patience: PAT.needTooMany, rep: 0 });
  });

  it('aggressive Needs a usable non-upgrade and pays for it; fair Greeds it; both Greed what the class can’t use', () => {
    const auto = (policy: 'fair' | 'aggressive', it: Item) => {
      const { g, r } = inRun();
      g.dispatch({ type: 'setRollPolicy', policy });
      spawnRoll(g, it);
      const roll = g.rolls[0];
      for (let t = 0; t <= L.autoRollMs + 100 && !roll.choices.Toi; t += CONFIG.tickMs) g.step();
      return { choice: roll.choices.Toi, auto: roll.auto, patience: r.patience, abuses: r.abuses, rep: g.player.rep };
    };
    const weak = item({ quality: 'white', level: 1 });
    const greedy = auto('aggressive', weak);
    expect(greedy).toMatchObject({ choice: 'need', auto: 'auto', patience: PAT.start + PAT.needNotUpgrade, abuses: 1 });
    expect(greedy.rep).toBeCloseTo(60 + L.rep.needNotUpgrade, 2);
    expect(auto('fair', weak)).toMatchObject({ choice: 'greed', patience: PAT.start, abuses: 0 });
    expect(auto('aggressive', item({ use: ['Guerrier'] }))).toMatchObject({ choice: 'greed', abuses: 0 });
    expect(auto('fair', item({}))).toMatchObject({ choice: 'need', abuses: 0 });
    // By hand, the hero decides: nothing before the roll times out.
    const { g } = inRun();
    spawnRoll(g, weak);
    for (let t = 0; t < L.autoRollMs * 2; t += CONFIG.tickMs) g.step();
    expect(g.rolls[0].choices.Toi).toBeUndefined();
  });
});
