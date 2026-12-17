import '../styles/workshop-crossings.css';
import type { Content, TransportDef, WalkLink } from '../content/types.ts';
import { WALK_CELL } from '../content/walk-grids.ts';
import { Choreo } from '../render/combat.ts';
import { FxDirector } from '../render/fx-director.ts';
import { newMoves } from '../render/party-moves.ts';
import { newSceneZone } from '../render/scene-zone.ts';
import { H, W } from '../render/stage.ts';
import { TotemField } from '../render/totem-field.ts';
import { newWalk } from '../render/walk.ts';
import { drawZone, type ZoneView } from '../render/zone-scene.ts';
import { Game } from '../sim/game.ts';
import { canPlay } from '../sim/hero.ts';
import { roadK } from '../sim/mount.ts';
import { defaultSave } from '../sim/player.ts';
import { routeCut, routeMs, segMs, type Route, type RouteSeg } from '../sim/zone/path.ts';
import type { RouteLeg } from '../sim/zone/types.ts';
import { flightMarksOf, heroDock, homeSpot, routeNow } from '../sim/zone.ts';
import { hashOf, type Tab, type Ws } from './shell.ts';

/*
 * The Crossings tab: the road's odd stretches as the game's own zone scene plays them (render/zone-scene.ts `drawZone`), each on a Game put on a made-up route whose clock is played,
 * paused, scrubbed and sped up here. Nothing steps the sim: only the clock (`game.time`, `zone.t`) moves. Hash: `#crossings/<n>`.
 * - A dock of a boat or a zeppelin: a zone change whose legs are a walk to the dock, the wait (the transport docking `STOP_MS` before it leaves), the ride and a walk on, as the e2e
 *   `dock-wait.spec.ts` does. A zeppelin's dock shows its tower (render/dock-tower.ts).
 * - A lift of the walk grids (the dump's elevators), up or down: a walk whose route is land, the lift's `ride` stretch between its two platforms, land, as `road-swim-lift.spec.ts` does.
 * - Water: a walk of land, a lake swum, land (the shores scrolling in, #421).
 */

/** A dock's legs (ms): the walk up to the dock, the wait (the transport docks STOP_MS before its end), the crossing, the walk on from the far dock. */
const WALK_MS = 6000;
const WAIT_MS = 45_000;
const STOP_MS = 15_000;
const RIDE_MS = 40_000;
const ON_MS = 8000;
const LAND_MS = WALK_MS + WAIT_MS + RIDE_MS;
const DOCK_MS = LAND_MS + ON_MS;
/** A walk's land before and after its middle stretch (yd), and the lake's width. */
const LAND_YD = 80;
const LAKE_YD = 100;
/** The zone the lake is swum in (Westfall: any zone with an extent and a walk grid would do). */
const LAKE_ZONE = 'zone:40';
const SPEEDS = [0.5, 1, 2, 4, 8] as const;
/** The canvas's on-screen scale. */
const ZOOM = 3;

type Jumps = Array<[string, number]>;

