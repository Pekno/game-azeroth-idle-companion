import { shade, uiIconHeight, uiIconSide, uiTwinCanvas } from '../assets/index.ts';
import { dungeonMapImage, FLOOR_H, FLOOR_W } from '../assets/dungeon-maps.ts';
import { CONFIG } from '../sim/config.ts';
import { classColor } from '../content/index.ts';
import type { Game } from '../sim/game.ts';
import { MAP_H, MAP_W } from '../sim/map.ts';
import type { FloorPoint, PackDef } from '../content/types.ts';
import type { Run, RunFight } from '../sim/run.ts';
import type { RouteNode } from '../sim/map.ts';
import { canvas, fxRng, type Ctx2D } from './pixel.ts';
import { PORTAL } from './teleport.ts';

/*
 * The live dungeon map: the client's own floor picture (assets/dungeon-maps.ts, 1002×668, drawn at its source
 * resolution, never pixelized) of the floor the party is on, with the run's marks over it (packs, bosses, the chest,
 * the graveyard, the party), then the fog of war. The marks are positioned in the layout's units
 * (MAP_W × MAP_H, 300×200) and drawn in the picture's pixels (× SCALE). The floor changes as a scroll unrolled
 * over the old one (view state, never the sim's).
 */

/** The picture's pixels per layout unit (1002 / 300). */
export const SCALE = FLOOR_W / MAP_W;
/** The fog's cell, in layout units. */
export const CW = 4;
export const FW = MAP_W / CW;
export const FH = MAP_H / CW;
/** How far the party sees round itself, and the graveyard's, in layout units. */
export const SIGHT = 26;
export const GRAVE_SIGHT = 14;
/** The floor change's unrolling, in real ms. */
export const TURN_MS = 650;
/** The roll's thickness at the new floor's edge, and the shadow it casts on the old one, in the picture's pixels. */
const ROLL_PX = 30;
const SHADOW_PX = 40;
/** A skull mark's size on the map: the bitmap's size (7×10, 9×9) × 3; the client's picture is drawn into that box, smoothed. */
const MARK_K = 3;

/** The map's view state: what each floor has revealed (a grid of cells per floor), and which floor is shown. */
export interface Fog {
  cells: Uint8Array[];
  /** The fog's picture per floor (FW × FH, transparent where seen), drawn scaled up with smoothing; rebuilt when the floor's cells changed. */
  masks: Array<HTMLCanvasElement | null>;
  dirty: boolean[];
  /** The floor on show, the one it fades from, and when it changed (`now` of the frame). */
  shown: number;
  prev: number;
  since: number;
}

export const createFog = (floors: number, shown = 0): Fog => ({
  cells: Array.from({ length: floors }, () => new Uint8Array(FW * FH)),
  masks: Array.from({ length: floors }, () => null),
  dirty: Array.from({ length: floors }, () => true),
  shown,
  prev: shown,
  since: -Infinity,
});

