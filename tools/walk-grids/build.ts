import { WALK_CELL, packPlane } from '../../src/content/walk-grids.ts';
import type { WalkGrid, WalkLink } from '../../src/content/types/walk.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { cellOf, centreOf, components, inside, nearestCell, type Frame } from './grid.ts';
import type { Lift } from './lifts.ts';
import { LAND, WATER, type Terrain } from './terrain.ts';

/*
 * One zone's grid from its terrain (docs/content/walk-grids.md). A cell is passable when it is water, or land under the slope limit; the pockets under
 * `MIN_CELLS` cells are dropped; the lifts and the hand-authored links join components; the component that holds most of the zone's places is the main land; an
 * island of `MIN_CELLS` cells or more that holds a place is joined to it by one automatic link (the nearest two cells); everything else is blocked.
 */

/** The slope, in degrees of a cell's average gradient, above which a cell is blocked. The client's own limit is 50 per triangle (a walkable slope is 50 degrees at most), which on a cell's four-corner average cuts real roads (Coldridge Valley, Revantusk Village), so a cell is judged at 60. */
export const SLOPE_LIMIT = 60;
/** Components under this many cells (about 3,500 square yards) are dropped. */
export const MIN_CELLS = 200;
/** How far a place counts as being on a component: its cell or one within this many cells (25 yards). */
export const NEAR_CELLS = 6;
/** A lift's platform is looked for among the cells within this many cells (150 yards) whose height is within `LIFT_Z` of the platform's. */
const LIFT_CELLS = 36;
const LIFT_Z = 15;

/** A place the grid must serve: where it is and what it is, for the counts of the report and for choosing the main land. */
export interface Place {
  x: number;
  y: number;
  kind: 'quest' | 'service' | 'mob' | 'node';
  what: string;
}

/** A link of `links.json`, a zone's: two points of the world, `why` (what the client or the dump shows joins them: a portal, a tunnel, a path) and the ride in ms (a teleport is 0; missing: the real distance at the walk's speed). */
export interface HandLink {
  from: [number, number];
  to: [number, number];
  ms?: number;
  why: string;
}

export interface Island {
  cells: number;
  places: number;
  /** The first place on it, and the places on it (the first 40: kind, name, dump coordinates). */
  example: string;
  spots: Array<{ kind: Place['kind']; what: string; x: number; y: number }>;
  /** The auto link: its two ends (world x, y) and the distance in yards. */
  from: [number, number];
  to: [number, number];
  yards: number;
}

/** A component of dry land (land cells and decks, water a wall) that is not the zone's main dry land and holds a place. */
export interface LandPocket {
  cells: number;
  places: number;
  example: string;
  spots: Array<{ kind: Place['kind']; what: string; x: number; y: number }>;
}

export interface ZoneReport {
  id: string;
  rows: number;
  cols: number;
  tiles: number;
  missingTiles: number;
  passable: number;
  water: number;
  /** The water cells blocked for fatigue (the open sea). */
  fatigue: number;
  /** The cells of the main land that only a deck (a bridge, a dock, a cave, a tunnel) makes passable. */
  decked: number;
  dropped: { pockets: number; cells: number };
  lifts: number;
  hand: number;
  islands: Island[];
  /** Places on a passable cell of the main land / within 25 yards of one / farther (a stub of the real distance walks the rest); `wet`: of the first, those on a swum (water) cell. */
  places: { total: number; onMain: number; within25: number; far: number; farthest: number; wet: number };
  /** The pieces of dry land the main land's dry land does not reach (counting water as a wall, the way a walker does) that hold a place: the sign of a town or a building the grid lacks (#318). Those that are an island joined by a link are here too. */
  landPockets: LandPocket[];
  /** The quest places alone, the same three. */
  quests: { total: number; onMain: number; within25: number; far: number };
}

const ridesAt = (yards: number): number => Math.round((yards / CONFIG.zone.pace.runYps) * 1000);

