import { describe, expect, it } from 'vitest';
import { game } from './helpers/content.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { fingerprint } from '../../src/sim/headless.ts';
import { stepWaitMs } from '../../src/sim/mount.ts';
import { foeSeconds } from '../../src/sim/road.ts';
import { meetLevel } from '../../src/sim/zone/mobs.ts';
import { budgetLeft, priceMoment, roadKindOf } from '../../src/sim/zone/moments.ts';
import { beginSum } from '../../src/sim/zone/summary.ts';
import { ensureLeg, heroAt } from '../../src/sim/zone/walk.ts';
import type { OutingNode, RoadMoment } from '../../src/sim/zone/types.ts';

describe('road moments: config and state', () => {
  it('a fresh game has no moment and a clean tally', () => {
    const g = game(1);
    expect(g.zone.moment).toBeNull();
    expect(g.zone.roads).toEqual({ raised: 0, lastAt: -Infinity, seq: 0 });
  });

  it('the config holds the documented values', () => {
    expect(CONFIG.zone.roadMoments).toEqual({
      leadMs: 60_000,
      everyMs: 360_000,
      max: 3,
      gapMs: 90_000,
      timerMs: { rare: 8000, node: 8000, camp: 10_000, pack: 10_000 },
      pvpAroundMs: 40_000,
      pvpWaitMs: 30_000,
      pvpLeave: 0.5,
      risk: { low: 0.5, mid: 1 },
      bot: { ratio: 1.2, maxRisk: 2, nodeMaxMs: 30_000 },
    });
  });

  it('roadChoice with no open moment changes nothing', () => {
    const g = game(2);
    const before = fingerprint(g);
    g.dispatch({ type: 'roadChoice', id: 1, pick: 'go' });
    expect(fingerprint(g)).toBe(before);
    expect(g.zone.moment).toBeNull();
  });
});

