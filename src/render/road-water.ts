import { transportDisplay, transportInfo, transportSheet } from '../assets/sheets.ts';
import type { Sprite } from './actor.ts';
import type { Ctx2D } from './pixel.ts';
import { GZ, H, W } from './stage.ts';

/*
 * The road's two odd stretches (issue #301): the hero swimming and the hero riding a lift (the sim's path stretches `water` and `ride`: sim/zone/path.ts).
 *
 * The water: the client's hero sheets have a `swim` row (the Swim clip, the body prone, head to the right), drawn low in a band of water across the road's ground. The
 * band is a flat translucent blue over the bodies and the ground, with a lighter line at the surface and a few ripples sliding along it: no client picture of water
 * is in the store, so this is the honest reading, not an art stand-in. The body sinks in and climbs out over `SWIM_EASE_MS` (render/walk.ts `WalkView.swim`).
 *
 * The lift: the client's elevator car (the baked sheet `transports/360.png`, sheets.ts `transportDisplay('lift')`) stands under the group, its floor (the sheet's `deck`
 * mark) at the group's feet, and slides up or down for the ride (`WalkView.lift`).
 */

/** The water's surface on the road's ground (canvas y): under the nearest slot's feet line, over the farthest one's. */
export const SURFACE = GZ + 4;
/** How far the body's top stands over the surface (px), whatever the race's size: the head and the back break it, the rest is under. */
const ABOVE = 5;
/** The water's colour (the client's sea, a teal blue) and how thick it lies over what is under it at full depth. */
const WATER = '#2f6f9a';
const WATER_ALPHA = 0.28;
const FOAM = '#bfe4f5';

const bands = new WeakMap<HTMLCanvasElement, [number, number]>();

/** The first and the last row of a sprite that hold a pixel (its body), from the top of its canvas. Cached by canvas. */
export function bodyRows(sp: Sprite): [number, number] {
  const hit = bands.get(sp.c);
  if (hit) return hit;
  const { width: w, height: h } = sp.c;
  const px = sp.c.getContext('2d')!.getImageData(0, 0, w, h).data;
  let top = h;
  let bot = 0;
  for (let y = 0; y < h; y++) {
    // A row counts when three pixels of it are solid: a stray one (a weapon's tip, an edge) is not the body.
    let solid = 0;
    for (let x = 0; x < w && solid < 3; x++) if (px[(y * w + x) * 4 + 3] > 24) solid++;
    if (solid >= 3) {
      top = Math.min(top, y);
      bot = Math.max(bot, y);
    }
  }
  const out: [number, number] = [top, Math.max(top, bot)];
  bands.set(sp.c, out);
  return out;
}

/**
 * Where the feet line of a swimmer goes so that the body breaks the surface: the body's top at least `ABOVE` px over `SURFACE`; `sink` (0..1) of the way down from `feet`.
 */
export function swimFeet(sp: Sprite, feet: number, sink: number): number {
  const [top, bot] = bodyRows(sp);
  // The body's own pixels decide (the sprite is cropped to them): at least ABOVE px of it over the surface, a third of a big body's height.
  const above = Math.max(ABOVE, Math.round((bot - top + 1) * 0.35));
  const low = SURFACE - above - top + sp.ay;
  return Math.round(feet + (low - feet) * sink);
}

/** The water over the bodies and the ground below the surface, drawn after them (`depth` 0..1: how far in the group is). */
export function drawWater(g: Ctx2D, depth: number, now: number): void {
  if (depth <= 0.01) return;
  g.globalAlpha = WATER_ALPHA * depth;
  g.fillStyle = WATER;
  g.fillRect(0, SURFACE, W, H - SURFACE);
  g.globalAlpha = 0.85 * depth;
  g.fillStyle = FOAM;
  g.fillRect(0, SURFACE, W, 1);
  // Ripples: short pale dashes on rows below the surface, sliding with time (cosmetic: no random stream).
  g.globalAlpha = 0.35 * depth;
  for (let row = 0; row < 5; row++) {
    const y = SURFACE + 5 + row * 9;
    const step = 22 + row * 3;
    const off = Math.floor((now / (90 + row * 25)) % step);
    for (let x = -step + off; x < W; x += step) g.fillRect(x + ((row * 7) % step), y, 5 + (row % 3) * 2, 1);
  }
  g.globalAlpha = 1;
}

/** The road's ground line the car rests on at its lowest stop: the whole base of the car (the sheet's `ground` mark) never goes under it, as the client's lift never sinks into the ground. */
export const CAR_GROUND = GZ + 14;
/** The car is drawn at this share of its baked size (117x183 px would take most of the 216 px scene, its roof cut when it rises): the whole car fits and the group stands visibly on its floor. */
export const CAR_SCALE = 0.7;
/** How far the deck (where the group stands) is over the car's base, px at `CAR_SCALE`: the group stands this much over the ground at the lowest stop. */
export const deckUp = (): number => {
  const info = transportInfo(transportDisplay('lift'));
  return Math.round((info.ground - info.marks.deck[2]) * CAR_SCALE);
};

/**
 * The lift's car under the group: its middle on `x`, its base on `CAR_GROUND` at the lowest stop and `dy` px (0 or negative: up) over it, fading with `k`. Drawn before the
 * bodies, which stand on the deck at their own feet lines (the deck is a floor seen from the side). The client's ramp up to the car is not baked yet: none is drawn.
 */
export function drawLiftCar(g: Ctx2D, x: number, dy: number, k: number): void {
  if (k <= 0.01) return;
  const display = transportDisplay('lift');
  const info = transportInfo(display);
  g.globalAlpha = Math.min(1, k);
  const img = transportSheet(display);
  g.drawImage(img, Math.round(x - info.ax * CAR_SCALE), Math.round(CAR_GROUND + dy - info.ground * CAR_SCALE), Math.round(img.width * CAR_SCALE), Math.round(img.height * CAR_SCALE));
  g.globalAlpha = 1;
}