export const seen = (fog: Fog, f: number, x: number, y: number): boolean => {
  const cells = fog.cells[f];
  if (!cells || x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return false;
  return !!cells[((y / CW) | 0) * FW + ((x / CW) | 0)];
};

export function reveal(fog: Fog, f: number, x: number, y: number, r: number): void {
  const cells = fog.cells[f];
  if (!cells) return;
  const r2 = r * r;
  for (let j = Math.max(0, ((y - r) / CW) | 0); j <= Math.min(FH - 1, ((y + r) / CW) | 0); j++) {
    for (let i = Math.max(0, ((x - r) / CW) | 0); i <= Math.min(FW - 1, ((x + r) / CW) | 0); i++) {
      const a = i * CW + 2 - x;
      const c = j * CW + 2 - y;
      if (a * a + c * c <= r2 && !cells[j * FW + i]) {
        cells[j * FW + i] = 1;
        fog.dirty[f] = true;
      }
    }
  }
}

/** The run's own sight: the party's round itself on its floor, the graveyard's on its floor. */
export function revealRun(fog: Fog, r: Run): void {
  reveal(fog, r.f, r.x, r.y, SIGHT);
  const gy = r.map.graveyard;
  reveal(fog, gy.f, gy.x, gy.y, GRAVE_SIGHT);
}

/** A floor's fog as a small picture (one pixel a cell: dark where unseen), scaled up by whoever draws it, which smooths its edge. */
export function fogMask(fog: Fog, f: number): HTMLCanvasElement {
  let c = fog.masks[f];
  if (!c) {
    [c] = canvas(FW, FH);
    fog.masks[f] = c;
    fog.dirty[f] = true;
  }
  if (fog.dirty[f]) {
    const g = c.getContext('2d')!;
    const img = g.createImageData(FW, FH);
    const cells = fog.cells[f];
    for (let k = 0; k < cells.length; k++) {
      img.data[k * 4] = 7;
      img.data[k * 4 + 1] = 6;
      img.data[k * 4 + 2] = 11;
      img.data[k * 4 + 3] = cells[k] ? 0 : 238;
    }
    g.putImageData(img, 0, 0);
    fog.dirty[f] = false;
  }
  return c;
}

/** The floor the party is on, by its name in the client's floor menu (the box's caption). */
export const floorName = (r: Run): string => r.map.floors[r.f]?.name ?? '';

const FLOOR_FILL = '#0b0d14';

/** A monster's dot: hostile red, or a pack's own color (lightened, so it reads on the parchment). */
function mob(g: Ctx2D, x: number, y: number, col = '#e05040'): void {
  g.fillStyle = '#2a0a0a';
  g.beginPath();
  g.arc(x, y, 7.5, 0, 6.283);
  g.fill();
  g.fillStyle = col;
  g.beginPath();
  g.arc(x, y, 5, 0, 6.283);
  g.fill();
}

function xmark(g: Ctx2D, x: number, y: number): void {
  g.strokeStyle = '#4a4036';
  g.lineWidth = 3;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x - 6, y - 6);
  g.lineTo(x + 6, y + 6);
  g.moveTo(x + 6, y - 6);
  g.lineTo(x - 6, y + 6);
  g.stroke();
}

/** Formation offsets (along / across the walking direction), in layout units. */
const OFF = [[3, 0], [-4, 0], [0, -3], [0, 3], [-1, 0]];

export interface Ring {
  x: number;
  y: number;
  /** The floor it opens on. */
  f: number;
  t: number;
}

/** One of the client's marks (a boss's skull, a wipe's), centred on a point of the map: its picture at its own resolution, drawn smoothed at the bitmap's size × MARK_K. */
function mark(g: Ctx2D, id: string, x: number, y: number): void {
  const c = uiTwinCanvas(id);
  const w = uiIconSide(id) * MARK_K;
  const h = uiIconHeight(id) * MARK_K;
  const smooth = g.imageSmoothingEnabled;
  const quality = g.imageSmoothingQuality;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(c, Math.round(x - w / 2), Math.round(y - h / 2), w, h);
  g.imageSmoothingEnabled = smooth;
  g.imageSmoothingQuality = quality;
}

/** How many of each kind of `node`'s monsters the pull in `fight` has already lost (the foes in kind order, `counts[k]` of each, from `start`). */
function deadOf(fight: RunFight, start: number, counts: readonly number[], kinds: number): number[] {
  const dead = new Array<number>(kinds).fill(0);
  let i = start;
  for (let k = 0; k < kinds; k++) {
    for (let c = 0; c < (counts[k] ?? 0); c++, i++) {
      const id = fight.foeIds[i];
      if (id !== undefined && fight.combat.units.get(id)?.alive === false) dead[k]++;
    }
  }
  return dead;
}

/**
 * The spots of an uncleared pack's monsters still standing: one per monster, at its own spawn. The sim's `left` holds the
 * kinds' counts after each won pull; a pull in progress takes its dead off on top, until its win has moved `left` itself.
 * Pulls take from the front of each kind, so the ones standing are the last of its `at`.
 */