/** One entry of the tab: its group and label, the Game it plays, and, of that Game, its length, its jumps and what it is doing now. */
interface Crossing {
  group: string;
  label: string;
  make(): Game;
  ms(g: Game): number;
  /** Puts the clock at `t` ms into the crossing. */
  at(g: Game, t: number): void;
  jumps(g: Game): Jumps;
  step(g: Game, view: ZoneView): string;
  note: string;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const fmt = (ms: number): string => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;
const zoneName = (content: Content, id: string): string => content.zones.find((z) => z.id === id)?.name ?? id;

/** A level 20 hero of the picked race and class (of `side` when given, a warrior when the class can't be played) in `zone`. */
function heroGame(content: Content, ws: Ws, zone: string, side?: string): Game {
  const races = content.races.filter((r) => !side || r.faction === side);
  const race = races.find((r) => r.id === ws.state.race && canPlay(content, r.id, ws.state.cls)) ?? races[0];
  const cls = canPlay(content, race.id, ws.state.cls) ? ws.state.cls : 'Guerrier';
  return new Game({ seed: 1, content, save: { ...defaultSave(content), zone, race: race.id, gender: ws.state.gender, cls, level: 20 } });
}

/* ---------- the docks ---------- */

function dock(content: Content, ws: Ws, t: TransportDef, end: 0 | 1): Crossing {
  const d = t.docks[end];
  const other = t.docks[1 - end];
  const zep = t.kind === 'zeppelin';
  const dockAt = WALK_MS + WAIT_MS - STOP_MS;
  // A ship's (#489, render/dock-pier.ts): the shore and the pier come up the road, the ship sails by on the horizon and comes back alongside, the far pier comes in.
  const shipJumps: Jumps = [
    ['The shore in sight', WALK_MS + 1500],
    ['Out along the pier', WALK_MS + 6000],
    ['Ship sailing by', dockAt - 12_000],
    ['Ship coming back', dockAt - 4000],
    ['Alongside', dockAt + 200],
    ['Stepping aboard', dockAt + 700],
    ['Departure', WALK_MS + WAIT_MS - 1000],
    ['Under way', WALK_MS + WAIT_MS + 4000],
    ['Far pier', LAND_MS - 16_000],
    ['Stepping off', LAND_MS - 900],
    ['Off along the pier', LAND_MS + 2000],
  ];
  const jumps: Jumps = !zep ? [['Arrive at the dock', WALK_MS - 2000], ...shipJumps, ['Walk on', LAND_MS + 6000]] : [
    ['Arrive at the dock', WALK_MS - 2000],
    ...([['Enter the tower', WALK_MS + 9500], ['Camera up', WALK_MS + 12500], ['Out on the platform', WALK_MS + 14200]] as Jumps),
    ['Transport arriving', WALK_MS + WAIT_MS - STOP_MS - 6000],
    ['Boarding', WALK_MS + WAIT_MS - STOP_MS + 500],
    ['Departure', WALK_MS + WAIT_MS - 1000],
    ...([['Far tower', LAND_MS - 14_000], ['Off at the top', LAND_MS - 4800], ['Camera down', LAND_MS - 2600], ['Out of the door', LAND_MS - 800]] as Jumps),
    ['Walk on', LAND_MS + 1000],
  ];
  return {
    group: zep ? 'Zeppelins' : 'Boats',
    label: `${d.name} → ${other.name}`,
    make() {
      const zone = d.zone ?? content.zones[0].id;
      const g = heroGame(content, ws, zone, t.side ?? (zep ? 'horde' : 'alliance'));
      const legs: RouteLeg[] = [
        { kind: 'walk', ms: WALK_MS, from: 'Inn', to: d.name, yd: 40 },
        { kind: 'wait', ms: WAIT_MS, from: d.name, to: other.name, by: t.kind, transport: t.id, dockAt: WAIT_MS - STOP_MS },
        { kind: 'ride', ms: RIDE_MS, from: d.name, to: other.name, by: t.kind, transport: t.id },
        { kind: 'walk', ms: ON_MS, from: other.name, to: 'Inn', yd: 40 },
      ];
      const z = g.zone;
      z.travel = { to: other.zone ?? zone, route: { ms: DOCK_MS, fare: 0, paid: true, legs } } as typeof z.travel;
      z.walk = 0;
      z.phase = 'travel';
      return g;
    },
    ms: () => DOCK_MS,
    at: (g, ms) => (g.zone.t = flightMarksOf(g).fly + ms),
    jumps: () => jumps,
    step(g, view) {
      const rn = routeNow(g);
      const dk = heroDock(g);
      const s = view.walk.dock.steps;
      const tower = !s ? '' : s.walk < 1 ? (s.top ? 'gliding to the far tower' : 'walking to the tower') : s.inside ? `inside, camera going ${dk?.phase === 'sailing' ? 'down' : 'up'}` : s.gate ? `${s.gate.out ? 'out of' : 'into'} the ${s.gate.at === 'door' ? 'door' : 'upper doorway'}` : 'on the platform';
      const step = !rn ? '-' : rn.leg.kind === 'walk' ? (rn.i === 0 ? 'walking to the dock' : 'walking on') : !dk ? rn.leg.kind : dk.phase === 'sailing' ? (tower || 'crossing') : dk.phase === 'docked' ? (view.walk.dock.deck > 0.98 ? 'aboard, waiting to leave' : `docked, boarding${tower ? ` (${tower})` : ''}`) : tower || 'waiting on the pier';
      return `${step}${dk && dk.phase === 'away' ? ` · docks in ${fmt(dk.comesIn)}` : ''}`;
    },
    note: `A route: walk ${WALK_MS / 1000} s → wait ${WAIT_MS / 1000} s (docked the last ${STOP_MS / 1000} s) → crossing ${RIDE_MS / 1000} s → walk on ${ON_MS / 1000} s. The hero is the picked race and class when it rides that transport.`,
  };
}

/* ---------- the walks: a lift, a lake ---------- */

/** Puts `g` on a walk (phase `wait`) whose route is land, `mid` from `pts[1]` to `pts[2]`, land: the sim's own shape (sim/zone/path.ts), as the swim and lift e2e make it. */
function onWalk(g: Game, pts: Array<[number, number]>, mid: RouteSeg): Game {
  const segs: RouteSeg[] = [{ kind: 'land', yd: LAND_YD, ms: 0 }, mid, { kind: 'land', yd: LAND_YD, ms: 0 }];
  const water = mid.kind === 'water' ? mid.yd : 0;
  const route: Route = { pts, segs, yd: 2 * LAND_YD + water, landYd: 2 * LAND_YD, waterYd: water, rideMs: mid.kind === 'ride' ? mid.ms : 0 };
  const z = g.zone;
  z.leg = { kind: 'objective', from: pts[0], to: pts[3], yd: route.yd, step: z.outing, route };
  z.phase = 'wait';
  return g;
}

/** A walk's crossing; `jumps` gets the ms at which its middle stretch starts and ends. */
function walk(group: string, label: string, make: () => Game, words: [string, string, string], jumps: (a: number, b: number) => Jumps, note: string): Crossing {
  const route = (g: Game): Route => g.zone.leg!.route!;
  return {
    group,
    label,
    make,
    ms: (g) => routeMs(route(g), roadK(g)),
    at: (g, t) => (g.zone.t = t),
    jumps(g) {
      const a = segMs(route(g).segs[0], roadK(g));
      return jumps(a, a + segMs(route(g).segs[1], roadK(g)));
    },
    step: (g) => words[routeCut(route(g), g.zone.t, roadK(g)).seg] ?? '-',
    note,
  };
}

/** The middle of a walk grid's cell, in the world's yards (a link's end is a node: `layer * rows * cols + cell`). */
function cellAt(content: Content, zone: string, node: number): [number, number] {
  const gr = content.walkGrids![zone];
  const cell = node % (gr.rows * gr.cols);
  return [gr.x0 - (Math.floor(cell / gr.cols) + 0.5) * WALK_CELL, gr.y0 - ((cell % gr.cols) + 0.5) * WALK_CELL];
}

function lift(content: Content, ws: Ws, zone: string, l: WalkLink, n: number, up: boolean): Crossing {
  // A lift's link is stored top platform first (`rideOf`).
  const top = cellAt(content, zone, l.a);
  const bottom = cellAt(content, zone, l.b);
  const [p1, p2] = up ? [bottom, top] : [top, bottom];
  // The land's yards are the stretches' own (`segs`): its ends stand at the platforms, so that the zone under the hero (render/scene-zone.ts) is the lift's, not a neighbour's.
  const pts: Array<[number, number]> = [p1, p1, p2, p2];
  const yd = Math.round(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]));
  const s = Math.round(l.ms / 1000);
  return walk(
    'Lifts',
    `${zoneName(content, zone)} #${n} · ${up ? 'up' : 'down'} (${s} s)`,
    () => onWalk(heroGame(content, ws, zone), pts, { kind: 'ride', yd, ms: l.ms }),
    [up ? 'walking up the landing' : 'walking out on the walkway', `riding the lift ${up ? 'up' : 'down'}`, up ? 'walking off the walkway' : 'walking down the landing'],
    (a, b) =>
      up
        ? [['Landing in view', a - 9000], ['Up the ramp', a - 2500], ['In the car', a], ['Rising out', a + (b - a) * 0.3], ['Coming up', a + (b - a) * 0.75], ['At the walkway', b], ['Off the walkway', b + 3000], ['The cliff', b + 6500]]
        : [['The cliff', a - 8000], ['On the walkway', a - 3000], ['In the car', a], ['Going down', a + (b - a) * 0.3], ['Coming down', a + (b - a) * 0.75], ['On the landing', b], ['Down the ramp', b + 2500], ['Walk on', b + 6000]],
    `A walk of ${LAND_YD} yd, the lift's ride (its walk grid link, ${s} s: the client's), ${LAND_YD} yd. The car, the landing and the top's walkway are the baked transports 360, 10360 and 40360 (#490).`,
  );
}

