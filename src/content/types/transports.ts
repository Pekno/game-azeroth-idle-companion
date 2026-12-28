/*
 * The boats and zeppelins (issue #306): Classic's own transports between the continents and the zones, from the dump's `transports` and the client's taxi
 * paths (docs/content/transports.md). Data only: nothing in `src/sim` reads them yet (#298 uses the docks of a trip, #307 the wait).
 * A position is `[x, y]` in yards, x then y as every position of the world; times are game milliseconds.
 */

/** One stop of a transport: where it lies, and when the transport is there in its cycle. */
export interface TransportDock {
  /** The dock's name: its part of the transport's name (« Menethil Harbor »). */
  name: string;
  /** Classic's English name when `name` is translated (content/names.ts `enOf`). */
  en?: string;
  /** The world zone whose box holds the stop (`zone:<AreaTable id>`); missing when none does (a capital's street: Orgrimmar, Undercity). */
  zone?: string;
  /** The continent: 0 Eastern Kingdoms, 1 Kalimdor. */
  map: number;
  /** Where the transport stands at the stop: where a hero boards and lands. */
  at: [x: number, y: number];
  /** When the transport arrives, and when it leaves (`arriveMs` + the stop's delay), in ms from the start of its cycle. */
  arriveMs: number;
  departMs: number;
}

export interface TransportDef {
  /** `transport:<gameobject_template entry>`. */
  id: string;
  /** The dump's name for it (`transports.name`: « Menethil Harbor and Theramore Isle »). */
  name: string;
  kind: 'ship' | 'zeppelin';
  /** The only side whose heroes may ride it; missing when both may (Booty Bay and Ratchet). */
  side?: 'alliance' | 'horde';
  /** The whole cycle: both stops and both crossings (`transports.period`), in ms. It repeats from the start of the cycle, at tick 0 of the game's clock. */
  periodMs: number;
  /** The path's cruising speed (yards a second) and acceleration (yards a second²): the game object's own. */
  speed: number;
  accel: number;
  /** The two stops, in the order of the path. Within the cycle: arrive0 < depart0 < arrive1 < depart1 < period + arrive0. */
  docks: [TransportDock, TransportDock];
  /** The crossing, in ms, from leaving `docks[0]` to arriving at `docks[1]`, and back: `arrive1 - depart0` and `period + arrive0 - depart1`. */
  rideMs: [number, number];
}