export function livingSpots(node: RouteNode, fight: RunFight | null, next?: RouteNode): FloorPoint[] {
  if (node.t !== 'pack' || node.cleared || !node.def) return [];
  const mobs = (node.def as PackDef).mobs;
  let dead = new Array<number>(mobs.length).fill(0);
  if (fight && !fight.combat.over) {
    if (fight.node === node && fight.taken) dead = deadOf(fight, 0, fight.taken, mobs.length);
    // A leeroy's next pack (`next`, the route's node after the fight's): its foes follow the node's own.
    else if (fight.inc === 'leeroy' && fight.takenNext && next === node) dead = deadOf(fight, fight.pulled, fight.takenNext, mobs.length);
  }
  const out: FloorPoint[] = [];
  mobs.forEach((m, k) => {
    const standing = Math.max(0, (node.left?.[k] ?? m.n) - dead[k]);
    for (const [x, y, f] of (m.at ?? []).slice(m.n - standing)) out.push({ x, y, f });
  });
  return out;
}

/** The dots to draw on floor `f`: the living monsters' spots in the part of the map already uncovered. */
export const visibleDots = (fog: Fog, f: number, node: RouteNode, fight: RunFight | null, next?: RouteNode): FloorPoint[] =>
  livingSpots(node, fight, next).filter((p) => p.f === f && seen(fog, f, p.x, p.y));

let scratch: [HTMLCanvasElement, Ctx2D] | null = null;

