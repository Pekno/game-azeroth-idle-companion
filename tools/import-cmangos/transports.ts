import type { TransportDef, TransportDock } from '../../src/content/types.ts';
import type { Table as ClientTable } from '../lib/item-icons.ts';
import type { Cols } from './cols.ts';

/*
 * The boats and zeppelins between the continents and the zones (issue #306, 2026-12-09): Classic's own MO_TRANSPORT game objects, written into the
 * world as `transports` so that a trip to another zone can ride the real one (its side's dock, the real crossing time, and, from #307, the real wait).
 * Nothing in `src/sim` reads them yet. The rules, and where each number comes from, are in docs/content/transports.md.
 *
 * Sources: the dump's `transports` (entry, name, period in ms: the whole cycle, both stops included) and `gameobject_template` type 15 (data0 = the TaxiPath
 * id, data1 = the speed in yards a second, data2 = the acceleration), the client's TaxiPathNode.csv (the path's nodes: position, continent, Flags 1 teleport and
 * 2 stop, Delay = the stop's seconds) and TaxiNodes.csv (the flight nodes, whose Flags say which side sees them: the docks' sides).
 * Pure: called by build.ts once the zones have their extents.
 */

/** The game object type of a boat or a zeppelin. */
export const GAMEOBJECT_MO_TRANSPORT = 15;
/** gameobject_template.displayId of the boats and of the zeppelins (the dump's own: 3015 « Moonspray », 3031 « Zeppelin »). */
const DISPLAY_KIND: Readonly<Record<number, TransportDef['kind']>> = { 3015: 'ship', 3031: 'zeppelin' };
/** A flight node counts for a dock when it stands within this many yards of it (the farthest of the 16 docks' nearest node is 495 yd: Undercity's). */
export const DOCK_NODE_RANGE = 600;
/** How far the path's own cycle (the core's spline timing, ported here with a numeric spline length) may lie from the dump's period, in seconds. */
export const PERIOD_TOLERANCE_S = 5;
/** Two stops closer than this many seconds of running are one stop. */
const MERGE_RUN_S = 0.5;

type Side = 'alliance' | 'horde';

export interface TransportsInput {
  /** gameobject_template and the dump's `transports`. */
  templates: Cols;
  transports: Cols;
  /** TaxiPathNode.csv and TaxiNodes.csv. */
  pathNodes: ClientTable;
  taxi: ClientTable;
  /** The zone (its AreaTable id) whose box holds a point of a continent, or null. */
  zoneOf: (map: number, x: number, y: number) => number | null;
}

/** A zone for the dock rule: its box and the places its towns stand at (inns, flight masters, vendors, graveyards). */
export interface DockZone {
  id: number;
  map: number;
  box: readonly [number, number, number, number];
  spots: ReadonlyArray<readonly [number, number]>;
}

/**
 * The zone a ship's stop lies in (#329). The boxes of the zones overlap (Durotar's holds Ratchet, which is the Barrens'), so a point in several of them is the zone whose
 * own town stands nearest to it: the nearest of its inns, flight masters, vendors and graveyards (the dump's, put in the zone by the importer from the client's areas).
 * The importer's spawn labels are no guide there: six creatures round Ratchet's dock carry Durotar's label, and the nearest one of them won the ordinary rule.
 */
export function dockZone(zones: readonly DockZone[], map: number, x: number, y: number): number | null {
  const holds = zones.filter((z) => z.map === map && x >= z.box[0] && x <= z.box[2] && y >= z.box[1] && y <= z.box[3]);
  if (holds.length <= 1) return holds[0]?.id ?? null;
  let best: [number, number] | null = null;
  for (const z of holds) for (const [sx, sy] of z.spots) {
    const d = Math.hypot(sx - x, sy - y);
    if (!best || d < best[1]) best = [z.id, d];
  }
  return best ? best[0] : holds[0].id;
}

export interface TransportsReport {
  /** One line each: what was kept, what was left out and why. */
  summary: string[];
}

interface PathNode {
  i: number;
  map: number;
  x: number;
  y: number;
  z: number;
  flags: number;
  delay: number;
}

const round = (n: number): number => Math.round(n);