function lake(content: Content, ws: Ws): Crossing {
  return walk(
    'Water',
    `A lake in ${zoneName(content, LAKE_ZONE)} (${LAKE_YD} yd)`,
    () => {
      const g = heroGame(content, ws, LAKE_ZONE);
      // The yards are the stretches' own: the whole walk stands at one place, so that the zone under the hero stays the lake's.
      const at = homeSpot(g).at;
      return onWalk(g, [at, at, at, at], { kind: 'water', yd: LAKE_YD, ms: 0 });
    },
    ['walking to the shore', 'swimming', 'walking on'],
    (a, b) => [['Shore in view', a - 4000], ['Into the water', a - 300], ['Mid-swim', (a + b) / 2], ['Far shore in view', b - 5000], ['Out of the water', b + 500], ['Walk on', b + 2500]],
    `A walk of ${LAND_YD} yd, ${LAKE_YD} yd swum (the shores scroll in at the road's pace, the body sinks in and climbs out), ${LAND_YD} yd. The hero is the picked race and class.`,
  );
}

/** Every crossing of the content: the zeppelins' and the boats' docks, each lift of the walk grids up and down, the lake. */
function crossingsOf(content: Content, ws: Ws): Crossing[] {
  const order = ['Zeppelins', 'Boats'];
  const docks = (content.transports ?? []).flatMap((t) => [dock(content, ws, t, 0), dock(content, ws, t, 1)]);
  docks.sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || a.label.localeCompare(b.label));
  const lifts = Object.entries(content.walkGrids ?? {}).flatMap(([zone, gr]) =>
    gr.links.filter((l) => l.kind === 'lift').flatMap((l, i) => [lift(content, ws, zone, l, i + 1, true), lift(content, ws, zone, l, i + 1, false)]),
  );
  lifts.sort((a, b) => a.label.localeCompare(b.label));
  return [...docks, ...lifts, lake(content, ws)];
}

