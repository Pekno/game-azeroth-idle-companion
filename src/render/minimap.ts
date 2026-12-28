import { tr } from '../i18n/index.ts';
import { art, uiIconHeight, uiIconSide, uiTwinCanvas } from '../assets/index.ts';
import { zoneMapNative } from '../assets/zone-maps.ts';
import { zoneById } from '../content/index.ts';
import type { ZoneDef } from '../content/types.ts';
import type { Game } from '../sim/game.ts';
import { matchView } from '../sim/bg/engine.ts';
import { heroGhost } from '../sim/zone.ts';
import { dungeonMapImage } from '../assets/dungeon-maps.ts';
import { CW, fogMask, SCALE, type Fog } from './dungeon-map.ts';
import { type Ctx2D } from './pixel.ts';
import { heroWorld } from './scene-zone.ts';
import { crossingsOf, routeMet, routePath } from '../sim/zone/stops.ts';
import { nearNodes } from '../sim/zone/spawns.ts';
import { destination, heroPlace, MARK_NAME, pictureStep, placeOn, walkLine, zoneMapMarks, type HeroPlace, type MapMark, type Pt, type SegKind } from './zone-marks.ts';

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

/** The arrow's turn eased toward the way the stretch under way heads (the shortest way round, a third of the gap a frame): a corner of the path turns it, never snaps it. */
export function easeHeading(prev: number, target: number, share = 0.35): number {
  let d = target - prev;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return prev + d * share;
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
export const MINIMAP_RATIO = 112 / 140;
/** The arrow's visible width in the client's 32×32 texture, which the client shows at 32 px. */
export const ARROW_TEXTURE_PX = 17;

/** The arrow's width in canvas px for an image `imgWidth` client-texture px wide: half the client's proportion (a minimap px is 2 screen px), times `k`. */
export function arrowWidth(imgWidth: number, k: number): number {
  return ((imgWidth * MINIMAP_RATIO) / 2) * k;
}

/** What the last frame says of the arrow: the screen draws it (ui/hud.ts `syncMinimapArrow`), turned by CSS from the client's native picture, not by a canvas rotation resampled again by the canvas's own scaling (the blur of issue #411). */
export interface ArrowState {
  on: boolean;
  /** The turn in radians, 0 up, clockwise. */
  facing: number;
  ghost: boolean;
}
const arrow: ArrowState = { on: false, facing: 0, ghost: false };
export function minimapArrowState(): Readonly<ArrowState> {
  return arrow;
}

/** The arrow's turn and tint are kept for the screen's overlay; only the hearthstone's blue glow stays on the canvas, under it. */
function drawArrow(c: Ctx2D, k: number, ghost: boolean, casting: boolean): void {
  arrow.on = true;
  arrow.facing = facing;
  arrow.ghost = ghost;
  if (!casting) return;
  const mid = 28 * k;
  const w = arrowWidth(ARROW_TEXTURE_PX, k);
  const h = (w * uiTwinCanvas('minimapArrow').height) / uiTwinCanvas('minimapArrow').width;
  c.fillStyle = '#5aa8ff';
  c.globalAlpha = 0.5;
  c.beginPath();
  c.arc(mid, mid, Math.hypot(w, h) / 2 + k, 0, Math.PI * 2);
  c.fill();
  c.globalAlpha = 1;
}

/** Each kind of mark's height in screen pixels on the minimap (the client's own icons, a little smaller than its tracking markers: the minimap here is 112 px). */
const MARK_H: Record<string, number> = { inn: 12, flight: 12, vendor: 10, emissary: 12, giver: 16, ender: 16, incomplete: 16, objective: 10, dest: 14, node: 10 };

/** What a hover on a drawn mark says (the zone map's tooltip, ui/map-marks.ts `markTip`): its title, its lines and where it stands in the world. */
export type MarkTip = Pick<MapMark, 'title' | 'lines' | 'at'>;
/** A mark as the last frame drew it: its box in canvas pixels, and its tip. */
export interface MinimapHit {
  x: number;
  y: number;
  w: number;
  h: number;
  tip: MarkTip;
}
let hits: MinimapHit[] = [];
let hitsPx = 0;
/** The marks the last frame drew, bottom to top, and the canvas's side they are measured in (hover only: the minimap gives no order, #494). */
export function minimapHits(): { hits: readonly MinimapHit[]; px: number } {
  return { hits, px: hitsPx };
}

/** An icon of the client's, centred on a canvas point, `h` screen pixels tall (a minimap pixel is 2 screen pixels: `k` canvas pixels the picture's pixel, `k / 2` a screen pixel); `tip` makes it a hover area. */
function icon(c: Ctx2D, id: string, x: number, y: number, h: number, k: number, tip?: MarkTip): void {
  const img = uiTwinCanvas(id);
  const hh = (h * k) / 2;
  const w = (hh * uiIconSide(id)) / uiIconHeight(id);
  c.drawImage(img, x - w / 2, y - hh / 2, w, hh);
  if (tip) hits.push({ x, y, w, h: hh, tip });
}

/** A path in canvas pixels cut where it first leaves the circle of radius `rim` round `mid` (the point on the rim added); `out` when it left. */
export function clipToRim(pts: readonly Pt[], mid: number, rim: number): { pts: Pt[]; out: boolean } {
  const out: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    if (Math.hypot(bx - mid, by - mid) <= rim) {
      out.push(pts[i]);
      continue;
    }
    // The first t in 0..1 where |a + t (b - a) - mid| = rim.
    const dx = bx - ax;
    const dy = by - ay;
    const fx = ax - mid;
    const fy = ay - mid;
    const qa = dx * dx + dy * dy;
    const qb = 2 * (fx * dx + fy * dy);
    const qc = fx * fx + fy * fy - rim * rim;
    const disc = Math.max(0, qb * qb - 4 * qa * qc);
    const t = qa > 0 ? Math.min(1, Math.max(0, (-qb + Math.sqrt(disc)) / (2 * qa))) : 0;
    out.push([ax + dx * t, ay + dy * t]);
    return { pts: out, out: true };
  }
  return { pts: out, out: false };
}

