// The road scene's shores (#421), pure: no canvas, no DOM. The water's stretches come from the sim in yards (`heroWaterAhead`); here they become spans in road px (the unit of
// `WalkView.x`), stand still with the road when the hero stops, and are cut to the scene's frame for the drawing.
import { CONFIG } from '../sim/config.ts';
import { W } from './stage.ts';

/**
 * Scene px of one yard of the route. The road's pace is `mobSpeed` px a ms on foot (the value of `ROAD_SPEED`, read from the config here so this file imports nothing of walk.ts), and a
 * yard takes 1000 / runYps ms on foot: the same ratio holds mounted or swimming, because `waitK` scales the speed and the time together.
 */
export const PX_PER_YD = (CONFIG.zone.pace.mobSpeed * 1000) / CONFIG.zone.pace.runYps;

/** A stretch of water along the road, in road px (`WalkView.x` units): `a` the near shore, `b` the far one. */
export type WaterSpan = { a: number; b: number };

/**
 * The spans kept by the view after a frame. With `fresh` (the sim's reading, in yards around the hero), the spans of the current leg are replaced and those of an earlier leg (ending
 * before this leg's start) are kept; with null (a fight, a rest, a stop) the spans stand still with the road. Spans out of two views either way are dropped.
 */
export function mergeWater(stored: WaterSpan[], fresh: { into: number; spans: Array<{ from: number; to: number }> } | null, wx: number): WaterSpan[] {
  let spans = stored;
  if (fresh) {
    const start = wx - fresh.into * PX_PER_YD;
    spans = stored.filter((s) => s.b < start);
    for (const s of fresh.spans) spans.push({ a: wx + s.from * PX_PER_YD, b: wx + s.to * PX_PER_YD });
  }
  return spans.filter((s) => s.b >= wx - 2 * W && s.a <= wx + 2 * W);
}

/** The spans in the scene's x, clipped to the frame `[0, W]`, empty ones dropped, touching ones merged. `heroX` is the hero's slot. */
export function sceneSpans(spans: WaterSpan[], heroX: number, wx: number): Array<[number, number]> {
  const clipped: Array<[number, number]> = [];
  for (const s of spans) {
    const a = Math.max(0, heroX + (s.a - wx));
    const b = Math.min(W, heroX + (s.b - wx));
    if (b > a) clipped.push([a, b]);
  }
  clipped.sort((p, q) => p[0] - q[0]);
  const out: Array<[number, number]> = [];
  for (const c of clipped) {
    const last = out[out.length - 1];
    if (last && c[0] <= last[1]) last[1] = Math.max(last[1], c[1]);
    else out.push([c[0], c[1]]);
  }
  return out;
}

/** How wet a body at scene x is: 0 outside the spans, rising to 1 over `rampPx` from either edge (it sinks after the near shore and climbs out before the far one). */
export function wetAt(x: number, spans: Array<[number, number]>, rampPx: number): number {
  for (const [a, b] of spans) {
    if (x < a || x > b) continue;
    const edge = Math.min(x - a, b - x);
    return rampPx <= 0 ? 1 : Math.min(1, Math.max(0, edge / rampPx));
  }
  return 0;
}