export function buildZone(id: string, t: Terrain, places: readonly Place[], lifts: readonly Lift[], hand: readonly HandLink[], slope: number): { grid: WalkGrid; report: ZoneReport } {
  const f: Frame = { rows: t.rows, cols: t.cols, x0: t.x0, y0: t.y0 };
  const n = t.rows * t.cols;
  const pass = new Uint8Array(n);
  const ground = (k: number): boolean => (t.cls[k] === WATER && !t.fatigue[k]) || (t.cls[k] === LAND && t.slope[k] <= slope);
  for (let k = 0; k < n; k++) pass[k] = t.deck[k] || ground(k) ? 1 : 0;

  // The pockets.
  const { lab, sizes } = components(f, pass);
  let pockets = 0;
  let pocketCells = 0;
  sizes.forEach((s, l) => {
    if (l && s < MIN_CELLS) {
      pockets++;
      pocketCells += s;
    }
  });
  for (let k = 0; k < n; k++) if (lab[k] && sizes[lab[k]] < MIN_CELLS) {
    pass[k] = 0;
    lab[k] = 0;
  }

  // The links: the lifts the dump places in this zone, then the hand-authored ones; each joins two components.
  const links: WalkLink[] = [];
  const parent = new Map<number, number>();
  const find = (a: number): number => {
    while (parent.has(a) && parent.get(a) !== a) a = parent.get(a)!;
    return a;
  };
  const union = (a: number, b: number): void => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };
  const cellNear = (x: number, y: number, max: number, z?: number): number | null => {
    const [r, c] = cellOf(f, x, y);
    const near = nearestCell(f, (k) => !!lab[k] && (z === undefined || Math.abs(t.height[k] - z) <= LIFT_Z), r, c, max);
    return near ? near.k : null;
  };
  let nLifts = 0;
  for (const l of lifts) {
    const ends = [l.top, l.bottom].map((p) => (inside(f, ...cellOf(f, p[0], p[1])) ? cellNear(p[0], p[1], LIFT_CELLS, p[2]) : null));
    if (ends[0] === null || ends[1] === null || lab[ends[0]] === lab[ends[1]]) continue;
    // The ride: the straight distance between the platforms at the walk's speed (the dump has no lift speed).
    const dz = l.top[2] - l.bottom[2];
    const dx = l.top[0] - l.bottom[0];
    const dy = l.top[1] - l.bottom[1];
    links.push({ a: ends[0], b: ends[1], ms: ridesAt(Math.sqrt(dx * dx + dy * dy + dz * dz)), kind: 'lift' });
    union(lab[ends[0]], lab[ends[1]]);
    nLifts++;
  }
  let nHand = 0;
  for (const h of hand) {
    if (!h.why) throw new Error(`${id}: a link of links.json (${h.from} to ${h.to}) says nothing of why it is real`);
    const a = cellNear(h.from[0], h.from[1], 12);
    const b = cellNear(h.to[0], h.to[1], 12);
    if (a === null || b === null) throw new Error(`${id}: a link of links.json (${h.from} to ${h.to}) has no passable cell within 50 yards of an end`);
    const [ax, ay] = centreOf(f, a);
    const [bx, by] = centreOf(f, b);
    links.push({ a, b, ms: h.ms ?? ridesAt(Math.sqrt((ax - bx) ** 2 + (ay - by) ** 2)), kind: 'hand' });
    union(lab[a], lab[b]);
    nHand++;
  }

  // The places' components: each place votes for the component of the nearest passable cell within 25 yards.
  const votes = new Map<number, number>();
  const placeAt = places.map((p) => {
    const [r, c] = cellOf(f, p.x, p.y);
    const near = nearestCell(f, (k) => !!lab[k], r, c, NEAR_CELLS);
    const root = near ? find(lab[near.k]) : 0;
    if (root) votes.set(root, (votes.get(root) ?? 0) + 1);
    return { p, root, cell: near ? near.k : -1 };
  });
  const main = [...votes.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 0;
  if (!main) throw new Error(`${id}: no component holds a place`);

  // The islands that hold a place: one link each to the nearest main cell (a multi-source sweep from the main land, 8 neighbours).
  const islands: Island[] = [];
  const holding = new Map<number, Place[]>();
  for (const { p, root } of placeAt) if (root && root !== main) (holding.get(root) ?? holding.set(root, []).get(root)!).push(p);
  if (holding.size) {
    const dist = new Int32Array(n).fill(-1);
    const origin = new Int32Array(n);
    const queue = new Int32Array(n);
    let qh = 0;
    let qt = 0;
    for (let k = 0; k < n; k++) if (lab[k] && find(lab[k]) === main) {
      dist[k] = 0;
      origin[k] = k;
      queue[qt++] = k;
    }
    while (qh < qt) {
      const k = queue[qh++];
      const r = (k / f.cols) | 0;
      const c = k - r * f.cols;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if ((!dr && !dc) || !inside(f, r + dr, c + dc)) continue;
          const nk = (r + dr) * f.cols + c + dc;
          if (dist[nk] >= 0) continue;
          dist[nk] = dist[k] + 1;
          origin[nk] = origin[k];
          queue[qt++] = nk;
        }
      }
    }
    for (const [root, what] of [...holding.entries()].sort((a, b) => a[0] - b[0])) {
      let best = -1;
      let cells = 0;
      for (let k = 0; k < n; k++) {
        if (!lab[k] || find(lab[k]) !== root) continue;
        cells++;
        if (dist[k] >= 0 && (best < 0 || dist[k] < dist[best])) best = k;
      }
      const [ax, ay] = best < 0 ? [0, 0] : centreOf(f, best);
      const [bx, by] = best < 0 ? [0, 0] : centreOf(f, origin[best]);
      const yards = best < 0 ? Infinity : Math.sqrt((ax - bx) ** 2 + (ay - by) ** 2);
      if (best < 0) continue;
      links.push({ a: best, b: origin[best], ms: ridesAt(yards), kind: 'auto' });
      union(root, main);
      islands.push({ cells, places: what.length, example: what[0].what, spots: what.slice(0, 40).map((q) => ({ kind: q.kind, what: q.what, x: Math.round(q.x), y: Math.round(q.y) })), from: [Math.round(ax), Math.round(ay)], to: [Math.round(bx), Math.round(by)], yards: Math.round(yards) });
    }
  }

  // Only the main land stays passable (a cell the hero cannot walk to is a cell no path crosses).
  let kept = 0;
  let wet = 0;
  let decked = 0;
  for (let k = 0; k < n; k++) {
    if (pass[k] && (!lab[k] || find(lab[k]) !== find(main))) {
      pass[k] = 0;
      continue;
    }
    if (pass[k]) {
      kept++;
      if (t.deck[k] && !ground(k)) decked++;
      if (t.cls[k] === WATER && !t.deck[k]) wet++;
    }
  }
  const water = new Uint8Array(n);
  for (let k = 0; k < n; k++) if (pass[k] && t.cls[k] === WATER && !t.deck[k]) water[k] = 1;
  // A link between two pieces of land the main land never reaches (a lift of the next zone, inside this one's box) leads nowhere: dropped.
  const live = links.filter((l) => pass[l.a] && pass[l.b]);
  nLifts = live.filter((l) => l.kind === 'lift').length;
  nHand = live.filter((l) => l.kind === 'hand').length;

  // Where the places stand, now: on a passable cell, within 25 yards of one, or farther.
  const rep = { total: 0, onMain: 0, within25: 0, far: 0, farthest: 0, wet: 0 };
  const quest = { total: 0, onMain: 0, within25: 0, far: 0 };
  const maxFar = Math.max(f.rows, f.cols);
  for (const { p } of placeAt) {
    const [r, c] = cellOf(f, p.x, p.y);
    const on = inside(f, r, c) && pass[r * f.cols + c] === 1;
    if (on && water[r * f.cols + c]) rep.wet++;
    const near = on ? null : nearestCell(f, (k) => pass[k] === 1, r, c, NEAR_CELLS);
    const far = on || near ? null : nearestCell(f, (k) => pass[k] === 1, r, c, maxFar);
    const key = on ? 'onMain' : near ? 'within25' : 'far';
    rep.total++;
    rep[key]++;
    if (far) rep.farthest = Math.max(rep.farthest, Math.round(Math.sqrt(far.d2) * WALK_CELL));
    if (p.kind === 'quest') {
      quest.total++;
      quest[key]++;
    }
  }
  // The dry land's components (water a wall), counted apart from the passable ones: an inn's surroundings joined to the road by water only are one of them (#318).
  const dry = new Uint8Array(n);
  for (let k = 0; k < n; k++) dry[k] = pass[k] && !water[k] ? 1 : 0;
  const dryLand = components(f, dry);
  const dryVotes = new Map<number, Place[]>();
  for (const { p } of placeAt) {
    const [r, c] = cellOf(f, p.x, p.y);
    const near = nearestCell(f, (k) => !!dryLand.lab[k], r, c, NEAR_CELLS);
    if (near) (dryVotes.get(dryLand.lab[near.k]) ?? dryVotes.set(dryLand.lab[near.k], []).get(dryLand.lab[near.k])!).push(p);
  }
  const dryMain = [...dryVotes.entries()].sort((a, b) => b[1].length - a[1].length || a[0] - b[0])[0]?.[0] ?? 0;
  const landPockets: LandPocket[] = [...dryVotes.entries()]
    .filter(([l]) => l !== dryMain)
    .sort((a, b) => b[1].length - a[1].length || a[0] - b[0])
    .map(([l, what]) => ({ cells: dryLand.sizes[l], places: what.length, example: what[0].what, spots: what.slice(0, 10).map((q) => ({ kind: q.kind, what: q.what, x: Math.round(q.x), y: Math.round(q.y) })) }));
  const grid: WalkGrid = { rows: f.rows, cols: f.cols, x0: f.x0, y0: f.y0, pass: packPlane(pass), water: packPlane(water), links: live };
  return { grid, report: { id, rows: f.rows, cols: f.cols, tiles: t.tiles, missingTiles: t.missing, passable: kept, water: wet, fatigue: t.fatigue.reduce((n, v, k) => n + (v && t.cls[k] === WATER ? 1 : 0), 0), decked, dropped: { pockets, cells: pocketCells }, lifts: nLifts, hand: nHand, islands, places: rep, landPockets, quests: quest } };
}
