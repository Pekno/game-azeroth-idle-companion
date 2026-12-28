import type { Content } from '../content/index.ts';
import { enOf } from '../content/names.ts';
import { transportDisplay, transportInfo, transportSheet } from '../assets/sheets.ts';
import type { Sprite } from './actor.ts';
import type { LiftStop, LiftView } from './lift-ride.ts';
import { shipPath } from './dock-pier.ts';
import { canvas, type Ctx2D } from './pixel.ts';
import { ditherOver, shrunk } from './scene.ts';
import { GZ, H, W } from './stage.ts';
import type { Shore } from './water.ts';

/*
 * The road's two odd stretches (issue #301): the hero swimming and the hero riding a lift (the sim's path stretches `water` and `ride`: sim/zone/path.ts).
 *
 * The water: the client's hero sheets have a `swim` row (the Swim clip, the body prone, head to the right), drawn low in the water, its top over `SURFACE`; the water itself
 * is the client's (render/water.ts, issue #487). The body sinks in and climbs out over `SWIM_EASE_MS` (render/walk.ts `WalkView.swim`).
 *
 * The lift (#323, #490): the client's elevator car (the baked sheet `transports/360.png`, sheets.ts `transportDisplay('lift')`, its near posts `lift:near` over who stands in it)
 * at one of its two stops, both pieces of the Thousand Needles elevator's model: the landing (`transports/10360.png`, a deck on stilts and a ramp, its near half `landing:near`
 * over who walks the ramp) and the top's walkway (`transports/40360.png`, out over the drop from the cliff's edge). All at the Town's scale; `WalkView.lift`, render/lift-ride.ts.
 *
 * The dock (issue #307): the group waits at the pier's end with the sea in front (a band of water under the feet), the transport's baked picture (the ship, 3015, or the zeppelin,
 * 3031) comes in from the right and stops with its deck (the sheet's `deck` mark) under the feet, the group boards, and the crossing goes on with the scenery sliding by: over
 * water for the ship (its `waterline` mark on the surface), in the sky for the zeppelin (hovering over the ground). `WalkView.dock` eases the pieces in and out.
 */

/** The water's surface on the road's ground (canvas y): under the nearest slot's feet line, over the farthest one's. */
export const SURFACE = GZ + 4;
/** How far the body's top stands over the surface (px), whatever the race's size: the head and the back break it, the rest is under. */
const ABOVE = 5;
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

/** The road's ground line, where the group's feet are: the landing's ramp starts on it and the top's walkway is level with it. */
export const CAR_GROUND = GZ + 14;

const marksOf = (kind: string) => transportInfo(transportDisplay(kind)).marks;

/**
 * The landing's geometry in the scene (px: the lift's pictures are baked at the Town's scale and drawn at their own size, #490): `d` how far the car stands from the
 * ramp's foot, `h` how high its floor is over the ground, `ramp` how long the ramp is.
 */
export function landingGeo(): { d: number; h: number; ramp: number } {
  const m = marksOf('landing');
  if (!m.foot || m.ramp === undefined || m.car === undefined) throw new Error('the lift landing sheet has no foot, ramp and car marks (npm run bake:models -- --transports --only 10360)');
  return { d: m.car - m.foot[0], h: m.foot[1] - m.deck[2], ramp: m.ramp - m.foot[0] };
}

/** How long the top's walkway is, from the car's middle to the cliff's edge (px). */
export function walkwayPx(): number {
  const m = marksOf('lift:top');
  if (m.car === undefined) throw new Error('the lift top sheet has no car mark (npm run bake:models -- --transports --only 40360)');
  return m.deck[1] - m.car;
}

/** How far the road must scroll past a stop for it to be out of the scene for good. */
export function stopReach(stop: LiftStop): number {
  return transportInfo(transportDisplay(stop === 'top' ? 'lift:top' : 'landing')).w;
}

/**
 * Where the car's middle stands on the scene for a group whose middle is at `cx`: before the ride `ahead` up the road (the group reaches it as the ride starts), with the
 * group on the ride, and left behind once it is over, scrolling with the road (`scroll`: the road walked since `x0`).
 */
export function carCentre(cx: number, L: LiftView, scroll: number): number {
  return cx + L.ahead - scroll;
}

/**
 * How far the walkable surface of the landing is over the ground at scene x `x`, the car's middle at `car`: the ramp climbs from its foot (going up, the foot is before the
 * car; the landing turned about, after it), then the deck is flat.
 */
