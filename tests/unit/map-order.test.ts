import { describe, expect, it } from 'vitest';
import { toSave } from '../../src/save/migrate.ts';
import { Game } from '../../src/sim/game.ts';
import { fingerprint, replay } from '../../src/sim/headless.ts';
import { questEntry } from '../../src/sim/quests.ts';
import { giveOrder, orderBlock, type MapOrderAsk } from '../../src/sim/zone/order.ts';
import { placeSpots, sideOf } from '../../src/sim/zone/walk.ts';
import { enderZones } from '../../src/sim/zone/where.ts';
import { planQuest } from '../../src/sim/zone.ts';
import { routed } from '../../src/sim/zone/stops.ts';
import { sideNodes } from '../../src/sim/flights.ts';
import { townById, usableTown, zoneTowns } from '../../src/sim/towns.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { taskOf } from './helpers/quests.ts';
import { trainedSave } from './helpers/content.ts';
import { CONTENT, game, saveWith } from './helpers/content.ts';

/* Issue #500, step 3: the command of the zone map's orders: giving, replacing, cancelling, refusing. */

function giverAsk(g: Game): MapOrderAsk {
  const zd = g.zoneDef();
  for (const q of zd.quests) {
    const spot = placeSpots(g, q.at?.giver, zd.id)[0];
    if (spot && !(q.minLevel && q.minLevel > g.player.level)) return { kind: 'giver', zone: zd.id, at: [spot[0], spot[1]], quest: questEntry(q) };
  }
  throw new Error('no giver');
}
const lines = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : 'text' in s ? String(s.text) : '')).join('')] : []));

describe('giving an order (issue #500)', () => {
  it('is given and saved', () => {
    const g = game(11);
    const ask = giverAsk(g);
    expect(orderBlock(g, ask)).toBeNull();
    expect(g.dispatch({ type: 'mapOrder', order: ask })).toBe(true);
    expect(g.player.mapOrder).toEqual({ ...ask, deaths: 0 });
    expect(lines(g).some((l) => l.startsWith('Ordre : '))).toBe(true);
    expect(toSave(g.player).mapOrder).toEqual({ ...ask, deaths: 0 });
  });

  it('refuses an order for the hero\u2019s own zone while he flies', () => {
    const g = game(11);
    const ask = giverAsk(g);
    g.zone.phase = 'travel';
    expect(orderBlock(g, ask)).toBe('Tu es en vol.');
    expect(giveOrder(g, ask)).toBe(false);
    expect(g.player.mapOrder).toBeNull();
  });

  it('a second identical click cancels it, a null cancels it', () => {
    const g = game(11);
    const ask = giverAsk(g);
    giveOrder(g, ask);
    expect(giveOrder(g, { ...ask, at: [ask.at[0] + 5, ask.at[1]] })).toBe(false);
    expect(g.player.mapOrder).toBeNull();
    expect(lines(g).some((l) => l.startsWith('Ordre annulé'))).toBe(true);
    giveOrder(g, ask);
    giveOrder(g, null);
    expect(g.player.mapOrder).toBeNull();
  });

  it('another mark replaces the pending order, with no death', () => {
    const g = game(11);
    const ask = giverAsk(g);
    giveOrder(g, ask);
    g.player.mapOrder!.deaths = 2;
    const camp: MapOrderAsk = { kind: 'camp', zone: g.player.zone, at: [ask.at[0], ask.at[1]], mob: g.zoneDef().mobs[0].id };
    expect(giveOrder(g, camp)).toBe(true);
    expect(g.player.mapOrder).toMatchObject({ kind: 'camp', deaths: 0 });
  });

  it('refuses a quest already taken, a level too high and a dungeon, each with its line', () => {
    const g = game(11);
    const zd = g.zoneDef();
    const ask = giverAsk(g);
    const q = zd.quests.find((x) => questEntry(x) === ask.quest)!;
    // Level too high: some giver of the world stands where only quests above the level 1 hero are offered.
    const reasons = new Set<string>();
    for (const z of CONTENT.zones.slice(0, 40)) {
      const h = game(11, { zone: z.id, level: 1 });
      for (const x of z.quests) {
        if (!x.minLevel || x.minLevel <= 1) continue;
        const sp = placeSpots(h, x.at?.giver, z.id)[0];
        if (sp) reasons.add(orderBlock(h, { kind: 'giver', zone: z.id, at: [sp[0], sp[1]] }) ?? 'ok');
      }
    }
    expect([...reasons].some((r) => /^Niveau \d+ requis\.$/.test(r))).toBe(true);
    // Taken.
    expect(q).toBeTruthy();
    g.player.mapOrder = null;
    // A quest nobody offers there: a ender with nothing ready.
    expect(orderBlock(g, { kind: 'ender', zone: zd.id, at: ask.at })).toBe('Rien à rendre ici.');
    expect(orderBlock(g, { kind: 'objective', zone: zd.id, at: ask.at, quest: questEntry(q) })).toBe('Objectif déjà rempli.');
    expect(giveOrder(g, { kind: 'ender', zone: zd.id, at: ask.at })).toBe(false);
    expect(g.player.mapOrder).toBeNull();
    expect(lines(g)).toContain('Rien à rendre ici.');
    g.mode = 'dungeon';
    expect(orderBlock(g, ask)).toBe('Termine d’abord ton donjon.');
    expect(giveOrder(g, ask)).toBe(false);
  });

  it('refuses a quest already in the log with « Déjà pris »', () => {
    const g = game(11);
    const ask = giverAsk(g);
    g.advance(2000);
    const zd = g.zoneDef();
    const q = zd.quests.find((x) => questEntry(x) === ask.quest)!;
    g.zone.log.push({ plan: { name: q.name, quest: ask.quest!, def: q, goals: [], names: [], reward: {} as never, level: undefined }, zone: zd.id, got: [], tries: 0, turns: 0, ready: false } as never);
    expect(orderBlock(g, ask)).toBe('Déjà pris.');
  });

  it('rejects a malformed payload of the command', () => {
    const g = game(11);
    expect(g.dispatch({ type: 'mapOrder', order: { kind: 'nope', zone: 1, at: [1] } as never })).toBe(false);
    expect(g.player.mapOrder).toBeNull();
  });

  it('a journal with the command replays to the same state', () => {
    const init = { seed: 5, content: CONTENT, save: saveWith() };
    const a = new Game(init);
    const ask = giverAsk(a);
    a.advance(500);
    a.dispatch({ type: 'mapOrder', order: ask });
    a.advance(2000);
    const b = replay(init, a.journal, a.tick);
    expect(b.player.mapOrder).toEqual(a.player.mapOrder);
    expect(fingerprint(b)).toBe(fingerprint(a));
  });
});