export const crossingsTab: Tab = (() => {
  let ws: Ws;
  let content: Content;
  let root: HTMLElement;
  let cv: HTMLCanvasElement;
  let list: Crossing[] = [];
  let pick = 0;
  let game: Game | null = null;
  let view: ZoneView;
  /** The clock: ms into the crossing, its length, and how fast it plays (0: paused). */
  let t = 0;
  let total = 1;
  let speed = 1;
  let playing = true;
  let last = 0;

  const q = <T extends HTMLElement>(sel: string): T => root.querySelector<T>(sel)!;

  const newView = (): ZoneView =>
    ({ ding: 0, fx: new FxDirector(), shift: 0, stance: null, aspect: null, achFx: 0, pop: 0, choreo: new Choreo(), hover: null, walk: newWalk(), scene: newSceneZone(), totems: new TotemField(), moves: newMoves(), townTab: null, town: { ox: 0, hero: 0, at: -1, goal: null, heroV: 0, oxV: 0, walking: false }, plates: [], impacts: [], presses: [] }) as ZoneView;

  /** Puts the clock at `ms` into the crossing: a jump starts the scene's own view afresh (as a hero loaded there). */
  function seek(ms: number): void {
    t = Math.max(0, Math.min(total - 1, ms));
    view = newView();
    if (game) {
      game.time += 1000;
      list[pick].at(game, t);
    }
  }

  function load(i: number): void {
    pick = i;
    for (const a of root.querySelectorAll<HTMLElement>('.dk-pick a')) a.classList.toggle('on', Number(a.dataset.i) === i);
    const c = list[i];
    game = c.make();
    total = c.ms(game);
    q('.dk-jumps').innerHTML = c.jumps(game).map(([label, at]) => `<button data-at="${Math.round(at)}">${esc(label)}</button>`).join('');
    for (const b of root.querySelectorAll<HTMLButtonElement>('[data-at]')) b.onclick = () => seek(Number(b.dataset.at));
    q<HTMLInputElement>('.dk-scrub').max = String(Math.round(total) - 1);
    q('.dk-note').textContent = `The game's own scene (drawZone). ${c.note}`;
    seek(0);
  }

  function frame(now: number): void {
    const dt = Math.min(100, now - (last || now)) * (playing ? speed : 0);
    last = now;
    if (!game) return;
    if (t + dt >= total) seek(0);
    else if (dt > 0) {
      t += dt;
      game.time += dt;
      game.zone.t += dt;
    }
    if (cv.width !== W) cv.width = W;
    const g = cv.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    g.clearRect(0, 0, W, H);
    view.plates.length = 0;
    view.impacts.length = 0;
    view.presses.length = 0;
    view.fx.feed(dt, 1);
    drawZone(g, game, now, view);
    cv.style.width = `${W * ZOOM}px`;
    q('.dk-now').textContent = `${fmt(t)} / ${fmt(total)} · ${list[pick].step(game, view)}`;
    q<HTMLInputElement>('.dk-scrub').value = String(Math.round(t));
  }

  return {
    id: 'crossings',
    title: 'Crossings',
    mount(r, w) {
      ws = w;
      content = w.content;
      root = r;
      list = crossingsOf(content, ws);
      let group = '';
      const nav = list.map((c, i) => `${c.group !== group ? `<b>${esc((group = c.group))}</b>` : ''}<a href="#${hashOf('crossings', [String(i)])}" data-i="${i}">${esc(c.label)}</a>`).join('');
      root.innerHTML = `
        <nav class="dk-pick">${nav}</nav>
        <canvas class="dk-cv" width="${W}" height="${H}" style="height:${H * ZOOM}px"></canvas>
        <div class="dk-bar">
          <button data-act="play">Pause</button>
          <select class="dk-speed">${SPEEDS.map((s) => `<option value="${s}"${s === 1 ? ' selected' : ''}>×${s}</option>`).join('')}</select>
          <input class="dk-scrub" type="range" min="0" max="1" step="100" value="0">
          <span class="dk-now"></span>
        </div>
        <div class="dk-jumps"></div>
        <p class="dk-note"></p>`;
      cv = q('.dk-cv');
      q<HTMLButtonElement>('[data-act=play]').onclick = (e) => {
        playing = !playing;
        (e.target as HTMLButtonElement).textContent = playing ? 'Pause' : 'Play';
      };
      q<HTMLSelectElement>('.dk-speed').onchange = (e) => (speed = Number((e.target as HTMLSelectElement).value));
      q<HTMLInputElement>('.dk-scrub').oninput = (e) => seek(Number((e.target as HTMLInputElement).value));
    },
    show(path) {
      const i = Number(path[0]);
      load(Number.isInteger(i) && i >= 0 && i < list.length ? i : 0);
      if (path[0] !== String(pick)) ws.replace(hashOf('crossings', [String(pick)]));
      last = 0;
    },
    frame,
    changed(what) {
      if (what === 'hero') load(pick);
    },
  };
})();