export function landingRise(x: number, car: number, down: boolean): number {
  const { d, h, ramp } = landingGeo();
  const along = down ? car + d - x : x - (car - d);
  return Math.round(h * Math.max(0, Math.min(1, along / Math.max(1, ramp))));
}

/** The row of the car's floor at a stop: the landing's deck over the ground, the top's walkway level with the road. */
export function carFloor(stop: LiftStop): number {
  return stop === 'top' ? CAR_GROUND : CAR_GROUND - landingGeo().h;
}

/** How far the car moves from its floor's row `floor` to be out of the scene with the group in it, up (negative) or down (px). */
function goneDy(floor: number, up: boolean): number {
  const info = transportInfo(transportDisplay('lift'));
  return up ? -(floor + info.h - info.marks.deck[2] + 4) : H - floor + info.marks.deck[2] + 4;
}

/** On a ride, how far the car is from its stop (px, down positive): it leaves the scene the ride's way and comes in from the other side (going up, out at the top, in from below). */
export function carDy(L: LiftView): number {
  if (!L.ride || !L.stop) return 0;
  const up = L.phase === 'leave' ? !L.down : L.down;
  return Math.round(goneDy(carFloor(L.stop), up) * L.out) + 0;
}

/** The group bunches up into the car within this many px of it, and spreads out again as it goes by. */
const SQUEEZE_PX = 90;

/** The share of its spread `spread` (px either side of its middle) the group keeps `dist` px from the car: the car is narrower than its slots. */
export function carSqueeze(dist: number, spread: number): number {
  const m = marksOf('lift').deck;
  const keep = Math.min(1, ((m[1] - m[0]) / 2 - 6) / Math.max(1, spread));
  const q = Math.max(0, Math.min(1, 1 - dist / SQUEEZE_PX));
  return 1 - q * (1 - keep);
}

/** A stop's picture with its `car` mark at `x`, `top` its top row, turned about (mirrored around `x`) when `flip`. */
function drawAt(g: Ctx2D, pic: CanvasImageSource, x: number, car: number, top: number, flip: boolean): void {
  if (!flip) return g.drawImage(pic, Math.round(x - car), Math.round(top));
  g.save();
  g.translate(Math.round(x), 0);
  g.scale(-1, 1);
  g.drawImage(pic, -Math.round(car), Math.round(top));
  g.restore();
}

/** The lift's landing, the car's middle at `x`, its ramp's foot on the road's ground (turned about going `down`: the ramp leads the road's way); `near`, its half nearer the view, drawn over who walks its ramp. */
export function drawLanding(g: Ctx2D, x: number, down: boolean, near = false): void {
  const m = marksOf('landing');
  drawAt(g, transportSheet(transportDisplay(near ? 'landing:near' : 'landing')), x, m.car!, CAR_GROUND - m.foot![1], down);
}

/** The top's walkway, the car's middle at `x`, level with the road: it runs from the car to the cliff's edge, the road's way back (turned about going `down`). */
export function drawWalkway(g: Ctx2D, x: number, down: boolean): void {
  const m = marksOf('lift:top');
  drawAt(g, transportSheet(transportDisplay('lift:top')), x, m.car!, CAR_GROUND - m.deck[2], down);
}

/** The car, its middle at `x` and its floor at the row `floor`; `near`, its posts nearer the view, drawn over who stands in it. */
export function drawCar(g: Ctx2D, x: number, floor: number, near = false): void {
  const info = transportInfo(transportDisplay('lift'));
  g.drawImage(transportSheet(transportDisplay(near ? 'lift:near' : 'lift')), Math.round(x - info.ax), Math.round(floor - info.marks.deck[2]));
}

/** The drop past the top's cliff (a span of the road's band): from the cliff's edge, the walkway's length from the car, out past the car (the road comes from the cliff going down). */
export function topDrop(x: number, down: boolean): Shore {
  const len = walkwayPx();
  return down ? [x - len, Infinity] : [-Infinity, x + len];
}

/**
 * The lift's stops on the road, the car's middle at `x`: the landing, or the top's walkway (out over the drop the scene paints, render/zone-scene.ts `drawSceneDrop`); on a
 * ride, one dissolved into the other (`cover`, dithered, the drop with it) while the car is out of sight. Drawn before the bodies.
 */
export function drawLiftStops(g: Ctx2D, x: number, L: LiftView): void {
  const cover = liftCover(L);
  const landing = (c: Ctx2D) => drawLanding(c, x, L.down);
  const top = (c: Ctx2D) => drawWalkway(c, x, L.down);
  if (cover <= 0) landing(g);
  else if (cover >= 1) top(g);
  else {
    ditherOver(g, () => 0, () => cover, top);
    ditherOver(g, () => cover, () => 2, landing);
  }
}

