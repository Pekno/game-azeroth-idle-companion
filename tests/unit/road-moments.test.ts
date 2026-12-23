import { describe, expect, it } from 'vitest';
import { Game } from '../../src/sim/game.ts';
import { CONTENT, game, saveWith } from './helpers/content.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { fingerprint, replay, simulate } from '../../src/sim/headless.ts';
import { OFFLINE_PILOT } from '../../src/sim/offline.ts';
import { stepWaitMs } from '../../src/sim/mount.ts';
import { foeCost, foeSeconds } from '../../src/sim/road.ts';
import { questWorkMs } from '../../src/sim/zone/plan.ts';
import { restOrWait } from '../../src/sim/zone/cast.ts';
import { wouldPull } from '../../src/sim/zone/fight.ts';
import { meetLevel } from '../../src/sim/zone/mobs.ts';
import { answerWell, nodeWorth, budgetLeft, hurtNow, restMs, momentsAhead, priceMoment, roadKindOf } from '../../src/sim/zone/moments.ts';
import { beginSum, xpTotal } from '../../src/sim/zone/summary.ts';
import { ensureLeg, heroAt } from '../../src/sim/zone/walk.ts';
import { workable } from '../../src/sim/zone/danger.ts';
import { giverSpots } from '../../src/sim/zone/log.ts';
import { listedZone, offersAt } from '../../src/sim/zone/where.ts';
import { takeBlock } from '../../src/sim/quest-items.ts';
import type { OutingNode, RoadMoment } from '../../src/sim/zone/types.ts';

