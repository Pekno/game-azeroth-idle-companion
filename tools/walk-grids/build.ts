import { STEP_DIRS, WALK_CELL, bit, packPlane } from '../../src/content/walk-grids.ts';
import type { WalkGrid, WalkLink } from '../../src/content/types/walk.ts';
import { CONFIG } from '../../src/sim/config.ts';
import { cellOf, centreOf, components, inside, nearestCell, type Frame } from './grid.ts';
import { canStep, find, levelGraph, nodesOf, union } from './levels.ts';
import type { Lift } from './lifts.ts';
import { crossing, WALK_TRI_DEG } from './ramps.ts';
import { LAND, WATER, type Terrain } from './terrain.ts';

/*
 * One zone's grid from its terrain (docs/content/walk-grids.md). A cell is passable when it is water, or land under the slope limit; the pockets under
 * `MIN_CELLS` cells are dropped; the lifts and the hand-authored links join components; the component that holds most of the zone's places is the main land; an
 * island of `MIN_CELLS` cells or more that holds a place is joined to it by one automatic link (the nearest two cells); everything else is blocked.
 */

/** The slope, in degrees of a cell's average gradient, above which a cell is blocked. The client's own limit is 50 per triangle (a walkable slope is 50 degrees at most), which on a cell's four-corner average cuts real roads (Coldridge Valley, Revantusk Village), so a cell is judged at 60. */
export const SLOPE_LIMIT = 60;
/** The layers the grid keeps above the ground; a surface that finds none is dropped. */
export const MAX_LAYERS = 8;
/** Components under this many cells (about 3,500 square yards) are dropped. */
export const MIN_CELLS = 200;
/** The ground a ramp is read from may be a piece this small (a cave's ramp is tens of cells), when the plan with the decks joins pieces the heights do not (ramps.ts). */
export const RAMP_CELLS = 20;
/** How far a place counts as being on a component: its cell or one within this many cells (25 yards). */
export const NEAR_CELLS = 6;
/** A lift's platform is looked for among the cells within this many cells (150 yards) whose height is within `LIFT_Z` of the platform's. */
const LIFT_CELLS = 36;
const LIFT_Z = 15;
/**
 * A place that is the centre of a cluster stands where its nearest spawn does when that spawn is more than this many yards under the terrain's surface (a hive, a tunnel,
 * a cave: the spawns stand on the model's floor, and the cluster's centre falls on the hill above, a ground piece that no path reaches).
 */
export const UNDER = 20;

/** A place the grid must serve: where it is and what it is, for the counts of the report and for choosing the main land. */
export interface Place {
  x: number;
  y: number;
  kind: 'quest' | 'service' | 'mob' | 'node';
  what: string;
  /** The height of its spawn in the dump when it has one (a quest giver, a vendor, a monster): which floor of a cell with two it stands on. */
  z?: number;
  /** The dump's spawn nearest a place that is the centre of a cluster (it has no `z` of its own): where its monsters or objects really stand. */
  spawn?: { x: number; y: number; z: number };
}

/** A link of `links.json`, a zone's: two points of the world, `why` (what the client or the dump shows joins them: a portal, a tunnel, a path) and the ride in ms (a teleport is 0; missing: the real distance at the walk's speed). */
export interface HandLink {
  from: [number, number];
  to: [number, number];
  /** The heights of the ends in yards, for a cell that holds two floors (a deck over its ground): the end is the node at that height. */
  fromZ?: number;
  toZ?: number;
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
  /** The levels (#321): `floors` the floor nodes of the layers above the ground (a floor not at its ground's height, or with no ground), `layers` how many, `both` the cells with a floor over a ground that is walked too, `steps` the floor-to-ground steps, `dropped` the nodes of the surfaces the layers had no room for. */
  levels: { floors: number; layers: number; both: number; steps: number; dropped: number };
  /** The cells of ramps narrower than a cell that were made passable (ramps.ts). */
  ramps?: number;
  /** The quest places alone, the same three. */
  quests: { total: number; onMain: number; within25: number; far: number };
}

const ridesAt = (yards: number): number => Math.round((yards / CONFIG.zone.pace.runYps) * 1000);

/**
 * One zone's grid. The corner rule of the graph reads the cells that are passable, and those are only known once the main land is chosen (a cell of a piece left out is
 * blocked in the file): the grid is made again with the cells it kept as the only ones passable until none changes, so that no step squeezes between two cells the file blocks.
 */
