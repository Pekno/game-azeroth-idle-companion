import { transportDisplay, transportInfo, transportSheet } from '../assets/sheets.ts';
import type { Sprite } from './actor.ts';
import type { LiftView } from './lift-ride.ts';
import type { Ctx2D } from './pixel.ts';
import { GZ, H, W } from './stage.ts';

/*
 * The road's two odd stretches (issue #301): the hero swimming and the hero riding a lift (the sim's path stretches `water` and `ride`: sim/zone/path.ts).
 *
 * The water: the client's hero sheets have a `swim` row (the Swim clip, the body prone, head to the right), drawn low in a band of water across the road's ground. The
 * band is a flat translucent blue over the bodies and the ground, with a lighter line at the surface and a few ripples sliding along it: no client picture of water
 * is in the store, so this is the honest reading, not an art stand-in. The body sinks in and climbs out over `SWIM_EASE_MS` (render/walk.ts `WalkView.swim`).
 *
 * The lift: the client's elevator car (the baked sheet `transports/360.png`, sheets.ts `transportDisplay('lift')`) stands on its landing, the deck on stilts and the ramp of the
 * Thousand Needles elevator's model (`transports/10360.png`, `transportDisplay('landing')`), its floor (the sheet's `deck` mark) level with the landing's deck; the group walks
 * the ramp onto it and the car rises or lowers for the ride (`WalkView.lift`, render/lift-ride.ts).
 *
 * The dock (issue #307): the group waits at the pier's end with the sea in front (a band of water under the feet), the transport's baked picture (the ship, 3015, or the zeppelin,
 * 3031) comes in from the right and stops with its deck (the sheet's `deck` mark) under the feet, the group boards, and the crossing goes on with the scenery sliding by: over
 * water for the ship (its `waterline` mark on the surface), in the sky for the zeppelin (hovering over the ground). `WalkView.dock` eases the pieces in and out.
 */

/** The water's surface on the road's ground (canvas y): under the nearest slot's feet line, over the farthest one's. */
export const SURFACE = GZ + 4;
/** How far the body's top stands over the surface (px), whatever the race's size: the head and the back break it, the rest is under. */
const ABOVE = 5;
/** The water's colour (the client's sea, a teal blue) and how thick it lies over what is under it at full depth. */
const WATER = '#2f6f9a';
const WATER_ALPHA = 0.28;
const FOAM = '#bfe4f5';
/** The sea's ground (the near water, and the deep farther down) where a ship's dock and crossing make the ground water. */
const SEA = '#2a6a8f';
const SEA_DEEP = '#22587a';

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

/** The water over the bodies and the ground below the surface, within `[from, to)`, drawn after them (`depth` 0..1: how far in the group is). */
export function drawWater(g: Ctx2D, depth: number, now: number, surface: number = SURFACE, from = 0, to = W): void {
  const x0 = Math.max(0, from);
  const x1 = Math.min(W, to);
  if (depth <= 0.01 || x0 >= x1) return;
  g.save();
  g.beginPath();
  g.rect(x0, 0, x1 - x0, H);
  g.clip();
  g.globalAlpha = WATER_ALPHA * depth;
  g.fillStyle = WATER;
  g.fillRect(x0, surface, x1 - x0, H - surface);
  g.globalAlpha = 0.85 * depth;
  g.fillStyle = FOAM;
  g.fillRect(x0, surface, x1 - x0, 1);
  // Ripples: short pale dashes on rows below the surface, sliding with time (cosmetic: no random stream).
  g.globalAlpha = 0.35 * depth;
  for (let row = 0; row < 5; row++) {
    const y = surface + 5 + row * 9;
    const step = 22 + row * 3;
    const off = Math.floor((now / (90 + row * 25)) % step);
    for (let x = -step + off; x < x1; x += step) if (x + ((row * 7) % step) >= x0) g.fillRect(x + ((row * 7) % step), y, 5 + (row % 3) * 2, 1);
  }
  g.restore();
}

/** The road's ground line the landing's ramp starts on, where the group's feet are: the car's floor stands a dozen yards over it, on the landing's deck. */
export const CAR_GROUND = GZ + 14;
/** The car and its landing are drawn at this share of their baked size (the car is 150 px over its floor and the deck 107 over the ground: at full size both leave the scene's 216 px): the car, the deck and the ramp, one model, one scale. */
export const CAR_SCALE = 0.5;