/** The line's look by what the stretch is: gold dots on land, pale blue dots on water, long gold dashes up a lift. */
const PATH_LOOK: Record<SegKind, { color: string; dash: [number, number] }> = {
  land: { color: 'rgba(255,211,107,.9)', dash: [1.5, 1.5] },
  water: { color: 'rgba(143,211,255,.95)', dash: [0.8, 1.2] },
  ride: { color: 'rgba(255,211,107,.9)', dash: [4, 1.2] },
};

/** Draws the stretches of a path (`kinds[i]` from `pts[i]` to `pts[i + 1]`), a run of one kind as one stroke. */
function drawPath(c: Ctx2D, pts: readonly Pt[], kinds: readonly SegKind[], k: number): void {
  c.lineWidth = Math.max(1, k * 0.7);
  let i = 0;
  while (i + 1 < pts.length) {
    const kind = kinds[i] ?? 'land';
    let j = i + 1;
    while (j + 1 < pts.length && (kinds[j] ?? 'land') === kind) j++;
    const look = PATH_LOOK[kind];
    c.strokeStyle = look.color;
    c.setLineDash([look.dash[0] * k, look.dash[1] * k]);
    c.beginPath();
    c.moveTo(pts[i][0], pts[i][1]);
    for (let n = i + 1; n <= j; n++) c.lineTo(pts[n][0], pts[n][1]);
    c.stroke();
    i = j;
  }
  c.setLineDash([]);
}

/** A world point on the minimap canvas: the picture window's origin is `at` (the hero's place on the picture) minus 28 picture pixels. */
function canvasPoint(box: readonly number[], at: [number, number], aw: number, ah: number, k: number): (p: readonly number[]) => [number, number] {
  return (p) => {
    const [u, v] = placeOn(box, p);
    return [(u * aw - at[0] + 28) * k, (v * ah - at[1] + 28) * k];
  };
}

/** The marks of the quests, drawn last (over the arrow and the other marks, so the hero never hides a « ! » or a « ? »). */
const QUEST_KINDS: readonly string[] = ['giver', 'ender'];
/** The grey « ? » of a quest held and not finished: drawn under the yellow marks, inside the round map only (the client tracks what is actionable, so none is held on the rim). */
const GREY_KIND = 'incomplete';

