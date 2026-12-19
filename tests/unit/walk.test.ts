import { readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { initTransportInfo } from '../../src/assets/sheets.ts';
import { segMs } from '../../src/sim/zone/path.ts';
import { roadK } from '../../src/sim/mount.ts';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { npcSpec } from '../../src/render/actor.ts';
import { POSE_FRAMES } from '../../src/render/body.ts';
import {
  approach, ghostBackPx, BEHIND_HALF_PX, behindX, type BehindWhat, foeFrame, foeGround, HALT_X, layerOffset, leaveBehind, newWalk, ROAD_SPEED, STRIDE_PX, stepWalk, strideOf, targetSpeed, walkFrame, walking,
} from '../../src/render/walk.ts';
import { stopReach } from '../../src/render/road-water.ts';
import { W } from '../../src/render/stage.ts';
import { corpseAlpha, CORPSE_FADE_MS, CORPSE_MS } from '../../src/render/monsters.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { ghostRoadMs, ghostRunMs, ghostYards, rezzer } from '../../src/sim/zone.ts';

import type { ZoneFight, ZonePhase } from '../../src/sim/zone.ts';


/*
 * The group's walk along the road (render/walk.ts): the scene's layers go by with it, the monster
 * stands on the ground until its charge, and the outing bar's arrow follows it.
 */

const MIN = 60_000;

const heroGame = (seed: number) => {
  const g = new Game({ content: CONTENT, seed, save: trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Druide' }) });
  g.settings.invitePolicy = 'none';
  return g;
};

/** A frame per tick: the sim steps, then the view walks. */
function tick(g: Game, w: ReturnType<typeof newWalk>): void {
  g.step();
  stepWalk(w, g);
}

describe('the walk on the road', () => {
  it('goes by at the monster’s speed while the group walks up, so the monster stands still on the ground, then stops for its charge', () => {
    const g = heroGame(5);
    const w = newWalk();
    stepWalk(w, g);
    let checked = 0;
    for (let n = 0; n < 6 && checked < 3; ) {
      // Up to the next monster coming in.
      while (g.zone.phase !== 'come') tick(g, w);
      n++;
      if (!w.pull) {
        while (g.zone.phase === 'come') tick(g, w);
        continue;
      }
      const ground = g.zone.mobX + w.x;
      while (g.zone.phase === 'come' && g.zone.mobX > HALT_X) {
        expect(Math.abs(g.zone.mobX + w.x - ground)).toBeLessThan(0.05);
        tick(g, w);
      }
      // Past the halt the group stops, and the monster covers the rest.
      while (g.zone.phase === 'come') tick(g, w);
      expect(g.zone.mobX + w.x).toBeLessThan(ground - 20);
      expect(w.v).toBeLessThan(ROAD_SPEED / 20);
      const at = w.x;
      while (g.zone.phase === 'fight') tick(g, w);
      expect(w.x - at).toBeLessThan(0.5);
      checked++;
    }
    expect(checked).toBeGreaterThan(0);
  });

  it('only walks on the road: not in a fight, at a meal, at the inn, on a flight or in the ghost world', () => {
    const g = heroGame(1);
    const w = newWalk();
    const at = (phase: ZonePhase) => {
      g.zone.phase = phase;
      return targetSpeed(g, w);
    };
    expect(at('wait')).toBe(ROAD_SPEED);
    // At a loot window too: the group stands at the bodies. On a flight's stone leg the hearthstone is cast on the spot
    // (the walk home of a trip, z.walk > 0, is its own case below) and the walk into the new zone is drawn from game time.
    for (const p of ['fight', 'die', 'loot', 'rest', 'dead', 'fallen', 'mourn', 'inn', 'travel'] as const) expect(at(p), p).toBe(0); // travel: z.walk is 0 here
  });

  it('the walk back to the Town on foot, in a trip to another zone, is a walk: the road goes by the other way and the pose is a walk (#414)', () => {
    const g = heroGame(1);
    const w = newWalk();
    g.zone.phase = 'travel';
    g.zone.walk = 28_570;
    g.zone.t = 1_000;
    w.v = targetSpeed(g, w);
    expect(w.v).toBeLessThan(0);
    expect(walking(w)).toBe(true);
    // Past the walk home (the town leg): the lead walk is over and the group stands.
    g.zone.t = g.zone.walk + 1_000;
    expect(targetSpeed(g, w)).toBe(0);
    // The stone's own leg (no walk home): the hearthstone is cast on the spot.
    g.zone.t = 1_000;
    g.zone.walk = 0;
    expect(targetSpeed(g, w)).toBe(0);
  });

  it('a monster that comes at a group standing still is an ambush: it charges from the start', () => {
    const g = heroGame(2);
    const w = newWalk();
    stepWalk(w, g);
    // A gathering's ambush: the group stood picking herbs.
    while (g.zone.phase !== 'come') g.step();
    w.v = 0;
    w.at = g.time;
    stepWalk(w, g);
    expect(w.pull).toBe(false);
    expect(targetSpeed(g, w)).toBe(0);
    expect(foeGround(w)).toBeCloseTo(ROAD_SPEED, 6);
  });

  it('a jump in time walks nowhere, and forgets what was left behind', () => {
    const g = heroGame(3);
    const w = newWalk();
    stepWalk(w, g);
    w.v = ROAD_SPEED;
    leaveBehind(w, { kind: 'chest' }, 214, 145);
    g.advance(10_000);
    const x = w.x;
    stepWalk(w, g);
    expect(w.x).toBe(x);
    expect(w.behind).toHaveLength(0);
    w.at = g.time + 5000;
    stepWalk(w, g);
    expect(w.x).toBe(x);
  });

  it('moves the legs with the road, so the feet never slide', () => {
    const w = newWalk();
    const frames = [0, 1, 2, 3, 4].map((k) => {
      w.x = k * STRIDE_PX + 0.5;
      return walkFrame(w);
    });
    expect(frames).toEqual([0, 1, 2, 3, 0]);
    expect(POSE_FRAMES.walk).toBe(4);
    w.x = 0.5;
    expect(walkFrame(w, 1)).toBe(1);
  });

  it('moves a clip’s legs by its own stride: a frame per `px` of road, the painted stride for a painted character', () => {
    const w = newWalk();
    const frames = [0.5, 13, 14.5, 27.7, 42, 55.5].map((x) => {
      w.x = x;
      return walkFrame(w, 0, 13.9);
    });
    expect(frames).toEqual([0, 0, 1, 1, 3, 3]);
    w.x = 14;
    expect(walkFrame(w, 3, 13.9)).toBe(0);
    expect(strideOf(undefined)).toBe(STRIDE_PX);
    expect(strideOf(undefined, 7.5)).toBe(7.5);
  });

  it('moves a creature’s legs with the ground it covers, its walk row’s px a frame', () => {
    const w = newWalk();
    w.foe = 33;
    expect(foeFrame(w, { ms: 100, px: 16 })).toBe(2);
    expect(foeFrame(w, { ms: 100, px: 16 }, 3)).toBe(1);
    w.foe = 0;
    expect(foeFrame(w, { ms: 100, px: 16 })).toBe(0);
    // A creature whose clip covers no ground plays by the time of its charge (the road's speed per game ms).
    w.foe = ROAD_SPEED * 250;
    expect(foeFrame(w, { ms: 100, px: 0 })).toBe(2);
  });

  it('leaves things behind on the ground: no fade, they scroll out past the left edge and are dropped only there', () => {
    const g = heroGame(4);
    for (const what of [
      { kind: 'giver', spec: npcSpec('questGiver', { race: 'humain', gender: 'm' }) },
      { kind: 'chest' },
      { kind: 'node', display: 1 },
    ] as BehindWhat[]) {
      const w = newWalk();
      stepWalk(w, g);
      leaveBehind(w, what, 219, 144);
      const b = w.behind[0];
      // Walked past the old fade's end: still there, on the ground, drawn whole (the scene draws a behind item at alpha 1).
      for (const px of [10, 50, 110, 200, 219 + BEHIND_HALF_PX - 1]) {
        w.x = b.at + px;
        stepWalk(w, g);
        w.x = b.at + px;
        expect(w.behind, `${what.kind} kept while its sprite reaches the view (${px} px)`).toHaveLength(1);
        expect(behindX(w, b) + BEHIND_HALF_PX, 'still reaching in').toBeGreaterThan(0);
      }
      w.x = b.at + 219 + BEHIND_HALF_PX + 1;
      stepWalk(w, g);
      expect(behindX(w, b)).toBeLessThan(-BEHIND_HALF_PX);
      expect(w.behind, `${what.kind} dropped once past the left edge`).toHaveLength(0);
    }
  });

  it('leaves the bodies lying a while wherever the group is, then they fade out on the spot', () => {
    const g = heroGame(4);
    const w = newWalk();
    stepWalk(w, g);
    // The body lies past the loot window, then fades out over CORPSE_FADE_MS.
    expect(CORPSE_MS).toBeGreaterThan(CONFIG.loot.window.ms);
    expect(corpseAlpha(CORPSE_MS)).toBe(1);
    expect(corpseAlpha(CORPSE_MS + CORPSE_FADE_MS / 2)).toBeCloseTo(0.5, 6);
    expect(corpseAlpha(CORPSE_MS + CORPSE_FADE_MS)).toBe(0);
    const of = {} as ZoneFight;
    leaveBehind(w, { kind: 'corpse', spec: { display: 0 }, fell: g.time, of }, 230, 146);
    // Walked past the road's fade, it still lies there (in sight).
    w.x += 130;
    stepWalk(w, g);
    expect(w.behind).toHaveLength(1);
    // Its time out, it is gone.
    g.time += CORPSE_MS + CORPSE_FADE_MS;
    w.at = g.time;
    stepWalk(w, g);
    expect(w.behind).toHaveLength(0);
    // Off the left edge for good, it goes whatever its clock.
    leaveBehind(w, { kind: 'corpse', spec: { display: 0 }, fell: g.time, of }, 100, 146);
    w.x += 220;
    stepWalk(w, g);
    expect(w.behind).toHaveLength(0);
  });

  it('brings the outing bar’s arrow from step to step without a jump, and keeps it on a step reached', () => {
    const g = heroGame(6);
    const w = newWalk();
    stepWalk(w, g);
    // The face's place in steps: from the step before (k − 1) to this one (k).
    const pos = () => g.zone.outing - 1 + approach(g, w);
    let last = pos();
    let steps = 0;
    let track = g.zone.track;
    let step = g.zone.outing;
    for (let t = 0; t < 4 * MIN; t += CONFIG.tickMs) {
      tick(g, w);
      const z = g.zone;
      // A step passed on during its walk (a real leg whose work is done already: the quest's objective was met on the way, #285) puts the face at the next step's start: no jump to read.
      if (z.phase === 'wait' && z.outing !== step) {
        step = z.outing;
        last = pos();
        continue;
      }
      step = z.outing;
      // (Past the last step the ready quests are handed in, at the inn: the arrow has no step to be on, as at the inn itself.)
      if (z.track !== track || z.outing >= z.track.length || z.phase === 'inn' || z.phase === 'dead' || z.phase === 'travel') {
        track = z.track;
        last = pos();
        continue;
      }
      const p = pos();
      expect(Math.abs(p - last), `${z.phase} at step ${z.outing}`).toBeLessThan(0.05);
      if (Math.floor(p) > Math.floor(last)) steps++;
      last = p;
    }
    expect(steps).toBeGreaterThan(5);
  });

  it('at a loot window, the face stays on the step just done; the walk it skips is off the road to the next', () => {
    const g = heroGame(8);
    const w = newWalk();
    stepWalk(w, g);
    g.zone.track = Array.from({ length: 40 }, () => ({ kind: 'fight' as const }));
    while (g.zone.phase !== 'loot') tick(g, w);
    const k = g.zone.outing;
    expect(approach(g, w)).toBe(0);
    while (g.zone.phase === 'loot') {
      expect(w.v).toBeLessThan(ROAD_SPEED / 20);
      expect(approach(g, w)).toBe(0);
      tick(g, w);
    }
    // The skipped walk: the group sets off at once and walks up to the next monster (a pull), the face with it.
    let last = 0;
    while (g.zone.phase !== 'fight') {
      tick(g, w);
      const q = approach(g, w);
      expect(q - last).toBeLessThan(0.05);
      last = q;
    }
    expect(w.pull).toBe(true);
    expect(g.zone.outing).toBe(k);
    expect(approach(g, w)).toBe(1);
  });

  it('stays on its step through waves, ambushes and a retry after a death', () => {
    const g = heroGame(7);
    const w = newWalk();
    stepWalk(w, g);
    while (g.zone.phase !== 'fight') tick(g, w);
    expect(approach(g, w)).toBe(1);
    // Down: the ghost runs back, the group eats where it fell, and tries again.
    for (const phase of ['dead', 'rest', 'wait'] as const) {
      g.zone.phase = phase;
      g.zone.t = 0;
      stepWalk(w, g);
      expect(approach(g, w), phase).toBe(1);
    }
  });

  it('gives each layer a whole px offset inside its width', () => {
    for (const road of [-1234.4, -1, 0, 0.49, 639.6, 640, 1e6 + 0.3]) {
      for (const k of [0.25, 0.6, 1, 1.3]) {
        const o = layerOffset(road, k, 640);
        expect(Number.isInteger(o)).toBe(true);
        expect(o).toBeGreaterThanOrEqual(0);
        expect(o).toBeLessThan(640);
      }
    }
  });
});

describe('the ghost run', () => {
  const Z = CONFIG.zone;
  const walked = 6 * Z.pace.waitMs; // (the flat `walked` is no longer read: the ghost's road is the real yards from the graveyard to the body)
  const ghostK = Z.walk.ghostK; // the real ghost runs 25 % faster than the walk (Classic's Ghost aura)
  // The real world holds no racials until its import: the night elf gets Wisp Spirit here.
  const content = { ...CONTENT, racials: { ...CONTENT.racials, 'elfe-de-la-nuit': [{ id: 20585, name: 'Wisp Spirit', icon: 'x', kind: 'passive' as const, world: { what: 'ghostSpeed' as const, v: 75 } }] } };
  const wiped = (race: string) => {
    const g = new Game({ content, seed: 4, save: trainedSave(content, { name: 'Testeur', race, cls: 'Druide' }) });
    g.settings.invitePolicy = 'none';
    Object.assign(g.zone, { phase: 'dead', t: 0, walked });
    for (const m of g.group) m.hp = 0;
    return g;
  };

  it('starts a whole walk away: the px the morning walk scrolls to that point', () => {
    const g = wiped('humain');
    // Re-pinned on the real walk: the yards from the nearest graveyard to the body at the run speed.
    expect(ghostBackPx(g)).toBeCloseTo(Math.round((ghostYards(g)! / Z.pace.runYps) * 1000) * ROAD_SPEED, 6);
  });

  for (const [race, k] of [['humain', 1], ['elfe-de-la-nuit', 1 / (1 + CONFIG.racials.wispSpirit.ghostSpeedPct / 100)]] as const) {
    for (const chunk of [20, 80, 160]) {
      it(`${race} runs at the walk's pace${k < 1 ? ' with Wisp Spirit' : ''}, in steps of ${chunk} ms`, () => {
        const g = wiped(race);
        const dist = ghostRoadMs(g) * ROAD_SPEED;
        const run = ghostRunMs(g);
        expect(run).toBeCloseTo((ghostRoadMs(g) * k) / ghostK, 3);
        let guard = 0;
        while (g.zone.phase === 'dead' && guard++ < 100_000) {
          g.advance(chunk);
          if (g.zone.phase !== 'dead') break;
          const back = ghostBackPx(g);
          expect(back).toBeCloseTo(dist * (1 - g.zone.t / run), 3);
          if (g.zone.t > 0) expect((dist - back) / g.zone.t).toBeCloseTo((ROAD_SPEED * ghostK) / k, 6);
        }
        expect(g.zone.phase).not.toBe('dead');
        expect(ghostBackPx(g)).toBe(0);
      });
    }
  }

  it('is 0 when a rezzer raises the group', () => {
    const g = wiped('humain');
    g.zone.phase = 'fallen';
    g.group[0].hp = 0;
    g.group.push({ name: 'Soigne', cls: 'Prêtre', race: 'humain', gender: 'f', role: 'heal', traits: [], known: [], hp: 100, mana: 100, temp: true, level: 20, questsLeft: 9 });
    expect(rezzer(g)).not.toBeNull();
    expect(ghostBackPx(g)).toBe(0);
  });
});

describe('the lift’s landing and the water in the view (#421)', () => {
  beforeAll(() => initTransportInfo(JSON.parse(readFileSync('src/assets/sheets/transports.json', 'utf8'))));

  it('keeps the stop a ride came to while the road scrolls it out of the scene, then drops it (#490)', () => {
    const g = heroGame(5);
    const w = newWalk();
    stepWalk(w, g);
    for (let n = 0; n < 15; n++) tick(g, w);
    // A descent just ended: the landing is where the ride stood, and stays while the road scrolls it away.
    w.lift = { ...w.lift, ride: true, down: true, x0: w.x };
    tick(g, w);
    expect(w.lift).toMatchObject({ ride: false, stop: 'landing', cover: 0 });
    for (let n = 0; n < 15; n++) tick(g, w);
    expect(w.lift.stop).toBe('landing');
    w.lift = { ...w.lift, x0: w.x - (W + stopReach('landing')) - 1 };
    tick(g, w);
    expect(w.lift.stop).toBeNull();
    // An ascent's: the top's walkway, over the drop.
    w.lift = { ...w.lift, ride: true, down: false, x0: w.x };
    tick(g, w);
    expect(w.lift).toMatchObject({ stop: 'top', cover: 1 });
  });

  it('puts a first frame on a water stretch in full water, its span around the hero', () => {
    const g = heroGame(5);
    const grid = CONTENT.walkGrids!['zone:40'];
    const a: [number, number] = [grid.x0 - 400, grid.y0 - 400];
    const b: [number, number] = [a[0], a[1] - 240];
    const c: [number, number] = [b[0], b[1] - 320];
    const d: [number, number] = [c[0], c[1] - 240];
    const route = { pts: [a, b, c, d], segs: [{ kind: 'land', yd: 240, ms: 0 }, { kind: 'water', yd: 320, ms: 0 }, { kind: 'land', yd: 240, ms: 0 }], yd: 800, landYd: 480, waterYd: 320, rideMs: 0 } as const;
    const z = g.zone;
    z.leg = { kind: 'objective', from: a, to: d, yd: 800, step: z.outing, route: route as never };
    z.phase = 'wait';
    z.t = segMs(route.segs[0], roadK(g)) + segMs(route.segs[1], roadK(g)) / 2;
    const w = newWalk();
    stepWalk(w, g);
    expect(w.swim).toBe(1);
    expect(w.water.length).toBeGreaterThan(0);
    expect(w.water[0].a).toBeLessThan(w.x);
    expect(w.water[0].b).toBeGreaterThan(w.x);
  });
});