describe('road moments: finding and pricing', () => {
  const R = CONFIG.zone.roadMoments;

  /** A routed game with `node` at the step under way and its leg planned. */
  function placed(node: OutingNode, seed = 4, outing = 0) {
    const g = game(seed);
    const z = g.zone;
    const here = heroAt(g);
    z.track = z.routeTrack = [node, { kind: 'quest', at: [here[0] + 300, here[1]] }];
    z.outing = outing;
    beginSum(g);
    return { g, z, leg: () => ensureLeg(g) };
  }
  const rareOf = (g: ReturnType<typeof game>) => {
    // The weakest monster of the zone: a fight the engine can finish at level 1.
    const L = g.player.level;
    return [...g.zoneDef().mobs].sort((a, b) => foeSeconds(g, a.id, meetLevel(a, L)) - foeSeconds(g, b.id, meetLevel(b, L)))[0];
  };
  const near = (g: ReturnType<typeof game>, dx: number, dy: number): [number, number] => {
    const h = heroAt(g);
    return [h[0] + dx, h[1] + dy];
  };

  it('prices a rare: the default first, free, and the detour grows with the distance', () => {
    const a = placed({ kind: 'rare' }, 4);
    const m = rareOf(a.g);
    const nodeAt = (p: ReturnType<typeof placed>, d: number): RoadMoment => {
      const node = p.z.track[0];
      node.mob = m;
      node.at = near(p.g, 0, d);
      return priceMoment(p.g, node, p.leg())!;
    };
    const close = nodeAt(a, 60);
    const b = placed({ kind: 'rare' }, 4);
    const far = nodeAt(b, 240);
    for (const mo of [close, far]) {
      expect(mo.kind).toBe('rare');
      expect(mo.defaultPick).toBe('skip');
      expect(mo.options[0]).toMatchObject({ pick: 'skip', addMs: 0, risk: 0 });
      expect(mo.options[1].pick).toBe('go');
      expect(mo.options[1].addMs % 1000).toBe(0);
    }
    expect(far.options[1].addMs).toBeGreaterThan(close.options[1].addMs);
  });

  it('prices a node, a pack and a camp with the default first at no risk', () => {
    const n = placed({ kind: 'node' }, 5);
    n.z.track[0].node = n.g.zoneDef().nodes[0];
    n.z.track[0].at = near(n.g, 0, 80);
    const node = priceMoment(n.g, n.z.track[0], n.leg())!;
    expect(node.options.map((o) => o.pick)).toEqual(['skip', 'go']);
    expect(node.options[1].addMs).toBeGreaterThanOrEqual(CONFIG.zone.route.gatherMs);

    const k = placed({ kind: 'fight', met: true }, 5);
    k.z.track[0].mob = rareOf(k.g);
    k.z.track[0].mob = { ...k.z.track[0].mob!, rank: 'elite' };
    k.z.track[0].at = near(k.g, 0, 80);
    const pack = priceMoment(k.g, k.z.track[0], k.leg())!;
    expect(pack.kind).toBe('pack');
    expect(pack.defaultPick).toBe('around');
    expect(pack.options.map((o) => o.pick)).toEqual(['around', 'fight']);
    expect(pack.options[0]).toMatchObject({ risk: 0, xp: 0 });
    expect(pack.options[1].addMs).toBeGreaterThan(0);

    const c = placed({ kind: 'pvp' }, 5);
    const L = c.g.player.level;
    c.z.track[0].pvp = [
      { name: 'A', race: 'orc', cls: 'warrior', gender: 'm', role: 'dps', level: L + 4 },
      { name: 'B', race: 'orc', cls: 'warrior', gender: 'm', role: 'dps', level: L },
    ];
    const camp = priceMoment(c.g, c.z.track[0], c.leg())!;
    expect(camp.kind).toBe('camp');
    expect(camp.options[0]).toMatchObject({ pick: 'around', addMs: R.pvpAroundMs, risk: 0 });
    const fight = camp.options.find((o) => o.pick === 'fight');
    expect(fight?.risk).toBe(3);
    expect(camp.options.find((o) => o.pick === 'wait')).toMatchObject({ addMs: R.pvpWaitMs, risk: 1 });
  });

  it('roadKindOf rejects a goal, a failed, a done, an asked and an unrouted track', () => {
    const p = placed({ kind: 'rare' }, 4);
    const node = p.z.track[0];
    node.mob = rareOf(p.g);
    expect(roadKindOf(p.g, node)).toBe('rare');
    expect(roadKindOf(p.g, { ...node, goal: true })).toBeNull();
    expect(roadKindOf(p.g, { ...node, failed: true })).toBeNull();
    expect(roadKindOf(p.g, { ...node, done: true })).toBeNull();
    expect(roadKindOf(p.g, { ...node, asked: true })).toBeNull();
    expect(roadKindOf(p.g, { kind: 'fight', mob: node.mob })).toBeNull();
    p.z.routeTrack = null;
    expect(roadKindOf(p.g, node)).toBeNull();
  });

  it('budgetLeft follows the formula and is 0 inside the gap', () => {
    const { g, z } = placed({ kind: 'rare' }, 4);
    const at = (ms: number) => {
      g.time = z.sum!.t + ms;
      return budgetLeft(g);
    };
    expect(at(0)).toBe(0);
    expect(at(59_000)).toBe(0);
    expect(at(61_000)).toBe(1);
    expect(at(7 * 60_000)).toBe(2);
    expect(at(13 * 60_000)).toBe(3);
    expect(at(40 * 60_000)).toBe(3);
    z.roads.raised = 1;
    expect(at(7 * 60_000)).toBe(1);
    z.roads.lastAt = g.time - 1000;
    expect(budgetLeft(g)).toBe(0);
    z.sum = null;
    expect(budgetLeft(g)).toBe(0);
  });
});