/**
 * The quest marks outside the round map: of each kind (« ! » to take, « ? » to hand in) the nearest one past `inside` (canvas px from the middle) is held on
 * the rim, in its own direction, as the client holds a tracked point. `items` are in canvas pixels, `mid` is the map's middle.
 */
export function rimPins<T extends { kind: string; x: number; y: number }>(items: readonly T[], mid: number, inside: number, rim: number): T[] {
  const pins: T[] = [];
  for (const kind of QUEST_KINDS) {
    let best: T | null = null;
    let bestD = Infinity;
    for (const m of items) {
      const d = Math.hypot(m.x - mid, m.y - mid);
      if (m.kind === kind && d > inside && d < bestD) [best, bestD] = [m, d];
    }
    if (best) pins.push({ ...best, x: mid + ((best.x - mid) * rim) / bestD, y: mid + ((best.y - mid) * rim) / bestD });
  }
  return pins;
}

/** The « ! » of the quests to take and the « ? » of the ones to hand in, over the arrow, with a dark halo so they read on any ground; those beyond the round map are held on its rim. */
function drawQuestMarks(c: Ctx2D, game: Game, box: readonly number[], at: [number, number], aw: number, ah: number, k: number): void {
  const mid = 28 * k;
  const to = canvasPoint(box, at, aw, ah, k);
  const smooth = c.imageSmoothingEnabled;
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = 'high';
  c.shadowColor = 'rgba(0,0,0,.95)';
  c.shadowBlur = k;
  const all = zoneMapMarks(game).filter((m) => m.ic && (QUEST_KINDS.includes(m.kind) || m.kind === GREY_KIND)).map((m) => ({ kind: m.kind, ic: m.ic as string, x: to(m.at)[0], y: to(m.at)[1], tip: m }));
  const inside = mid * 0.92;
  const shown = [...all.filter((m) => Math.hypot(m.x - mid, m.y - mid) <= inside), ...rimPins(all, mid, inside, mid * 0.8)];
  // The grey « ? » first (under), the « ? » last: a hand-in outranks an offer, and both a quest still held, where they stand together.
  const rank = (kind: string): number => (kind === GREY_KIND ? 0 : kind === 'giver' ? 1 : 2);
  shown.sort((a, b) => rank(a.kind) - rank(b.kind));
  for (const m of shown) icon(c, m.ic, m.x, m.y, MARK_H[m.kind], k, m.tip);
  c.shadowColor = 'transparent';
  c.shadowBlur = 0;
  c.imageSmoothingEnabled = smooth;
}

/** The tracking pictures of a gatherer's nodes: the client's world-quest glyphs the outing bar's pins use (ui-spec.ts roadVein, roadHerb). */
const NODE_ICON = { mining: 'roadVein', herbalism: 'roadHerb' } as const;

/** The gatherer's nodes near him (`nearNodes`), inside the round map only, under the route and the other marks. A hero without the profession has none; the zone map draws none. */
function drawNodes(c: Ctx2D, game: Game, to: (p: readonly number[]) => [number, number], mid: number, k: number): void {
  for (const { p, prof } of nearNodes(game)) {
    const [x, y] = to(p.at);
    if (Math.hypot(x - mid, y - mid) > mid * 0.92) continue;
    icon(c, NODE_ICON[prof], x, y, MARK_H.node, k, { title: p.node.name, lines: [prof === 'mining' ? tr('Filon') : tr('Herbe')], at: p.at });
  }
}

