import { art, uiCanvas } from '../assets/index.ts';
import { zoneMapNative } from '../assets/zone-maps.ts';
import type { Game } from '../sim/game.ts';
import { fallenMs, ghostRunMs, HEARTH_JUMP, heroGhost, legOf } from '../sim/zone.ts';
import { dungeonMapImage } from '../assets/dungeon-maps.ts';
import { CW, fogMask, SCALE, type Fog } from './dungeon-map.ts';
import { type Ctx2D } from './pixel.ts';

/** The minimap canvas's side: 3 canvas pixels per minimap pixel (56 × 3), smoothed and shown in its 112-px box. */
export const MINIMAP_PX = 168;

/** The canvas's pixels per minimap pixel: the zone picture's own density, 3 when there is no picture (a dungeon, a zone still loading). */
export function minimapDensity(nativeWidth: number | null, artWidth: number): number {
  return nativeWidth ? Math.max(1, Math.round(nativeWidth / artWidth)) : 3;
}

/** The zone picture's source rectangle round the hero, in the picture's own pixels, unrounded so the scroll moves by fractions of a pixel. */
export function zoneWindow(x: number, y: number, k: number): [sx: number, sy: number, side: number] {
  return [(x - 28) * k, (y - 28) * k, 56 * k];
}

/** The arrow's turn: 0 up, clockwise; it holds its last value when the party hardly moved. */
export function heading(dx: number, dy: number, prev: number): number {
  return Math.hypot(dx, dy) < 0.01 ? prev : Math.atan2(dx, -dy);
}

let facing = 0;
/** What the last frame drew at, to turn the arrow and to see a jump (a mode, a zone or a floor change). */
let last: { key: string; x: number; y: number } | null = null;

function turn(key: string, x: number, y: number): void {
  // A step of several minimap pixels in one frame is a jump (the hearthstone landing), not a walk: the arrow keeps its way.
  if (last && last.key === key && Math.hypot(x - last.x, y - last.y) < 4) facing = heading(x - last.x, y - last.y, facing);
  last = { key, x, y };
}

/** The client's minimap is ≈ 140 px, ours 112: the client's texture pixels shrink by this much. */
const MINIMAP_RATIO = 112 / 140;
/** The arrow's visible width in the client's 32×32 texture, which the client shows at 32 px. */
export const ARROW_TEXTURE_PX = 17;

/** The arrow's width in canvas px for an image `imgWidth` client-texture px wide: half the client's proportion (a minimap px is 2 screen px), times `k`. */
export function arrowWidth(imgWidth: number, k: number): number {
  return ((imgWidth * MINIMAP_RATIO) / 2) * k;
}

const tinted = new Map<string, HTMLCanvasElement>();
/** The client's minimap arrow (smoothed, from its native twin) at the middle, turned the way the map moves; pale for the ghost, with a blue glow while the hearthstone is cast. */
function drawArrow(c: Ctx2D, k: number, ghost: boolean, casting: boolean): void {
  let img = uiCanvas('minimapArrow');
  if (ghost) {
    let t = tinted.get('ghost');
    if (!t || t.width !== img.width) {
      t = document.createElement('canvas');
      t.width = img.width;
      t.height = img.height;
      const g = t.getContext('2d')!;
      g.drawImage(img, 0, 0);
      g.globalCompositeOperation = 'source-atop';
      g.globalAlpha = 0.6;
      g.fillStyle = '#cfe3ff';
      g.fillRect(0, 0, t.width, t.height);
      tinted.set('ghost', t);
    }
    img = t;
  }
  const mid = 28 * k;
  const w = arrowWidth(ARROW_TEXTURE_PX, k);
  const h = (w * img.height) / img.width;
  if (casting) {
    c.fillStyle = '#5aa8ff';
    c.globalAlpha = 0.5;
    c.beginPath();
    c.arc(mid, mid, Math.hypot(w, h) / 2 + k, 0, Math.PI * 2);
    c.fill();
    c.globalAlpha = 1;
  }
  c.save();
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = 'high';
  c.translate(mid, mid);
  c.rotate(facing);
  c.drawImage(img, -w / 2, -h / 2, w, h);
  c.restore();
}

/** The inn on a zone map picture, as a fraction of its size: a spot west of the middle (no house drawn). */
const MAP_INN: [number, number] = [0.3, 0.5];

