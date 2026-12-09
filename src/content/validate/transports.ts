import { isNum, isObj, isStr, whole } from './context.ts';
import type { Validator } from './context.ts';

/*
 * The boats and zeppelins (the world's `transports`, issue #306; optional until the import has run): each has two docks, in the order of its path, and a
 * cycle of `periodMs` whose origin is its arrival at the first dock. Within it: 0 = arrive0 < depart0 < arrive1 < depart1 <= period, and the crossings
 * `rideMs` are the gaps (`arrive1 - depart0` and `period - depart1`). A dock names the zone whose box holds it (inside it), or none: a capital's street.
 */
export const TRANSPORT_TOLERANCE = 1;
const KINDS = ['ship', 'zeppelin'];

export const transports: Validator = (ctx) => {
  const { err, p } = ctx;
  const list = p.transports;
  if (list === undefined) return;
  if (!Array.isArray(list)) return err('transports', 'expected a list');
  const boxes = new Map<string, { map: number; box: number[] }>();
  for (const z of Array.isArray(p.zones) ? p.zones.filter(isObj) : []) {
    const e = z.extent;
    if (isObj(e) && Array.isArray(e.box)) boxes.set(String(z.id), { map: e.map as number, box: e.box as number[] });
  }
  if (boxes.size === 0) return err('transports', 'a world with no zone extent has no transports (their docks are positions)');
  const ids = new Set<string>();
  list.forEach((t, i) => {
    const at = `transports[${i}]`;
    if (!isObj(t)) return err(at, 'expected a transport');
    if (!isStr(t.id) || !/^transport:\d+$/.test(t.id)) err(`${at}.id`, `expected "transport:<entry>" (got ${String(t.id)})`);
    else if (ids.has(t.id)) err(`${at}.id`, `duplicate transport "${t.id}"`);
    else ids.add(t.id);
    if (!isStr(t.name) || !t.name) err(`${at}.name`, 'expected a name');
    if (!isStr(t.kind) || !KINDS.includes(t.kind)) err(`${at}.kind`, `expected one of ${KINDS.join(', ')}`);
    if (t.side !== undefined && t.side !== 'alliance' && t.side !== 'horde') err(`${at}.side`, 'expected "alliance" or "horde", or none for both sides');
    if (!whole(t.periodMs) || t.periodMs <= 0) err(`${at}.periodMs`, 'expected a whole number of ms above 0');
    if (!isNum(t.speed) || t.speed <= 0 || !isNum(t.accel) || t.accel <= 0) err(`${at}.speed`, 'expected a speed and an acceleration above 0');
    if (!Array.isArray(t.docks) || t.docks.length !== 2 || !t.docks.every(isObj)) return err(`${at}.docks`, 'expected two docks');
    const docks = t.docks as Array<Record<string, unknown>>;
    docks.forEach((d, k) => {
      const a = `${at}.docks[${k}]`;
      if (!isStr(d.name) || !d.name) err(`${a}.name`, 'expected a name');
      if (d.map !== 0 && d.map !== 1) err(`${a}.map`, `expected 0 or 1 (got ${String(d.map)})`);
      const pos = d.at;
      if (!Array.isArray(pos) || pos.length !== 2 || !pos.every(whole)) return err(`${a}.at`, 'expected [x, y] of whole yards');
      if (d.zone !== undefined) {
        const b = isStr(d.zone) ? boxes.get(d.zone) : undefined;
        if (!b) return err(`${a}.zone`, `unknown zone "${String(d.zone)}"`);
        if (b.map !== d.map) err(`${a}.map`, `the zone ${String(d.zone)} lies on map ${b.map}`);
        if (pos[0] < b.box[0] - TRANSPORT_TOLERANCE || pos[0] > b.box[2] + TRANSPORT_TOLERANCE || pos[1] < b.box[1] - TRANSPORT_TOLERANCE || pos[1] > b.box[3] + TRANSPORT_TOLERANCE) err(`${a}.at`, `(${pos[0]}, ${pos[1]}) lies outside the extent of ${String(d.zone)}`);
      }
      if (!whole(d.arriveMs) || !whole(d.departMs)) err(a, 'expected whole arriveMs and departMs');
    });
    const [d0, d1] = docks;
    if (docks.some((d) => !whole(d.arriveMs) || !whole(d.departMs)) || !whole(t.periodMs)) return;
    const [a0, e0, a1, e1] = [d0.arriveMs, d0.departMs, d1.arriveMs, d1.departMs] as number[];
    if (a0 !== 0 || !(a0 < e0 && e0 < a1 && a1 < e1 && e1 <= (t.periodMs as number))) err(`${at}.docks`, `expected 0 = arrive0 < depart0 < arrive1 < depart1 <= periodMs (got ${a0}, ${e0}, ${a1}, ${e1}, ${String(t.periodMs)})`);
    const ride = t.rideMs;
    if (!Array.isArray(ride) || ride.length !== 2 || !ride.every(whole)) return err(`${at}.rideMs`, 'expected [ms there, ms back]');
    if (Math.abs(ride[0] - (a1 - e0)) > TRANSPORT_TOLERANCE || Math.abs(ride[1] - ((t.periodMs as number) - e1)) > TRANSPORT_TOLERANCE) err(`${at}.rideMs`, `expected [${a1 - e0}, ${(t.periodMs as number) - e1}] (the gaps between the docks' times)`);
    if (d0.map === d1.map && Math.hypot((d0.at as number[])[0] - (d1.at as number[])[0], (d0.at as number[])[1] - (d1.at as number[])[1]) < 100) err(`${at}.docks`, 'the two docks are one place');
  });
};