/** The landing's geometry in the scene (px at `CAR_SCALE`): `d` how far the car stands from the ramp's foot, `h` how high the deck is over the ground, `ramp` how long the ramp is. */
export function landingGeo(): { d: number; h: number; ramp: number } {
  const m = transportInfo(transportDisplay('landing')).marks;
  if (!m.foot || m.ramp === undefined || m.car === undefined) throw new Error('the lift landing sheet has no foot, ramp and car marks (npm run bake:models -- --transports --only 10360)');
  return { d: (m.car - m.foot[0]) * CAR_SCALE, h: (m.foot[1] - m.deck[2]) * CAR_SCALE, ramp: (m.ramp - m.foot[0]) * CAR_SCALE };
}

/** The landing sheet's width at `CAR_SCALE`: how far the road must scroll past a landing for it to be out of the scene for good. */
export function landingReach(): number {
  return transportInfo(transportDisplay('landing')).w * CAR_SCALE;
}

/**
 * Where the car's middle stands on the scene for a group at `cx`: the landing is a feature of the road, so before an ascent it is `ahead` up the road, with the ramp's foot at the
 * group's feet when the ride starts and the car coming to the group as it walks the ramp; going down, the car starts under the group and the landing goes by behind it as it walks
 * off, then scrolls away with the road (`scroll`: the road walked since the ride).
 */
export function carCentre(cx: number, L: LiftView, scroll: number): number {
  const d = landingGeo().d;
  return L.down ? cx - d * L.walk - (L.ride ? 0 : scroll) : cx + d * (1 - L.walk) + L.ahead;
}

/**
 * How far the walkable surface of the landing is over the ground at scene x `x`, the car's middle at `car`: the ramp climbs from its foot (going up, the foot is a landing's width
 * before the car; the landing turned about, after it), then the deck is flat.
 */
export function landingRise(x: number, car: number, down: boolean): number {
  const { d, h, ramp } = landingGeo();
  const along = down ? car + d - x : x - (car - d);
  return Math.round(h * Math.max(0, Math.min(1, along / Math.max(1, ramp))));
}

/**
 * The lift's landing and the car on it, the car's middle at `x` (`down`: the landing turned about, its ramp on the road's side), faded by `k`, the car `dy` px over its lowest
 * stop. Drawn before the bodies, which stand on the deck at their own feet lines (the deck is a floor seen from the side).
 */
export function drawLanding(g: Ctx2D, x: number, down: boolean, dy: number, k: number): void {
  if (k <= 0.01) return;
  const landing = transportDisplay('landing');
  const li = transportInfo(landing);
  const lm = li.marks;
  const reach = (li.w - lm.car!) * CAR_SCALE;
  // Out of the scene: nothing to draw.
  if (x - reach > W || x + reach < 0) return;
  g.globalAlpha = Math.min(1, k);
  const pic = transportSheet(landing);
  const w = Math.round(pic.width * CAR_SCALE);
  const h = Math.round(pic.height * CAR_SCALE);
  const top = Math.round(CAR_GROUND - lm.foot![1] * CAR_SCALE);
  if (down) {
    g.save();
    g.translate(Math.round(x), 0);
    g.scale(-1, 1);
    g.drawImage(pic, Math.round(-lm.car! * CAR_SCALE), top, w, h);
    g.restore();
  } else g.drawImage(pic, Math.round(x - lm.car! * CAR_SCALE), top, w, h);
  // The car at the landing's level, over it.
  const display = transportDisplay('lift');
  const info = transportInfo(display);
  const car = transportSheet(display);
  g.drawImage(car, Math.round(x - info.ax * CAR_SCALE), Math.round(CAR_GROUND - landingGeo().h + dy - info.marks.deck[2] * CAR_SCALE), Math.round(car.width * CAR_SCALE), Math.round(car.height * CAR_SCALE));
  g.globalAlpha = 1;
}

/** The ship's widest share of its baked size (it shrinks to fit between the shore and the view's edge, `shipScale`). The zeppelin and its towers are drawn at their baked size, the Town's scale. */
export const TRANSPORT_SCALE = 0.6;
/** Where the group stands on a deck: the road's feet line (the lift's `CAR_GROUND`), so that boarding moves nobody over the ground. */
export const DECK_FEET = CAR_GROUND;
/** How far the zeppelin's keel clears the ground (px): it flies, the ground goes by under it. */
const HOVER_CLEAR = 16;
/** How far over the ground the zeppelin's deck is (px): its keel under the deck, and the clearance. */
export function hoverPx(): number {
  const i = transportInfo(transportDisplay('zeppelin'));
  return i.ground - i.marks.deck[2] + HOVER_CLEAR;
}