/** Everything of one floor: its picture, the run's marks on it and its fog (the party only when it is on it). */
function paintFloor(g: Ctx2D, game: Game, r: Run, fog: Fog, f: number, rings: readonly Ring[], now: number): void {
  const S = SCALE;
  g.fillStyle = FLOOR_FILL;
  g.fillRect(0, 0, FLOOR_W, FLOOR_H);
  const pic = dungeonMapImage(r.map.floors[f].map);
  if (pic) g.drawImage(pic, 0, 0, FLOOR_W, FLOOR_H);
  const gy = r.map.graveyard;
  if (gy.f === f) {
    const x = gy.x * S;
    const y = gy.y * S;
    g.fillStyle = 'rgba(28,48,24,.78)';
    g.beginPath();
    g.ellipse(x, y, 13 * S, 7.5 * S, 0, 0, 6.283);
    g.fill();
    for (const [a, b] of [[-8, -3], [5, -4], [-2, 3]]) {
      g.fillStyle = '#8a8f99';
      g.fillRect(x + a * S, y + b * S, 10, 13);
      g.fillStyle = '#5d626b';
      g.fillRect(x + a * S, y + b * S + 10, 10, 3);
    }
  }
  r.wipeMarks.forEach((s) => {
    if (s.f === f) mark(g, 'mapSkullRed', s.x * S, s.y * S - 7 * S);
  });
  for (const n of r.map.route) {
    if (n.f !== f) continue;
    const x = n.x * S;
    const y = n.y * S;
    if (n.t === 'pack') {
      if (n.cleared) {
        if (seen(fog, f, n.x, n.y)) xmark(g, x, y);
      } else {
        const look = n.def?.look;
        const col = look ? shade(look.color, 1.35) : undefined;
        for (const p of visibleDots(fog, f, n, r.mode === 'fight' ? r.fight : null, r.map.route[r.i + 1])) mob(g, p.x * S, p.y * S, col);
      }
    } else if (n.t === 'boss') {
      mark(g, n.cleared ? 'mapSkullOff' : 'mapSkull', x, y);
    } else if (n.t === 'chest') {
      g.fillStyle = '#6a4a14';
      g.fillRect(x - 12, y - 4, 24, 14);
      g.fillStyle = r.mode === 'done' ? '#3a2a10' : '#f5d36b';
      g.fillRect(x - 12, y - 10, 24, 6);
      g.fillStyle = '#fff3b0';
      g.fillRect(x - 2, y - 2, 4, 5);
    }
  }
  for (const ring of rings) {
    if (ring.f !== f) continue;
    const rad = (2 + (ring.t / 420) * 10) * S;
    const n = Math.max(12, (rad * 0.7) | 0);
    g.fillStyle = PORTAL[1 + ((ring.t / 420) * 4) | 0];
    for (let k = 0; k < n; k++) {
      const a = (k / n) * 6.283;
      g.fillRect(ring.x * S + Math.cos(a) * rad - 1.5, ring.y * S + Math.sin(a) * rad - 1.5, 3, 3);
    }
  }
  const fight = r.mode === 'fight' ? r.fight : null;
  if (fight && fight.node.f === f) {
    const nx = fight.node.x * S;
    const ny = fight.node.y * S;
    if (fight.inc === 'patrol') mob(g, nx + 6 * S, ny - 5 * S);
    for (let k = 0; k < 5; k++) {
      g.fillStyle = ['#ffffff', '#ffe066', '#ff6a4a'][k % 3];
      g.fillRect(nx + ((fxRng.next() * 14 - 7) * S), ny + ((fxRng.next() * 12 - 6) * S), 4, 4);
    }
  }
  if (r.f === f) {
    const ghost = r.mode === 'ghost' || r.mode === 'dead';
    if (r.mode === 'ghost') g.globalAlpha = 0.7;
    const [dx, dy] = r.dir;
    r.mates.forEach((m, k) => {
      if (k >= r.arrived || m.gone) return;
      const [a, b] = OFF[k] ?? [0, 0];
      let x = r.x + a * dx - b * dy;
      let y = r.y + a * dy + b * dx;
      if (fight && fight.inc === 'leeroy' && fight.who === m && fight.t < CONFIG.dungeon.incidents.leeroy.runMs) {
        const nx = r.map.route[r.i + 1];
        if (nx && nx.f === f) {
          x = nx.x;
          y = nx.y;
        }
      }
      x *= S;
      y *= S;
      if (fight) {
        x += (fxRng.int(3) - 1) * 2;
        y += (fxRng.int(3) - 1) * 2;
      }
      let c = classColor(game.content, m.cls);
      if (ghost) c = '#c8d0ea';
      else if (fight && (fight.inc === 'afk' || fight.inc === 'dc') && fight.who === m) c = '#5a5f6e';
      g.fillStyle = '#07060b';
      g.beginPath();
      g.arc(x, y, 8, 0, 6.283);
      g.fill();
      g.fillStyle = c;
      g.beginPath();
      g.arc(x, y, 5.5, 0, 6.283);
      g.fill();
      // Resting after a wipe: a green glint over whoever is still mending.
      if (r.mode === 'rest' && (m.hp < 99.5 || m.mana < 99.5) && fxRng.next() < 0.2) {
        g.fillStyle = '#7fe07f';
        g.fillRect(x + fxRng.int(12) - 4, y - 8 - fxRng.int(12), 3, 3);
      }
      if (m.me && !ghost) {
        g.fillStyle = '#ffd36b';
        g.strokeStyle = '#07060b';
        g.lineWidth = 2;
        const ay = y - 14 - (((now / 300) | 0) % 2) * 3;
        g.beginPath();
        g.moveTo(x - 6, ay - 8);
        g.lineTo(x + 6, ay - 8);
        g.lineTo(x, ay);
        g.closePath();
        g.stroke();
        g.fill();
      }
    });
    g.globalAlpha = 1;
  }
  // Fog: the floor's mask scaled up with smoothing, so a revealed area's edge is soft.
  const smooth = g.imageSmoothingEnabled;
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(fogMask(fog, f), 0, 0, FLOOR_W, FLOOR_H);
  g.imageSmoothingEnabled = smooth;
  // Unrevealed bosses show dimly through the fog.
  g.globalAlpha = 0.45;
  for (const n of r.map.route) if (n.t === 'boss' && !n.cleared && n.f === f && !seen(fog, f, n.x, n.y)) mark(g, 'mapSkull', n.x * S, n.y * S);
  g.globalAlpha = 1;
}

