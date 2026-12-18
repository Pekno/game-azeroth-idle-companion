/*
 * The flight network (issue #326): Classic's flight masters and the lines between them, from the client's TaxiNodes, TaxiPath and TaxiPathNode tables and the
 * dump's flight masters (docs/content/flights.md). Data only: nothing in `src/sim` reads it yet (the game half of #326 routes the trips over it).
 * A position is `[x, y]` in yards, x then y as every position of the world; times are game milliseconds; fares are copper.
 */

export type FlightSide = 'alliance' | 'horde';

/** One flight master of Classic: a place a side's heroes take off from and land at. */
export interface FlightNode {
  /** `taxi:<TaxiNodes id>`. */
  id: string;
  /** The client's English name (« Stormwind, Elwynn »). */
  name: string;
  /** The continent: 0 Eastern Kingdoms, 1 Kalimdor. */
  map: number;
  /** Where the flight master stands (the client's node position). */
  at: [x: number, y: number];
  /** The world zone the node's flight master is listed in (`zone:<AreaTable id>`: the ground he stands on, `ZoneDef.people`; a capital's in the zone it is entered from, Stormwind's in Elwynn, Orgrimmar's in Durotar); missing when the world has no zone for that ground (Moonglade). */
  zone?: string;
  /** The sides that may fly from it: the client's node flags (1 Alliance, 2 Horde), which the dump's flight master (its faction) agrees with. Never empty. */
  sides: FlightSide[];
  /** The dump's flight master standing at the node (creature_template entry and name). */
  master: { entry: number; name: string };
}

/** One line of the network: a flight from one node to the next, as the client's TaxiPath row (a trip over several nodes flies several lines). */
export interface FlightLine {
  /** `FlightNode.id`. */
  from: string;
  to: string;
  /** The fare in copper (TaxiPath.Cost). It is not symmetric: Thalanaar to Theramore costs more than the way back. */
  fare: number;
  /** The flight in ms: the length of the path's spline over its nodes, at `FlightNetwork.speed`. */
  timeMs: number;
  /** The length of the flown path in yards (the spline through TaxiPathNode's points). */
  yards: number;
}

export interface FlightNetwork {
  /** Yards a second a flyer covers (the core's taxi speed). */
  speed: number;
  /** Ordered by TaxiNodes id. */
  nodes: FlightNode[];
  /** Ordered by TaxiPath id. A line can be flown by a side when both its nodes list it. */
  lines: FlightLine[];
}