/** The 3-D length of the Catmull-Rom spline through the points between control `k` and `k + 1` (the ends mirrored), as the core's own splines are. */
export function splineLength(p: readonly number[][], k: number): number {
  const at = (j: number): number[] => (j < 0 ? p[0].map((v, d) => 2 * v - p[1][d]) : j >= p.length ? p[p.length - 1].map((v, d) => 2 * v - p[p.length - 2][d]) : p[j]);
  const [p0, p1, p2, p3] = [at(k - 1), at(k), at(k + 1), at(k + 2)];
  const STEPS = 64;
  let prev = p1;
  let len = 0;
  for (let s = 1; s <= STEPS; s++) {
    const t = s / STEPS;
    const t2 = t * t;
    const t3 = t2 * t;
    const q = p1.map((_, d) => 0.5 * (2 * p1[d] + (-p0[d] + p2[d]) * t + (2 * p0[d] - 5 * p1[d] + 4 * p2[d] - p3[d]) * t2 + (-p0[d] + 3 * p1[d] - 3 * p2[d] + p3[d]) * t3));
    len += Math.hypot(...q.map((v, d) => v - prev[d]));
    prev = q;
  }
  return len;
}

/** Seconds to cover `dist` yards from rest to rest at `speed` yd/s with the acceleration `accel` (the core's `TimeTo` summed over a stop-to-stop run). */
export function runSeconds(dist: number, speed: number, accel: number): number {
  const accelDist = (0.5 * speed * speed) / accel;
  return dist < 2 * accelDist ? 2 * Math.sqrt(dist / accel) : dist / speed + speed / accel;
}

/** The core's `TimeTo` of a key frame `since` yards after the last stop and `until` yards before the next: the seconds still to run. */
export function remainingSeconds(since: number, until: number, speed: number, accel: number): number {
  const accelDist = (0.5 * speed * speed) / accel;
  const total = since + until;
  if (total < 2 * accelDist) return since < until ? 2 * Math.sqrt(total / accel) - Math.sqrt((2 * since) / accel) : Math.sqrt((2 * until) / accel);
  if (since < accelDist) return total / speed + speed / accel - Math.sqrt((2 * since) / accel);
  if (until < accelDist) return Math.sqrt((2 * until) / accel);
  return until / speed + (0.5 * speed) / accel;
}

/**
 * One path's stops: the key frames the core keeps (nodes 1 .. n - 2; a node with the teleport flag, or the last of its continent, and the node after it, are
 * dropped and a jump joins the frames around them), the run of each stop-to-stop leg (the last leg wraps from the last stop through the jump to the first), and
 * the times in the cycle, in seconds from the first key frame.
 */