/** How much of the new floor is unrolled at `k` (0..1 of TURN_MS): an ease-out, quick at first and settling like a scroll let go. */
export const unrolled = (k: number): number => 1 - (1 - Math.min(1, Math.max(0, k))) ** 3;

/**
 * The floor change under way at `now`, else null: how far the new floor has unrolled (0..1) and which way, a later
 * floor of the menu unrolling downward from the top, an earlier one upward from the bottom (a page forward or back).
 */
export function turning(fog: Fog, now: number): { e: number; down: boolean } | null {
  const k = (now - fog.since) / TURN_MS;
  if (!(k >= 0 && k < 1)) return null;
  return { e: unrolled(k), down: fog.shown > fog.prev };
}

/**
 * The new floor (`page`, painted whole) unrolled `e` of the way over the old one already on `g`: its flat part up to
 * the edge, then the roll (the parchment still rolled up, a shaded cylinder ROLL_PX thick), then the roll's shadow on
 * the old floor. The roll travels past the far edge, so nothing of it is left at e = 1.
 */
function unroll(g: Ctx2D, page: HTMLCanvasElement, e: number, down: boolean): void {
  const W = FLOOR_W;
  const H = FLOOR_H;
  const R = ROLL_PX;
  const travel = e * (H + R + SHADOW_PX);
  // Down: the flat part is [0, y), the roll [y, y + R), the shadow below it. Up: the same mirrored from the bottom.
  const y = down ? travel : H - travel;
  const flat0 = down ? 0 : Math.max(0, y);
  const flat1 = down ? Math.min(H, y) : H;
  const roll0 = down ? y : y - R;
  const shadow0 = down ? y + R : y - R - SHADOW_PX;
  const sh = g.createLinearGradient(0, down ? shadow0 : shadow0 + SHADOW_PX, 0, down ? shadow0 + SHADOW_PX : shadow0);
  sh.addColorStop(0, 'rgba(7,6,11,.7)');
  sh.addColorStop(1, 'rgba(7,6,11,0)');
  g.fillStyle = sh;
  g.fillRect(0, shadow0, W, SHADOW_PX);
  if (flat1 > flat0) g.drawImage(page, 0, flat0, W, flat1 - flat0, 0, flat0, W, flat1 - flat0);
  // The roll: a parchment cylinder lit from the flat side, its rims dark.
  const cyl = g.createLinearGradient(0, down ? roll0 : roll0 + R, 0, down ? roll0 + R : roll0);
  cyl.addColorStop(0, '#3a2810');
  cyl.addColorStop(0.15, '#8a6a3a');
  cyl.addColorStop(0.4, '#ecd8a6');
  cyl.addColorStop(0.6, '#c8a86c');
  cyl.addColorStop(0.85, '#6a4c22');
  cyl.addColorStop(1, '#24180a');
  g.fillStyle = cyl;
  g.fillRect(0, roll0, W, R);
}

/** Draws the run's map on `g` (a FLOOR_W × FLOOR_H canvas): the party's floor, unrolled over the one it left. */
export function drawRun(g: Ctx2D, game: Game, r: Run, fog: Fog, rings: readonly Ring[], now: number): void {
  if (fog.shown !== r.f) {
    fog.prev = fog.shown;
    fog.shown = r.f;
    fog.since = now;
  }
  const turn = turning(fog, now);
  if (!turn) {
    paintFloor(g, game, r, fog, r.f, rings, now);
    return;
  }
  paintFloor(g, game, r, fog, fog.prev, rings, now);
  scratch ??= canvas(FLOOR_W, FLOOR_H);
  paintFloor(scratch[1], game, r, fog, r.f, rings, now);
  unroll(g, scratch[0], turn.e, turn.down);
}