/** How far the group stands over the road's feet line on a deck of this kind: the ship's deck is at the line, the zeppelin's hovers. */
export const deckRise = (kind: 'ship' | 'zeppelin'): number => (kind === 'zeppelin' ? hoverPx() : 0);

/**
 * The ship's scale when its deck's left end stands at the shore (`shoreX`): the biggest up to `TRANSPORT_SCALE` whose bow still fits in the view (never cropped), 0.3 at least.
 * A narrow view gets a smaller ship rather than a cropped one.
 */
export function shipScale(shoreX: number): number {
  const info = transportInfo(transportDisplay('ship'));
  return Math.max(0.3, Math.min(TRANSPORT_SCALE, (W - shoreX - 4) / (info.w - info.marks.deck[0])));
}

/** The water's surface at the ship: its `waterline` mark, with the deck at the group's feet line `feet`. */
export function dockSurface(feet: number = DECK_FEET, scale: number = TRANSPORT_SCALE): number {
  const info = transportInfo(transportDisplay('ship'));
  return Math.round(feet + ((info.marks.waterline ?? info.marks.deck[2]) - info.marks.deck[2]) * scale);
}

/** The sea's ground within `[from, to)`, from the scene's horizon line (`GZ`) down: opaque, under the ship and the bodies; its surface line and ripples are `drawWater`'s. A foam column marks a shore at `from` (when over 0) and at `to` (when under `W`). */
export function drawSeaGround(g: Ctx2D, from: number, now: number, to: number = W): void {
  const x = Math.max(0, Math.round(from));
  const e = Math.min(W, Math.round(to));
  if (x >= e) return;
  g.fillStyle = SEA;
  g.fillRect(x, GZ, e - x, H - GZ);
  g.fillStyle = SEA_DEEP;
  g.fillRect(x, GZ + 26, e - x, H - GZ - 26);
  // The horizon line of the sea and the shoreline's foam.
  g.fillStyle = FOAM;
  g.globalAlpha = 0.7;
  g.fillRect(x, GZ, e - x, 1);
  if (x > 0) g.fillRect(x - 1, GZ, 1, H - GZ);
  if (e < W) g.fillRect(e - 1, GZ, 1, H - GZ);
  g.globalAlpha = 1;
  drawWater(g, 1, now, GZ + 3, x, e);
}

/** The deck's `deck` mark in a sheet: its left end and right end (sheet px). */
const deckSpan = (kind: 'ship' | 'zeppelin'): readonly [number, number, number] => transportInfo(transportDisplay(kind)).marks.deck;

/**
 * A transport drawn with the left end of its deck at `deckX` and the deck at the feet line `feet` (raised by `deckRise` for the zeppelin), at `scale`, `slide` px to the right of
 * it (arriving) and `bob` px down. Drawn before the bodies, which stand on the deck.
 */
export function drawTransport(g: Ctx2D, kind: 'ship' | 'zeppelin', deckX: number, scale: number, slide: number, bob: number, alpha: number, feet: number = DECK_FEET, fromRow = 0, now = 0): void {
  if (alpha <= 0.01) return;
  const display = transportDisplay(kind);
  const img = transportSheet(display);
  const [d0, , dy] = deckSpan(kind);
  const x = Math.round(deckX - d0 * scale + slide);
  const y = Math.round(feet - deckRise(kind) - dy * scale + bob);
  const rows = img.height - fromRow;
  g.globalAlpha = Math.min(1, alpha);
  // (The propeller behind the hull, which hides its hub, as the client's still has it.)
  if (kind === 'zeppelin' && !fromRow) drawProp(g, x, y, scale, now);
  g.drawImage(img, 0, fromRow, img.width, rows, x, y + Math.round(fromRow * scale), Math.round(img.width * scale), Math.round(rows * scale));
  g.globalAlpha = 1;
}

/** The zeppelin's propeller turns once in this many ms (real time: it turns whatever the game's pace). */
const PROP_TURN_MS = 420;

/**
 * The zeppelin's propeller (`kinds.propeller`, the client's animated doodad the zeppelin's still leaves out) at its `prop` mark, the zeppelin's picture's top left at (x, y):
 * what is left of its `hub` still, its blade turning about the axis, seen side-on (its height goes as the turn's cosine).
 */
