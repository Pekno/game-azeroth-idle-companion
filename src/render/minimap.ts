import { art, uiCanvas, uiIconHeight, uiIconSide, uiTwinCanvas } from '../assets/index.ts';
import { zoneMapNative } from '../assets/zone-maps.ts';
import type { Game } from '../sim/game.ts';
import { heroGhost } from '../sim/zone.ts';
import { dungeonMapImage } from '../assets/dungeon-maps.ts';
import { CW, fogMask, SCALE, type Fog } from './dungeon-map.ts';
import { type Ctx2D } from './pixel.ts';
import { destination, heroPlace, pictureStep, placeOn, zoneMapMarks } from './zone-marks.ts';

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

/** Each kind of mark's height in screen pixels on the minimap (the client's own icons, a little smaller than its tracking markers: the minimap here is 112 px). */
const MARK_H: Record<string, number> = { inn: 12, flight: 12, vendor: 10, giver: 13, ender: 13, objective: 10, dest: 14 };

/** An icon of the client's, centred on a canvas point, `h` screen pixels tall (a minimap pixel is 2 screen pixels: `k` canvas pixels the picture's pixel, `k / 2` a screen pixel). */
function icon(c: Ctx2D, id: string, x: number, y: number, h: number, k: number): void {
  const img = uiTwinCanvas(id);
  const hh = (h * k) / 2;
  const w = (hh * uiIconSide(id)) / uiIconHeight(id);
  c.drawImage(img, x - w / 2, y - hh / 2, w, hh);
}

/**
 * The zone's marks round the hero on the picture window: its inns, flight masters, food vendors and the log's quests (a « ! » to take, a « ? » to hand in), the
 * client's icons where they stand within the round map; and the walk's destination, a dotted line from the arrow to it with its icon (held at the rim when it lies beyond).
 */
function drawMarks(c: Ctx2D, game: Game, box: readonly number[], at: [number, number], aw: number, ah: number, k: number): void {
  const mid = 28 * k;
  const to = (p: readonly number[]): [number, number] => {
    const [u, v] = placeOn(box, p);
    return [(u * aw - at[0] + 28) * k, (v * ah - at[1] + 28) * k];
  };
  const smooth = c.imageSmoothingEnabled;
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = 'high';
  const dest = destination(game);
  if (dest) {
    const [dx, dy] = to(dest.at);
    const far = Math.hypot(dx - mid, dy - mid);
    const rim = mid * 0.8;
    const f = far > rim ? rim / far : 1;
    const ex = mid + (dx - mid) * f;
    const ey = mid + (dy - mid) * f;
    c.save();
    c.strokeStyle = 'rgba(255,211,107,.85)';
    c.lineWidth = Math.max(1, k * 0.7);
    c.setLineDash([k * 1.5, k * 1.5]);
    c.beginPath();
    c.moveTo(mid, mid);
    c.lineTo(ex, ey);
    c.stroke();
    c.restore();
  }
  for (const m of zoneMapMarks(game)) {
    if (!m.ic || m.kind === 'graveyard') continue;
    const [x, y] = to(m.at);
    if (Math.hypot(x - mid, y - mid) > mid * 0.92) continue;
    icon(c, m.ic, x, y, MARK_H[m.kind], k);
  }
  if (dest?.ic) {
    const [dx, dy] = to(dest.at);
    const far = Math.hypot(dx - mid, dy - mid);
    const rim = mid * 0.8;
    const f = far > rim ? rim / far : 1;
    icon(c, dest.ic, mid + (dx - mid) * f, mid + (dy - mid) * f, MARK_H.dest, k);
  }
  c.imageSmoothingEnabled = smooth;
}

/**
 * The zone's map picture scrolling under the hero's arrow, which stays in the middle as in WoW: the hero's real place on the picture (`heroPlace`: the line of
 * the walk under way, the ghost's run, the way home, the hearthstone's jump), the arrow turned the way it walks, the zone's marks over the picture.
 */
function drawZoneMap(c: Ctx2D, game: Game, pic: HTMLImageElement, k: number): void {
  // `pic` is the client's own map, `k` times the picture's pixels: the window is 56 picture pixels, drawn at the canvas's density.
  const aw = pic.naturalWidth / k;
  const ah = pic.naturalHeight / k;
  const ex = game.zoneDef().extent;
  const place = game.mode === 'zone' && ex ? heroPlace(game) : null;
  let x = aw / 2;
  let y = ah / 2;
  if (place && ex) {
    const [u, v] = placeOn(ex.box, place.at);
    [x, y] = [u * aw, v * ah];
    if (place.heading) {
      const [px, py] = pictureStep(ex.box, place.heading[0], place.heading[1], aw, ah);
      facing = heading(px, py, facing);
    }
  }
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = 'high';
  const [sx, sy, side] = zoneWindow(x, y, k);
  c.drawImage(pic, sx, sy, side, side, 0, 0, 56 * k, 56 * k);
  last = null;
  if (place && ex) drawMarks(c, game, ex.box, [x, y], aw, ah, k);
  drawArrow(c, k, !!place?.ghost || heroGhost(game), !!place?.casting);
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
