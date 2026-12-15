import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/sim/config.ts';
import { ROAD_SPEED } from '../../src/render/walk.ts';
import { W } from '../../src/render/stage.ts';
import { nearLeft } from '../../src/render/scene.ts';
import { PX_PER_YD, mergeWater, sceneSpans, wetAt } from '../../src/render/road-shore.ts';

describe('road shores (#421)', () => {
  it('PX_PER_YD is the road speed over the run speed', () => {
    expect(PX_PER_YD).toBeCloseTo((ROAD_SPEED * 1000) / CONFIG.zone.pace.runYps, 9);
  });

  it('the merge keeps an earlier leg\'s span and replaces the current leg\'s', () => {
    const wx = 5000;
    const old = { a: wx - W, b: wx - W / 2 };
    const stale = { a: wx + 10, b: wx + 50 };
    const out = mergeWater([old, stale], { into: 10, spans: [{ from: 10, to: 30 }] }, wx);
    expect(out).toHaveLength(2);
    expect(out[0]).toEqual(old);
    expect(out[1].a).toBeCloseTo(wx + 10 * PX_PER_YD);
    expect(out[1].b).toBeCloseTo(wx + 30 * PX_PER_YD);
  });

  it('null keeps the spans unchanged', () => {
    const s = [{ a: 4900, b: 5200 }];
    expect(mergeWater(s, null, 5000)).toEqual(s);
  });

  it('two back-to-back stretches give two spans, and far ones are dropped', () => {
    const out = mergeWater([], { into: 0, spans: [{ from: 5, to: 20 }, { from: 30, to: 40 }] }, 0);
    expect(out).toHaveLength(2);
    expect(mergeWater([{ a: -10 * W, b: -9 * W }], null, 0)).toEqual([]);
  });

  it('a span 20 yd ahead sits at heroX + 20 × PX_PER_YD', () => {
    const spans = mergeWater([], { into: 0, spans: [{ from: 20, to: 420 }] }, 700);
    const heroX = 120;
    const sc = sceneSpans(spans, heroX, 700);
    expect(sc[0][0]).toBeCloseTo(heroX + 20 * PX_PER_YD);
    expect(sc[0][1]).toBe(W);
  });

  it('clips, drops the empty and merges the touching', () => {
    expect(sceneSpans([{ a: -50, b: -10 }], 0, 0)).toEqual([]);
    expect(sceneSpans([{ a: 10, b: 50 }, { a: 50, b: 80 }], 0, 0)).toEqual([[10, 80]]);
  });

  it('wetAt stays 0 until the shore passes the feet, then ramps to 1', () => {
    const spans: Array<[number, number]> = [[200, 400]];
    expect(wetAt(199, spans, 20)).toBe(0);
    expect(wetAt(200, spans, 20)).toBe(0);
    expect(wetAt(210, spans, 20)).toBeCloseTo(0.5);
    expect(wetAt(220, spans, 20)).toBe(1);
    expect(wetAt(390, spans, 20)).toBeCloseTo(0.5);
    expect(wetAt(401, spans, 20)).toBe(0);
  });

  it('PX_PER_YD is the road speed per yard at both paces (the constants identity only)', () => {
    const { runYps, } = CONFIG.zone.pace;
    const k = 1.6;
    expect(ROAD_SPEED * k * 1000).toBeCloseTo(runYps * k * PX_PER_YD, 6);
    const swim = CONFIG.zone.walk.swimYps;
    expect(ROAD_SPEED * (swim / runYps) * 1000).toBeCloseTo(swim * PX_PER_YD, 6);
  });

  it('nearLeft (the footprint nearDrawables returns; the scene itself needs a canvas) pins the anchor for both mirrors', () => {
    for (const mirror of [false, true]) {
      for (const [w, ax] of [[10, 5], [24, 3], [24, 21], [7, 0], [7, 7]]) {
        for (const x of [-30, 0, 100, 503]) {
          const left = nearLeft(x, w, ax, mirror);
          const right = left + w;
          // The anchor sits ax from the left edge, or ax from the right edge when mirrored.
          expect(mirror ? right - ax : left + ax).toBe(x);
          expect(left).toBeLessThanOrEqual(x);
          expect(x).toBeLessThanOrEqual(right);
        }
      }
    }
  });
});