/** How much of the top's walkway (and the drop under it) is shown: on a ride the dissolve's, else whole at the top and none at the landing. */
export const liftCover = (L: LiftView): number => (L.ride ? L.cover : L.stop === 'top' ? 1 : 0);

/** Where the group stands on a deck: the road's feet line (the lift's `CAR_GROUND`), so that boarding moves nobody over the ground. */
export const DECK_FEET = CAR_GROUND;
/** How far the zeppelin's keel clears the ground (px): it flies, the ground goes by under it. */
const HOVER_CLEAR = 16;
/** How far over the ground the zeppelin's deck is (px): its keel under the deck, and the clearance. */
export function hoverPx(): number {
  const i = transportInfo(transportDisplay('zeppelin'));
  return i.ground - i.marks.deck[2] + HOVER_CLEAR;
}

/** How far the group stands over the road's feet line on a deck of this kind: the ship's deck is `SHIP_RISE` over the pier's, the zeppelin's hovers. */
export const deckRise = (kind: 'ship' | 'zeppelin'): number => (kind === 'zeppelin' ? hoverPx() : SHIP_RISE);

/*
 * The ship and its piers (#489, render/dock-pier.ts): drawn at their baked size, the Town's scale, as the zeppelin. The ship lies alongside the pier, behind it: its deck a
 * little higher than the pier's (`SHIP_RISE`), its middle (`deck` mark) over the group's, its hull cut at its waterline (`waterline` mark: the water's foam hides the cut),
 * and its bulwark (`rail` mark) drawn again over the legs of the group on board. Far out on its way in it is the client's ship averaged down (scene.ts `shrunk`).
 */
/** How far the ship's deck stands over the pier's (px). */
export const SHIP_RISE = 14;
/** The pier's sections go into the water at this row of their picture (its posts below it are under the surface). */
const PIER_WATER = 70;

/** The ship's side view's marks: its deck's middle, its deck's line, its waterline and its bulwark (sheet px). */
function shipMarks(): { mid: number; deck: number; water: number; rail: number; ax: number } {
  const i = transportInfo(transportDisplay('ship'));
  const [d0, d1, dy] = i.marks.deck;
  return { mid: (d0 + d1) / 2, deck: dy, water: i.marks.waterline ?? dy, rail: i.marks.rail ?? dy, ax: i.ax };
}

/** Where the ship's waterline is, its deck's middle at `cx` alongside and its deck on the line `feet` (raised by `SHIP_RISE`). */
export const shipWaterY = (feet: number): number => {
  const m = shipMarks();
  return feet - SHIP_RISE + (m.water - m.deck);
};

/**
 * The ship `u` of its way in (1: alongside), its deck's middle at `cx` when alongside and the group's feet line `feet`: the rows of its picture from `fromRow` down to
 * its waterline (the rest is under the water). Nothing while it is out of sight (`u` 0, and turning about off the view: dock-pier.ts `shipPath`).
 */
export function drawShip(g: Ctx2D, cx: number, feet: number, u: number, now: number, fromRow = 0): void {
  if (u <= 0.001) return;
  const m = shipMarks();
  const x0 = cx - m.mid + m.ax;
  const water = shipWaterY(feet);
  const p = shipPath(u, W, x0, transportInfo(transportDisplay('ship:0')), transportInfo(transportDisplay('ship')));
  if (!p) return;
  const d = transportDisplay(p.view);
  const info = transportInfo(d);
  const sheet = transportSheet(d);
  // Far, the client's ship averaged down, in fiftieths of its size (cached).
  const s = Math.max(0.02, Math.round(p.scale * 50) / 50);
  const pic = s < 1 ? shrunk(sheet, { x: 0, y: 0, w: info.w, h: info.h, ax: info.ax, ground: info.ground }, s).img : sheet;
  const wl = Math.round(m.water * s);
  const from = Math.round(fromRow * s);
  if (wl <= from) return;
  const y = Math.round(GZ + 2 + (water - GZ - 2) * p.down) + Math.round(Math.sin(now / 1300) * (u >= 1 ? 1 : 0));
  g.drawImage(pic, 0, from, pic.width, wl - from, Math.round(x0 + p.dx - info.ax * s), y - wl + from, pic.width, wl - from);
}

/** The ship's hull at its waterline alongside, its deck's middle at `cx` (scene x): where the wake runs. */
export function shipHull(cx: number): readonly [number, number] {
  const i = transportInfo(transportDisplay('ship'));
  const m = shipMarks();
  const [a, b] = i.marks.hull ?? [0, i.w];
  return [cx - m.mid + a, cx - m.mid + b];
}

