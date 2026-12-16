import '../styles/workshop-docks.css';
import type { Content, TransportDef } from '../content/types.ts';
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
import { defaultSave } from '../sim/player.ts';
import type { RouteLeg } from '../sim/zone/types.ts';
import { flightMarksOf, heroDock, routeNow } from '../sim/zone.ts';
import { hashOf, type Tab, type Ws } from './shell.ts';

/*
 * The Docks tab: the wait at a dock and the crossing as the game's own zone scene plays them (render/zone-scene.ts `drawZone`), for every dock of every boat and zeppelin:
 * a Game in the dock's zone is put on a zone change whose legs are a walk to the dock, the wait (the transport docking `STOP_MS` before it leaves), the ride and a walk on, as the e2e
 * `dock-wait.spec.ts` does, and its clock is played, paused, scrubbed and sped up here. A zeppelin's dock shows its tower (render/dock-tower.ts). Hash: `#docks/<n>`.
 * Nothing steps the sim: only the clock (`game.time`, `zone.t`) moves.
 */

/** The legs' own times (ms): the walk up to the dock, the wait (the transport docks STOP_MS before its end), the crossing, the walk on from the far dock. */
const WALK_MS = 6000;
const WAIT_MS = 45_000;
const STOP_MS = 15_000;
const RIDE_MS = 40_000;
const ON_MS = 8000;
const LAND_MS = WALK_MS + WAIT_MS + RIDE_MS;
const TOTAL_MS = LAND_MS + ON_MS;
const SPEEDS = [0.5, 1, 2, 4, 8] as const;
/** The canvas's on-screen scale. */
const ZOOM = 3;

