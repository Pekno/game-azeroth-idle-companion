import { afterEach, describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { giverAlpha, giverX, STROLL_SPEED, strangerLeaves, strangerX, trackVisit, VISIT_FADE_MS } from '../../src/render/events.ts';
import { EVENT_STOP_X, setViewWidth, STAGE_W, W } from '../../src/render/stage.ts';
import { sightAlpha } from '../../src/render/road-ahead.ts';
import { behindX, newWalk, ROAD_SPEED, stepWalk, type WalkView } from '../../src/render/walk.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { Game } from '../../src/sim/game.ts';
import { autopilot } from '../../src/sim/headless.ts';
import { planQuest, type OutingNode } from '../../src/sim/zone.ts';
import { asKill } from './helpers/quests.ts';

/*
 * What comes to the group on the road (render/events.ts): the quest giver stands on the ground and the group stops by them,
 * a stranger strolls, nobody runs in from the canvas's edge.
 */

afterEach(() => setViewWidth(STAGE_W));

const heroGame = (seed: number) => {
  const g = new Game({ content: CONTENT, seed, save: trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Druide' }) });
  g.settings.invitePolicy = 'none';
  return g;
};

/** One frame: the sim ticks, the view walks, the visit is tracked (as the zone scene does). */
function tick(g: Game, w: WalkView): void {
  g.step();
  stepWalk(w, g);
  trackVisit(g, w);
}

/** Half a visitor's frame, as the road's sight rule counts it (render/events.ts). */
const HALF = 24;

describe('the quest giver', () => {
  for (const width of [384, 432, 504]) {
    it(`comes into view whole from past the right edge, stands on the ground, and the group stops by them (view ${width})`, () => {
      setViewWidth(width);
      const g = heroGame(11);
      const w = newWalk();
      stepWalk(w, g);
      let guard = 0;
      // The first frame the giver is drawn (their frame crosses the edge): whole, and past the edge by what the road walked.
      let first: { x: number; alpha: number } | null = null;
      while (g.zone.event?.kind !== 'quest' && guard++ < 200_000) {
        tick(g, w);
        const x = giverX(g, w);
        if (x !== null && !first && x - HALF < W) first = { x, alpha: giverAlpha(w, g.time) };
      }
      expect(g.zone.event?.kind, 'reached a quest giver').toBe('quest');
      if (!first) first = { x: giverX(g, w)!, alpha: giverAlpha(w, g.time) };
      expect(first.alpha, 'whole on its first frame in view').toBe(1);
      expect(first.x - HALF, 'past the right edge, by the road walked in a frame').toBeGreaterThanOrEqual(W - ROAD_SPEED * CONFIG.tickMs * 2 - 1);
      let last = giverX(g, w)!;
      const ground = last + Math.round(w.x);
      let frames = 0;
      while (g.zone.event?.kind === 'quest') {
        const x = giverX(g, w)!;
        // Snapped with the ground (as the screen's layers are, by the rounded road): its ground position never moves at all, and on screen it only goes by with the road.
        expect(x + Math.round(w.x)).toBe(ground);
        expect(Math.abs(x - last)).toBeLessThanOrEqual(ROAD_SPEED * CONFIG.tickMs + 1);
        expect(giverAlpha(w, g.time)).toBe(1);
        last = x;
        tick(g, w);
        frames++;
      }
      expect(frames).toBeGreaterThan(10);
      // The offer takes over with no jump (the giver stays on the ground); where the road was shorter than the view, the group walks on to the stop.
      expect(g.zone.event?.kind).toBe('offer');
      expect(giverX(g, w)! + Math.round(w.x)).toBe(ground);
      expect(giverAlpha(w, g.time)).toBe(1);
      let guard2 = 0;
      while (w.v !== 0 && g.zone.event?.kind === 'offer' && guard2++ < 5000) tick(g, w);
      expect(giverX(g, w)).toBe(EVENT_STOP_X);
      expect(w.v).toBe(0);
    });
  }

  it('is whole by the time the fade is done', () => {
    expect(VISIT_FADE_MS).toBeLessThan(500);
  });
});

describe('the ender of a turn-in', () => {
  for (const width of [384, 432, 504]) {
    it(`walks in from past the right edge and the group walks on to meet them (view ${width})`, () => {
      setViewWidth(width);
      const g = new Game({ seed: 3, content: CONTENT, save: { ...trainedSave(CONTENT, { name: 'Testeur', race: 'elfe-de-la-nuit', cls: 'Druide' }), zone: 'zone:12', level: 10 } });
      g.settings.invitePolicy = 'none';
      const zd = g.zoneDef();
      const plan = planQuest(g, asKill(zd.quests[CONTENT.zones.find((z) => z.id === 'zone:12')!.quests.findIndex((q) => q.name === 'Goldtooth')], 'npc:38@12'));
      const fights = Array.from({ length: 8 }, (): OutingNode => ({ kind: 'fight' }));
      Object.assign(g.zone, { track: [{ kind: 'quest', plan }, { kind: 'objective', plan }, ...fights], outing: 0, task: null, phase: 'wait', t: 0, event: null });
      const w = newWalk();
      stepWalk(w, g);
      let first: { x: number; alpha: number } | null = null;
      let guard = 0;
      while ((g.zone.event?.kind as string) !== 'turnin' && guard++ < 400_000) {
        autopilot(g, { quests: 'now', loot: 'take' });
        tick(g, w);
        const x = giverX(g, w);
        if (g.zone.event?.kind === 'turnin' && x !== null && !first && x - HALF < W) first = { x, alpha: giverAlpha(w, g.time) };
      }
      expect(g.zone.event?.kind, 'reached a turn-in').toBe('turnin');
      if (!first) first = { x: giverX(g, w)!, alpha: giverAlpha(w, g.time) };
      expect(first.alpha, 'whole on its first frame in view').toBe(1);
      expect(first.x - HALF, 'past the right edge').toBeGreaterThanOrEqual(W - 1);
      // The group walks on to the ender, and stands by them within the event.
      let met = false;
      while (g.zone.event?.kind === 'turnin') {
        tick(g, w);
        if (w.v === 0 && giverX(g, w) === EVENT_STOP_X) met = true;
      }
      expect(met, 'stood by the ender before the event ended').toBe(true);
    });
  }
});

describe('a stranger', () => {
  it("strolls over the ground at no more than half the road's pace, whatever the view", () => {
    for (const width of [384, 440, 504]) {
      setViewWidth(width);
      const g = heroGame(5);
      const w = newWalk();
      stepWalk(w, g);
      const z = g.zone;
      z.track = [{ kind: 'adventurer' } as never, { kind: 'fight' } as never, { kind: 'fight' } as never];
      z.outing = 0;
      z.task = null;
      let guard = 0;
      while (z.event?.kind !== 'adventurer' && guard++ < 100_000) tick(g, w);
      expect(z.event?.kind).toBe('adventurer');
      const m = z.event!.mate!;
      let prev = strangerX(g, w, m)! + w.x;
      let n = 0;
      while (z.event?.kind === 'adventurer') {
        tick(g, w);
        const x = strangerX(g, w, m);
        if (x === null) break;
        const gr = x + w.x;
        // Per tick of the sim (20 ms): the stroll, and the ground's snap (a pixel each, the stranger's and the road's).
        expect(Math.abs(gr - prev), `${width}`).toBeLessThanOrEqual(STROLL_SPEED * 20 + 2.01);
        prev = gr;
        n++;
      }
      expect(n).toBeGreaterThan(30);
    }
  });
  for (const width of [384, 432, 504]) {
    it(`comes in whole from past the right edge and strolls off on foot, never faded (view ${width})`, () => {
      setViewWidth(width);
      const g = heroGame(5);
      const w = newWalk();
      stepWalk(w, g);
      const z = g.zone;
      z.track = [{ kind: 'adventurer' } as never, { kind: 'fight' } as never, { kind: 'fight' } as never];
      z.outing = 0;
      z.task = null;
      let first: { x: number; alpha: number } | null = null;
      let guard = 0;
      let ev: typeof z.event = null;
      while (guard++ < 100_000) {
        g.step();
        stepWalk(w, g);
        // The event is over: the scene leaves the stranger behind before it tracks the visit again.
        if (z.event?.kind !== 'adventurer' && ev) {
          strangerLeaves(g, w, ev);
          trackVisit(g, w);
          break;
        }
        trackVisit(g, w);
        const v = w.visit;
        if (v?.kind === 'adventurer' && v.arrive && !first) {
          const x = Math.round(v.gx) - Math.round(w.x);
          if (x - HALF < W) first = { x, alpha: sightAlpha(v, g.time, VISIT_FADE_MS) };
        }
        if (z.event?.kind === 'adventurer') ev = z.event;
      }
      expect(ev?.kind, 'met the stranger').toBe('adventurer');
      expect(first, 'seen on the road').not.toBeNull();
      expect(first!.alpha, 'whole on its first frame in view').toBe(1);
      expect(first!.x - HALF, 'past the right edge, by what the ground walked in a frame').toBeGreaterThanOrEqual(W - (ROAD_SPEED + STROLL_SPEED) * CONFIG.tickMs * 2 - 1);
      // Nobody followed: they stay on the ground and stroll off to the right, whole, until out of view.
      expect(w.behind.some((b) => b.what.kind === 'stranger'), 'left behind on foot').toBe(true);
      let frames = 0;
      while (w.behind.some((b) => b.what.kind === 'stranger') && frames++ < 100_000) {
        const b = w.behind.find((o) => o.what.kind === 'stranger')!;
        expect(behindX(w, b), 'dropped only once off an edge').toBeGreaterThan(-33);
        tick(g, w);
      }
      expect(w.behind.some((b) => b.what.kind === 'stranger'), 'dropped once out of view').toBe(false);
    });
  }
});