export function pathTimeline(nodes: readonly PathNode[], speed: number, accel: number): { stops: Array<{ node: PathNode; arrive: number; depart: number }>; cycle: number } {
  type Frame = { node: PathNode; jump: boolean; dist: number };
  const frames: Frame[] = [];
  let skip = false;
  for (let i = 1; i < nodes.length - 1; i++) {
    if (skip) {
      skip = false;
      continue;
    }
    const n = nodes[i];
    if ((n.flags & 1) !== 0 || n.map !== nodes[i + 1].map) {
      frames[frames.length - 1].jump = true;
      skip = true;
    } else frames.push({ node: n, jump: false, dist: 0 });
  }
  if (!frames.length) throw new Error('a path with no key frame');
  frames[frames.length - 1].jump = true;
  // Each frame's distance from the one before it, on a spline of its own for each stretch between jumps.
  let start = 0;
  for (let i = 1; i <= frames.length; i++) {
    if (i === frames.length || frames[i - 1].jump) {
      const pts = frames.slice(start, i).map((f) => [f.node.x, f.node.y, f.node.z]);
      for (let j = 1; j < pts.length; j++) frames[start + j].dist = splineLength(pts, j - 1);
      start = i;
    }
  }
  const isStop = (f: Frame): boolean => (f.node.flags & 2) !== 0 && f.node.delay > 0;
  const stopIdx = frames.flatMap((f, i) => (isStop(f) ? [i] : []));
  if (stopIdx.length < 2) throw new Error(`a path with ${stopIdx.length} stop(s)`);
  // The legs: from each stop to the next, the last one wrapping round the jump to the first.
  const runs: number[] = [];
  for (let s = 0; s < stopIdx.length; s++) {
    const from = stopIdx[s];
    const to = stopIdx[(s + 1) % stopIdx.length];
    let d = 0;
    for (let k = (from + 1) % frames.length; ; k = (k + 1) % frames.length) {
      d += frames[k].dist;
      if (k === to) break;
    }
    runs.push(runSeconds(d, speed, accel));
  }
  // The cycle starts at the first key frame (reached by the jump), which is already `since` yards into the last leg; the first stop is reached when that leg is over.
  let since = 0;
  for (let k = stopIdx[stopIdx.length - 1] + 1; k < frames.length; k++) since += frames[k].dist;
  let until = 0;
  for (let k = 1; k <= stopIdx[0]; k++) until += frames[k].dist;
  const tail = remainingSeconds(since, until, speed, accel);
  type Stop = { node: PathNode; arrive: number; depart: number };
  let stops: Stop[] = [];
  let t = tail;
  for (let s = 0; s < stopIdx.length; s++) {
    const node = frames[stopIdx[s]].node;
    stops.push({ node, arrive: t, depart: t + node.delay });
    t += node.delay + runs[s];
  }
  const cycle = runs.reduce((a, b) => a + b, 0) + stops.reduce((a, s) => a + (s.depart - s.arrive), 0);
  // Two stops with no run between them are one stop (the Feathermoon ferry stops 30 s at the end of its path and 30 s at the start of the next: 60 s at one dock).
  let first = 0;
  for (let k = 0; k < stops.length && stops.length > 2; ) {
    if (runs[k] >= MERGE_RUN_S) {
      k++;
      continue;
    }
    const next = (k + 1) % stops.length;
    const wraps = next < k;
    stops[k] = { node: stops[k].node, arrive: stops[k].arrive, depart: stops[next].depart + (wraps ? cycle : 0) };
    runs[k] = runs[next];
    stops.splice(next, 1);
    runs.splice(next, 1);
    if (wraps) first = stops.length - 1;
    else if (next < first) first--;
    k = 0;
  }
  // The cycle's origin: the first stop's arrival (the Feathermoon dock merged round the path's end opens the cycle).
  stops = [...stops.slice(first), ...stops.slice(0, first)];
  const origin = stops[0].arrive;
  stops = stops.map((p) => {
    const arrive = (((p.arrive - origin) % cycle) + cycle) % cycle;
    return { node: p.node, arrive, depart: arrive + (p.depart - p.arrive) };
  });
  return { stops, cycle };
}