/* Issue #500, step 4: the order run on the track. */

const MIN = 60_000;
const run = (g: Game, until: () => boolean, max = 30 * MIN): boolean => {
  for (let t = 0; t < max && !until(); t += 1000) g.advance(1000);
  return until();
};
const orderNodes = (g: Game): number => g.zone.track.slice(g.zone.outing).filter((n) => n.order).length;
const ownTown = (g: Game): string => {
  const t = zoneTowns(CONTENT, g.player.zone).find((x) => usableTown(g, x) && x.kind !== 'flight')!;
  return t.id;
};
/** A quest of the zone handed in where the hero is (its ender stands in the zone): a done task in the log. */
function enderTask(g: Game): { ask: MapOrderAsk; entry: number } {
  const zd = g.zoneDef();
  for (const q of zd.quests) {
    if (q.side && q.side !== sideOf(g)) continue;
    const spot = placeSpots(g, q.at?.ender, zd.id)[0];
    if (!spot || g.player.questsDone.includes(questEntry(q)) || !enderZones(g, q, zd.id).includes(zd.id)) continue;
    g.zone.log.push(taskOf(planQuest(g, q, zd), [], { zone: zd.id, done: true }));
    return { ask: { kind: 'ender', zone: zd.id, at: [spot[0], spot[1]], quest: questEntry(q) }, entry: questEntry(q) };
  }
  throw new Error('no ender');
}