export function buildZone(id: string, t: Terrain, places: readonly Place[], lifts: readonly Lift[], hand: readonly HandLink[], slope: number, tri?: () => Float32Array): { grid: WalkGrid; report: ZoneReport } {
  const first = buildRounds(id, t, places, lifts, hand, slope);
  // The islands a plane gap separates (not a floor stacked over the ground) are looked at in the terrain's own triangles: a ramp narrower than a cell is made passable (ramps.ts).
  let ramped = 0;
  if (tri) {
    const slopes = tri();
    for (const isl of first.report.islands) {
      if (!isl.yards) continue;
      // The island's first place, then its own nearest cell on the ground alone: a cave's floors stand over the plateau that holds its places' cluster centres, so in the plan
      // (decks and all) its ramp is the plateau's and the main land's, and the ramp's own ground is a piece of its own, far under 200 cells (Thousand Needles' Roguefeather Den).
      let c = crossing(t, slopes, isl.spots[0] ? [isl.spots[0].x, isl.spots[0].y] : isl.from, isl.to, slope);
      if (!c || c.max > WALK_TRI_DEG) c = crossing(t, slopes, isl.from, isl.to, slope, false, RAMP_CELLS);
      if (!c || c.max > WALK_TRI_DEG) continue;
      for (const k of c.cells) t.ramp[k] = 1;
      ramped += c.cells.length;
    }
  }
  if (!ramped) return first;
  const again = buildRounds(id, t, places, lifts, hand, slope);
  again.report.ramps = ramped;
  return again;
}

function buildRounds(id: string, t: Terrain, places: readonly Place[], lifts: readonly Lift[], hand: readonly HandLink[], slope: number): { grid: WalkGrid; report: ZoneReport } {
  let seed: Uint8Array | undefined;
  let firstRep: ZoneReport | undefined;
  for (let round = 0; ; round++) {
    const built = buildOnce(id, t, places, lifts, hand, slope, seed);
    firstRep ??= built.report;
    const g = built.grid;
    const kept = new Uint8Array(t.rows * t.cols);
    let changed = false;
    for (let k = 0; k < kept.length; k++) {
      kept[k] = bit(g.pass, k) || (g.floors ?? []).some((fl) => bit(fl, k)) ? 1 : 0;
      if (seed && seed[k] !== kept[k]) changed = true;
    }
    if (round >= 6 || (seed && !changed)) return { grid: g, report: { ...built.report, dropped: firstRep.dropped } };
    seed = kept;
  }
}