/** The ship's bulwark from its `rail` mark down to its waterline, drawn again over the group on board: they stand behind it. */
export function drawShipRail(g: Ctx2D, cx: number, feet: number, now: number): void {
  drawShip(g, cx, feet, 1, now, shipMarks().rail);
}

/** The pier's posts' feet in the water, from `a` to `b` (scene x; `pierPosts`), at the row `pierWaterY(feet)`. */
export function pierPosts(a: number, b: number): number[] {
  const i = transportInfo(transportDisplay('pier'));
  const step = i.marks.post ?? i.w;
  const out: number[] = [];
  for (let x = a; x < b; x += step) out.push(Math.round(x + (i.w - step) / 2));
  out.push(Math.round(a + Math.ceil((b - a) / step) * step + (i.w - step) / 2));
  return out;
}

/** The row where the pier's posts go into the water, its deck on the feet line `feet`. */
export const pierWaterY = (feet: number): number => feet - transportInfo(transportDisplay('pier')).marks.deck[2] + PIER_WATER;

/**
 * The pier's near half (`kinds['pier:near']`, the same model cut through its middle, in the same frame): the whole pier's own pixels where the near half has its own
 * (its outline included, one pixel round it), so that it lies exactly over the whole one; and the columns of its posts that rise over the deck (its bollards), each a
 * pixel wider. Drawn again over who walks on the pier: its bollards and its near edge in front of them, its far posts behind them.
 */
let nearPier: { img: HTMLCanvasElement; posts: Array<[number, number]> } | null = null;
function pierNear(): { img: HTMLCanvasElement; posts: Array<[number, number]> } {
  if (nearPier) return nearPier;
  const i = transportInfo(transportDisplay('pier'));
  const [c, x] = canvas(i.w, i.h);
  x.drawImage(transportSheet(transportDisplay('pier')), 0, 0);
  x.globalCompositeOperation = 'destination-in';
  x.drawImage(transportSheet(transportDisplay('pier:near')), 0, 0);
  // (A bollard: a column with pixels over the deck's planks, which start a few rows over its middle.)
  const over = Math.max(1, i.marks.deck[2] - 4);
  const px = x.getImageData(0, 0, i.w, over).data;
  const posts: Array<[number, number]> = [];
  for (let col = 0; col < i.w; col++) {
    let on = false;
    for (let row = 0; row < over && !on; row++) on = px[(row * i.w + col) * 4 + 3] > 0;
    if (!on) continue;
    const last = posts[posts.length - 1];
    if (last && last[1] >= col - 1) last[1] = col + 2;
    else posts.push([col - 1, col + 2]);
  }
  return (nearPier = { img: c, posts });
}

/**
 * The pier from `a` to `b` (scene x), its deck's middle on the feet line `feet`: the client's dock section laid post on post, down to the water. `front`: only its near
 * half, over the group whose front feet line it is: its deck below that line (the group stands on the planks, the owner: « the character is IN the deck and not ON it »,
 * the near half cut at the deck's middle covered the legs of who stands in front of it) and its bollards whole.
 */
export function drawPier(g: Ctx2D, a: number, b: number, feet: number, front?: number): void {
  const d = transportDisplay('pier');
  const i = transportInfo(d);
  const near = front === undefined ? null : pierNear();
  const img = near ? near.img : transportSheet(d);
  const step = i.marks.post ?? i.w;
  const top = Math.round(feet - i.marks.deck[2]);
  const xs: number[] = [];
  for (let x = a; x < b; x += step) if (x + i.w >= 0 && x <= W) xs.push(Math.round(x));
  if (near) {
    g.save();
    g.beginPath();
    g.rect(0, Math.round(front!), W, H);
    for (const x of xs) for (const [c0, c1] of near.posts) g.rect(x + c0, top, c1 - c0, PIER_WATER);
    g.clip();
  }
  for (const x of xs) g.drawImage(img, 0, 0, i.w, PIER_WATER, x, top, i.w, PIER_WATER);
  if (near) g.restore();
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

/** A dock's name in Classic's English, from the name the game shows. */
export function dockEn(content: Content, name: string): string {
  for (const t of content.transports ?? []) for (const d of t.docks) if (d.name === name) return enOf(d);
  return name;
}

/** The zeppelin tower a dock wears (`tower:<dock>` in transports.json, by its English name). Throws for a dock with none (every zeppelin dock of the world has one: sheets.test.ts). */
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