export function planTransports(input: TransportsInput): { transports: TransportDef[]; report: TransportsReport } {
  const { templates, transports, pathNodes, taxi, zoneOf } = input;
  const summary: string[] = [];
  const need = (t: Cols, cols: string[], what: string): void => {
    for (const c of cols) if (!t.has(c)) throw new Error(`transports: ${what} has no ${c} column`);
  };
  need(templates, ['entry', 'type', 'displayId', 'name', 'data0', 'data1', 'data2'], 'gameobject_template');
  need(transports, ['entry', 'name', 'period'], 'transports');
  for (const c of ['PathID', 'NodeIndex', 'Loc', 'ContinentID', 'Flags', 'Delay']) if (!pathNodes.columns.includes(c)) throw new Error(`transports: TaxiPathNode.csv has no ${c} column`);
  for (const c of ['ID', 'Name_lang', 'Pos', 'ContinentID', 'Flags']) if (!taxi.columns.includes(c)) throw new Error(`transports: TaxiNodes.csv has no ${c} column`);

  const byPath = new Map<number, PathNode[]>();
  for (const r of pathNodes.rows) {
    const [x, y, z] = r.Loc.split(',').map(Number);
    const n: PathNode = { i: Number(r.NodeIndex), map: Number(r.ContinentID), x, y, z, flags: Number(r.Flags), delay: Number(r.Delay) };
    if (![n.i, n.map, x, y, z, n.flags, n.delay].every(Number.isFinite)) throw new Error(`transports: TaxiPathNode.csv row ${r.ID} has a value that isn't a number`);
    const list = byPath.get(Number(r.PathID)) ?? [];
    list.push(n);
    byPath.set(Number(r.PathID), list);
  }
  for (const list of byPath.values()) list.sort((a, b) => a.i - b.i);

  // The flight nodes a side sees (Flags 1 the Alliance, 2 the Horde; 0 never: the transports' own nodes, the test nodes).
  const flightNodes = taxi.rows.flatMap((r) => {
    const flags = Number(r.Flags);
    const map = Number(r.ContinentID);
    const [x, y] = r.Pos.split(',').map(Number);
    return (flags & 3) !== 0 && (map === 0 || map === 1) ? [{ name: r.Name_lang, map, x, y, sides: [...((flags & 1) !== 0 ? ['alliance' as Side] : []), ...((flags & 2) !== 0 ? ['horde' as Side] : [])] }] : [];
  });

  const out: TransportDef[] = [];
  for (const row of [...transports.rows].sort((a, b) => transports.num(a, 'entry') - transports.num(b, 'entry'))) {
    const entry = transports.num(row, 'entry');
    const name = transports.str(row, 'name');
    const period = transports.num(row, 'period');
    const tpl = templates.rows.find((r) => templates.num(r, 'entry') === entry);
    if (!tpl) throw new Error(`transports: transport ${entry} "${name}" has no gameobject_template row`);
    if (templates.num(tpl, 'type') !== GAMEOBJECT_MO_TRANSPORT) throw new Error(`transports: transport ${entry} "${name}" is not a type ${GAMEOBJECT_MO_TRANSPORT} game object`);
    const path = byPath.get(templates.num(tpl, 'data0'));
    if (!path) throw new Error(`transports: transport ${entry} "${name}" has no path ${templates.num(tpl, 'data0')} in TaxiPathNode.csv`);
    if (path.some((n) => n.map !== 0 && n.map !== 1)) {
      summary.push(`left out: ${entry} "${name}": its path leaves the two continents (map ${[...new Set(path.map((n) => n.map))].join(', ')}), it is no crossing`);
      continue;
    }
    if (path.filter((n) => (n.flags & 2) !== 0 && n.delay > 0).length < 2) {
      summary.push(`left out: ${entry} "${name}": its path has ${path.filter((n) => (n.flags & 2) !== 0 && n.delay > 0).length} stop(s), it docks nowhere (Naxxramas floats over the Plaguelands)`);
      continue;
    }
    const kind = DISPLAY_KIND[templates.num(tpl, 'displayId')];
    if (!kind) throw new Error(`transports: transport ${entry} "${name}" wears display ${templates.num(tpl, 'displayId')}, neither a boat (3015) nor a zeppelin (3031)`);
    const speed = templates.num(tpl, 'data1');
    const accel = templates.num(tpl, 'data2');
    if (!(speed > 0 && accel > 0)) throw new Error(`transports: transport ${entry} "${name}" has no speed or acceleration`);
    const tl = pathTimeline(path, speed, accel);
    if (tl.stops.length !== 2) throw new Error(`transports: transport ${entry} "${name}" has ${tl.stops.length} stops: a crossing has two`);
    const periodS = period / 1000;
    if (Math.abs(tl.cycle - periodS) > PERIOD_TOLERANCE_S) throw new Error(`transports: transport ${entry} "${name}": its path takes ${tl.cycle.toFixed(1)} s, not the dump's period ${periodS} s (more than ${PERIOD_TOLERANCE_S} s apart)`);

    // The docks: where each stop is, the zone whose box holds it, the sides of the flight nodes about it, its name.
    const docks = tl.stops.map(({ node, arrive, depart }) => {
      const zone = zoneOf(node.map, node.x, node.y);
      const near = flightNodes.filter((f) => f.map === node.map && Math.hypot(f.x - node.x, f.y - node.y) <= DOCK_NODE_RANGE).sort((a, b) => Math.hypot(a.x - node.x, a.y - node.y) - Math.hypot(b.x - node.x, b.y - node.y));
      const dock = { node, arrive, depart, zone, near, sides: new Set(near.flatMap((f) => f.sides)) };
      return dock;
    });
    // The transport's side: the sides both docks have a flight node for (both docks of a neutral crossing see both).
    // A dock with no flight node near (the Forgotten Coast's) gives no vote; one with none at either dock is an error.
    const voting = docks.filter((d) => d.near.length);
    const sides = voting.length ? (['alliance', 'horde'] as Side[]).filter((s) => voting.every((d) => d.sides.has(s))) : [];
    if (!sides.length) throw new Error(`transports: transport ${entry} "${name}": no side has a flight node at every dock that has one`);

    // Their names: the dump's "A and B", each part to the dock whose nearest flight node's name shares a word with it, else to the dock left.
    const parts = name.split(' and ').map((s) => s.trim());
    if (parts.length !== 2) throw new Error(`transports: transport ${entry} "${name}" is not named "A and B"`);
    const words = (s: string): Set<string> => new Set(s.toLowerCase().replace(/[,]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && w !== 'base' && w !== 'camp'));
    const shares = (a: string, b: string): boolean => [...words(a)].some((w) => words(b).has(w));
    const dockNames: Array<string | null> = docks.map((d) => (d.near.length ? parts.find((p) => shares(p, d.near[0].name)) : undefined) ?? null);
    if (dockNames[0] === null && dockNames[1] !== null) dockNames[0] = parts.find((p) => p !== dockNames[1]) ?? null;
    if (dockNames[1] === null && dockNames[0] !== null) dockNames[1] = parts.find((p) => p !== dockNames[0]) ?? null;
    if (dockNames[0] === null || dockNames[1] === null || dockNames[0] === dockNames[1]) throw new Error(`transports: transport ${entry} "${name}": cannot tell which dock is which part of its name`);

    const ms = (s: number): number => Math.round(s * 1000);
    const dockDefs = docks.map((d, k): TransportDock => ({
      name: dockNames[k]!,
      ...(d.zone !== null ? { zone: `zone:${d.zone}` } : {}),
      map: d.node.map,
      at: [round(d.node.x), round(d.node.y)],
      arriveMs: ms(d.arrive),
      departMs: ms(d.depart),
    })) as [TransportDock, TransportDock];
    const def: TransportDef = {
      id: `transport:${entry}`,
      name,
      kind,
      ...(sides.length === 1 ? { side: sides[0] } : {}),
      periodMs: period,
      speed,
      accel,
      docks: dockDefs,
      rideMs: [ms(tl.stops[1].arrive - tl.stops[0].depart), ms(periodS - tl.stops[1].depart)],
    };
    out.push(def);
    summary.push(
      `${def.id} "${name}" (${kind}, path ${templates.num(tpl, 'data0')}, ${speed} yd/s, accel ${accel}): ${dockDefs[0].name} ${dockDefs[0].zone ?? `map ${dockDefs[0].map}`} (${dockDefs[0].at.join(', ')}) <-> ${dockDefs[1].name} ${dockDefs[1].zone ?? `map ${dockDefs[1].map}`} (${dockDefs[1].at.join(', ')}); ` +
        `side ${sides.join('+')} (nodes ${docks.map((d) => d.near.map((f) => f.name).join(' / ') || 'none').join(' | ')}); ride ${(def.rideMs[0] / 1000).toFixed(1)} s there, ${(def.rideMs[1] / 1000).toFixed(1)} s back, stops ${dockDefs.map((d) => `${((d.departMs - d.arriveMs) / 1000).toFixed(0)} s`).join(" and ")}, ` +
        `cycle by the path ${tl.cycle.toFixed(1)} s of the period ${periodS} s (idle ${(periodS - tl.cycle).toFixed(1)} s)`,
    );
  }
  return { transports: out, report: { summary } };
}

/** The length in yards of the Catmull-Rom spline through the points `from` to `to` inclusive of a path (the points before and after them are its control points, the path's own ends mirrored): the core's spline for a path of nodes. */
export function splineLengthBetween(points: readonly number[][], from: number, to: number): number {
  let len = 0;
  for (let k = from; k < to; k++) len += splineLength(points, k);
  return len;
}