interface DockPick {
  t: TransportDef;
  /** The end the group waits at. */
  end: 0 | 1;
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const labelOf = (p: DockPick): string => `${p.t.kind === 'ship' ? 'Boat' : 'Zeppelin'} · ${p.t.docks[p.end].name} → ${p.t.docks[1 - p.end].name}`;
const fmt = (ms: number): string => `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}`;

/** A Game of a hero of the transport's side in the dock's zone, put on the zone change `walk → wait → ride` from that dock. */
function dockGame(content: Content, ws: Ws, p: DockPick): Game {
  const d = p.t.docks[p.end];
  const other = p.t.docks[1 - p.end];
  const side = p.t.side ?? (p.t.kind === 'zeppelin' ? 'horde' : 'alliance');
  const races = content.races.filter((r) => r.faction === side);
  const race = races.find((r) => r.id === ws.state.race && canPlay(content, r.id, ws.state.cls)) ?? races[0];
  const cls = canPlay(content, race.id, ws.state.cls) ? ws.state.cls : 'Guerrier';
  const zone = d.zone ?? content.zones[0].id;
  const g = new Game({ seed: 1, content, save: { ...defaultSave(content), zone, race: race.id, gender: ws.state.gender, cls, level: 20 } });
  const legs: RouteLeg[] = [
    { kind: 'walk', ms: WALK_MS, from: 'Inn', to: d.name, yd: 40 },
    { kind: 'wait', ms: WAIT_MS, from: d.name, to: other.name, by: p.t.kind, transport: p.t.id, dockAt: WAIT_MS - STOP_MS },
    { kind: 'ride', ms: RIDE_MS, from: d.name, to: other.name, by: p.t.kind, transport: p.t.id },
    { kind: 'walk', ms: ON_MS, from: other.name, to: 'Inn', yd: 40 },
  ];
  const z = g.zone;
  z.travel = { to: other.zone ?? zone, route: { ms: TOTAL_MS, fare: 0, paid: true, legs } } as typeof z.travel;
  z.walk = 0;
  z.phase = 'travel';
  return g;
}

export const docksTab: Tab = (() => {
  let ws: Ws;
  let content: Content;
  let root: HTMLElement;
  let cv: HTMLCanvasElement;
  let picks: DockPick[] = [];
  let pick = 0;
  let game: Game | null = null;
  let view: ZoneView;
  /** The clock: ms into the route, and how fast it plays (0: paused). */
  let t = 0;
  let speed = 1;
  let playing = true;
  let last = 0;

  const q = <T extends HTMLElement>(sel: string): T => root.querySelector<T>(sel)!;

  const newView = (): ZoneView =>
    ({ ding: 0, fx: new FxDirector(), shift: 0, stance: null, aspect: null, achFx: 0, pop: 0, choreo: new Choreo(), hover: null, walk: newWalk(), scene: newSceneZone(), totems: new TotemField(), moves: newMoves(), townTab: null, town: { ox: 0, hero: 0, at: -1, goal: null, heroV: 0, oxV: 0, walking: false }, plates: [], impacts: [], presses: [] }) as ZoneView;

  /** Puts the clock at `ms` into the route: a jump starts the scene's own view afresh (as a hero loaded there). */
  function seek(ms: number): void {
    t = Math.max(0, Math.min(TOTAL_MS - 1, ms));
    view = newView();
    if (game) {
      game.time += 1000;
      game.zone.t = flightMarksOf(game).fly + t;
    }
  }

  function load(i: number): void {
    pick = i;
    for (const a of root.querySelectorAll<HTMLElement>('.dk-pick a')) a.classList.toggle('on', Number(a.dataset.i) === i);
    game = dockGame(content, ws, picks[i]);
    seek(0);
  }

  function facts(): void {
    if (!game) return;
    const rn = routeNow(game);
    const dk = heroDock(game);
    const s = view.walk.dock.steps;
    const tower = !s ? '' : s.walk < 1 ? (s.top ? 'gliding to the far tower' : 'walking to the tower') : s.inside ? `inside, camera going ${dk?.phase === 'sailing' ? 'down' : 'up'}` : s.gate ? `${s.gate.out ? 'out of' : 'into'} the ${s.gate.at === 'door' ? 'door' : 'upper doorway'}` : 'on the platform';
    const step = !rn ? '-' : rn.leg.kind === 'walk' ? (rn.i === 0 ? 'walking to the dock' : 'walking on') : !dk ? rn.leg.kind : dk.phase === 'sailing' ? (tower || 'crossing') : dk.phase === 'docked' ? (view.walk.dock.deck > 0.98 ? 'aboard, waiting to leave' : `docked, boarding${tower ? ` (${tower})` : ''}`) : tower || 'waiting on the pier';
    q('.dk-now').textContent = `${fmt(t)} / ${fmt(TOTAL_MS)} · ${step}${dk && dk.phase === 'away' ? ` · docks in ${fmt(dk.comesIn)}` : ''}`;
    (q('.dk-scrub') as HTMLInputElement).value = String(Math.round(t));
  }

  function frame(now: number): void {
    const dt = Math.min(100, now - (last || now)) * (playing ? speed : 0);
    last = now;
    if (!game) return;
    if (t + dt >= TOTAL_MS) seek(0);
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
    facts();
  }

  return {
    id: 'docks',
    title: 'Docks',
    mount(r, w) {
      ws = w;
      content = w.content;
      root = r;
      picks = (content.transports ?? []).flatMap((t) => [{ t, end: 0 as const }, { t, end: 1 as const }]).sort((a, b) => (a.t.kind === b.t.kind ? labelOf(a).localeCompare(labelOf(b)) : a.t.kind === 'zeppelin' ? -1 : 1));
      root.innerHTML = `
        <nav class="dk-pick">${picks.map((p, i) => `<a href="#${hashOf('docks', [String(i)])}" data-i="${i}">${esc(labelOf(p))}</a>`).join('')}</nav>
        <canvas class="dk-cv" width="${W}" height="${H}" style="height:${H * ZOOM}px"></canvas>
        <div class="dk-bar">
          <button data-act="play">Pause</button>
          <select class="dk-speed">${SPEEDS.map((s) => `<option value="${s}"${s === 1 ? ' selected' : ''}>×${s}</option>`).join('')}</select>
          <input class="dk-scrub" type="range" min="0" max="${TOTAL_MS - 1}" step="100" value="0">
          <span class="dk-now"></span>
        </div>
        <div class="dk-jumps">
          <button data-at="${WALK_MS - 2000}">Arrive at the dock</button>
          <button data-at="${WALK_MS + 9500}">Enter the tower</button>
          <button data-at="${WALK_MS + 12500}">Camera up</button>
          <button data-at="${WALK_MS + 14200}">Out on the platform</button>
          <button data-at="${WALK_MS + WAIT_MS - STOP_MS - 6000}">Transport arriving</button>
          <button data-at="${WALK_MS + WAIT_MS - STOP_MS + 500}">Boarding</button>
          <button data-at="${WALK_MS + WAIT_MS - 1000}">Departure</button>
          <button data-at="${LAND_MS - 14_000}">Far tower</button>
          <button data-at="${LAND_MS - 4800}">Off at the top</button>
          <button data-at="${LAND_MS - 2600}">Camera down</button>
          <button data-at="${LAND_MS - 800}">Out of the door</button>
          <button data-at="${LAND_MS + 1000}">Walk on</button>
        </div>
        <p class="dk-note">The game's own scene (drawZone) on a route walk ${WALK_MS / 1000} s → wait ${WAIT_MS / 1000} s (docked the last ${STOP_MS / 1000} s) → crossing ${RIDE_MS / 1000} s → walk on ${ON_MS / 1000} s. The hero is the picked race and class when it rides that transport.</p>`;
      cv = q('.dk-cv');
      q<HTMLButtonElement>('[data-act=play]').onclick = (e) => {
        playing = !playing;
        (e.target as HTMLButtonElement).textContent = playing ? 'Pause' : 'Play';
      };
      q<HTMLSelectElement>('.dk-speed').onchange = (e) => (speed = Number((e.target as HTMLSelectElement).value));
      q<HTMLInputElement>('.dk-scrub').oninput = (e) => seek(Number((e.target as HTMLInputElement).value));
      for (const b of root.querySelectorAll<HTMLButtonElement>('[data-at]')) b.onclick = () => seek(Number(b.dataset.at));
    },
    show(path) {
      const i = Number(path[0]);
      load(Number.isInteger(i) && i >= 0 && i < picks.length ? i : 0);
      if (path[0] !== String(pick)) ws.replace(hashOf('docks', [String(pick)]));
      last = 0;
    },
    frame,
    changed(what) {
      if (what === 'hero') load(pick);
    },
  };
})();
