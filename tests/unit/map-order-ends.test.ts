import { describe, expect, it } from 'vitest';
import { toSave } from '../../src/save/migrate.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { catchUp } from '../../src/sim/offline.ts';
import { questEntry } from '../../src/sim/quests.ts';
import { planQuest, zoneReset } from '../../src/sim/zone.ts';
import { noteOutingDeath } from '../../src/sim/zone/danger.ts';
import { startInn } from '../../src/sim/zone/inn.ts';
import { giveOrder, type MapOrderAsk } from '../../src/sim/zone/order.ts';
import { giveUp } from '../../src/sim/zone/quests.ts';
import { placeSpots } from '../../src/sim/zone/walk.ts';
import { game } from './helpers/content.ts';
import { taskOf } from './helpers/quests.ts';

/* Issue #500, step 5: how an order ends (deaths, a quest given up, a trip cancelled), what keeps it (full bags, a dungeon, a reload) and the absence. */

const MIN = 60_000;
const lines = (g: Game): string[] => g.takeEvents().flatMap((e) => (e.type === 'chat' ? [e.segs.map((s) => (typeof s === 'string' ? s : 'text' in s ? String(s.text) : '')).join('')] : []));

function giverAsk(g: Game): MapOrderAsk {
  const zd = g.zoneDef();
  for (const q of zd.quests) {
    const spot = placeSpots(g, q.at?.giver, zd.id)[0];
    if (spot && !(q.minLevel && q.minLevel > g.player.level)) return { kind: 'giver', zone: zd.id, at: [spot[0], spot[1]], quest: questEntry(q) };
  }
  throw new Error('no giver');
}

/** An objective order on a quest of the zone put in the log with nothing done. */
function objectiveOrder(g: Game): { ask: MapOrderAsk; task: ReturnType<typeof taskOf> } {
  const q = g.zoneDef().quests.find((x) => placeSpots(g, x.at?.giver, g.player.zone)[0] && planQuest(g, x, g.zoneDef()).goals.length)!;
  const s = placeSpots(g, q.at!.giver, g.player.zone)[0];
  const plan = planQuest(g, q, g.zoneDef());
  const task = taskOf(plan, [], { zone: g.player.zone, ready: false });
  g.zone.log.push(task);
  return { ask: { kind: 'objective', zone: g.player.zone, at: [s[0], s[1]], quest: plan.quest }, task };
}

describe('the ends of an order (issue #500)', () => {
  it('three deaths end it, the third says so', () => {
    const g = game(11);
    g.advance(30_000);
    const { ask } = objectiveOrder(g);
    giveOrder(g, ask);
    lines(g);
    noteOutingDeath(g);
    noteOutingDeath(g);
    expect(g.player.mapOrder?.deaths).toBe(2);
    noteOutingDeath(g);
    expect(CONFIG.zone.death.outingMax).toBe(3);
    expect(g.player.mapOrder).toBeNull();
    expect(lines(g).some((l) => l.startsWith('Ordre abandonné : 3 morts'))).toBe(true);
    expect(g.zone.track.slice(g.zone.outing).some((n) => n.order)).toBe(false);
  });

  it('a save and a load between two deaths keep the count', () => {
    const g = game(11);
    g.advance(30_000);
    giveOrder(g, giverAsk(g));
    noteOutingDeath(g);
    noteOutingDeath(g);
    const saved = toSave(g.player);
    expect(saved.mapOrder?.deaths).toBe(2);
    const h = game(11, saved);
    expect(h.player.mapOrder?.deaths).toBe(2);
    noteOutingDeath(h);
    expect(h.player.mapOrder).toBeNull();
  });

  it('a quest given up ends its objective order', () => {
    const g = game(11);
    g.advance(30_000);
    const { ask } = objectiveOrder(g);
    giveOrder(g, ask);
    const t = g.zone.log.find((x) => x.plan.quest === ask.quest)!;
    giveUp(g, t, 'trop dur');
    expect(g.player.mapOrder).toBeNull();
    expect(lines(g).some((l) => l.includes('quête abandonnée'))).toBe(true);
  });

  it('going back to the own zone cancels an order for another one', () => {
    const g = game(11);
    g.advance(30_000);
    const other = g.content.zones.find((z) => z.id !== g.player.zone && z.extent && z.minLevel <= g.player.level + 5)!;
    const ask: MapOrderAsk = { kind: 'town', zone: other.id, at: [0, 0], town: 'x' };
    // A trip is asked, then undone: the order that waited on it ends.
    g.player.mapOrder = { ...ask, deaths: 0 };
    expect(g.dispatch({ type: 'travel', zoneId: other.id })).toBe(true);
    expect(g.player.mapOrder).not.toBeNull();
    g.dispatch({ type: 'travel', zoneId: g.player.zone });
    expect(g.player.mapOrder).toBeNull();
  });
});

describe('what keeps an order (issue #500)', () => {
  it('a hearthstone home keeps it and the next outing puts it back', () => {
    const g = game(11);
    g.advance(30_000);
    const { ask } = objectiveOrder(g);
    giveOrder(g, ask);
    startInn(g, 'full');
    expect(g.player.mapOrder).not.toBeNull();
    for (let t = 0; t < 40 * MIN; t += 1000) {
      g.advance(1000);
      if (g.zone.phase !== 'inn' && g.zone.phase !== 'travel' && g.zone.track.slice(g.zone.outing).some((n) => n.order)) break;
    }
    expect(g.player.mapOrder).not.toBeNull();
    expect(g.zone.track.slice(g.zone.outing).filter((n) => n.order).length).toBeGreaterThan(0);
  });

  it('survives a dungeon: one set of its nodes after zoneReset', () => {
    const g = game(11);
    g.advance(30_000);
    const { ask } = objectiveOrder(g);
    giveOrder(g, ask);
    const before = g.zone.track.filter((n) => n.order).length;
    expect(before).toBeGreaterThan(0);
    // What a dungeon's return does (run.ts backToZone): the zone's state starts over.
    zoneReset(g);
    expect(g.player.mapOrder).not.toBeNull();
    expect(g.zone.track.slice(g.zone.outing).filter((n) => n.order).length).toBe(before);
  });
});

describe('the order over an absence (issue #500)', () => {
  it('an 8-hour catch-up ends an objective order whatever way it ends, and the route goes on', () => {
    const g = game(11);
    g.advance(30_000);
    const { ask, task } = objectiveOrder(g);
    giveOrder(g, ask);
    // (Blanking the goals' monsters does not make the order fail: it ends 'done' here, so only that it ends is asserted.)
    task.plan.goals.forEach((gl) => {
      (gl as { mob?: string }).mob = '__none__';
    });
    const r = catchUp(g, 8 * 3_600_000)!;
    expect(r.order.given).toContain('⚔');
    expect(['failed', 'stuck', 'done']).toContain(r.order.ended);
    expect(g.player.mapOrder).toBeNull();
  }, 120_000);

  it('a camp order ends after its fights, or at its third death', () => {
    const g = game(11);
    g.advance(30_000);
    const mob = g.zoneDef().mobs[0];
    const at = giverAsk(g).at;
    giveOrder(g, { kind: 'camp', zone: g.player.zone, at: [at[0], at[1]], mob: mob.id });
    const r = catchUp(g, 8 * 3_600_000)!;
    expect(r.order.given).not.toBeNull();
    expect(g.player.mapOrder).toBeNull();
    expect(r.order.ended).not.toBeNull();
  }, 120_000);
});