describe('road moments: raising and resolving', () => {
  const R = CONFIG.zone.roadMoments;

  /** A routed game whose step under way is a rare 120 yards off, the outing `elapsed` ms old, in the wait phase. */
  function rareGame(elapsed: number, seed = 4) {
    const g = game(seed);
    const z = g.zone;
    const L = g.player.level;
    const mob = [...g.zoneDef().mobs].sort((a, b) => foeSeconds(g, a.id, meetLevel(a, L)) - foeSeconds(g, b.id, meetLevel(b, L)))[0];
    const here = heroAt(g);
    z.track = z.routeTrack = [{ kind: 'rare', mob, at: [here[0], here[1] + 120] }, { kind: 'quest', at: [here[0] + 300, here[1]] }];
    z.outing = 0;
    z.phase = 'wait';
    z.t = 0;
    z.leg = null;
    beginSum(g);
    g.time = z.sum!.t + elapsed;
    return { g, z };
  }

  it('raises after 61 s of outing and not before', () => {
    const early = rareGame(30_000);
    early.g.advance(100);
    expect(early.z.moment).toBeNull();
    const late = rareGame(61_000);
    late.g.advance(100);
    expect(late.z.moment).toMatchObject({ kind: 'rare', id: 1, step: 0 });
    expect(late.z.track[0].asked).toBe(true);
    expect(late.z.roads.raised).toBe(1);
  });

  it('times out to its default: the node is skipped, not fought', () => {
    const { g, z } = rareGame(61_000);
    g.advance(100);
    expect(z.moment).not.toBeNull();
    const t = z.t;
    g.advance(R.timerMs.rare - 1000);
    expect(z.moment).not.toBeNull();
    expect(z.t).toBe(t); // the walk stood still
    g.advance(2000);
    expect(z.moment).toBeNull();
    expect(z.track[0].done).toBe(true);
    expect(z.fight).toBeNull();
    expect(z.sum!.roads.n).toBe(0);
  });

  it('« Y aller » plays the fight', () => {
    const { g, z } = rareGame(61_000);
    g.advance(100);
    const id = z.moment!.id;
    g.dispatch({ type: 'roadChoice', id, pick: 'go' });
    expect(z.moment).toBeNull();
    expect(z.track[0].roadPick).toBeDefined();
    expect(z.track[0].done).toBeUndefined();
    for (let i = 0; i < 400 && !z.fight; i++) g.advance(500);
    expect(z.fight).not.toBeNull();
  });

  it('an unknown id or pick is ignored', () => {
    const { g, z } = rareGame(61_000);
    g.advance(100);
    const m = z.moment!;
    g.dispatch({ type: 'roadChoice', id: m.id + 5, pick: 'go' });
    g.dispatch({ type: 'roadChoice', id: m.id, pick: 'wait' });
    expect(z.moment).toBe(m);
  });

  it('no moment raises while an invite or a loot window is open', () => {
    const a = rareGame(61_000);
    a.z.invite = { mate: a.g.group[0], quest: 'x', t: 0, dur: 60_000 } as never;
    a.g.advance(100);
    expect(a.z.moment).toBeNull();
    const b = rareGame(61_000);
    b.g.loot = {} as never;
    b.g.advance(100);
    expect(b.z.moment).toBeNull();
  });

  it('« Contourner » lengthens the next walk by aroundMs', () => {
    const { g, z } = rareGame(61_000);
    g.advance(100);
    const base = stepWaitMs(g);
    z.aroundMs = 12_000;
    z.leg = null;
    const leg = ensureLeg(g);
    expect(leg.aroundMs).toBe(12_000);
    expect(z.aroundMs).toBe(0);
    expect(stepWaitMs(g)).toBeGreaterThan(0);
    expect(base).toBeGreaterThan(0);
    const without = stepWaitMs(g) - 12_000;
    leg.aroundMs = 0;
    expect(stepWaitMs(g)).toBe(without);
  });
});