/** The route of the outing (#481, step 12) under the marks: a thin pale line through the stops ahead, the swords where the fights on the way are met; clipped to the round map. */
function drawRoute(c: Ctx2D, game: Game, to: (p: readonly number[]) => [number, number], mid: number, rim: number, k: number): void {
  const { pts: line, boats } = routePath(game);
  if (line.length < 2) return;
  c.save();
  c.beginPath();
  c.arc(mid, mid, rim, 0, Math.PI * 2);
  c.clip();
  c.lineJoin = 'round';
  // The walked stretches solid, then the ferry's crossings dashed (each once: `crossingsOf`): a dark edge under the pale line of each.
  const stroke = (dash: number[]): void => {
    c.setLineDash(dash);
    c.strokeStyle = 'rgba(0,0,0,.7)';
    c.lineWidth = 2.2 * k;
    c.stroke();
    c.strokeStyle = 'rgba(160,220,255,.95)';
    c.lineWidth = 1.2 * k;
    c.stroke();
  };
  c.beginPath();
  boats.forEach((boat, i) => {
    if (boat) return;
    if (!i || boats[i - 1]) c.moveTo(...to(line[i]));
    c.lineTo(...to(line[i + 1]));
  });
  stroke([]);
  c.beginPath();
  for (const [a, b] of crossingsOf({ pts: line, boats })) {
    c.moveTo(...to(a));
    c.lineTo(...to(b));
  }
  stroke([PATH_LOOK.ride.dash[0] * k, PATH_LOOK.ride.dash[1] * k]);
  c.setLineDash([]);
  for (const p of routeMet(game)) {
    const [x, y] = to(p);
    if (Math.hypot(x - mid, y - mid) <= rim) icon(c, 'objPack', x, y, MARK_H.objective, k, { title: MARK_NAME.met, lines: [tr('Un monstre te voit passer ici.')], at: p });
  }
  c.restore();
}

/**
 * The zone's marks round the hero on the picture window: its inns, flight masters, food vendors and the log's quests (a « ! » to take, a « ? » to hand in), the
 * client's icons where they stand within the round map; and the walk's destination, a dotted line from the arrow to it with its icon (held at the rim when it lies beyond).
 */
function drawMarks(c: Ctx2D, game: Game, box: readonly number[], at: [number, number], aw: number, ah: number, k: number, place: HeroPlace | null): void {
  const mid = 28 * k;
  const rim = mid * 0.8;
  const to = canvasPoint(box, at, aw, ah, k);
  const smooth = c.imageSmoothingEnabled;
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = 'high';
  const dest = destination(game);
  // The path ahead (the route's points; the straight line to the destination when the walk has no path), dotted, inside the round map: past the rim it stops
  // (a destination beyond is held at the end of the line, on the rim), a destination within shows the whole path.
  let held: [number, number] | null = null;
  if (dest) {
    const pts = place?.ahead ? place.ahead.pts : [place?.at ?? dest.at, dest.at];
    const kinds: SegKind[] = place?.ahead ? place.ahead.kinds : ['land'];
    const px = pts.map((p) => to(p));
    const [dx, dy] = to(dest.at);
    const inside = Math.hypot(dx - mid, dy - mid) <= rim;
    const cut = inside ? { pts: px, out: false } : clipToRim(px, mid, rim);
    c.save();
    c.beginPath();
    c.arc(mid, mid, rim, 0, Math.PI * 2);
    c.clip();
    drawPath(c, cut.pts, kinds, k);
    c.restore();
    held = inside ? [dx, dy] : cut.pts[cut.pts.length - 1];
  }
  drawNodes(c, game, to, mid, k);
  drawRoute(c, game, to, mid, rim, k);
  for (const m of zoneMapMarks(game)) {
    if (!m.ic || m.kind === 'graveyard' || m.kind === GREY_KIND || QUEST_KINDS.includes(m.kind)) continue;
    const [x, y] = to(m.at);
    if (Math.hypot(x - mid, y - mid) > mid * 0.92) continue;
    icon(c, m.ic, x, y, MARK_H[m.kind], k, m);
  }
  if (dest?.ic && held) icon(c, dest.ic, held[0], held[1], MARK_H.dest, k, { title: tr('Destination'), lines: [walkLine({ ...dest.walk, seg: undefined })], at: dest.at });
  c.imageSmoothingEnabled = smooth;
}

/**
 * The zone's map picture scrolling under the hero's arrow, which stays in the middle as in WoW: the hero's real place on the picture (`heroPlace`: the line of
 * the walk under way, the ghost's run, the way home, the hearthstone's jump), the arrow turned the way it walks, the zone's marks over the picture.
 */