describe('running an order on the track (issue #500)', () => {
  it('a giver order is on the track ahead of the route, runs, and the route goes on', () => {
    const g = game(11);
    g.advance(60_000);
    const ask = giverAsk(g);
    giveOrder(g, ask);
    expect(g.zone.track.findIndex((n) => n.order)).toBeGreaterThanOrEqual(g.zone.outing);
    expect(run(g, () => !g.player.mapOrder)).toBe(true);
    expect(orderNodes(g)).toBe(0);
    expect(routed(g)).toBe(true);
    expect(g.zone.log.some((t) => t.plan.quest === ask.quest)).toBe(true);
    expect(g.zone.track.slice(g.zone.outing).length).toBeGreaterThan(0);
  });

  it('an ender order hands in and ends', () => {
    const g = game(11);
    const { ask, entry } = enderTask(g);
    expect(giveOrder(g, ask)).toBe(true);
    expect(run(g, () => !g.player.mapOrder)).toBe(true);
    expect(g.player.questsDone).toContain(entry);
    expect(orderNodes(g)).toBe(0);
  });

  it('pays a hand-in as the route does (same seed, two games)', () => {
    const pay = (order: boolean): { xp: number; gold: number; level: number } => {
      const g = game(11);
      const { ask, entry } = enderTask(g);
      if (order) giveOrder(g, ask);
      let last = { xp: g.player.xp, gold: g.player.gold, level: g.player.level };
      for (let t = 0; t < 40 * MIN; t += 1000) {
        last = { xp: g.player.xp, gold: g.player.gold, level: g.player.level };
        g.advance(1000);
        // (the XP is a share of the level: rounded, the two games reach the hand-in from different shares and the subtraction's last bit differs)
        if (g.player.questsDone.includes(entry)) return { xp: Math.round((g.player.xp - last.xp) * 1e9) / 1e9, gold: g.player.gold - last.gold, level: g.player.level - last.level };
      }
      throw new Error('never handed in');
    };
    const a = pay(false);
    const b = pay(true);
    expect(b).toEqual(a);
    expect(a.xp !== 0 || a.level !== 0).toBe(true);
  });

  it('a town order walks to the town and opens its window', () => {
    const g = game(11);
    g.advance(30_000);
    const town = ownTown(g);
    const t = townById(CONTENT, town)!;
    expect(giveOrder(g, { kind: 'town', zone: g.player.zone, at: [t.at[0], t.at[1]], town })).toBe(true);
    let opened = false;
    expect(run(g, () => {
      opened ||= g.takeEvents().some((e) => e.type === 'shop');
      return opened || !g.player.mapOrder;
    })).toBe(true);
    expect(opened).toBe(true);
    expect(g.zone.town).toBe(town);
    // While the window is open the walk's tally does not move.
    expect(g.zone.shop).not.toBeNull();
    const walked = g.zone.walked;
    g.advance(3000);
    if (g.zone.shop) expect(g.zone.walked).toBe(walked);
  });

  it('an order of this zone given while a trip waits to set off cancels the trip', () => {
    const g = game(11);
    g.advance(30_000);
    const other = CONTENT.zones.find((z) => z.id !== g.player.zone)!.id;
    g.zone.travel = { to: other };
    g.zone.phase = 'rest';
    const t = townById(CONTENT, ownTown(g))!;
    expect(giveOrder(g, { kind: 'town', zone: g.player.zone, at: [t.at[0], t.at[1]], town: t.id })).toBe(true);
    expect(g.zone.travel).toBeNull();
    expect(g.zone.track.slice(g.zone.outing).some((n) => n.order)).toBe(true);
  });

  it('a gray master’s town order learns him', () => {
    const g = new Game({ seed: 6, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Voleur' }), taxi: [], gold: 100_000 } });
    g.settings.invitePolicy = 'none';
    const map = g.zoneDef().extent!.map;
    const m = sideNodes(CONTENT, sideOf(g), map).find((n) => zoneTowns(CONTENT, g.player.zone).some((t) => usableTown(g, t) && Math.hypot(t.at[0] - n.at[0], t.at[1] - n.at[1]) <= CONFIG.towns.joinYd && t.kind !== 'flight'))!;
    const town = zoneTowns(CONTENT, g.player.zone).find((t) => usableTown(g, t) && t.kind !== 'flight' && Math.hypot(t.at[0] - m.at[0], t.at[1] - m.at[1]) <= CONFIG.towns.joinYd)!;
    g.advance(10_000);
    g.player.taxi = [];
    giveOrder(g, { kind: 'town', zone: g.player.zone, at: [town.at[0], town.at[1]], town: town.id });
    expect(run(g, () => g.player.taxi.includes(m.id) || !g.player.mapOrder, 40 * MIN)).toBe(true);
    expect(g.player.taxi).toContain(m.id);
  });

  it('an order holds on the track for 10 game minutes until its job is done', () => {
    const g = game(11);
    g.advance(30_000);
    const q = g.zoneDef().quests.find((x) => placeSpots(g, x.at?.giver, g.player.zone)[0])!;
    // A quest nobody can finish quickly: an objective order of a task with a far kill.
    const s = placeSpots(g, q.at!.giver, g.player.zone)[0];
    const plan = planQuest(g, q, g.zoneDef());
    const task = taskOf(plan, [], { zone: g.player.zone });
    g.zone.log.push(task);
    giveOrder(g, { kind: 'objective', zone: g.player.zone, at: [s[0], s[1]], quest: plan.quest });
    g.advance(10 * MIN);
    expect(task.done).not.toBe(true);
    expect(g.player.mapOrder).not.toBeNull();
    expect(orderNodes(g)).toBeGreaterThan(0);
  });
});