function buildOnce(id: string, t: Terrain, places: readonly Place[], lifts: readonly Lift[], hand: readonly HandLink[], slope: number, seed?: Uint8Array): { grid: WalkGrid; report: ZoneReport } {
  const f: Frame = { rows: t.rows, cols: t.cols, x0: t.x0, y0: t.y0 };
  const n = t.rows * t.cols;
  const pass = new Uint8Array(n);
  const ground = (k: number): boolean => (t.cls[k] === WATER && !t.fatigue[k]) || (t.cls[k] === LAND && (t.slope[k] <= slope || t.ramp[k] === 1));
  const grounded = new Uint8Array(n);
  for (let k = 0; k < n; k++) {
    grounded[k] = ground(k) ? 1 : 0;
    pass[k] = (t.deck[k] || grounded[k]) && (!seed || seed[k]) ? 1 : 0;
  }

  // The levels (#321): the terrain's ground under a cell and each floor over it are nodes, joined to a neighbour's when a walker can step between their heights.
  let lv = levelGraph(f, grounded, t.surface, t.levels, pass);
  const exists = (v: number): boolean => (v < n ? grounded[v] === 1 : true);
  let sizes = new Map<number, number>();
  const measure = (): void => {
    sizes = new Map();
    for (let v = 0; v < lv.nodes; v++) if (exists(v)) sizes.set(find(lv, v), (sizes.get(find(lv, v)) ?? 0) + 1);
  };
  const alive = (v: number): boolean => exists(v) && (sizes.get(find(lv, v)) ?? 0) >= MIN_CELLS;
  const aliveAt = (k: number): number[] => nodesOf(lv, k).filter(alive);
  // The pockets: pieces of fewer than `MIN_CELLS` nodes are dropped. Their cells stop being corners a walker squeezes past, so the graph is made again without them (the sim's
  // search reads the corners of the final plane).
  let pockets = 0;
  let pocketCells = 0;
  for (let round = 0; round < 12; round++) {
    measure();
    for (const sz of sizes.values()) if (sz < MIN_CELLS) {
      pockets++;
      pocketCells += sz;
    }
    let cleared = 0;
    for (let k = 0; k < n; k++) if (pass[k] && !aliveAt(k).length) {
      pass[k] = 0;
      cleared++;
    }
    if (!cleared) break;
    lv = levelGraph(f, grounded, t.surface, t.levels, pass);
  }
  const mid = (v: number): number => (lv.lo[v] + lv.hi[v]) / 2;

  // The links, as nodes of the graph (turned into the file's node ids at the end): the lifts the dump places in this zone, then the hand-authored ones; each joins two pieces.
  const links: Array<{ a: number; b: number; ms: number; kind: WalkLink['kind'] }> = [];
  /** The nearest cell with a live node (at the height of `z`, within `LIFT_Z`, when given), and that node. */
  const nodeNear = (x: number, y: number, max: number, z?: number): number | null => {
    const [r, c] = cellOf(f, x, y);
    const pick = (k: number): number => {
      let best = -1;
      let bestGap = Infinity;
      for (const v of aliveAt(k)) {
        const gap = z === undefined ? 0 : Math.max(0, lv.lo[v] - z, z - lv.hi[v]);
        if (gap < bestGap && (z === undefined || gap <= LIFT_Z)) {
          best = v;
          bestGap = gap;
        }
      }
      return best;
    };
    const near = nearestCell(f, (k) => pick(k) >= 0, r, c, max);
    return near ? pick(near.k) : null;
  };
  for (const l of lifts) {
    const ends = [l.top, l.bottom].map((p) => (inside(f, ...cellOf(f, p[0], p[1])) ? nodeNear(p[0], p[1], LIFT_CELLS, p[2]) : null));
    // A lift is a link whether or not a way round joins its two platforms: the search takes it when it is quicker (#321).
    if (ends[0] === null || ends[1] === null) continue;
    // The ride: the straight distance between the platforms at the walk's speed (the dump has no lift speed).
    const dz = l.top[2] - l.bottom[2];
    const dx = l.top[0] - l.bottom[0];
    const dy = l.top[1] - l.bottom[1];
    links.push({ a: ends[0], b: ends[1], ms: ridesAt(Math.sqrt(dx * dx + dy * dy + dz * dz)), kind: 'lift' });
    union(lv, ends[0], ends[1]);
  }
  for (const h of hand) {
    if (!h.why) throw new Error(`${id}: a link of links.json (${h.from} to ${h.to}) says nothing of why it is real`);
    const a = nodeNear(h.from[0], h.from[1], 12, h.fromZ);
    const b = nodeNear(h.to[0], h.to[1], 12, h.toZ);
    if (a === null || b === null) throw new Error(`${id}: a link of links.json (${h.from} to ${h.to}) has no passable cell within 50 yards of an end`);
    const [ax, ay] = centreOf(f, lv.cell[a]);
    const [bx, by] = centreOf(f, lv.cell[b]);
    links.push({ a, b, ms: h.ms ?? ridesAt(Math.sqrt((ax - bx) ** 2 + (ay - by) ** 2)), kind: 'hand' });
    union(lv, a, b);
  }

  // The places' pieces: each place votes for the pieces of the nodes of the nearest passable cell within 25 yards (the one at the height of its spawn when the dump has it, else every one).
  const votes = new Map<number, number>();
  const nodeFor = (p: Place, k: number): number[] => {
    const ns = aliveAt(k);
    if (p.z === undefined || ns.length < 2) return ns;
    return [ns.reduce((best, v) => (Math.abs(mid(v) - p.z!) < Math.abs(mid(best) - p.z!) ? v : best))];
  };
  const placeAt = places.map((p) => {
    const centre = ((): number[] => {
      const [r, c] = cellOf(f, p.x, p.y);
      const near = nearestCell(f, (k) => aliveAt(k).length > 0, r, c, NEAR_CELLS);
      return near ? nodeFor(p, near.k) : [];
    })();
    // A place that is the centre of a cluster of spawns stands on none of them: the pieces its nearest spawn stands on count as well, for a monster or a node (the cluster's
    // own, of the same name) and for any other place when that spawn is more than `UNDER` yards under the terrain (a hive, a tunnel, a cave: the centre falls on the hill above).
    const sp = p.spawn;
    let nodes = centre;
    if (sp && p.z === undefined) {
      const [sr, sc] = cellOf(f, sp.x, sp.y);
      if (inside(f, sr, sc) && (p.kind === 'mob' || p.kind === 'node' || t.surface[sr * f.cols + sc] - sp.z > UNDER)) {
        const near = nearestCell(f, (k) => aliveAt(k).length > 0, sr, sc, NEAR_CELLS);
        if (near) nodes = [...centre, ...nodeFor({ ...p, z: sp.z }, near.k)];
      }
    }
    const roots = [...new Set(nodes.map((v) => find(lv, v)))];
    for (const root of roots) votes.set(root, (votes.get(root) ?? 0) + 1);
    return { p, roots, nodes };
  });
  const main = [...votes.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0] ?? 0;
  if (!votes.size) throw new Error(`${id}: no component holds a place`);

  // The islands that hold a place: one link each to the nearest main cell (a multi-source sweep from the main land, 8 neighbours).
  const islands: Island[] = [];
  const holding = new Map<number, Place[]>();
  for (const { p, roots } of placeAt) {
    if (roots.some((r) => find(lv, r) === find(lv, main))) continue;
    for (const root of roots) (holding.get(root) ?? holding.set(root, []).get(root)!).push(p);
  }
  if (holding.size) {
    const dist = new Int32Array(n).fill(-1);
    const origin = new Int32Array(n);
    const queue = new Int32Array(n);
    let qh = 0;
    let qt = 0;
    for (let k = 0; k < n; k++) if (aliveAt(k).some((v) => find(lv, v) === find(lv, main))) {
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
      if (find(lv, root) === find(lv, main)) continue;
      let best = -1;
      let bestNode = -1;
      let cells = 0;
      for (let v = 0; v < lv.nodes; v++) {
        if (!alive(v) || find(lv, v) !== find(lv, root)) continue;
        cells++;
        const k = lv.cell[v];
        if (dist[k] >= 0 && (best < 0 || dist[k] < dist[best])) {
          best = k;
          bestNode = v;
        }
      }
      if (best < 0) continue;
      const [ax, ay] = centreOf(f, best);
      const [bx, by] = centreOf(f, origin[best]);
      const yards = Math.sqrt((ax - bx) ** 2 + (ay - by) ** 2);
      const target = aliveAt(origin[best]).find((v) => find(lv, v) === find(lv, main))!;
      links.push({ a: bestNode, b: target, ms: ridesAt(yards), kind: 'auto' });
      union(lv, root, main);
      islands.push({ cells, places: what.length, example: what[0].what, spots: what.slice(0, 40).map((q) => ({ kind: q.kind, what: q.what, x: Math.round(q.x), y: Math.round(q.y) })), from: [Math.round(ax), Math.round(ay)], to: [Math.round(bx), Math.round(by)], yards: Math.round(yards) });
    }
  }
  const mainRoot = find(lv, main);
  const inMain = (v: number): boolean => alive(v) && find(lv, v) === mainRoot;


  // The layers. The ground (and the floors at its height) is the first. A floor that is not at its cell's ground height, or has no ground, belongs to a surface: floors
  // joined by steps of heights, one piece. A surface has a layer of its own, and two surfaces that share a cell or touch in the plan are on two layers, so that the
  // plane never joins what no step of heights joins (a mesa's top and the pad at its foot, a bridge and the road under it, a ceiling and its floor).
  const lay0 = new Uint8Array(n);
  const hasMerged = new Uint8Array(n);
  const floorsAt: number[][] = Array.from({ length: n }, () => []);
  for (let k = 0; k < n; k++) {
    const ns = nodesOf(lv, k).filter(inMain);
    if (!ns.length) continue;
    lay0[k] = lv.ground[k] && inMain(k) ? 1 : 0;
    for (const v of ns) {
      if (v < n) continue;
      if (lv.merged[v - n]) hasMerged[k] = 1;
      else floorsAt[k].push(v);
    }
  }
  const surf = new Map<number, number>();
  const sroot = (v: number): number => {
    let r = v;
    while (surf.get(r) !== r) r = surf.get(r)!;
    while (surf.get(v) !== r) {
      const next = surf.get(v)!;
      surf.set(v, r);
      v = next;
    }
    return r;
  };
  for (let k = 0; k < n; k++) for (const v of floorsAt[k]) surf.set(v, v);
  for (let r = 0; r < f.rows; r++) {
    for (let c = 0; c < f.cols; c++) {
      const k = r * f.cols + c;
      if (!floorsAt[k].length) continue;
      for (const [dr, dc] of [[0, 1], [1, -1], [1, 0], [1, 1]]) {
        const rr = r + dr;
        const cc = c + dc;
        if (rr >= f.rows || cc < 0 || cc >= f.cols) continue;
        for (const v of floorsAt[rr * f.cols + cc]) for (const u of floorsAt[k]) if (canStep(lv, u, v, !!(dr && dc))) surf.set(sroot(u), sroot(v));
      }
    }
  }
  // The surfaces, biggest first, each on the lowest layer none of its neighbours (a surface sharing a cell with it or beside it) has.
  const members = new Map<number, number[]>();
  for (const v of surf.keys()) (members.get(sroot(v)) ?? members.set(sroot(v), []).get(sroot(v))!).push(v);
  const conflicts = new Map<number, Set<number>>();
  const clash = (a: number, b: number): void => {
    if (a === b) return;
    (conflicts.get(a) ?? conflicts.set(a, new Set()).get(a)!).add(b);
    (conflicts.get(b) ?? conflicts.set(b, new Set()).get(b)!).add(a);
  };
  for (let r = 0; r < f.rows; r++) {
    for (let c = 0; c < f.cols; c++) {
      const k = r * f.cols + c;
      const here = floorsAt[k];
      if (!here.length) continue;
      for (const u of here) for (const v of here) clash(sroot(u), sroot(v));
      for (const [dr, dc] of [[0, 1], [1, -1], [1, 0], [1, 1]]) {
        const rr = r + dr;
        const cc = c + dc;
        if (rr >= f.rows || cc < 0 || cc >= f.cols) continue;
        for (const v of floorsAt[rr * f.cols + cc]) for (const u of here) clash(sroot(u), sroot(v));
      }
    }
  }
  const layerOf = new Map<number, number>();
  let droppedCells = 0;
  let layers = 0;
  for (const [root, nodes] of [...members.entries()].sort((a, b) => b[1].length - a[1].length || a[0] - b[0])) {
    const taken = new Set([...(conflicts.get(root) ?? [])].map((o) => layerOf.get(o)));
    let l = 1;
    while (taken.has(l)) l++;
    if (l > MAX_LAYERS) {
      droppedCells += nodes.length;
      continue;
    }
    layerOf.set(root, l);
    layers = Math.max(layers, l);
  }
  const floorLayer = (v: number): number => layerOf.get(sroot(v)) ?? 0;
  const planes = Array.from({ length: layers }, () => new Uint8Array(n));
  let floorNodes = 0;
  let overGround = 0;
  for (let k = 0; k < n; k++) {
    let any = false;
    for (const v of floorsAt[k]) {
      const l = floorLayer(v);
      if (!l) continue;
      planes[l - 1][k] = 1;
      floorNodes++;
      any = true;
    }
    if (any && lay0[k]) overGround++;
  }
  const occupied = (k: number): boolean => lay0[k] === 1 || planes.some((q) => q[k] === 1);
  const anyPass = occupied;
  // A node of the graph as the file names it (`layer * n + cell`); -1 for one the file has dropped.
  const idOf = (v: number): number => {
    const k = lv.cell[v];
    if (v < n || lv.merged[v - n]) return lay0[k] ? k : -1;
    return floorLayer(v) ? floorLayer(v) * n + k : lay0[k] ? k : -1;
  };
  const out: WalkLink[] = [];
  for (const l of links) {
    const a = idOf(l.a);
    const b = idOf(l.b);
    if (a >= 0 && b >= 0) out.push({ a, b, ms: l.ms, kind: l.kind });
  }
  const nLifts = out.filter((l) => l.kind === 'lift').length;
  const nHand = out.filter((l) => l.kind === 'hand').length;

  // The steps: a floor node steps to the ground cell beside it when a walker can climb between their heights.
  const steps: Array<{ node: number; mask: number }> = [];
  let stepCount = 0;
  for (let r = 0; r < f.rows; r++) {
    for (let c = 0; c < f.cols; c++) {
      const k = r * f.cols + c;
      for (const v of floorsAt[k]) {
        const l = floorLayer(v);
        if (!l) continue;
        let mask = 0;
        STEP_DIRS.forEach(([dr, dc], d) => {
          const rr = r + dr;
          const cc = c + dc;
          if (!inside(f, rr, cc)) return;
          const nk = rr * f.cols + cc;
          const diag = !!(dr && dc);
          if (diag && !(anyPass(r * f.cols + cc) && anyPass(rr * f.cols + c))) return;
          if (lay0[nk] && canStep(lv, v, nk, diag)) {
            mask |= 1 << d;
            stepCount++;
          }
        });
        if (mask) steps.push({ node: l * n + k, mask });
      }
    }
  }

  // Only the main land stays passable (a cell the hero cannot walk to is a cell no path crosses): the cells with a ground or a floor of the main piece.
  let kept = 0;
  let wet = 0;
  let decked = 0;
  for (let k = 0; k < n; k++) {
    pass[k] = lay0[k];
    if (!anyPass(k)) continue;
    kept++;
    if (t.deck[k] && !ground(k)) decked++;
    if (lay0[k] && t.cls[k] === WATER && !hasMerged[k]) wet++;
  }
  const water = new Uint8Array(n);
  for (let k = 0; k < n; k++) if (lay0[k] && t.cls[k] === WATER && !hasMerged[k]) water[k] = 1;
  // Where a place stands, on a cell with several layers: the layer whose height is nearest its spawn's, when it is not the lowest.
  const prefs: Array<{ cell: number; layer: number }> = [];
  const seen = new Set<number>();
  for (const { p } of placeAt) {
    if (p.z === undefined) continue;
    const [r, c] = cellOf(f, p.x, p.y);
    const near = nearestCell(f, anyPass, r, c, NEAR_CELLS);
    if (!near || seen.has(near.k)) continue;
    const cands: Array<{ layer: number; h: number }> = [];
    if (lay0[near.k]) cands.push({ layer: 0, h: t.surface[near.k] });
    for (const v of floorsAt[near.k]) if (floorLayer(v)) cands.push({ layer: floorLayer(v), h: mid(v) });
    if (cands.length < 2) continue;
    cands.sort((a, b) => a.layer - b.layer);
    const best = cands.reduce((m, q) => (Math.abs(q.h - p.z!) < Math.abs(m.h - p.z!) ? q : m));
    if (best.layer !== cands[0].layer) {
      prefs.push({ cell: near.k, layer: best.layer });
      seen.add(near.k);
    }
  }
  const upAt = (k: number): boolean => planes.some((q) => q[k] === 1);

  // Where the places stand, now: on a passable cell, within 25 yards of one, or farther.
  const rep = { total: 0, onMain: 0, within25: 0, far: 0, farthest: 0, wet: 0 };
  const quest = { total: 0, onMain: 0, within25: 0, far: 0 };
  const maxFar = Math.max(f.rows, f.cols);
  for (const { p } of placeAt) {
    const [r, c] = cellOf(f, p.x, p.y);
    const on = inside(f, r, c) && anyPass(r * f.cols + c);
    if (on && water[r * f.cols + c] && !upAt(r * f.cols + c)) rep.wet++;
    const near = on ? null : nearestCell(f, anyPass, r, c, NEAR_CELLS);
    const far = on || near ? null : nearestCell(f, anyPass, r, c, maxFar);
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
  for (let k = 0; k < n; k++) dry[k] = anyPass(k) && !(water[k] && !upAt(k)) ? 1 : 0;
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
  const grid: WalkGrid = { rows: f.rows, cols: f.cols, x0: f.x0, y0: f.y0, pass: packPlane(lay0), water: packPlane(water), floors: planes.map(packPlane), steps, prefs, links: out };
  return { grid, report: { id, rows: f.rows, cols: f.cols, tiles: t.tiles, missingTiles: t.missing, passable: kept, water: wet, fatigue: t.fatigue.reduce((s, v, k) => s + (v && t.cls[k] === WATER ? 1 : 0), 0), decked, dropped: { pockets, cells: pocketCells }, lifts: nLifts, hand: nHand, islands, places: rep, landPockets, levels: { floors: floorNodes, layers, both: overGround, steps: stepCount, dropped: droppedCells }, quests: quest } };
}
