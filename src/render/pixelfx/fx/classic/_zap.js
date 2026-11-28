// Shared by the shaman's lightning (files starting with _ are helpers, not effects): the crackle the classic client draws with its
// zap1 / zap1b sprites (a horizontal strip of white-blue forked lightning: a white core, a blue halo, short forks) and its lightningball
// (a white heart with violet-blue arcs radiating), as small jagged lines at the game's scale. Every call is a pure function of its rng
// (a repeatable rng per frame bucket: the crackle re-rolls its shape a few times a second, as the client's flicker bones do).

import { rng, TAU, WHITE, hex, mix } from "../../core/index.js";
import { SCHOOL, tdot } from "./_lib.js";

/** The client's lightning, dark to bright: deep blue, #1b67f3 (the cast hand's spark), pale blue, white. */
export const ZAP = ["#080c2c", "#12247a", "#1a46c8", "#1b67f3", "#6ea6ff", "#b6d6ff", "#e6f1ff", "#ffffff"];
/** The violet the chain impact's glow balls fade to (#b986f9), and the lightning ball's violet arcs. */
export const VIOLET = hex("#b986f9");
export const ARC = hex("#8a78ff");
export { SCHOOL };

/**
 * A jagged path from (x0, y0) to (x1, y1): a point about every `step` px, each pushed sideways by up to `jag` (px, tapering to the ends).
 * Returns [[x, y], ...].
 */
export function zigPath(R, x0, y0, x1, y1, jag = 1.2, step = 2.4) {
  const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy) || 1, n = Math.max(2, Math.round(L / step)), nx = -dy / L, ny = dx / L;
  const pts = [[x0, y0]];
  for (let i = 1; i < n; i++) {
    const u = i / n, e = Math.sin(u * Math.PI) ** 0.6, o = R.range(-1, 1) * jag * e;
    pts.push([x0 + dx * u + nx * o, y0 + dy * u + ny * o]);
  }
  pts.push([x1, y1]);
  return pts;
}

/** A 1 px line whose fade is true translucency (a blended pixel), not a dither: color c, alpha a. */
export function softLine(p, x0, y0, x1, y1, c, a) {
  if (a <= 0.02) return;
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.2));
  for (let i = 0; i <= n; i++) tdot(p, x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, c, a);
}

/**
 * Inks a path as lightning: a blue halo, a pale 1 px body, a white core while it is bright, a light along it.
 * o: { k (brightness 0..1), w (width scale), glow (light strength), core (white core, default on) }
 */
export function inkZap(p, pts, C, o = {}) {
  const k = o.k ?? 1, w = o.w ?? 1, gl = o.glow ?? 0.28;
  if (k <= 0.03) return;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    // the halo is light (soft), the body a solid 1 px line: blue at the edges of a bright arc, pale in its middle
    p.glowLine(ax, ay, bx, by, 2.4 * w, C[3], 0.55 * k);
    p.line(ax, ay, bx, by, k > 0.7 ? C[5] : C[4], Math.min(1, k * 1.4));
    if (i % 2 === 0) p.light(ax, ay, C[4], gl * k);
  }
  if (o.core !== false && k > 0.7) for (let i = 1; i < pts.length - 1; i += 2) p.px(Math.round(pts[i][0]), Math.round(pts[i][1]), WHITE);
}

/**
 * A knot of crackle at (x, y): `n` short forked arcs radiating from the middle to `r` px, their shapes rolled again each `tick` (an integer
 * frame bucket) so the knot flickers; a white heart. The lightningball's look.
 */
export function knot(p, x, y, r, tick, seed, C, { n = 6, k = 1, glow = 0.3, heart = 1 } = {}) {
  if (k <= 0.03) return;
  for (let i = 0; i < n; i++) {
    const R = rng(seed, tick, i), a = R.range(0, TAU), L = r * R.range(0.55, 1.2);
    const x1 = x + Math.cos(a) * L, y1 = y + Math.sin(a) * L;
    inkZap(p, zigPath(R, x, y, x1, y1, Math.min(1.6, L * 0.3), 2), C, { k: k * R.range(0.7, 1), w: 0.7, glow });
    if (L > r * 0.9 && R.chance(0.6)) {
      // a fork off its end
      const b = a + R.sign() * R.range(0.5, 1), l2 = L * 0.4;
      p.line(x1, y1, x1 + Math.cos(b) * l2, y1 + Math.sin(b) * l2, C[4], 0.8 * k);
    }
  }
  if (heart > 0) {
    p.circle(x, y, Math.max(0.8, r * 0.28 * heart), C[5], k);
    p.px(Math.round(x), Math.round(y), WHITE);
    p.glow(x, y, r * 1.6, C[4], 0.45 * k * heart);
  }
}

/**
 * One ribbon of lightning wound round a point: its head rides a tilted circle (radius r; turns per loop `turns`, its sign the direction)
 * and the ribbon is the path it has just left, jagged, thinning to nothing. `tilt` is the plane's tip (rad) and `sway` how far it wobbles.
 * `ph` is the phase, `loopT` the loop's length (so `turns` whole turns fit it). Draws into p; returns the head's [x, y].
 */
export function orbitRibbon(p, t, C, { cx = 0, cy = 0, r = 5, turns = 3, tilt = 1, sway = 0.5, ph = 0, loopT = 1, life = 0.22, seed = 1, k = 1, width = 1, squash = 0.85, tick = 0 }) {
  const N = 12, pos = (tt) => {
    const th = ph + (TAU * turns * tt) / loopT, wob = tilt + sway * Math.sin((TAU * tt) / loopT + ph);
    const x0 = Math.cos(th) * r, y0 = Math.sin(th) * r;
    return [cx + x0, cy + y0 * Math.cos(wob) * squash, y0 * Math.sin(wob)];
  };
  let prev = null, head = null;
  for (let j = 0; j <= N; j++) {
    const q = j / N, [x, y0, z] = pos(t - q * life);
    const R = rng(seed, tick, j), y = y0 + (j > 0 && j < N ? R.range(-0.7, 0.7) : 0);
    if (!head) head = [x, y];
    if (prev) {
      const a = k * (1 - q) ** 1.1 * (z < 0 ? 0.7 : 1);
      p.glowLine(prev[0], prev[1], x, y, 2.6 * width, C[3], 0.55 * a);
      softLine(p, prev[0], prev[1], x, y, q < 0.15 ? WHITE : q < 0.5 ? C[5] : C[4], Math.min(1, a * 1.3));
      if (q < 0.45) softLine(p, prev[0], prev[1] + 1, x, y + 1, C[3], a * 0.8);
      if (j % 3 === 0) p.light(x, y, C[4], 0.25 * a);
    }
    prev = [x, y];
  }
  return head;
}

export { mix, WHITE };

/** Runs fn with the effect's origin moved to local (x, y): an effect drawn whole where another one lands. */
export function at(p, x, y, fn) {
  const tx = p.toX(x, y), ty = p.toY(x, y), ox = p.tx, oy = p.ty;
  p.tx = tx;
  p.ty = ty;
  fn();
  p.tx = ox;
  p.ty = oy;
}