describe('road moments: config and state', () => {
  it('a fresh game has no moment and a clean tally', () => {
    const g = game(1);
    expect(g.zone.moment).toBeNull();
    expect(g.zone.roads).toEqual({ raised: 0, lastAt: -Infinity, seq: 0, givers: new Set() });
    expect(g.zone.roads.givers.size).toBe(0);
  });

  it('the config holds the documented values', () => {
    expect(CONFIG.zone.roadMoments).toEqual({
      leadMs: 60_000,
      everyMs: 360_000,
      max: 3,
      gapMs: 90_000,
      timerMs: { rare: 8000, node: 8000, camp: 10_000, pack: 10_000, help: 10_000, giver: 8000, hurt: 8000 },
      giverYd: 60,
      hurt: { life: 0.6, mana: 0.5 },
      pvpAroundMs: 40_000,
      pvpWaitMs: 30_000,
      pvpLeave: 0.5,
      risk: { low: 0.5, mid: 1 },
      bot: { ratio: 1.2, maxRisk: 2 },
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

  it('roadKindOf rejects a goal, an order, a failed, a done, an asked and an unrouted track', () => {
    const p = placed({ kind: 'rare' }, 4);
    const node = p.z.track[0];
    node.mob = rareOf(p.g);
    expect(roadKindOf(p.g, node)).toBe('rare');
    expect(roadKindOf(p.g, { ...node, goal: true })).toBeNull();
    expect(roadKindOf(p.g, { ...node, order: true })).toBeNull();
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

  it('raises on a walk a loot window took the start of (#555)', () => {
    const { g, z } = rareGame(61_000);
    restOrWait(g, 5000);
    expect(z.phase).toBe('wait');
    expect(z.t).toBe(5000);
    g.advance(100);
    expect(z.moment).toMatchObject({ kind: 'rare', step: 0 });
    expect(z.t).toBeLessThan(5100); // on the walk's first tick: it stands still from there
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

  it('an order given while the frame is open closes the moment: its default never skips the order (#500)', () => {
    const { g, z } = rareGame(61_000);
    g.advance(100);
    expect(z.moment).not.toBeNull();
    const here = heroAt(g);
    expect(g.dispatch({ type: 'mapOrder', order: { kind: 'rare', zone: g.player.zone, at: [here[0] + 300, here[1]], mob: z.track[0].mob!.id } })).toBe(true);
    expect(z.track[z.outing].order).toBe(true);
    g.advance(100);
    expect(z.moment).toBeNull();
    g.advance(R.timerMs.rare + 1000);
    expect(g.player.mapOrder).not.toBeNull();
    expect(z.track.find((n) => n.order)?.done).toBeFalsy();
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

  it('no moment raises while a window or a veil covers the screen, and one can again once it is clear', () => {
    const a = rareGame(61_000);
    a.g.dispatch({ type: 'screenCovered', on: true });
    a.g.advance(100);
    expect(a.z.moment).toBeNull();
    expect(a.z.track[0].asked).toBeUndefined();
    const b = rareGame(61_000);
    b.g.dispatch({ type: 'screenCovered', on: true });
    b.g.dispatch({ type: 'screenCovered', on: false });
    b.g.advance(100);
    expect(b.z.moment).not.toBeNull();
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

describe('a pack met on the way (#499)', () => {
  /** A level 1 hero's game with, at the step under way, `n` of his zone's highest ordinary monsters standing together 30 yards off, met on the walk. */
  function packGame(n: number, over: Partial<OutingNode> = {}) {
    const g = game(4);
    const z = g.zone;
    const zd = g.zoneDef();
    const mob = [...zd.mobs].filter((m) => !m.rank).sort((a, b) => b.level[1] - a.level[1])[0];
    const pack = Array.from({ length: n }, (_, i) => ({ mob, point: i, zone: zd.id }));
    const here = heroAt(g);
    const node: OutingNode = { kind: 'fight', met: true, mob, point: 0, at: [here[0], here[1] + 30], pack, ...over };
    z.track = z.routeTrack = [node, { kind: 'quest', at: [here[0] + 300, here[1]] }];
    z.outing = 0;
    z.phase = 'wait';
    z.t = 0;
    z.leg = null;
    beginSum(g);
    const lines: string[] = [];
    const say = g.say.bind(g);
    g.say = ((text: unknown, ...rest: unknown[]) => {
      if (typeof text === 'string') lines.push(text);
      return (say as (...a: unknown[]) => unknown)(text, ...rest);
    }) as typeof g.say;
    return { g, z, node, pack, mob, lines };
  }
  const play = (g: ReturnType<typeof game>, until: () => boolean, max = 10 * 60_000): void => {
    for (let t = 0; t < max && !until(); t += CONFIG.tickMs) g.step();
  };

  it('wouldPull is the pull’s own cap: a monster alone is never asked, three at once on a level 1 are not pulled, two gray ones are', () => {
    const { g, pack, mob } = packGame(3);
    expect(wouldPull(g, pack.slice(0, 1))).toBe(true);
    expect(wouldPull(g, pack)).toBe(false);
    const vet = game(4, { level: 60 });
    const low = [...vet.zoneDef().mobs].filter((m) => !m.rank).sort((a, b) => a.level[1] - b.level[1])[0];
    expect(wouldPull(vet, [0, 1].map((point) => ({ mob: low, point, zone: vet.zoneDef().id })))).toBe(true);
    expect(mob.level[1]).toBeGreaterThan(1);
  });

  it('a pack the group would not pull is gone around with no moment: no fight, the time of a « Contourner » on the next walk, and the summary counts no fight', () => {
    const { g, z, node, lines } = packGame(3);
    play(g, () => !!node.done);
    expect(node.done).toBe(true);
    expect(node.around).toBe(true);
    expect(node.failed).toBeFalsy();
    expect(lines.some((l) => l.startsWith('Tu contournes '))).toBe(true);
    expect(lines.some((l) => l.includes('tombent dessus'))).toBe(false);
    expect(g.player.stats.deaths ?? 0).toBe(0);
    expect(z.aroundMs + (z.leg?.aroundMs ?? 0)).toBeGreaterThan(0);
  });

  it('raises the « pack » moment for it when the outing has a moment left: « Contourner » first, the whole pack priced', () => {
    const { g, z, node } = packGame(3);
    g.time = z.sum!.t + 61_000;
    expect(roadKindOf(g, node)).toBe('pack');
    // (Three of the zone's highest monsters are a fight the engine cannot finish at level 1: no frame, `shunPack` goes around them.)
    expect(priceMoment(g, node, ensureLeg(g))).toBeNull();
    // The zone's weakest monster, as many as it takes to pass the pull's cap: each one a fight he can win, the pack is not.
    const low = [...g.zoneDef().mobs].filter((m) => !m.rank).sort((a, b) => foeSeconds(g, a.id, meetLevel(a, 1)) - foeSeconds(g, b.id, meetLevel(b, 1)))[0];
    const of = (n: number) => Array.from({ length: n }, (_, i) => ({ mob: low, point: i, zone: g.zoneDef().id }));
    const n = [2, 3, 4, 5, 6, 7, 8].find((k) => !wouldPull(g, of(k)))!;
    expect(n).toBeDefined();
    Object.assign(node, { mob: low, pack: of(n) });
    expect(roadKindOf(g, node)).toBe('pack');
    const m = priceMoment(g, node, ensureLeg(g))!;
    expect(m.defaultPick).toBe('around');
    expect(m.name).toBe(`${n} × ${low.name}`);
    expect(m.options[1]).toMatchObject({ pick: 'fight', risk: 3 });
    expect(m.options[1].reward).toContain(`${n} monstres`);
    // One fewer is within his reach: no moment, it is fought.
    expect(roadKindOf(g, { ...node, pack: of(n - 1) })).toBeNull();
  });

  it('a pack he chose to fight is fought, and the death makes him go around it: the step is lost and said', () => {
    const { g, node, lines } = packGame(3, { asked: true });
    play(g, () => !!node.failed || !!node.done);
    expect(lines.some((l) => l.includes('tombent dessus ensemble'))).toBe(true);
    expect(g.player.stats.deaths).toBe(1);
    expect(node.failed).toBe(true);
    expect(lines.some((l) => l.startsWith('Une fois relevé, tu contourneras '))).toBe(true);
  });
});

describe('road moments: the pilots', () => {
  /** A hero a few levels in, on a long outing with real extras placed on the route (rares and a node) ahead of the first moments. */
  const longGame = (seed: number) => game(seed);
  const opt = (pick: RoadMoment['options'][number]['pick'], label: string, addMs: number, risk: 0 | 1 | 2 | 3, xp: number) => ({ pick, label, addMs, risk, xp, reward: '' });
  const rare = (risk: 0 | 1 | 2 | 3, addMs: number, xp: number): RoadMoment => ({
    id: 1, kind: 'rare', step: 0, name: 'Mother Fang', t: 0, dur: 8000, defaultPick: 'skip',
    options: [opt('skip', 'Continuer', 0, 0, 0), opt('go', 'Y aller', addMs, risk, xp)],
  });

  it('answerWell picks « Y aller » for a cheap high-XP rare and « Continuer » for a ▮▮▮ one', () => {
    const g = longGame(4);
    beginSum(g);
    g.time = g.zone.sum!.t + 120_000;
    expect(answerWell(g, rare(1, 30_000, 3000))).toBe('go');
    expect(answerWell(g, rare(3, 30_000, 3000))).toBe('skip');
    g.player.xp += 5000; // the hero has earned 5,000 XP in two minutes: 42 XP/s, a 10 XP rare 300 s away is no bargain
    expect(answerWell(g, rare(1, 300_000, 10))).toBe('skip');
    // At that positive rate the ratio decides: a cheap rare clears ratio × rate, an expensive one with the same reward does not.
    const rate = (xpTotal(g.player.level, g.player.xp) - g.zone.sum!.xp) / 120;
    expect(rate).toBeGreaterThan(0);
    const need = CONFIG.zone.roadMoments.bot.ratio * rate; // XP per second a pick must add
    expect(answerWell(g, rare(1, 30_000, Math.ceil(need * 30 * 1.1)))).toBe('go');
    expect(answerWell(g, rare(1, 30_000, Math.floor(need * 30 * 0.9)))).toBe('skip');
  });

  it('answerWell takes a node detour when its copper a second beats the hero\'s own rate, and never fights a camp (#562)', () => {
    const g = longGame(4);
    beginSum(g);
    g.time = g.zone.sum!.t + 120_000;
    const node = (ms: number, copper: number): RoadMoment => ({ id: 1, kind: 'node', step: 0, name: 'Copper Vein', t: 0, dur: 8000, defaultPick: 'skip', options: [opt('skip', 'Continuer', 0, 0, 0), { ...opt('go', 'Détour', ms, 0, 0), copper }] });
    // No gold earned this outing: any worth pays, nothing does not.
    expect(answerWell(g, node(45_000, 1))).toBe('go');
    expect(answerWell(g, node(10_000, 0))).toBe('skip');
    // 1,200 copper in two minutes: 10 copper a second, so a pick must add 12 a second.
    g.player.gold += 1200;
    const need = CONFIG.zone.roadMoments.bot.ratio * 10;
    expect(answerWell(g, node(30_000, Math.ceil(need * 30 * 1.1)))).toBe('go');
    expect(answerWell(g, node(30_000, Math.floor(need * 30 * 0.9)))).toBe('skip');
    const camp = (risk: 1 | 2 | 3): RoadMoment => ({ id: 1, kind: 'camp', step: 0, name: 'Joueurs ennemis', t: 0, dur: 10_000, defaultPick: 'around', options: [opt('around', 'Contourner', 40_000, 0, 0), opt('fight', 'Combattre', 20_000, risk, 0), opt('wait', 'Attendre', 30_000, 1, 0)] });
    expect(answerWell(g, camp(1))).toBe('around');
    expect(answerWell(g, camp(3))).toBe('around');
  });

  it('a node is worth its loot at the vendor\'s price, the same each time, with no game stream drawn (#562)', () => {
    const g = longGame(4);
    const node = Object.values(CONTENT.zones).flatMap((z) => z.nodes).find((n) => n.prof === 'mining')!;
    const before = fingerprint(g);
    const worth = nodeWorth(g, node);
    expect(worth).toBeGreaterThan(0);
    expect(nodeWorth(g, node)).toBe(worth);
    expect(fingerprint(g)).toBe(before);
  });

  it('the default pilot answers a moment the tick it opens, with a journaled default and no open frame over a tick', () => {
    const g = game(4);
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
    g.time = z.sum!.t + 61_000;
    // The frame opens in a tick's step and the pilot answers it at the next tick's start: never open over two checks.
    let open = 0;
    let runs = 0;
    for (let i = 0; i < 40; i++) {
      simulate(g, CONFIG.tickMs, {});
      runs = z.moment ? runs + 1 : 0;
      open = Math.max(open, runs);
    }
    expect(open).toBeLessThanOrEqual(1);
    expect(z.roads.raised).toBe(1);
    const picks = g.journal.filter((j) => j.cmd.type === 'roadChoice');
    expect(picks).toHaveLength(1);
    expect(picks[0].cmd).toMatchObject({ pick: 'skip' });
    expect(z.track[0].done).toBe(true);
  });

  it('the pilot that answers well goes to the rare', () => {
    const g = game(4);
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
    g.time = z.sum!.t + 61_000;
    simulate(g, 2000, { moments: 'well' });
    const picks = g.journal.filter((j) => j.cmd.type === 'roadChoice');
    expect(picks).toHaveLength(1);
    expect(picks[0].cmd).toMatchObject({ pick: 'go' });
  });

  it('the absence\'s pilot takes the defaults: no moment stays open and no choice is anything but a default', () => {
    const g = game(4);
    for (let i = 0; i < 600; i++) {
      simulate(g, 5000, OFFLINE_PILOT);
      if (g.zone.moment) simulate(g, CONFIG.tickMs, OFFLINE_PILOT);
      expect(g.zone.moment).toBeNull();
    }
    for (const j of g.journal) if (j.cmd.type === 'roadChoice') expect(['skip', 'around', 'on', 'rest']).toContain(j.cmd.pick);
  });

  it('a replay of a session with moments answered gives the live fingerprint', () => {
    for (const moments of [undefined, 'well'] as const) {
      const g = game(4);
      simulate(g, 40 * 60_000, { moments });
      const r = replay({ seed: 4, content: CONTENT, save: saveWith() }, g.journal, g.tick);
      expect(fingerprint(r)).toBe(fingerprint(g));
    }
  });
});

describe('road moments: a hand answer', () => {
  it('a roadChoice dispatched by hand while a moment is open is journaled', () => {
    const g = game(4);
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
    g.time = z.sum!.t + 61_000;
    for (let i = 0; i < 200 && !z.moment; i++) g.advance(CONFIG.tickMs);
    expect(z.moment).not.toBeNull();
    g.dispatch({ type: 'roadChoice', id: z.moment!.id, pick: 'go' });
    expect(g.journal.filter((j) => j.cmd.type === 'roadChoice')).toHaveLength(1);
    expect(z.moment).toBeNull();
    expect(g.journal.find((j) => j.cmd.type === 'roadChoice')!.cmd).toMatchObject({ pick: 'go' });
  });
});

describe('road moments: the ★ on the zone map', () => {
  function ahead() {
    const g = game(4);
    const z = g.zone;
    const here = heroAt(g);
    const mob = [...g.zoneDef().mobs][0];
    z.track = z.routeTrack = [
      { kind: 'rare', mob, at: [here[0] + 80, here[1]] },
      { kind: 'quest', at: [here[0] + 300, here[1]] },
    ];
    z.outing = 0;
    beginSum(g);
    return { g, z, mob };
  }

  it('lists a rare extra ahead once the lead is past, and not before', () => {
    const { g, z, mob } = ahead();
    expect(momentsAhead(g)).toEqual([]);
    g.time = z.sum!.t + 61_000;
    const list = momentsAhead(g);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ kind: 'rare', name: mob.name });
  });

  it('is empty once the budget is spent, and skips a node already asked', () => {
    const { g, z } = ahead();
    g.time = z.sum!.t + 61_000;
    z.roads.raised = CONFIG.zone.roadMoments.max;
    expect(momentsAhead(g)).toEqual([]);
    z.roads.raised = 0;
    z.track[0].asked = true;
    expect(momentsAhead(g)).toEqual([]);
  });

  it('still lists inside the gap between two moments (the budget is not yet spent)', () => {
    const { g, z } = ahead();
    g.time = z.sum!.t + 61_000;
    z.roads.lastAt = g.time - 1000;
    expect(budgetLeft(g)).toBe(0);
    expect(momentsAhead(g)).toHaveLength(1);
  });
});

describe('road moments wave 2: a giver passed by (#532)', () => {
  /** A hero whose walk to a goal's rare crosses a quest giver's spot of his zone; the outing is 61 s old, in the wait phase. */
  function giverGame(seed = 4) {
    const g = game(seed);
    const z = g.zone;
    const zd = g.zoneDef();
    const def = offersAt(g, zd).find((q) => workable(g, q, zd) && !takeBlock(g, q) && giverSpots(g, q, listedZone(g, q)?.id).length);
    if (!def) throw new Error('no giver in the zone');
    const spot = giverSpots(g, def, listedZone(g, def)?.id)[0];
    const mob = [...zd.mobs].filter((m) => !m.rank)[0];
    z.at = [spot[0], spot[1] - 150];
    z.atZone = g.player.zone;
    z.track = z.routeTrack = [{ kind: 'rare', goal: true, mob, at: [spot[0], spot[1] + 150] }, { kind: 'quest', at: [spot[0] + 900, spot[1] + 900] }];
    z.outing = 0;
    z.phase = 'wait';
    z.t = 0;
    z.leg = null;
    z.log = z.log.filter((t) => t.plan.def !== def);
    beginSum(g);
    g.time = z.sum!.t + 61_000;
    return { g, z, def, spot };
  }

  it('a leg near an offerable giver raises « giver », the default « Continuer » first, and the quest in the log does not', () => {
    const { g, z, def } = giverGame();
    expect(roadKindOf(g, z.track[0])).toBeNull(); // no leg planned yet
    ensureLeg(g);
    expect(roadKindOf(g, z.track[0])).toBe('giver');
    g.advance(100);
    const m = z.moment!;
    expect(m).toMatchObject({ kind: 'giver', defaultPick: 'on' });
    expect(m.options.map((o) => o.pick)).toEqual(['on', 'take']);
    expect(m.options[1].reward).toMatch(/^\d+ XP à la remise, « /); // the XP leads, so a long quest name is what the cell cuts
    expect(m.options[1].xp).toBeGreaterThan(0);
    // The time holds the quest's work, which its XP pays for (#564), not only the detour.
    expect(m.options[1].addMs).toBeGreaterThanOrEqual(Math.round(questWorkMs(g, def) / 1000) * 1000);
    expect(z.roads.givers.size).toBe(1);

    const held = giverGame();
    ensureLeg(held.g);
    held.z.log.push({ plan: { def: held.def, name: held.def.name, quest: -1 }, zone: held.g.player.zone, done: false } as never);
    expect(roadKindOf(held.g, held.z.track[0])).not.toBe('giver');
    expect(def).toBeDefined();
  });

  it('« Continuer » leaves the track alone; the same giver is not raised twice', () => {
    const { g, z } = giverGame();
    g.advance(100);
    const n = z.track.length;
    g.dispatch({ type: 'roadChoice', id: z.moment!.id, pick: 'on' });
    expect(z.moment).toBeNull();
    expect(z.track).toHaveLength(n);
    expect(z.track[0].done).toBeUndefined();
    const second = z.track[0];
    second.asked = undefined;
    expect(roadKindOf(g, second)).not.toBe('giver');
  });

  it('« Prendre la quête » stops at the giver and reaches its offer', () => {
    const { g, z, def } = giverGame();
    g.advance(100);
    g.dispatch({ type: 'roadChoice', id: z.moment!.id, pick: 'take' });
    expect(z.track[0]).toMatchObject({ kind: 'quest', passing: true });
    expect(z.track[1].kind).toBe('rare');
    for (let i = 0; i < 2000 && !z.offer && !z.event; i++) g.advance(200);
    for (let i = 0; i < 2000 && !(z.event?.plan?.def === def); i++) g.advance(200);
    expect(z.event?.plan?.def).toBe(def);
  });

  it('the bot takes the quest when its XP per second beats the ratio', () => {
    const { g, z } = giverGame();
    g.advance(100);
    const m = z.moment!;
    expect(answerWell(g, m)).toBe('take');
    m.options[1].xp = 0;
    expect(answerWell(g, m)).toBe('on');
  });
});

describe('road moments wave 2: a stranger under attack (#532)', () => {
  /** A routed game whose step under way is a stranger (an adventurer), the outing 61 s old, in the wait phase. */
  function helpGame(seed = 4, moments = true) {
    const g = game(seed);
    const z = g.zone;
    const here = heroAt(g);
    z.track = z.routeTrack = [{ kind: 'adventurer' }, { kind: 'quest', at: [here[0] + 300, here[1]] }];
    z.outing = 0;
    z.phase = 'wait';
    z.t = 0;
    z.leg = null;
    beginSum(g);
    g.time = z.sum!.t + (moments ? 61_000 : 1000);
    return { g, z };
  }

  it('a route reaching an adventurer raises « help »: « Continuer » first, the attacker named, an ordinary monster', () => {
    const { g, z } = helpGame();
    g.advance(100);
    const m = z.moment!;
    expect(m).toMatchObject({ kind: 'help', defaultPick: 'on', dur: CONFIG.zone.roadMoments.timerMs.help });
    expect(m.options.map((o) => o.pick)).toEqual(['on', 'help']);
    expect(m.options[1].xp).toBeGreaterThan(0);
    const mob = g.zoneDef().mobs.find((x) => x.id === m.mob)!;
    expect(mob.name).toBe(m.name);
    expect(mob.rank === 'elite' || mob.rank === 'rare' || mob.rank === 'rareElite').toBe(false);
    // The time is the whole fight (#565): the kill, its loot window and the rest its cost calls for, more than the kill alone.
    const level = meetLevel(mob, g.player.level);
    expect(m.options[1].addMs).toBeGreaterThanOrEqual(Math.floor((foeSeconds(g, mob.id, level) * 1000 + CONFIG.loot.window.ms) / 1000) * 1000);
  });

  it('a hurt hero reads the same fight as riskier: the pips weigh its cost against the life he has (#565)', () => {
    const fresh = helpGame(4);
    fresh.g.advance(100);
    const a = fresh.z.moment!;
    const mob = fresh.g.zoneDef().mobs.find((x) => x.id === a.mob)!;
    const cost = foeCost(fresh.g, mob.id, meetLevel(mob, fresh.g.player.level));
    expect(a.options[1].risk).toBe(1);
    // The life under which the same cost reads two pips: the cost over the 1-pip threshold, less a point.
    const R = CONFIG.zone.roadMoments.risk.low * CONFIG.zone.objectives.maxCost;
    const hurt = helpGame(4);
    hurt.g.group[0].hp = Math.max(1, Math.floor((100 * cost) / R) - 1);
    hurt.g.advance(100);
    const b = hurt.z.moment;
    expect(b?.kind).toBe('help');
    expect(b!.options[1].risk).toBeGreaterThan(a.options[1].risk);
  });

  it('« Continuer » plays the greeting with the stranger of a run with no moment, and the pick is not counted', () => {
    const a = helpGame(4, false);
    a.g.advance(100);
    expect(a.z.moment).toBeNull();
    const withMoment = helpGame(4);
    withMoment.g.advance(100);
    withMoment.g.dispatch({ type: 'roadChoice', id: withMoment.z.moment!.id, pick: 'on' });
    for (let i = 0; i < 200 && a.z.event?.kind !== 'adventurer'; i++) a.g.advance(100);
    for (let i = 0; i < 200 && withMoment.z.event?.kind !== 'adventurer'; i++) withMoment.g.advance(100);
    expect(withMoment.z.event?.mate?.name).toBe(a.z.event?.mate?.name);
    expect(withMoment.z.sum!.roads.n).toBe(0);
  });

  it('« Aider » plays one fight against the named monster, then the greeting; the summary counts the pick', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const { g, z } = helpGame(seed);
      g.advance(100);
      const m = z.moment!;
      // Another attacker than the pull's own draw would make it show.
      m.mob = g.zoneDef().mobs.filter((x) => !x.rank).at(-1)!.id;
      m.name = g.zoneDef().mobs.find((x) => x.id === m.mob)!.name;
      g.dispatch({ type: 'roadChoice', id: m.id, pick: 'help' });
      expect(z.track[0]).toMatchObject({ kind: 'fight', help: true, met: true });
      expect(z.track[1].kind).toBe('adventurer');
      let foes: string[] | null = null;
      for (let i = 0; i < 4000 && z.event?.kind !== 'adventurer'; i++) {
        g.advance(100);
        if (z.fight && !foes) foes = z.fight.combat.foes.map((f) => f.name);
      }
      expect(foes).toEqual([m.name]);
      expect(z.event?.kind).toBe('adventurer');
      expect(z.sum!.roads.n).toBe(1);
    }
  });

  it('the bot helps when the XP per second beats the ratio and the risk is within reach', () => {
    const { g, z } = helpGame();
    g.advance(100);
    const m = z.moment!;
    m.options[1].risk = 1;
    m.options[1].xp = 1000;
    expect(answerWell(g, m)).toBe('help');
    m.options[1].risk = 3;
    expect(answerWell(g, m)).toBe('on');
  });
});

describe('road moments wave 2: arriving hurt (#532)', () => {
  /** A routed game whose step under way is a pack met 150 yards off, the outing 61 s old, the hero at `hp` % of his life, in the wait phase. */
  function hurtGame(hp: number, seed = 4) {
    const g = game(seed);
    const z = g.zone;
    const zd = g.zoneDef();
    const mob = [...zd.mobs].filter((m) => !m.rank)[0];
    const here = heroAt(g);
    z.track = z.routeTrack = [{ kind: 'fight', met: true, mob, point: 0, at: [here[0], here[1] + 150], pack: [{ mob, point: 0, zone: zd.id }] }, { kind: 'quest', at: [here[0] + 300, here[1]] }];
    z.outing = 0;
    z.phase = 'wait';
    z.t = 0;
    z.leg = null;
    g.group[0].hp = hp;
    beginSum(g);
    g.time = z.sum!.t + 61_000;
    return { g, z };
  }

  it('is raised under hurt.life with no healer, «Se reposer» first, and not when healthy or with a healer', () => {
    const { g, z } = hurtGame(40);
    expect(hurtNow(g)).toBe(true);
    g.advance(100);
    const m = z.moment!;
    expect(m).toMatchObject({ kind: 'hurt', defaultPick: 'rest', name: 'blessé', dur: CONFIG.zone.roadMoments.timerMs.hurt });
    expect(m.options.map((o) => o.pick)).toEqual(['rest', 'push']);
    expect(m.options[0].addMs).toBeGreaterThan(0);
    expect(m.options[1].addMs).toBe(0);
    const ok = hurtGame(95);
    ok.g.group[0].mana = 100;
    ok.g.advance(100);
    expect(ok.z.moment?.kind).not.toBe('hurt');
    const healed = hurtGame(40);
    healed.g.group.push({ ...healed.g.group[0], me: false, role: 'heal', hp: 100 } as never);
    expect(hurtNow(healed.g)).toBe(false);
  });

  it('« Se reposer » sits down (phase rest), « Continuer » reaches the fight with no rest', () => {
    const a = hurtGame(40);
    a.g.advance(100);
    a.g.dispatch({ type: 'roadChoice', id: a.z.moment!.id, pick: 'rest' });
    expect(a.z.phase).toBe('rest');
    expect(a.z.moment).toBeNull();
    const b = hurtGame(40);
    b.g.advance(100);
    b.g.dispatch({ type: 'roadChoice', id: b.z.moment!.id, pick: 'push' });
    expect(b.z.phase).toBe('wait');
    expect(b.z.track[0].asked).toBe(true);
    let rested = false;
    for (let i = 0; i < 4000 && !b.z.fight; i++) {
      b.g.advance(100);
      if (b.z.phase === 'rest') rested = true;
    }
    expect(b.z.fight).not.toBeNull();
    expect(rested).toBe(false);
  });

  it('the bot always rests, and the rest estimate is the natural rest alone with nothing to eat', () => {
    const { g, z } = hurtGame(40);
    g.advance(100);
    expect(answerWell(g, z.moment!)).toBe('rest');
    const full = restMs(g);
    g.player.supplies.food = 0;
    g.player.supplies.drink = 0;
    expect(restMs(g)).toBeGreaterThan(full);
  });

  it('a journal with a push pick replays to the same state', () => {
    // The same set-up (a pack ahead, the hero at 40 %) on a live game and on a fresh one; the live game's journal, fed tick by tick to the fresh one, gives its state.
    const init = { seed: 4, content: CONTENT, save: saveWith() };
    const setup = (g: Game) => {
      const z = g.zone;
      const zd = g.zoneDef();
      const mob = [...zd.mobs].filter((m) => !m.rank)[0];
      const here = heroAt(g);
      z.track = z.routeTrack = [{ kind: 'fight', met: true, mob, point: 0, at: [here[0], here[1] + 150], pack: [{ mob, point: 0, zone: zd.id }] }, { kind: 'quest', at: [here[0] + 300, here[1]] }];
      z.outing = 0;
      z.phase = 'wait';
      z.t = 0;
      z.leg = null;
      g.group[0].hp = 40;
      beginSum(g);
      g.time = z.sum!.t + 61_000;
    };
    const live = new Game(init);
    setup(live);
    live.advance(100);
    expect(live.zone.moment?.kind).toBe('hurt');
    live.dispatch({ type: 'roadChoice', id: live.zone.moment!.id, pick: 'push' });
    for (let i = 0; i < 100; i++) live.advance(100);
    expect(live.journal.some((j) => j.cmd.type === 'roadChoice' && j.cmd.pick === 'push')).toBe(true);
    const again = new Game(init);
    setup(again);
    let k = 0;
    for (let t = 0; t < live.tick; t++) {
      while (k < live.journal.length && live.journal[k].tick === again.tick) again.dispatch(live.journal[k++].cmd);
      again.step(CONFIG.tickMs);
    }
    expect(fingerprint(again)).toBe(fingerprint(live));
  });
});
