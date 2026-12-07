import { afterEach, describe, expect, it } from 'vitest';
import { CONTENT, trainedSave } from './helpers/content.ts';
import { comingPack, packAlpha, trackPack, type RoadPack } from '../../src/render/road-pack.ts';
import { OX, setViewWidth, STAGE_W } from '../../src/render/stage.ts';
import { newWalk, stepWalk } from '../../src/render/walk.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { autopilot } from '../../src/sim/headless.ts';
import { Game } from '../../src/sim/game.ts';
import type { ZoneFight } from '../../src/sim/zone.ts';
import { flatWalks } from './helpers/flat-walks.ts';

// These tests pin the flat 40-yard walk of #105 (the steps' timing and draws); the real walks of #285 are played in real-walks.test.ts.
flatWalks();

/*
 * The monster pack on the road ahead (render/road-pack.ts): the walk that leads to a pull stands the pack on the ground past
 * the right edge, and the road brings it into view whole: no fade inside the view, and no jump when the pull begins.
 */

afterEach(() => setViewWidth(STAGE_W));

const MIN = 60_000;

/** Plays a session as the zone scene would (the sim, the walk, the pack) and tells how its pulls met their pack. */
function play(width: number, seed: number) {
  setViewWidth(width);
  const g = new Game({ content: CONTENT, seed, save: trainedSave(CONTENT, { name: 'Testeur', race: 'humain', cls: 'Druide' }) });
  g.settings.invitePolicy = 'none';
  const w = newWalk();
  const seen = new Map<RoadPack, { alpha: number; first: boolean }>();
  let pulls = 0;
  let withPack = 0;
  let fallbacks = 0;
  const deltas: number[] = [];
  let last: ZoneFight | null = null;
  let frame = 0;
  for (let t = 0; t < 90 * MIN && pulls < 20; t += CONFIG.tickMs, frame++) {
    autopilot(g, { loot: 'take' });
    g.step();
    stepWalk(w, g);
    trackPack(g, w);
    const p = w.pack;
    if (p?.seen && !seen.has(p)) seen.set(p, { alpha: packAlpha(p, g.time), first: frame === 0 });
    const z = g.zone;
    if (z.phase === 'come' && z.fight !== last) {
      last = z.fight;
      if (w.pull) {
        pulls++;
        const mobX = OX + Math.round(z.mobX + w.x) - Math.round(w.x);
        const c = comingPack(g, w, mobX);
        if (c) {
          withPack++;
          deltas.push(w.pack!.delta);
          expect(c.alpha).toBe(1);
        } else fallbacks++;
      }
    }
  }
  return { pulls, withPack, fallbacks, deltas, seen, w };
}

describe('the pack on the road ahead', () => {
  for (const width of [384, 432, 504]) {
    it(`at ${width} px: comes into view whole with the ground, and the pull does not jump it`, () => {
      const r = play(width, 7);
      expect(r.pulls).toBeGreaterThanOrEqual(15);
      // First in sight: the ground brought it (alpha 1), but for the one placed on the page's first frame.
      for (const s of r.seen.values()) if (!s.first) expect(s.alpha).toBe(1);
      expect(r.fallbacks / r.pulls).toBeLessThanOrEqual(0.1);
      expect(r.withPack).toBeGreaterThan(0);
      for (const d of r.deltas) expect(Math.abs(d)).toBeLessThanOrEqual(6);
    }, 120_000);
  }

});