function drawZoneMap(c: Ctx2D, game: Game, pic: HTMLImageElement, k: number, at: readonly [number, number] | null = null, road: RoadMap | null = null): void {
  // `pic` is the client's own map, `k` times the picture's pixels: the window is 56 picture pixels, drawn at the canvas's density.
  const aw = pic.naturalWidth / k;
  const ah = pic.naturalHeight / k;
  const ex = road ? road.zone.extent : game.zoneDef().extent;
  const here = game.mode === 'zone' && ex ? heroPlace(game) : null;
  // On the road's zone, the hero is where the world has him (the minimap's own place is on the sim's zone).
  const place = here && road ? { ...here, at: road.at } : here;
  let x = aw / 2;
  let y = ah / 2;
  if (place && ex) {
    const [u, v] = placeOn(ex.box, place.at);
    [x, y] = [u * aw, v * ah];
    if (place.heading) {
      const [px, py] = pictureStep(ex.box, place.heading[0], place.heading[1], aw, ah);
      const t = heading(px, py, NaN);
      facing = Number.isNaN(t) ? facing : easeHeading(facing, t);
    }
  }
  // A battleground: the match's own map, the hero where the match has him (a fraction of the picture), no zone marks.
  if (at) [x, y] = [at[0] * aw, at[1] * ah];
  c.imageSmoothingEnabled = true;
  c.imageSmoothingQuality = 'high';
  const [sx, sy, side] = zoneWindow(x, y, k);
  c.drawImage(pic, sx, sy, side, side, 0, 0, 56 * k, 56 * k);
  last = null;
  if (place && ex) drawMarks(c, game, ex.box, [x, y], aw, ah, k, place);
  drawArrow(c, k, !!place?.ghost || heroGhost(game), !!place?.casting);
  if (place && ex) drawQuestMarks(c, game, ex.box, [x, y], aw, ah, k);
}

/** In a battleground, the match's own map (the picture its map window draws) and the hero's place on it, as fractions of the picture; else null. */
export function battlegroundMap(game: Game): { id: string; at: [number, number] } | null {
  if (game.mode !== 'bg' || !game.match) return null;
  const me = matchView(game.match).players.find((p) => p.me);
  return { id: `zoneMap:${game.match.def.area}`, at: me ? [me.pos[0], me.pos[1]] : [0.5, 0.5] };
}

/** How much of the floor the minimap shows round the party, in layout units (the picture is scaled down to the 56 px). */
export const MINIMAP_SPAN = 64;

/** The road's zone when it is not the sim's (render/scene-zone.ts, issue #475), with the hero's place in the world: the minimap shows that zone's picture. */
interface RoadMap {
  zone: ZoneDef;
  at: Pt;
}

/** The road's zone (`road`: the zone the road drew this frame) as the minimap's, when it is not the sim's and the hero's place is on its continent; else null. */
export function roadMap(game: Game, road: string | null): RoadMap | null {
  if (game.mode !== 'zone' || !road || road === game.player.zone) return null;
  const zone = zoneById(game.content, road);
  const world = zone?.extent && zone.map ? heroWorld(game) : null;
  return zone && world && world.map === zone.extent!.map ? { zone, at: world.at } : null;
}

/**
 * 56×56 minimap: the dungeon's floor picture round the party, fogged, or the zone (its map picture scrolling under the hero's dot): the road's zone when it drew
 * another than the sim's (`road`), as the zone's name over it.
 */
export function drawMinimap(c: Ctx2D, game: Game, fog: Fog | null, road: string | null = null): void {
  arrow.on = false;
  hits = [];
  const r = game.run;
  const dungeon = game.mode === 'dungeon' && !!r && !!fog;
  // The canvas is MINIMAP_PX either way (the zone's picture sets its own density, 3 in the client's maps), smoothed, shown in 112 px.
  const bg = battlegroundMap(game);
  const onRoad = bg ? null : roadMap(game, road);
  const id = bg ? bg.id : (onRoad?.zone.map ?? game.zoneDef().map!);
  const pic = dungeon ? null : zoneMapNative(id);
  const k = minimapDensity(pic ? pic.naturalWidth : null, art(id).width);
  if (c.canvas.width !== 56 * k) c.canvas.width = c.canvas.height = 56 * k;
  c.canvas.classList.add('wnat');
  hitsPx = c.canvas.width;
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
  if (pic) drawZoneMap(c, game, pic, k, bg ? bg.at : null, onRoad);
  else last = null;
}