/** Where the hero roams on a zone map picture (its px): a slow wander around the middle, on game time. */
const roam = (t: number, w: number, h: number): [number, number] => [
  w * (0.5 + 0.1 * Math.sin(t / 23000) + 0.03 * Math.sin(t / 5300)),
  h * (0.5 + 0.1 * Math.cos(t / 31000) + 0.03 * Math.cos(t / 6700)),
];

/**
 * The zone's map picture scrolling under the hero's dot, which stays in the middle as in WoW:
 * the map follows the hero's roaming, jumps to the inn spot when the hearthstone lands, stays there
 * through the night (and the flight's Towns and the flight: once landed, the new zone's map), follows
 * the walk back from it, and the ghost's run back from it. Nothing else is drawn on it.
 */
function drawZoneMap(c: Ctx2D, game: Game, pic: HTMLImageElement, k: number): void {
  // `pic` is the client's own map, `k` times the picture's pixels: the window is 56 picture pixels, drawn at the canvas's density.
  const z = game.zone;
  // 0: roaming, 1: at the inn. The walks follow the wander, so only the hearthstone jumps.
  let p = 0;
  let casting = false;
  const trip = legOf(game);
  if (trip) {
    casting = trip.leg === 'hearth' && trip.p < HEARTH_JUMP;
    p = trip.leg === 'hearth' ? (casting ? 0 : 1) : trip.leg === 'walk' ? trip.p : trip.leg === 'back' ? 1 - trip.p : 1;
  } else if (heroGhost(game)) p = 1 - Math.min(1, z.t / (z.phase === 'fallen' ? fallenMs(game) : ghostRunMs(game)));
  const [rx, ry] = roam(game.time, pic.naturalWidth / k, pic.naturalHeight / k);
  const x = rx + (pic.naturalWidth / k * MAP_INN[0] - rx) * p;
  const y = ry + (pic.naturalHeight / k * MAP_INN[1] - ry) * p;
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = 'high';
  const [sx, sy, side] = zoneWindow(x, y, k);
  c.drawImage(pic, sx, sy, side, side, 0, 0, 56 * k, 56 * k);
  turn(`zone:${game.zoneDef().id}`, x, y);
  drawArrow(c, k, heroGhost(game), casting);
}

/** How much of the floor the minimap shows round the party, in layout units (the picture is scaled down to the 56 px). */
export const MINIMAP_SPAN = 64;

/** 56×56 minimap: the dungeon's floor picture round the party, fogged, or the zone (its map picture scrolling under the hero's dot). */
export function drawMinimap(c: Ctx2D, game: Game, fog: Fog | null): void {
  const r = game.run;
  const dungeon = game.mode === 'dungeon' && !!r && !!fog;
  // The canvas is MINIMAP_PX either way (the zone's picture sets its own density, 3 in the client's maps), smoothed, shown in 112 px.
  const id = game.zoneDef().map!;
  const pic = dungeon ? null : zoneMapNative(id);
  const k = minimapDensity(pic ? pic.naturalWidth : null, art(id).width);
  if (c.canvas.width !== 56 * k) c.canvas.width = c.canvas.height = 56 * k;
  c.canvas.classList.add('wnat');
  c.clearRect(0, 0, c.canvas.width, c.canvas.height);
  if (dungeon && r && fog) {
    c.fillStyle = '#07060b';
    const W = c.canvas.width;
    c.fillRect(0, 0, W, c.canvas.height);
    const smooth = c.imageSmoothingEnabled;
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = 'high';
    const half = MINIMAP_SPAN / 2;
    const pic = dungeonMapImage(r.map.floors[r.f].map);
    if (pic) c.drawImage(pic, (r.x - half) * SCALE, (r.y - half) * SCALE, MINIMAP_SPAN * SCALE, MINIMAP_SPAN * SCALE, 0, 0, W, c.canvas.height);
    c.drawImage(fogMask(fog, r.f), (r.x - half) / CW, (r.y - half) / CW, MINIMAP_SPAN / CW, MINIMAP_SPAN / CW, 0, 0, W, c.canvas.height);
    c.imageSmoothingEnabled = smooth;
    turn(`dungeon:${r.f}:${r.map.floors[r.f].map}`, r.x, r.y);
    drawArrow(c, W / 56, false, false);
    return;
  }
  // Every zone has its map picture (the asset tests check it); the first frames of a zone, while it loads, stay empty.
  if (pic) drawZoneMap(c, game, pic, k);
  else last = null;
}