function drawProp(g: Ctx2D, x: number, y: number, scale: number, now: number): void {
  const at = transportInfo(transportDisplay('zeppelin')).marks.prop;
  if (!at) return;
  const d = transportDisplay('propeller');
  const [hx, hy] = transportInfo(d).marks.hub!;
  const img = transportSheet(d);
  const px = x + (at[0] - hx) * scale;
  const py = y + (at[1] - hy) * scale;
  if (hx > 0) g.drawImage(img, 0, 0, hx, img.height, Math.round(px), Math.round(py), Math.round(hx * scale), Math.round(img.height * scale));
  const c = Math.max(0.03, Math.abs(Math.cos((now / PROP_TURN_MS) * Math.PI)));
  const top = py + hy * scale * (1 - c);
  g.drawImage(img, hx, 0, img.width - hx, img.height, Math.round(px + hx * scale), Math.round(top), Math.round((img.width - hx) * scale), Math.max(1, Math.round(img.height * scale * c)));
}

/** The zeppelin's gondola from its near edge down (the sheet's `rail` mark), drawn again over its passengers: they stand in it, their legs behind its side. */
export function drawRail(g: Ctx2D, deckX: number, scale: number, slide: number, bob: number, alpha: number, feet: number = DECK_FEET): void {
  const rail = transportInfo(transportDisplay('zeppelin')).marks.rail;
  if (rail !== undefined) drawTransport(g, 'zeppelin', deckX, scale, slide, bob, alpha, feet, rail);
}

/** A transport's picture's width (px, baked). */
export const transportW = (kind: 'ship' | 'zeppelin'): number => transportInfo(transportDisplay(kind)).w;

/** The width of a deck at a scale (px). */
export const deckWidth = (kind: 'ship' | 'zeppelin', scale: number): number => {
  const [d0, d1] = deckSpan(kind);
  return (d1 - d0) * scale;
};

/** The zeppelin tower a dock wears (`tower:<dock>` in transports.json). Throws for a dock with none (every zeppelin dock of the world has one: sheets.test.ts). */
export const towerOf = (dock: string): number => transportDisplay(`tower:${dock}`);

/** How far the tower's platform (its `deck` mark) stands over the ground (px: drawn at its baked size, the Town's scale, as the zeppelin it docks). */
export function towerRise(display: number): number {
  const i = transportInfo(display);
  return i.ground - i.marks.deck[2];
}

/** A tower's doorway mark (`door` on the ground, `hatch` onto its platform). Throws for a tower with none (sheets.test.ts checks every tower). */
function doorway(display: number, at: 'door' | 'hatch'): readonly [number, number, number] {
  const m = transportInfo(display).marks[at];
  if (!m) throw new Error(`the tower ${display} has no ${at} mark (tools/bake-models/transports.json)`);
  return m;
}

const middle = (m: readonly [number, number, number]): number => (m[0] + m[1]) / 2;

/** How far right of the tower's door the middle of its doorway `at` is (px). */
export const doorwayDx = (display: number, at: 'door' | 'hatch'): number => middle(doorway(display, at)) - middle(doorway(display, 'door'));

/** The tower with its door's middle at `doorX`, standing on the ground line `ground` (its picture's ground row on it). */
export function drawTower(g: Ctx2D, display: number, doorX: number, ground: number): void {
  const i = transportInfo(display);
  g.drawImage(transportSheet(display), Math.round(doorX - middle(doorway(display, 'door'))), Math.round(ground - i.ground));
}

/**
 * A tower's doorway open, as the inn's door (render/inn-scene.ts): dark, lit within, its light on the ground before it; `door` down to the ground line, `hatch` down to the
 * platform. The tower as `drawTower` has it.
 */
export function drawDoorway(g: Ctx2D, display: number, doorX: number, ground: number, at: 'door' | 'hatch'): void {
  const i = transportInfo(display);
  const [x0, x1, top] = doorway(display, at);
  const x = Math.round(doorX - middle(doorway(display, 'door')) + x0);
  const y = Math.round(ground - i.ground + top);
  const w = x1 - x0 + 1;
  const h = (at === 'door' ? i.ground : i.marks.deck[2]) - top;
  g.fillStyle = '#1a0f08';
  g.fillRect(x, y, w, h);
  g.fillStyle = '#ffb14a';
  g.fillRect(x + 3, y + 3, w - 6, h - 3);
  g.globalAlpha = 0.25;
  g.fillRect(x - 4, y + h, w + 8, 8);
  g.globalAlpha = 1;
}
