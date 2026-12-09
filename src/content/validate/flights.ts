import { isNum, isObj, isStr, whole } from './context.ts';
import type { Validator } from './context.ts';

/*
 * The flight network (the world's `flights`, issue #326; optional until the import has run): the nodes (a flight master each, with the sides that may fly from it)
 * and the lines between them (a fare in copper, the flight's length and time). Every line's ends are nodes of the network, on one continent and with a side in
 * common; a node's zone is a zone of the world; the time of a line is its yards at the network's speed; and every node, and every zone's flight master (the
 * landmarks of `zone.places.flights`), is on a line. The components of each side's network are the importer's report (`local/import/flights.txt`).
 */
export const FLIGHT_TIME_TOLERANCE_MS = 20;
const SIDES = ['alliance', 'horde'];

export const flights: Validator = (ctx) => {
  const { err, p } = ctx;
  const net = p.flights;
  if (net === undefined) return;
  if (!isObj(net)) return err('flights', 'expected the flight network');
  if (!isNum(net.speed) || net.speed <= 0) err('flights.speed', 'expected a speed in yards a second above 0');
  const nodes = net.nodes;
  const lines = net.lines;
  if (!Array.isArray(nodes) || !Array.isArray(lines)) return err('flights', 'expected `nodes` and `lines` lists');
  const zones = new Map<string, Record<string, unknown>>();
  for (const z of Array.isArray(p.zones) ? p.zones.filter(isObj) : []) zones.set(String(z.id), z);

  const byId = new Map<string, Record<string, unknown>>();
  const masters = new Map<number, string>();
  nodes.forEach((n, i) => {
    const at = `flights.nodes[${i}]`;
    if (!isObj(n)) return err(at, 'expected a node');
    if (!isStr(n.id) || !/^taxi:\d+$/.test(n.id)) err(`${at}.id`, `expected "taxi:<TaxiNodes id>" (got ${String(n.id)})`);
    else if (byId.has(n.id)) err(`${at}.id`, `duplicate node "${n.id}"`);
    else byId.set(n.id, n);
    if (!isStr(n.name)) err(`${at}.name`, 'expected a name');
    if (n.map !== 0 && n.map !== 1) err(`${at}.map`, `expected 0 or 1 (got ${String(n.map)})`);
    if (!Array.isArray(n.at) || n.at.length !== 2 || !n.at.every(whole)) err(`${at}.at`, 'expected [x, y] of whole yards');
    if (!Array.isArray(n.sides) || n.sides.length === 0 || !n.sides.every((s) => SIDES.includes(s as string)) || new Set(n.sides).size !== n.sides.length) err(`${at}.sides`, 'expected "alliance" and/or "horde", once each, at least one');
    if (n.zone !== undefined) {
      const z = isStr(n.zone) ? zones.get(n.zone) : undefined;
      if (!z) err(`${at}.zone`, `unknown zone "${String(n.zone)}"`);
      else if (isObj(z.extent) && z.extent.map !== n.map) err(`${at}.map`, `the zone ${String(n.zone)} lies on map ${String(z.extent.map)}`);
    }
    const m = n.master;
    if (!isObj(m) || !whole(m.entry) || !isStr(m.name)) err(`${at}.master`, 'expected the flight master { entry, name }');
    else masters.set(m.entry, String(n.id));
  });

  const seen = new Set<string>();
  const out = new Set<string>();
  const into = new Set<string>();
  lines.forEach((l, i) => {
    const at = `flights.lines[${i}]`;
    if (!isObj(l)) return err(at, 'expected a line');
    const from = isStr(l.from) ? byId.get(l.from) : undefined;
    const to = isStr(l.to) ? byId.get(l.to) : undefined;
    if (!from) err(`${at}.from`, `unknown node "${String(l.from)}"`);
    if (!to) err(`${at}.to`, `unknown node "${String(l.to)}"`);
    if (!whole(l.fare) || l.fare < 0) err(`${at}.fare`, 'expected a whole number of copper, 0 or more');
    if (!whole(l.timeMs) || l.timeMs <= 0) err(`${at}.timeMs`, 'expected a whole number of ms above 0');
    if (!whole(l.yards) || l.yards <= 0) err(`${at}.yards`, 'expected a whole number of yards above 0');
    if (!from || !to) return;
    const key = `${String(l.from)}>${String(l.to)}`;
    if (seen.has(key)) err(at, `a second line from ${String(l.from)} to ${String(l.to)}`);
    seen.add(key);
    out.add(String(l.from));
    into.add(String(l.to));
    if (l.from === l.to) err(at, 'a line from a node to itself');
    if (from.map !== to.map) err(at, `${String(l.from)} lies on map ${String(from.map)} and ${String(l.to)} on map ${String(to.map)}: no flight line crosses the sea`);
    const common = Array.isArray(from.sides) && Array.isArray(to.sides) ? from.sides.filter((s) => (to.sides as unknown[]).includes(s)) : [];
    if (!common.length) err(at, `${String(l.from)} and ${String(l.to)} have no side in common`);
    if (whole(l.timeMs) && whole(l.yards) && isNum(net.speed) && net.speed > 0 && Math.abs(l.timeMs - (l.yards / net.speed) * 1000) > FLIGHT_TIME_TOLERANCE_MS) err(`${at}.timeMs`, `expected ${Math.round((l.yards / net.speed) * 1000)} ms for ${l.yards} yd at ${net.speed} yd/s (got ${l.timeMs})`);
  });
  // A flight master with no way out or no way in is no network: every node is the end of a line and the start of one (Classic's lines come in pairs).
  for (const id of byId.keys()) if (!out.has(id) || !into.has(id)) err(`flights.nodes`, `${id} is on no line (${out.has(id) ? 'none comes in' : 'none leaves it'})`);

  // The zones' flight masters (zone.places.flights, the dump's own): each is a node of the network.
  for (const z of zones.values()) {
    const places = z.places;
    if (!isObj(places) || !Array.isArray(places.flights)) continue;
    for (const f of places.flights) if (isObj(f) && whole(f.entry) && !masters.has(f.entry)) err(`${String(z.id)}.places.flights`, `the flight master ${String(f.name)} (${f.entry}) is at no node of the flight network`);
  }
};
