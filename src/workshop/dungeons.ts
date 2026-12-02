import '../styles/workshop-dungeons.css';
import { dungeonMapImage, FLOOR_H, FLOOR_W } from '../assets/dungeon-maps.ts';
import { composeLayout, floorAfter, packKinds, packLead, stepPacks, type Region, type RouteEntry, type TrashSpawn } from '../content/route-steps.ts';
import type { BossDef, Content, DungeonDef, DungeonLayout, PackDef, RaidDef } from '../content/types.ts';
import { LAYOUT_H, LAYOUT_W } from '../content/types.ts';
import { CONFIG } from '../sim/config.ts';
import { dotsNear, entriesAt, entrySets, npcId, patrolNear, rankName, tipLines, type MobDot, type PatrolView } from './dungeon-dots.ts';
import { positionAt, stairsOf, stopsOf, timelineOf, type Stair, type Stop } from './dungeon-route.ts';
import { addStair, addStep, deleteStep, entryFromLayout, moveBoss, moveBossTo, moveGraveyard, movePoint, moveStairArrival, movePoints, setAssist, setFloor, setFloors, setStairFloor, setStepAssist, toggleMonster, walkOf } from './route-edit.ts';
import { hashOf, type Tab, type Ws } from './shell.ts';

/*
 * The Dungeons tab: every dungeon and raid in a list; the picked one's floors all at once, large, with its route over them
 * (numbered stops, stairs, graveyard), a side list of the stops, and a Play that walks a marker along the route at the
 * game's pace (CONFIG.dungeon.speed.move). « Edit route » (issue #231) authors the route by hand: the instance starts as its
 * entrance, its bosses (reorderable in the side list) and its chest, the author adds steps on the map, and each step pulls the
 * wing's trash within its radius (content/route-steps.ts, shared with the importer). Every edit recomputes the packs at once;
 * a save goes to the dev server (tools/dungeon-routes/api.ts), which writes tools/import-cmangos/routes.json and patches the
 * world with the importer's own pass for that instance.
 */

type Instance = DungeonDef | RaidDef;

/** What POST /api/dungeon-sim answers (tools/dungeon-routes/simulate.ts SimResult): how the runs ended, and each stop's cost. */
interface SimRun {
  id: string;
  name: string;
  level: number;
  runs: number;
  done: number;
  gaveUp: number;
  kicked: number;
  unfinished: number;
  wipes: number;
  minutes: number;
  stops: SimStop[];
}

type SimStop = { i: number; t: 'pack' | 'boss'; name: string; size: number; f: number; x: number; y: number; fights: number; wipes: number; gaveUp: number; fightS: number };

/** A simulation kept by the dev server (tools/dungeon-routes/history.ts): when, and whether it played the route being edited. */
interface SimEntry {
  at: string;
  edited: boolean;
  result: SimRun;
}

/** Main's run of the route (the balance report's routes block, `npm run balance:main`): its version and date. */
interface MainRun {
  version: number;
  sha: string;
  date: string;
  result: SimRun;
}

/** « 24/11 14:05 »: when a run was played. */
const whenText = (iso: string): string => new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** An instance's completion score (tools/dungeon-routes/history.ts Score): its newest result, a « Simulate » run or main's routes block. */
interface Score {
  source: 'sim' | 'main';
  at: string;
  edited: boolean;
  version?: number;
  done: number;
  runs: number;
  wipes: number;
}

/**
 * The list's colour for a score, by the share of runs cleared: good from 90 %, to watch from 60 %, to tweak from 30 %, a wall
 * under it; none for an instance nobody has played yet.
 */
const scoreBand = (s: Score | undefined): string => {
  if (!s) return 'none';
  const k = s.done / Math.max(1, s.runs);
  return k >= 0.9 ? 'good' : k >= 0.6 ? 'fair' : k >= 0.3 ? 'poor' : 'wall';
};

/** « sim 24/11 14:05 (edited): 17/20 cleared, 0.8 wipes a run » or « main v168: … »: where the score comes from, on the row itself. */
const scoreText = (s: Score | undefined): string =>
  s
    ? `${s.source === 'main' ? `main v${s.version}` : `sim ${whenText(s.at)}${s.edited ? ' (edited)' : ''}`}: ${s.done}/${s.runs} cleared, ${s.wipes.toFixed(1)} wipes a run`
    : 'not simulated yet';

/** The simulation's default level: the middle of a dungeon's levels, rounded up (simulate.ts simLevel); a raid plays at 60. */
const simLevelOf = (d: Instance): number => (d.id.startsWith('raid:') ? CONFIG.levels.max : Math.min(CONFIG.levels.max, Math.ceil((d.minLevel + d.maxLevel) / 2)));

const SCALE = FLOOR_W / 300;
const SPEEDS = [1, 4, 16] as const;
const FONT = '"Segoe UI", Arial, sans-serif';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

const packSize = (p: DungeonDef['packs'][number]): number => p.mobs.reduce((a, m) => a + m.n, 0);

/** A handle's reach, in screen pixels (the canvas is shown smaller than its 1002 pixels). */
const HIT = 14;
/** The patrols' paths and their walkers' diamonds. */
const PATH_COL = '#5fd0c8';
/** Dot colors: a normal creature dim, an elite red, a pack's monster violet, a boss red with a gold ring. */
const DOT = { normal: 'rgba(200,208,224,.6)', elite: '#e05a4a', pack: '#b58cff', boss: '#e05a4a', ring: '#ffd36b' } as const;
const num = (n: number): string => Math.round(n).toLocaleString('en-US');

type Hit = { k: 'pt'; i: number; to?: boolean } | { k: 'grave' } | { k: 'mob'; guid: number } | { k: 'patrol'; leader: number } | { k: 'seg'; i: number; x: number; y: number };
type Drag =
  | { k: 'pt'; i: number; to?: boolean; dx: number; dy: number; pushed: boolean }
  | { k: 'grave'; dx: number; dy: number; pushed: boolean }
  /** The box selection dragged by one of its points (`i`): every picked point of the floor moves by as much. */
  | { k: 'group'; i: number; sx: number; sy: number; from: Map<number, { x: number; y: number }>; pushed: boolean };

/** What the dev server knows of an instance (GET /api/dungeon-spawns): its monsters, the trash a step may pull, the floors' world boxes. */
interface Spawns {
  dots: MobDot[];
  /** The wing's real patrols (issue #37): their paths, never pulled by a step. */
  patrols?: PatrolView[];
  trash: TrashSpawn[];
  regions: Region[];
  assist: number;
  /** Each boss's linked spawns (its default adds), by creature entry. */
  bossAdds?: Record<number, number[]>;
}

function stopName(L: DungeonLayout, def: Instance, s: Stop, nameOf: (id: string) => string = (id) => id): string {
  const nd = L.route[s.node];
  if (s.t === 'start') return 'Entrance';
  if (s.t === 'chest') return 'End chest';
  if (nd.ref === undefined) return s.t;
  if (s.t === 'boss') {
    const b = def.bosses[nd.ref];
    if (!b) return `boss ${nd.ref}`;
    // « Gilnid + 2 Defias Pirate »: the boss and the monsters that fight beside it.
    return b.adds?.length ? `${b.name} + ${b.adds.map((a) => `${a.n} ${nameOf(a.id)}`).join(', ')}` : b.name;
  }
  const p = def.packs[nd.ref];
  return p ? `${p.name} × ${packSize(p)}` : `pack ${nd.ref}`;
}

function mount(root: HTMLElement, ws: Ws): { show: Tab['show']; frame: NonNullable<Tab['frame']>; hide: () => void } {
  const content: Content = ws.content;
  const all: Instance[] = [...content.dungeons, ...content.raids];
  const byId = new Map(all.map((d) => [d.id, d] as const));
  const raidIds = new Set(content.raids.map((r) => r.id));

  root.classList.add('dg');
  const listBox = el('div', 'dg-list');
  const filter = el('input');
  filter.type = 'search';
  filter.placeholder = 'Filter by name or id';
  const authoredEl = el('div', 'dg-authored');
  const rowsBox = el('div', 'dg-rows');
  listBox.append(filter, authoredEl, rowsBox);
  const stage = el('div', 'dg-stage');
  root.append(listBox, stage);

  let def: Instance = all[0];
  /** What is on screen: the instance's own layout and defs, or what the entry being edited builds. */
  let cur: DungeonLayout = def.layout;
  let defv: Instance = def;
  /** The entry being edited (null: the instance as the world has it), the one it started from, the selected route point. */
  let work: RouteEntry | null = null;
  let base: RouteEntry | null = null;
  let sel = -1;
  /**
   * The box selection: two or more bosses and steps picked together (route indices; `sel` is then -1), to move them to
   * another floor or drag them as one. Empty: one point at most is selected, `sel`.
   */
  const picked = new Set<number>();
  /** The box being drawn on a floor (canvas pixels), and whether Shift held it (it adds to the selection). */
  let marquee: { f: number; x0: number; y0: number; x1: number; y1: number; shift: boolean; moved: boolean } | null = null;
  const pickable = (i: number): boolean => work?.route[i]?.k === 'step' || work?.route[i]?.k === 'boss';
  /** One point picked is the plain selection: `sel` takes it back. */
  const settlePick = (): void => {
    if (picked.size === 1) {
      sel = [...picked][0];
      picked.clear();
    } else if (picked.size) sel = -1;
  };
  /** The layout node each route point starts at, and the route point of each node (a stair is two nodes); identity when nothing is edited. */
  let nodeOfP: number[] = [];
  let pointOfN: number[] = [];
  /** Who pulls each trash spawn (route index) with the entry being edited, and the trash no step pulls. */
  let owner = new Map<number, number>();
  let leftOut: number[] = [];
  let editing = false;
  let shown = false;
  let undoStack: RouteEntry[] = [];
  let drag: Drag | null = null;
  /** The route index of the boss whose row is being dragged in the stops list (-1: none). */
  let dragBoss = -1;
  /** The handles under the last press when several share a spot, and which of them was the selected one. */
  let overlap: { under: Array<{ k: 'pt'; i: number; to?: boolean }>; at: number } | null = null;
  let hover: Hit | null = null;
  let hoverF = -1;
  let note = '';
  /** routes.json's entries, from the dev server (null: it didn't answer, nothing can be saved). */
  let overrides: Record<string, RouteEntry> | null = null;
  /** The drafts (local/dungeon-routes/drafts.json): entries saved unchecked between passes, never played by the game. */
  let drafts: Record<string, RouteEntry> | null = null;
  /** The monsters' spawns of the instance on screen (the dev endpoint's), or why there are none. */
  let spawns: Spawns | null = null;
  let dots: MobDot[] = [];
  let patrols: PatrolView[] = [];
  /** The selected patroller (its leader's guid), or -1. */
  let selPatrol = -1;
  let showMobs = true;
  /** The names written on the map: on to read a route, off by default while editing (a stop's name is in its tooltip). */
  let showNames = true;
  let namesBox: HTMLInputElement;
  let mobsNote = '';
  let mobsEl: HTMLElement;
  /** The simulations under the controls: the instance's runs kept (newest first), main's run of its route, the one shown. */
  let simBox: HTMLElement;
  let simHist: SimEntry[] = [];
  let simMain: MainRun | null = null;
  /** The run shown: an index in simHist, or -1 for main's. */
  let simShown = -1;
  /** The box folded to its first line (kept from one instance to the next). */
  let simOpen = true;
  let tipDots: number[] = [];
  /** A left-out creature's row under the pointer in the side list: its dots light. */
  let litEntry = -1;
  const spawnCache = new Map<string, Spawns>();
  const dotByGuid = new Map<number, MobDot>();
  const tip = el('div', 'dg-tip');
  tip.hidden = true;
  document.body.appendChild(tip);
  let hl = -1; // highlighted stop's number (1-based), -1 none
  let playing = false;
  let t = 0;
  let last = 0;
  let speedK = 1;
  let gameView = false;
  /** In edit mode one floor is shown, fitted to the window: this one. */
  let editFloor = 0;
  let floorBtns: HTMLButtonElement[] = [];
  let dirty = true;
  let started = false;

  let stops: Stop[] = [];
  let stairs: Stair[] = [];
  /** The route's floor changes with no stair point (an undrawn instance's bosses linked, a stop moved to another floor): listed, never drawn as stairs. */
  let gaps: Stair[] = [];
  let tl = timelineOf(all[0].layout, 20);
  let bases: HTMLCanvasElement[] = [];
  let views: HTMLCanvasElement[] = [];
  let panels: HTMLElement[] = [];
  let stopRows: HTMLElement[] = [];
  let sideBox: HTMLElement;
  let subEl: HTMLElement;
  let editBtn: HTMLButtonElement;
  let editBar: HTMLElement;
  let ed: {
    undo: HTMLButtonElement;
    save: HTMLButtonElement;
    draft: HTMLButtonElement;
    discard: HTMLButtonElement;
    revert: HTMLButtonElement;
    reset: HTMLButtonElement;
    mark: HTMLElement;
    walk: HTMLElement;
    status: HTMLElement;
    left: HTMLElement;
    stairs: HTMLElement;
    assist: HTMLInputElement;
    slider: HTMLInputElement;
  };
  let marker: { f: number; x: number; y: number; node: number; paused: boolean } | null = null;
  let playBtn: HTMLButtonElement;
  let readout: HTMLElement;
  let scrub: HTMLInputElement;

  const ptOf = (node: number): number => (work ? (pointOfN[node] ?? node) : node);
  const nodeOfPt = (i: number): number => (work ? (nodeOfP[i] ?? i) : i);
  /** A creature kind's name for a boss's adds (the dots hold every creature of the wing). */
  const kindName = (id: string): string => dots.find((d) => npcId(d.entry) === id)?.name ?? id;
  const stopLabel = (L: DungeonLayout, d: Instance, s: Stop): string => stopName(L, d, s, kindName);
  /**
   * An unauthored instance's starting route: its bosses' linked spawns are their adds (the dump's creature_linking) once the monsters are loaded. A
   * drawn group (`draws`: the Ring of Law's six) is its first boss only: the import puts the others at its point.
   */
  const startRoute = (): RouteEntry => {
    const behind = new Set((def.draws ?? []).flatMap((g) => g.slice(1)));
    const L = behind.size ? { ...def.layout, route: def.layout.route.filter((n) => !(n.t === 'boss' && n.ref != null && behind.has(n.ref))) } : def.layout;
    return entryFromLayout(L, (ref) => Number(def.bosses[ref].id.slice('npc:'.length)), (e) => spawns?.bossAdds?.[e] ?? []);
  };
  /** Instances saved to routes.json whose world patch was refused: the saved route is shown and played here until the import's reload. */
  const unpatched = new Set<string>();
  const authored = (id: string): boolean => !!overrides && id in overrides;
  const drafted = (id: string): boolean => !!drafts && id in drafts;
  /** What the tab shows of an instance outside Edit route: an undrawn one is its bosses linked (the import's automatic route is never shown), a drawn one the world's. */
  const viewStart = (): RouteEntry | null => (overrides && !authored(def.id) ? startRoute() : null);

  /** Every instance's completion score (GET /api/dungeon-scores, history.ts scoresOf): read at load and after each « Simulate ». */
  let scores: Record<string, Score> = {};
  const loadScores = (): void => {
    fetch('/api/dungeon-scores')
      .then((r) => (r.ok ? (r.json() as Promise<Record<string, Score>>) : null))
      .then((s) => {
        if (!s) return;
        scores = s;
        rows();
      })
      .catch(() => {});
  };

  function rows(): void {
    const q = filter.value.trim().toLowerCase();
    rowsBox.replaceChildren();
    const nDrafts = all.filter((d) => drafted(d.id)).length;
    authoredEl.textContent = overrides ? `${all.filter((d) => d.id in overrides!).length} of ${all.length} authored${nDrafts ? ` · ${nDrafts} draft${nDrafts > 1 ? 's' : ''}` : ''}` : '';
    for (const [title, raid] of [['Dungeons', false], ['Raids', true]] as const) {
      const list = all.filter((d) => raidIds.has(d.id) === raid && (!q || d.name.toLowerCase().includes(q) || d.id.toLowerCase().includes(q)));
      if (!list.length) continue;
      rowsBox.appendChild(el('h3', undefined, title));
      for (const d of list) {
        const a = el('a', `dg-row${d === def ? ' on' : ''}`);
        a.href = `#${hashOf('dungeons', [d.id])}`;
        a.dataset.id = d.id;
        const L = d.layout;
        const sc = scores[d.id];
        a.append(
          el('span', 'dg-name', d.name),
          el('span', `dg-score ${scoreBand(sc)}`, sc ? `${Math.round((100 * sc.done) / Math.max(1, sc.runs))} %` : '–'),
          el('span', 'dg-lv', `${d.minLevel}-${d.maxLevel}`),
          el('span', 'dg-meta', `${d.id} · ${L.floors.length} floor${L.floors.length > 1 ? 's' : ''} · ${d.bosses.length} boss${d.bosses.length > 1 ? 'es' : ''}${overrides && !(d.id in overrides) ? '' : ` · ${d.packs.length} packs`}`),
          el('span', 'dg-runs', scoreText(sc)),
        );
        if (overrides) a.appendChild(el('span', `dg-auth ${d.id in overrides ? 'yes' : 'no'}`, `${d.id in overrides ? 'authored' : 'not drawn'}${drafted(d.id) ? ' · draft' : ''}`));
        rowsBox.appendChild(a);
      }
    }
  }
  filter.oninput = rows;

  // ---- drawing
  function label(g: CanvasRenderingContext2D, text: string, x: number, y: number, taken: number[][], col = '#fff'): void {
    g.font = `600 19px ${FONT}`;
    const w = g.measureText(text).width;
    const h = 22;
    const spots: Array<[number, number]> = [[x + 16, y + 6], [x - 16 - w, y + 6], [x - w / 2, y - 24], [x - w / 2, y + 36], [x + 16, y - 20], [x + 16, y + 28], [x - 16 - w, y - 20], [x - 16 - w, y + 28], [x + 38, y + 6], [x - 38 - w, y + 6], [x - w / 2, y - 48], [x - w / 2, y + 60], [x + 38, y - 30], [x - 38 - w, y - 30], [x + 38, y + 40], [x - 38 - w, y + 40]];
    const rect = (s: [number, number]) => [s[0] - 3, s[1] - h + 3, s[0] + w + 3, s[1] + 5];
    const fits = (r: number[]) => r[0] >= 0 && r[2] <= FLOOR_W && r[1] >= 0 && r[3] <= FLOOR_H;
    const free = (r: number[]) => !taken.some((o) => r[0] < o[2] && r[2] > o[0] && r[1] < o[3] && r[3] > o[1]);
    const pick = spots.find((s) => fits(rect(s)) && free(rect(s))) ?? spots.find((s) => fits(rect(s))) ?? spots[0];
    taken.push(rect(pick));
    g.lineJoin = 'round';
    g.lineWidth = 5;
    g.strokeStyle = 'rgba(7,6,11,.92)';
    g.strokeText(text, pick[0], pick[1]);
    g.fillStyle = col;
    g.fillText(text, pick[0], pick[1]);
  }

  function badge(g: CanvasRenderingContext2D, text: string, x: number, y: number, fill: string, r: number, ink = '#0b0b10'): void {
    g.fillStyle = '#07060b';
    g.beginPath();
    g.arc(x, y, r + 2, 0, 6.283);
    g.fill();
    g.fillStyle = fill;
    g.beginPath();
    g.arc(x, y, r, 0, 6.283);
    g.fill();
    g.fillStyle = ink;
    g.font = `700 ${text.length > 2 ? 11 : text.length > 1 ? 13 : 15}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, x, y + 1);
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
  }

  /** One floor's static layer: picture, route line, marks, numbers, names, stairs. */
  function paintBase(f: number): void {
    const L = cur;
    const g = bases[f].getContext('2d')!;
    g.fillStyle = '#0b0d14';
    g.fillRect(0, 0, FLOOR_W, FLOOR_H);
    const pic = dungeonMapImage(L.floors[f].map);
    if (pic) g.drawImage(pic, 0, 0, FLOOR_W, FLOOR_H);
    g.fillStyle = 'rgba(0,0,0,.22)';
    g.fillRect(0, 0, FLOOR_W, FLOOR_H);
    const taken: number[][] = [];
    const gy = L.graveyard;
    if (gy.f === f) {
      g.fillStyle = 'rgba(40,70,36,.85)';
      g.beginPath();
      g.ellipse(gy.x * SCALE, gy.y * SCALE, 30, 18, 0, 0, 6.283);
      g.fill();
      for (const a of [-14, 0, 14]) {
        g.fillStyle = '#9aa0ab';
        g.fillRect(gy.x * SCALE + a - 5, gy.y * SCALE - 10, 10, 16);
      }
      taken.push([gy.x * SCALE - 32, gy.y * SCALE - 20, gy.x * SCALE + 32, gy.y * SCALE + 20]);
    }
    // The route: one line over the floor's nodes, broken at the stairs (a dark casing, then the gold line).
    for (const [lw, col] of [[7, 'rgba(7,6,11,.85)'], [3.5, '#ffd36b']] as const) {
      g.lineWidth = lw;
      g.strokeStyle = col;
      g.lineJoin = 'round';
      g.lineCap = 'round';
      g.beginPath();
      L.route.forEach((nd, i) => {
        if (nd.f !== f) return;
        const prev = L.route[i - 1];
        const x = nd.x * SCALE;
        const y = nd.y * SCALE;
        if (prev && prev.f === f) g.lineTo(x, y);
        else g.moveTo(x, y);
      });
      g.stroke();
    }
    // Chevrons of direction on the longer hops.
    g.fillStyle = '#ffd36b';
    for (let i = 1; i < L.route.length; i++) {
      const a = L.route[i - 1];
      const b = L.route[i];
      if (a.f !== f || b.f !== f || Math.hypot(b.x - a.x, b.y - a.y) < 6) continue;
      g.save();
      g.translate(((a.x + b.x) / 2) * SCALE, ((a.y + b.y) / 2) * SCALE);
      g.rotate(Math.atan2(b.y - a.y, b.x - a.x));
      g.beginPath();
      g.moveTo(7, 0);
      g.lineTo(-5, -6);
      g.lineTo(-5, 6);
      g.closePath();
      g.fill();
      g.restore();
    }
    // Each stop is one mark on its own point with its number in it (while editing a pack's mark says how many monsters it
    // pulls): a boss larger, gold and ringed, a pack red, the start green, the chest yellow.
    const here = stops.filter((s) => s.f === f);
    for (const s of here) {
      const x = s.x * SCALE;
      const y = s.y * SCALE;
      if (s.t === 'boss') {
        g.strokeStyle = '#ffd36b';
        g.lineWidth = 3;
        g.beginPath();
        g.arc(x, y, 17, 0, 6.283);
        g.stroke();
      }
      const [fill, ink, r] = s.t === 'boss' ? ['#ff9a2e', '#0b0b10', 13] : s.t === 'pack' ? ['#d8402e', '#fff', 11] : s.t === 'chest' ? ['#f5d36b', '#0b0b10', 11] : ['#7fe07f', '#0b0b10', 11];
      const ref = L.route[s.node].ref;
      const text = editing && s.t === 'pack' && ref !== undefined && defv.packs[ref] ? String(packSize(defv.packs[ref])) : String(s.n);
      badge(g, text, x, y, fill, r, ink);
      const adds = s.t === 'boss' && ref !== undefined ? (defv.bosses[ref]?.adds ?? []).reduce((a, m) => a + m.n, 0) : 0;
      if (adds) {
        g.font = `700 14px ${FONT}`;
        g.lineWidth = 4;
        g.strokeStyle = 'rgba(7,6,11,.92)';
        g.strokeText(`+${adds}`, x + 14, y + 22);
        g.fillStyle = '#ffd36b';
        g.fillText(`+${adds}`, x + 14, y + 22);
      }
      taken.push([x - 18, y - 18, x + 18, y + 18]);
    }
    const stairMarks: Array<{ x: number; y: number; text: string; n: number }> = [];
    for (const st of stairs) {
      if (st.from.f === f) stairMarks.push({ x: st.from.x * SCALE, y: st.from.y * SCALE, n: st.n, text: `↧ ${st.n} to ${L.floors[st.to.f].name}` });
      if (st.to.f === f) stairMarks.push({ x: st.to.x * SCALE, y: st.to.y * SCALE, n: st.n, text: `↥ ${st.n} from ${L.floors[st.from.f].name}` });
    }
    for (const m of stairMarks) {
      // A stair end on a stop (a boss at the top of the stairs) is a small square on the stop's corner, so both read.
      const onStop = here.some((st) => Math.hypot(st.x * SCALE - m.x, st.y * SCALE - m.y) < 18);
      const [cx, cy, h] = onStop ? [m.x + 14, m.y - 14, 8] : [m.x, m.y, 14];
      g.fillStyle = '#07060b';
      g.fillRect(cx - h, cy - h, 2 * h, 2 * h);
      g.fillStyle = '#7ab8ff';
      g.fillRect(cx - h + 3, cy - h + 3, 2 * h - 6, 2 * h - 6);
      g.fillStyle = '#07060b';
      g.font = `700 ${onStop ? 10 : 15}px ${FONT}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(m.n), cx, cy + 1);
      g.textAlign = 'left';
      g.textBaseline = 'alphabetic';
      taken.push([cx - h - 2, cy - h - 2, cx + h + 2, cy + h + 2]);
    }
    if (!showNames) return;
    for (const s of here) label(g, stopLabel(L, defv, s), s.x * SCALE, s.y * SCALE, taken, s.t === 'boss' ? '#ffd36b' : '#fff');
    for (const m of stairMarks) label(g, m.text, m.x, m.y, taken, '#a8d0ff');
    if (gy.f === f) label(g, 'Graveyard', gy.x * SCALE, gy.y * SCALE, taken, '#a8e0a0');
  }

  /** A step's radius as an ellipse in canvas pixels (the picture's two axes can have different yards per unit). */
  function radiusOf(f: number, yards: number): { rx: number; ry: number } | null {
    const r = spawns?.regions[f];
    if (!r) return null;
    return { rx: (yards / ((r[4] - r[1]) / LAYOUT_W)) * SCALE, ry: (yards / ((r[3] - r[0]) / LAYOUT_H)) * SCALE };
  }

  /** The edit mode's handles over a floor: the bends, the selected step's radius and monsters, the graveyard, the segment under the pointer. */
  function paintHandles(g: CanvasRenderingContext2D, f: number): void {
    const L = cur;
    const ring = (x: number, y: number, r: number, fill: string, on: boolean): void => {
      g.fillStyle = '#07060b';
      g.beginPath();
      g.arc(x, y, r + 2.5, 0, 6.283);
      g.fill();
      g.fillStyle = on ? '#ffd36b' : fill;
      g.beginPath();
      g.arc(x, y, r, 0, 6.283);
      g.fill();
    };
    const dflt = work?.assist ?? spawns?.assist ?? 10;
    work?.route.forEach((p, i) => {
      if ((p.k !== 'step' && p.k !== 'boss') || p.f !== f) return;
      const rad = p.assist ?? (p.k === 'boss' ? 0 : dflt);
      if (rad <= 0) return;
      const e = radiusOf(f, rad);
      if (!e) return;
      const on = i === sel;
      g.strokeStyle = on ? '#fff' : 'rgba(255,255,255,.22)';
      g.fillStyle = on ? 'rgba(255,255,255,.08)' : 'transparent';
      g.lineWidth = on ? 3 : 1.5;
      g.beginPath();
      g.ellipse(p.x * SCALE, p.y * SCALE, e.rx, e.ry, 0, 0, 6.283);
      g.fill();
      g.stroke();
    });
    L.route.forEach((n, i) => {
      if (n.f !== f) return;
      const pi = ptOf(i);
      const on = (hover?.k === 'pt' && hover.i === pi && hoverF === f) || (drag?.k === 'pt' && drag.i === pi) || pi === sel || picked.has(pi);
      const stair = work?.route[pi]?.k === 'stair';
      if (!n.t && !stair) ring(n.x * SCALE, n.y * SCALE, 6, '#ffffff', on);
      else if (on) {
        g.strokeStyle = '#fff';
        g.lineWidth = 3;
        g.beginPath();
        g.arc(n.x * SCALE, n.y * SCALE, stair ? 19 : 21, 0, 6.283);
        g.stroke();
      }
    });
    const gy = L.graveyard;
    if (gy.f === f) ring(gy.x * SCALE, gy.y * SCALE, 8, '#a8e0a0', (hover?.k === 'grave' && hoverF === f) || drag?.k === 'grave');
    if (hover?.k === 'seg' && hoverF === f && !drag) {
      g.strokeStyle = '#07060b';
      g.lineWidth = 3;
      g.fillStyle = '#ffd36b';
      g.beginPath();
      g.arc(hover.x * SCALE, hover.y * SCALE, 7, 0, 6.283);
      g.fill();
      g.stroke();
    }
    if (marquee?.moved && marquee.f === f) {
      const m = marquee;
      g.fillStyle = 'rgba(255,211,107,.10)';
      g.strokeStyle = '#ffd36b';
      g.lineWidth = 2;
      g.setLineDash([8, 5]);
      g.fillRect(Math.min(m.x0, m.x1), Math.min(m.y0, m.y1), Math.abs(m.x1 - m.x0), Math.abs(m.y1 - m.y0));
      g.strokeRect(Math.min(m.x0, m.x1), Math.min(m.y0, m.y1), Math.abs(m.x1 - m.x0), Math.abs(m.y1 - m.y0));
      g.setLineDash([]);
    }
  }

  /** The patrols' paths, dashed, with a diamond on the first point: under the dots, the selected one (`top`) above them, and the reach circle of the selected step. */
  function paintPaths(g: CanvasRenderingContext2D, f: number, top: boolean): void {
    for (const p of patrols) {
      const on = p.leader === selPatrol;
      if (on !== top) continue;
      g.strokeStyle = on ? '#fff' : PATH_COL;
      g.lineWidth = on ? 3 : 1.5;
      g.setLineDash([7, 5]);
      g.beginPath();
      p.path.forEach((q, i) => {
        if (q.f !== f) return;
        if (i === 0 || p.path[i - 1].f !== f) g.moveTo(q.x * SCALE, q.y * SCALE);
        else g.lineTo(q.x * SCALE, q.y * SCALE);
      });
      g.stroke();
      g.setLineDash([]);
      const a = p.path[0];
      if (a.f === f) {
        const x = a.x * SCALE;
        const y = a.y * SCALE;
        g.fillStyle = on ? '#ffd36b' : PATH_COL;
        g.strokeStyle = '#07060b';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(x, y - 7);
        g.lineTo(x + 6, y);
        g.lineTo(x, y + 7);
        g.lineTo(x - 6, y);
        g.closePath();
        g.fill();
        g.stroke();
      }
    }
    // With a step selected: how far a patrol's path may be from it to join its fight (CONFIG.dungeon.incidents.patrol.reach, in yards).
    const st = work?.route[sel];
    if (top && patrols.length && st && (st.k === 'step' || st.k === 'boss') && st.f === f) {
      const e = radiusOf(f, CONFIG.dungeon.incidents.patrol.reach);
      if (e) {
        g.strokeStyle = PATH_COL;
        g.lineWidth = 2;
        g.setLineDash([3, 4]);
        g.beginPath();
        g.ellipse(st.x * SCALE, st.y * SCALE, e.rx, e.ry, 0, 0, 6.283);
        g.stroke();
        g.setLineDash([]);
      }
    }
  }

  /** The monsters' dots: never drag targets, drawn under the route's handles; while editing the trash is told by who pulls it. */
  function paintDots(g: CanvasRenderingContext2D, f: number): void {
    if (!dots.length) return;
    const sets = entrySets(defv);
    const lit = hl > 0 ? entriesAt(defv, cur, stops.find((s) => s.n === hl)?.node ?? -1) : new Set<string>();
    const trash = new Set((spawns?.trash ?? []).filter((x) => !x.patrol).map((x) => x.guid));
    for (const d of dots) {
      if (d.f !== f) continue;
      const id = npcId(d.entry);
      const x = d.x * SCALE;
      const y = d.y * SCALE;
      const boss = sets.boss.has(id);
      const own = editing ? owner.get(d.guid) : undefined;
      const left = editing && trash.has(d.guid) && own === undefined;
      const pack = editing ? own !== undefined : sets.pack.has(id);
      const elite = d.rank >= 1 && d.rank <= 3;
      const r = boss ? 7 : elite ? 5 : 3.5;
      g.fillStyle = '#07060b';
      g.beginPath();
      g.arc(x, y, r + 1.5, 0, 6.283);
      g.fill();
      if (left) {
        g.strokeStyle = '#ff5a4a';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(x, y, r + 1, 0, 6.283);
        g.stroke();
      } else {
        g.fillStyle = boss ? DOT.boss : pack ? DOT.pack : elite ? DOT.elite : DOT.normal;
        g.beginPath();
        g.arc(x, y, r, 0, 6.283);
        g.fill();
      }
      if (boss) {
        g.strokeStyle = DOT.ring;
        g.lineWidth = 2.5;
        g.beginPath();
        g.arc(x, y, r + 3, 0, 6.283);
        g.stroke();
      }
      const inSel = editing && sel >= 0 && own === sel;
      const inLit = litEntry === d.entry && left;
      if (lit.has(id) || tipDots.includes(d.guid) || inSel || inLit) {
        g.strokeStyle = '#fff';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(x, y, r + 5, 0, 6.283);
        g.stroke();
      }
    }
  }

  /** The dots under the pointer, listed beside it (a DOM tooltip). */
  function showTip(ev: PointerEvent, f: number, px: number, py: number, k: number): void {
    const near = showMobs ? dotsNear(dots, f, px, py, SCALE, HIT * k) : [];
    const guids = near.map((d) => d.guid);
    if (guids.join() !== tipDots.join()) {
      tipDots = guids;
      dirty = true;
    }
    // The stops and stair ends under the pointer first (their names, which the map leaves out while editing), then the monsters.
    const at = (x: number, y: number) => Math.hypot(x * SCALE - px, y * SCALE - py) <= HIT * k;
    const marks = [
      ...stops.filter((s) => s.f === f && at(s.x, s.y)).map((s) => `#${s.n} ${s.t}: ${stopLabel(cur, defv, s)}`),
      ...stairs.flatMap((st) => [
        ...(st.from.f === f && at(st.from.x, st.from.y) ? [`Stair ${st.n}: ↧ to ${cur.floors[st.to.f].name}`] : []),
        ...(st.to.f === f && at(st.to.x, st.to.y) ? [`Stair ${st.n}: ↥ from ${cur.floors[st.from.f].name}`] : []),
      ]),
    ];
    if (!near.length && !marks.length) {
      tip.hidden = true;
      return;
    }
    if (editing && marks.length > 1) marks.push('Several handles here: the selected one drags; click it again for the next.');
    tip.replaceChildren(...marks.map((l) => el('div', 'dg-tipstop', l)), ...(near.length ? tipLines(defv, cur, near) : []).map((l) => el('div', undefined, l)));
    tip.hidden = false;
    const w = tip.offsetWidth;
    tip.style.left = `${Math.max(4, Math.min(window.innerWidth - w - 8, ev.clientX + 16))}px`;
    tip.style.top = `${Math.max(4, Math.min(window.innerHeight - tip.offsetHeight - 8, ev.clientY + 14))}px`;
  }

  function hideTip(): void {
    tip.hidden = true;
    if (tipDots.length) {
      tipDots = [];
      dirty = true;
    }
  }

  function mobsStatus(): void {
    if (!mobsEl) return;
    const floors = new Set(dots.map((d) => d.f)).size;
    mobsEl.textContent = mobsNote || (dots.length ? `${dots.length} monsters on ${floors} floor${floors === 1 ? '' : 's'}` : '');
  }

  function setSpawns(s: Spawns | null): void {
    spawns = s;
    dots = s?.dots ?? [];
    patrols = s?.patrols ?? [];
    selPatrol = -1;
    dotByGuid.clear();
    for (const d of dots) dotByGuid.set(d.guid, d);
  }

  /** Fetches the instance's spawns from the dev server (once each); a dungeon switch drops the old ones. */
  function loadSpawns(): void {
    const id = def.id;
    setSpawns(spawnCache.get(id) ?? null);
    mobsNote = spawns ? '' : 'Loading monsters…';
    mobsStatus();
    dirty = true;
    if (spawns) return;
    fetch(`/api/dungeon-spawns?id=${encodeURIComponent(id)}`)
      .then(async (r) => {
        const body = (await r.json().catch(() => null)) as (Spawns & { error?: string }) | null;
        if (!body) throw new Error('the dev server’s spawn API did not answer');
        if (!r.ok || !body.dots) throw new Error(body.error ?? `HTTP ${r.status}`);
        return body;
      })
      .then((s) => {
        spawnCache.set(id, s);
        if (def.id !== id) return;
        setSpawns(s);
        mobsNote = '';
        mobsStatus();
        // The starting route of an instance nobody has authored takes its bosses' linked adds as soon as they are known.
        if (work && work === base && !authored(def.id) && !drafted(def.id)) {
          base = startRoute();
          work = base;
        }
        if (work) apply(work, true, true);
        else dirty = true;
      })
      .catch((e: Error) => {
        if (def.id !== id) return;
        setSpawns(null);
        mobsNote = `Monsters unavailable: ${e.message}${editing ? ' (steps pull nothing)' : ''}`;
        mobsStatus();
      });
  }

  function paintView(f: number): void {
    const g = views[f].getContext('2d')!;
    g.drawImage(bases[f], 0, 0);
    const hs = stops.find((s) => s.n === hl);
    if (hs && hs.f === f) {
      g.strokeStyle = '#fff';
      g.lineWidth = 4;
      g.beginPath();
      g.arc(hs.x * SCALE, hs.y * SCALE, 30, 0, 6.283);
      g.stroke();
      g.strokeStyle = '#ffd36b';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(hs.x * SCALE, hs.y * SCALE, 34, 0, 6.283);
      g.stroke();
    }
    if (showMobs) paintPaths(g, f, false);
    if (editing) paintHandles(g, f);
    if (showMobs) paintDots(g, f);
    if (showMobs) paintPaths(g, f, true);
    if (marker && marker.f === f) {
      const x = marker.x * SCALE;
      const y = marker.y * SCALE;
      g.fillStyle = '#07060b';
      g.beginPath();
      g.arc(x, y, 14, 0, 6.283);
      g.fill();
      g.fillStyle = marker.paused ? '#ff6a4a' : '#5ad0ff';
      g.beginPath();
      g.arc(x, y, 10, 0, 6.283);
      g.fill();
    }
  }

  function applyView(): void {
    const active = playing || t > 0;
    const curF = active && marker ? marker.f : 0;
    panels.forEach((p, f) => {
      p.classList.toggle('now', active && marker?.f === f);
      p.hidden = editing ? f !== editFloor : gameView && f !== curF;
    });
    floorBtns.forEach((b, f) => b.classList.toggle('on', f === editFloor));
    fitEdit();
    stopRows.forEach((r, i) => {
      r.classList.toggle('hl', stops[i].n === hl);
      r.classList.toggle('at', active && !!marker && marker.node === stops[i].node);
    });
  }

  /**
   * In edit mode, the edited floor as large as the window allows: the full width beside the stops, and no taller than
   * what is left under the controls (the page scrolled to its top). Out of it, the floors' grid sizes them.
   */
  function fitEdit(): void {
    views.forEach((v) => (v.style.width = ''));
    const v = views[editFloor];
    if (!editing || !v || v.closest('figure')?.hidden) return;
    const grid = v.closest('.dg-floors') as HTMLElement;
    const top = v.getBoundingClientRect().top + window.scrollY;
    const tall = window.innerHeight - top - 40;
    const w = Math.max(360, Math.min(grid.clientWidth - 12, (tall * FLOOR_W) / FLOOR_H));
    v.style.width = `${Math.floor(w)}px`;
  }
  window.addEventListener('resize', () => shown && editing && fitEdit());

  function showFloor(f: number): void {
    if (f === editFloor) return;
    editFloor = f;
    hover = null;
    drag = null;
    dirty = true;
    applyView();
  }

  function setMarker(): void {
    const p = positionAt(cur, tl, t);
    marker = p;
    const s = stops.find((x) => x.node === p.node);
    const doing = p.paused && s ? ` · ${s.t === 'pack' || s.t === 'boss' ? 'fighting' : 'at'} #${s.n} ${stopLabel(cur, defv, s)}` : '';
    readout.textContent = `${(t / 1000).toFixed(1)} s / ${(tl.total / 1000).toFixed(1)} s · ${cur.floors[p.f].name}${doing}`;
    scrub.value = String(Math.round(t));
    dirty = true;
  }

  function stop(): void {
    playing = false;
    if (playBtn) playBtn.textContent = 'Play';
  }

  // ---- authoring (issue #231)
  const unsaved = (): boolean => work !== null && work !== base;
  const dungeonAssist = (): number => work?.assist ?? spawns?.assist ?? 10;

  /** The pack a guid list makes on screen: named after its commonest creature, « Name × n », its kinds by entry. */
  function packOf(guids: number[]): PackDef {
    const pts = guids.flatMap((g) => {
      const s = spawns?.trash.find((x) => x.guid === g);
      return s ? [s] : [];
    });
    const { kinds } = packKinds(pts);
    const lead = pts.length ? packLead(pts) : 0;
    return { name: dots.find((d) => d.entry === lead)?.name ?? `npc:${lead}`, look: def.bosses[0].look, mobs: kinds.map((k) => ({ id: npcId(k.entry), loot: '', n: k.n })), level: 0 };
  }

  /** What `work` builds on screen: the layout, the bosses in its order, the packs its steps pull, who pulls what. */
  function derive(): void {
    if (!work) {
      cur = def.layout;
      defv = def;
      owner = new Map();
      leftOut = [];
      return;
    }
    const trash = spawns?.trash ?? [];
    const sp = stepPacks(work, trash, spawns?.regions ?? [], dungeonAssist());
    const c = composeLayout(def.layout.floors, work, sp);
    nodeOfP = c.nodeOf;
    pointOfN = c.pointOf;
    owner = sp.owner;
    leftOut = sp.left;
    cur = c.layout;
    const bossPts = work.route.flatMap((p, i) => (p.k === 'boss' ? [i] : []));
    const bosses: BossDef[] = c.bosses.map((e, k) => {
      const b = def.bosses.find((x) => x.id === npcId(e)) ?? def.bosses[0];
      const pts = (sp.per.get(bossPts[k]) ?? []).flatMap((g) => {
        const t = trash.find((x) => x.guid === g);
        return t ? [t] : [];
      });
      const { adds: _old, ...rest } = b;
      return pts.length ? { ...rest, adds: packKinds(pts).kinds.map((m) => ({ id: npcId(m.entry), loot: '', n: m.n })) } : rest;
    });
    defv = { ...def, layout: c.layout, bosses, packs: c.packAt.map((at) => packOf(sp.per.get(at) ?? [])) } as Instance;
  }

  function push(): void {
    if (!work) return;
    undoStack.push(work);
    if (undoStack.length > 200) undoStack.shift();
  }

  /** Takes `next` as the entry on screen: the layout, the packs, the stops, the stairs and the playback follow it. */
  function apply(next: RouteEntry, side = false, force = false): void {
    if (next === work && !force) return;
    // The box selection holds route indices: a point added, deleted or a boss reordered drops it.
    const prev = work;
    if (picked.size && !(prev && next.route.length === prev.route.length && next.route.every((p, i) => p.k === prev.route[i].k && p.entry === prev.route[i].entry))) picked.clear();
    work = next;
    derive();
    stops = stopsOf(cur);
    setStairs();
    tl = timelineOf(cur, CONFIG.dungeon.speed.move);
    stop();
    t = 0;
    marker = null;
    scrub.max = String(Math.round(tl.total));
    scrub.value = '0';
    readout.textContent = '';
    ensureBases();
    if (side) hl = -1;
    renderSide();
    subEl.textContent = subText();
    applyView();
    dirty = true;
  }

  function refreshEdit(): void {
    const dirtyNow = unsaved();
    const has = authored(def.id);
    editBtn.classList.toggle('on', editing);
    editBtn.textContent = editing ? 'Editing route' : 'Edit route';
    editBar.hidden = !editing && !dirtyNow && !unpatched.has(def.id);
    root.classList.toggle('editing', editing);
    ed.undo.disabled = !undoStack.length;
    const draft = drafted(def.id);
    ed.revert.disabled = !dirtyNow;
    ed.save.disabled = !work || (!dirtyNow && has && !draft) || overrides === null;
    ed.save.title = overrides === null ? 'The dev server’s save API did not answer' : 'Checks the route, writes tools/import-cmangos/routes.json and patches the world with the importer’s own pass for this instance (the draft, if any, is dropped)';
    ed.draft.disabled = !work || !dirtyNow || drafts === null;
    ed.discard.hidden = !draft;
    ed.reset.hidden = !has;
    ed.mark.textContent = dirtyNow
      ? '● unsaved edits'
      : draft
        ? `draft (unchecked; the game plays ${has ? 'the last saved route' : 'nothing: the import refuses an instance with no route'} until you Save)`
        : has
          ? 'authored'
          : 'not drawn yet: the bosses linked (the import refuses it until you save)';
    ed.mark.classList.toggle('unsaved', dirtyNow || draft || !has);
    ed.walk.textContent = `walk ${num(walkOf(cur))} units · ${defv.packs.length} packs`;
    ed.left.textContent = work ? `${leftOut.length} monster${leftOut.length === 1 ? '' : 's'} left out` : '';
    ed.assist.value = String(dungeonAssist());
    ed.slider.value = String(dungeonAssist());
    ed.status.textContent = note;
    ed.stairs.replaceChildren();
    const at = work && editing && sel >= 0 ? work.route[sel] : undefined;
    // A stair is a walk between floors, never a fight: it goes before the selected point (after the one before it) or after it.
    const stairRow = (label: string, after: number, tip: string) => {
      const p = work?.route[after];
      if (!work || !p || p.k === 'chest' || def.layout.floors.length < 2) return;
      ed.stairs.appendChild(el('span', 'dg-glabel', `${label}: from ${def.layout.floors[floorAfter(p)].name} to`));
      def.layout.floors.forEach((x, f) => {
        if (f === floorAfter(p)) return;
        const b = el('button', undefined, `${f + 1}: ${x.name}`);
        b.type = 'button';
        b.title = `${tip} to floor ${f + 1}: drag its two ends where the stairs are`;
        b.onclick = () => {
          if (!work) return;
          const r = addStair(work, after, f);
          if (r.index < 0) return;
          push();
          note = '';
          apply(r.entry);
          select(r.index);
          showFloor(floorAfter(p));
        };
        ed.stairs.appendChild(b);
      });
    };
    if (work && at && sel > 0) stairRow('Stair before it', sel - 1, 'A stair just before this point (the walk goes up or down, then on to it)');
    if (work && at) stairRow('Stair after it', sel, 'A stair just after this point');
    window.onbeforeunload = dirtyNow ? () => 'Unsaved route edits' : null;
  }

  function undo(): void {
    const prev = undoStack.pop();
    if (prev) apply(prev, true);
    note = '';
    refreshEdit();
  }

  /** The pointer in the canvas's own pixels, and how many of them a screen pixel is. */
  function where(ev: PointerEvent | MouseEvent, cv: HTMLCanvasElement): { px: number; py: number; k: number } {
    const r = cv.getBoundingClientRect();
    const k = FLOOR_W / r.width;
    return { px: (ev.clientX - r.left) * k, py: (ev.clientY - r.top) * k, k };
  }

  /** What the pointer is on: a route point, the graveyard, a trash monster (with a step selected), a segment. */
  /** Every route handle within reach on floor `f` (a point, or a stair's arrival), nearest first, a stop ahead of a stair end or a step drawn on it. */
  function pointsAt(f: number, px: number, py: number, reach: number): Array<{ k: 'pt'; i: number; to?: boolean; d: number }> {
    const L = work?.route ?? [];
    const near = (x: number, y: number): number => Math.hypot(x * SCALE - px, y * SCALE - py);
    const out: Array<{ k: 'pt'; i: number; to?: boolean; d: number }> = [];
    L.forEach((n, i) => {
      if (n.f === f) {
        const d = Math.max(0, near(n.x, n.y) - (n.k === 'step' || n.k === 'stair' ? 0 : 8));
        if (d <= reach) out.push({ k: 'pt', i, d });
      }
      if (n.k === 'stair' && n.to && n.to.f === f) {
        const d = near(n.to.x, n.to.y);
        if (d <= reach) out.push({ k: 'pt', i, to: true, d });
      }
    });
    return out.sort((a, b) => a.d - b.d || b.i - a.i);
  }

  /** The leader of the patrol whose creature's dot is under the pointer (a click on it never edits a step). */
  function patrolDot(f: number, px: number, py: number, reach: number): number | undefined {
    const mine = new Map(patrols.flatMap((p) => p.guids.map((g) => [g, p.leader] as const)));
    const d = dotsNear(dots.filter((x) => mine.has(x.guid)), f, px, py, SCALE, reach)[0];
    return d ? mine.get(d.guid) : undefined;
  }

  function hitAt(f: number, px: number, py: number, reach: number): Hit | null {
    const L = work?.route ?? [];
    const near = (x: number, y: number): number => Math.hypot(x * SCALE - px, y * SCALE - py);
    let best: Hit | null = null;
    let bd = reach;
    for (let i = 0; i < L.length; i++) {
      const n = L[i];
      if (n.f === f) {
        // A stop (a boss, the start, the chest) wins over a stair end or a step drawn on it.
        const d = Math.max(0, near(n.x, n.y) - (n.k === 'step' || n.k === 'stair' ? 0 : 8));
        if (d <= bd) [bd, best] = [d, { k: 'pt', i }];
      }
      if (n.k === 'stair' && n.to && n.to.f === f) {
        const d = near(n.to.x, n.to.y);
        if (d <= bd) [bd, best] = [d, { k: 'pt', i, to: true }];
      }
    }
    if (best) return best;
    if (cur.graveyard.f === f && near(cur.graveyard.x, cur.graveyard.y) <= reach) return { k: 'grave' };
    const pd = patrolDot(f, px, py, reach);
    if (pd !== undefined) return { k: 'patrol', leader: pd };
    if (sel >= 0 && (work?.route[sel]?.k === 'step' || work?.route[sel]?.k === 'boss')) {
      const trash = new Set((spawns?.trash ?? []).filter((x) => !x.patrol).map((x) => x.guid));
      const m = dotsNear(dots.filter((d) => trash.has(d.guid)), f, px, py, SCALE, reach)[0];
      if (m) return { k: 'mob', guid: m.guid };
    }
    bd = reach * 0.8;
    for (let i = 0; i + 1 < L.length; i++) {
      const a = L[i].k === 'stair' && L[i].to ? (L[i].to as { x: number; y: number; f: number }) : L[i];
      const b = L[i + 1];
      if (a.f !== f || b.f !== f) continue;
      const ax = a.x * SCALE;
      const ay = a.y * SCALE;
      const vx = b.x * SCALE - ax;
      const vy = b.y * SCALE - ay;
      const len2 = vx * vx + vy * vy;
      const u = len2 ? Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / len2)) : 0;
      const d = Math.hypot(ax + vx * u - px, ay + vy * u - py);
      if (d <= bd) [bd, best] = [d, { k: 'seg', i, x: (ax + vx * u) / SCALE, y: (ay + vy * u) / SCALE }];
    }
    return best;
  }

  const ownerOf = (guid: number) => (e: RouteEntry): number | undefined => stepPacks(e, spawns?.trash ?? [], spawns?.regions ?? [], e.assist ?? spawns?.assist ?? 10).owner.get(guid);

  function select(i: number): void {
    sel = i;
    picked.clear();
    dirty = true;
    renderSide();
  }

  function wire(cv: HTMLCanvasElement, f: number): void {
    const redraw = () => {
      dirty = true;
    };
    cv.onpointerdown = (ev) => {
      if (ev.button !== 0) return;
      if (!editing || !work) {
        // Outside the editor, a patroller's dot or path is still selectable.
        if (!showMobs || !patrols.length) return;
        const { px, py, k } = where(ev, cv);
        selPatrol = patrolDot(f, px, py, HIT * k) ?? patrolNear(patrols, f, px, py, SCALE, HIT * k)[0]?.leader ?? -1;
        dirty = true;
        renderSide();
        return;
      }
      hideTip();
      const { px, py, k } = where(ev, cv);
      let h = hitAt(f, px, py, HIT * k);
      // A patroller's dot, or its path under the pointer with Shift held (a plain press on a line starts the box selection): it is selected, a step is never edited by it.
      const lead = h?.k === 'patrol' ? h.leader : !h && ev.shiftKey ? patrolNear(patrols, f, px, py, SCALE, HIT * k)[0]?.leader : undefined;
      if (lead !== undefined) {
        ev.preventDefault();
        selPatrol = lead;
        dirty = true;
        renderSide();
        return;
      }
      // Off the handles (and anywhere but on a point with Shift held): a box selection starts. A press that doesn't move is
      // a click, settled on release (Shift: a step after the selected point; without: the box selection dropped).
      if (!h || (ev.shiftKey && h.k !== 'pt')) {
        ev.preventDefault();
        marquee = { f, x0: px, y0: py, x1: px, y1: py, shift: ev.shiftKey, moved: false };
        cv.setPointerCapture(ev.pointerId);
        return;
      }
      ev.preventDefault();
      note = '';
      // Shift+click on a boss or a step: it joins the box selection, or leaves it.
      if (h.k === 'pt' && ev.shiftKey && !ev.altKey) {
        if (!pickable(h.i)) {
          note = 'Only bosses and steps are selected together (the start, the chest and the stairs have their own floors).';
          return refreshEdit();
        }
        if (!picked.size && sel >= 0 && pickable(sel)) picked.add(sel);
        if (picked.has(h.i)) picked.delete(h.i);
        else picked.add(h.i);
        if (!picked.size) sel = -1;
        settlePick();
        dirty = true;
        renderSide();
        return refreshEdit();
      }
      // A press on a picked point drags the whole box selection on this floor (a click with no drag keeps that point alone).
      if (h.k === 'pt' && !ev.altKey && picked.has(h.i)) {
        const from = new Map<number, { x: number; y: number }>();
        for (const i of picked) if (work.route[i].f === f) from.set(i, { x: work.route[i].x, y: work.route[i].y });
        drag = { k: 'group', i: h.i, sx: px / SCALE, sy: py / SCALE, from, pushed: false };
        cv.setPointerCapture(ev.pointerId);
        return redraw();
      }
      if (h.k === 'mob') {
        push();
        apply(toggleMonster(work, sel, h.guid, ownerOf(h.guid)));
        return;
      }
      if (h.k === 'pt' && ev.altKey) {
        if (work.route[h.i].k !== 'step' && work.route[h.i].k !== 'stair') {
          note = 'Only a step or a stair can be deleted.';
          return refreshEdit();
        }
        push();
        if (sel === h.i) sel = -1;
        else if (sel > h.i) sel--;
        return apply(deleteStep(work, h.i));
      }
      if (h.k === 'seg') {
        const r = addStep(work, h.i, h.x, h.y, f);
        push();
        apply(r.entry);
        select(r.index);
        drag = { k: 'pt', i: r.index, dx: 0, dy: 0, pushed: true };
      } else if (h.k === 'pt') {
        // Handles on one spot (a stair end on a boss): the selected one is grabbed; a click with no drag then selects the next one.
        const under = pointsAt(f, px, py, HIT * k);
        const held = under.findIndex((c) => c.i === sel);
        if (held >= 0) h = under[held];
        overlap = under.length > 1 && held >= 0 ? { under, at: held } : null;
        select(h.i);
        const n = work.route[h.i];
        const at = h.to && n.to ? n.to : n;
        drag = { k: 'pt', i: h.i, to: h.to, dx: at.x - px / SCALE, dy: at.y - py / SCALE, pushed: false };
      } else {
        const o = work.graveyard;
        drag = { k: 'grave', dx: o.x - px / SCALE, dy: o.y - py / SCALE, pushed: false };
      }
      cv.setPointerCapture(ev.pointerId);
      redraw();
    };
    cv.onpointermove = (ev) => {
      const { px, py, k } = where(ev, cv);
      if (!editing || !work) return showTip(ev, f, px, py, k);
      if (marquee) {
        hideTip();
        marquee.x1 = px;
        marquee.y1 = py;
        if (Math.hypot(px - marquee.x0, py - marquee.y0) > 5 * k) marquee.moved = true;
        return redraw();
      }
      if (drag?.k === 'group') {
        hideTip();
        const dx = px / SCALE - drag.sx;
        const dy = py / SCALE - drag.sy;
        const to = new Map([...drag.from].map(([i, p]) => [i, { x: p.x + dx, y: p.y + dy }] as const));
        const next = movePoints(work, to);
        if (next !== work && (drag.pushed || Math.hypot(dx * SCALE, dy * SCALE) > 3 * k)) {
          if (!drag.pushed) {
            push();
            drag.pushed = true;
          }
          apply(next);
        }
        return redraw();
      }
      if (drag) {
        hideTip();
        const x = px / SCALE + drag.dx;
        const y = py / SCALE + drag.dy;
        const next = drag.k === 'pt' ? (drag.to ? moveStairArrival(work, drag.i, x, y) : movePoint(work, drag.i, x, y)) : moveGraveyard(work, x, y);
        if (next !== work) {
          if (!drag.pushed) {
            push();
            drag.pushed = true;
          }
          apply(next);
        }
        return redraw();
      }
      const h = hitAt(f, px, py, HIT * k);
      const same = JSON.stringify(h) === JSON.stringify(hover) && hoverF === f;
      hover = h;
      hoverF = f;
      // A route handle keeps the tooltip off, but a stop or a stair's end shows its name there.
      if (h && h.k !== 'mob' && !(h.k === 'pt' && (cur.route[nodeOfPt(h.i)]?.t || work?.route[h.i]?.k === 'stair'))) hideTip();
      else showTip(ev, f, px, py, k);
      cv.style.cursor = !h ? 'crosshair' : h.k === 'seg' ? 'copy' : h.k === 'mob' || h.k === 'patrol' ? 'pointer' : 'grab';
      cv.title = h?.k === 'pt' ? 'Drag to move · click to select · right-click or Alt+click deletes a step' : h?.k === 'seg' ? 'Click to add a step here' : h?.k === 'mob' ? 'Click to add this monster to the selected step, or take it out' : h?.k === 'patrol' ? 'A patroller: click to see its path (a step never pulls it)' : '';
      if (!same) redraw();
    };
    const release = () => {
      if (marquee) {
        const m = marquee;
        marquee = null;
        if (work && m.moved) {
          // The bosses and steps of this floor inside the box: they are the selection (Shift: added to it).
          const [x0, x1] = [Math.min(m.x0, m.x1), Math.max(m.x0, m.x1)];
          const [y0, y1] = [Math.min(m.y0, m.y1), Math.max(m.y0, m.y1)];
          const inside = work.route.flatMap((p, i) => (pickable(i) && p.f === m.f && p.x * SCALE >= x0 && p.x * SCALE <= x1 && p.y * SCALE >= y0 && p.y * SCALE <= y1 ? [i] : []));
          if (!m.shift) {
            picked.clear();
            sel = -1;
          } else if (!picked.size && sel >= 0 && pickable(sel)) picked.add(sel);
          for (const i of inside) picked.add(i);
          if (!m.shift && !inside.length) sel = -1;
          settlePick();
          note = picked.size ? `${picked.size} points selected: move them to another floor in the side panel, or drag one of them to move them all.` : '';
          renderSide();
          refreshEdit();
        } else if (work && m.shift) {
          // Shift+click on the map: a step after the selected point, on this floor (a floor change is a stair: « Stair before it » / « Stair after it »).
          if (sel < 0) note = 'Select a point first: the new step goes after it.';
          else if (floorAfter(work.route[sel]) !== f) note = 'Add a stair first: the selected point is on another floor (use « Stair after it » in the bar).';
          else {
            const r = addStep(work, sel, m.x0 / SCALE, m.y0 / SCALE, f);
            if (r.index >= 0) {
              push();
              note = '';
              apply(r.entry);
              select(r.index);
            }
          }
          refreshEdit();
        } else if (picked.size) {
          // A click off the handles drops the box selection.
          picked.clear();
          note = '';
          renderSide();
          refreshEdit();
        }
        return redraw();
      }
      if (drag?.k === 'group') {
        // A click on a picked point with no drag: that point alone is selected.
        if (!drag.pushed) select(drag.i);
        drag = null;
        return redraw();
      }
      // A click (no drag) on a selected handle that shares its spot selects the next handle there.
      if (overlap && drag?.k === 'pt' && !drag.pushed) {
        const next = overlap.under[(overlap.at + 1) % overlap.under.length];
        select(next.i);
        const p = work?.route[next.i];
        note = p ? `Selected ${p.k === 'stair' ? `the stair (${next.to ? 'its arrival' : 'its exit'})` : p.k === 'boss' ? 'the boss' : `the ${p.k}`}: click again for the next one on this spot.` : '';
        refreshEdit();
      }
      overlap = null;
      drag = null;
      redraw();
    };
    cv.onpointerup = release;
    cv.onpointercancel = release;
    cv.onpointerleave = () => {
      hideTip();
      if (hover) {
        hover = null;
        redraw();
      }
    };
    cv.oncontextmenu = (ev) => {
      if (!editing || !work) return;
      const { px, py, k } = where(ev, cv);
      const h = hitAt(f, px, py, HIT * k);
      if (h?.k !== 'pt' || (work.route[h.i].k !== 'step' && work.route[h.i].k !== 'stair')) return;
      ev.preventDefault();
      push();
      note = '';
      hover = null;
      if (sel === h.i) sel = -1;
      else if (sel > h.i) sel--;
      apply(deleteStep(work, h.i));
    };
  }

  async function call(method: 'POST' | 'DELETE', body: unknown, path = '/api/dungeon-routes'): Promise<Record<string, unknown>> {
    const res = await fetch(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (!res.ok) throw new Error(String(data.error ?? `HTTP ${res.status}`));
    return data;
  }

  async function save(): Promise<void> {
    if (!work || overrides === null) return;
    note = 'Saving…';
    refreshEdit();
    try {
      const r = (await call('POST', { id: def.id, entry: work })) as { patched: boolean; reason?: string; ms: number; importing?: boolean };
      overrides[def.id] = work;
      if (drafts) delete drafts[def.id];
      base = work;
      undoStack = [];
      rows();
      if (r.patched) {
        unpatched.delete(def.id);
        def.layout = cur;
        def.bosses = defv.bosses;
        def.packs = defv.packs;
        note = `Saved: routes.json written and the world patched (${r.ms} ms).`;
      } else {
        unpatched.add(def.id);
        note = 'Saved to routes.json; the world lacks what this route pulls: importing… (Play shows the saved route; the game gets it after the import)';
        void watchImport();
      }
      subEl.textContent = subText();
    } catch (e) {
      note = `Not saved: ${(e as Error).message}${drafts ? ' (Save draft keeps it as it is, to finish later)' : ''}`;
    }
    refreshEdit();
    renderSide();
  }

  /** Keeps the route on screen as a draft: no check, no world patch; it opens again next time. */
  async function saveDraftNow(): Promise<void> {
    if (!work || drafts === null) return;
    const entry = work;
    try {
      await call('POST', { id: def.id, entry }, '/api/dungeon-routes/drafts');
      drafts[def.id] = entry;
      base = entry;
      note = 'Draft saved (unchecked): it opens again here; Save checks it and gives it to the game.';
      rows();
    } catch (e) {
      note = `Draft not saved: ${(e as Error).message}`;
    }
    refreshEdit();
  }

  async function discardDraft(): Promise<void> {
    if (!drafted(def.id) || !confirm(`Drop ${def.name}’s draft? ${authored(def.id) ? 'The last saved route' : 'The bosses linked'} come${authored(def.id) ? 's' : ''} back.`)) return;
    try {
      await call('DELETE', { id: def.id }, '/api/dungeon-routes/drafts');
      delete drafts![def.id];
      base = overrides?.[def.id] ?? startRoute();
      undoStack = [];
      sel = -1;
      picked.clear();
      note = 'Draft dropped.';
      rows();
      apply(base, true, true);
    } catch (e) {
      note = `Draft not dropped: ${(e as Error).message}`;
    }
    refreshEdit();
  }

  /** The full import a save started: its time on the status line, its last lines when it fails, a reload on the same dungeon when it ends. */
  async function watchImport(): Promise<void> {
    for (;;) {
      await new Promise((r) => setTimeout(r, 1000));
      try {
        const s = (await (await fetch('/api/dungeon-routes/import')).json()) as { state: string; startedAt?: number; ms?: number; tail: string[] };
        if (s.state === 'running') note = `Importing… ${Math.round((Date.now() - (s.startedAt ?? Date.now())) / 1000)} s (the world lacks what this route pulls; Play shows the saved route, the game gets it after the import)`;
        else if (s.state === 'done') {
          note = `Imported in ${Math.round((s.ms ?? 0) / 1000)} s: reloading…`;
          refreshEdit();
          setTimeout(() => location.reload(), 600);
          return;
        } else if (s.state === 'failed') {
          note = `The import failed: ${s.tail.slice(-3).join(' | ')}`;
          refreshEdit();
          return;
        }
      } catch {
        note = 'Importing… (the dev server did not answer)';
      }
      refreshEdit();
    }
  }

  async function resetToAutomatic(): Promise<void> {
    if (!authored(def.id) || !confirm(`Drop ${def.name}’s authored route? The editor starts again from its bosses linked, and the import refuses it until you save again.`)) return;
    try {
      await call('DELETE', { id: def.id });
      delete overrides![def.id];
      note = 'Back to the bosses linked: reloading…';
      subEl.textContent = subText();
      refreshEdit();
      setTimeout(() => location.reload(), 400);
    } catch (e) {
      note = `Not reset: ${(e as Error).message}`;
      refreshEdit();
    }
  }

  function subText(): string {
    const L = cur;
    const kind = raidIds.has(def.id) ? 'Raid' : 'Dungeon';
    return `${kind} ${def.id} · levels ${def.minLevel}-${def.maxLevel} · ${L.floors.length} floor${L.floors.length > 1 ? 's' : ''} · ${stops.filter((s) => s.t === 'boss').length} bosses, ${stops.filter((s) => s.t === 'pack').length} packs, ${stairs.length} stair${stairs.length === 1 ? '' : 's'}${gaps.length ? ` (${gaps.length} missing)` : ''} · route of ${L.route.length} nodes, ${num(walkOf(L))} units of walk · ${authored(def.id) ? 'authored' : 'not drawn'}${drafted(def.id) ? ' · draft' : ''}`;
  }

  /** The side: the selected step's panel, the stops (a boss's ↑ ↓ reorders), the stairs, the trash no step pulls. */
  function renderSide(): void {
    const L = cur;
    const side = el('ol', 'dg-stops');
    stopRows = stops.map((s) => {
      const li = el('li');
      li.dataset.n = String(s.n);
      li.append(el('b', undefined, String(s.n)), el('span', 'dg-kind', s.t), el('span', 'dg-sname', stopLabel(L, defv, s)), el('span', 'dg-sfloor', L.floors[s.f].name));
      if (editing && s.t === 'boss') {
        const mv = el('span', 'dg-mv');
        for (const [dir, glyph, tip] of [[-1, '↑', 'Fight this boss one place earlier'], [1, '↓', 'Fight this boss one place later']] as const) {
          const b = el('button', undefined, glyph);
          b.type = 'button';
          b.title = tip;
          b.disabled = !work || moveBoss(work, ptOf(s.node), dir) === work;
          b.onclick = (ev) => {
            ev.stopPropagation();
            if (!work) return;
            const next = moveBoss(work, ptOf(s.node), dir);
            if (next === work) return;
            push();
            note = '';
            sel = -1;
            picked.clear();
            apply(next, true);
          };
          mv.appendChild(b);
        }
        li.appendChild(mv);
        // Drag a boss row onto another boss's row: it takes that place in the fight order (the steps stay where they are).
        li.draggable = true;
        li.classList.add('dg-dragboss');
        li.ondragstart = (ev) => {
          dragBoss = ptOf(s.node);
          ev.dataTransfer?.setData('text/plain', String(s.n));
          if (ev.dataTransfer) ev.dataTransfer.effectAllowed = 'move';
          li.classList.add('dragging');
        };
        li.ondragend = () => {
          dragBoss = -1;
          li.classList.remove('dragging');
          for (const r of side.querySelectorAll('.drop-above, .drop-below')) r.classList.remove('drop-above', 'drop-below');
        };
        li.ondragover = (ev) => {
          if (dragBoss < 0 || dragBoss === ptOf(s.node) || !work) return;
          ev.preventDefault();
          const bosses = work.route.flatMap((p, k) => (p.k === 'boss' ? [k] : []));
          const below = bosses.indexOf(ptOf(s.node)) > bosses.indexOf(dragBoss);
          li.classList.toggle('drop-below', below);
          li.classList.toggle('drop-above', !below);
        };
        li.ondragleave = () => li.classList.remove('drop-above', 'drop-below');
        li.ondrop = (ev) => {
          ev.preventDefault();
          const from = dragBoss;
          dragBoss = -1;
          if (!work || from < 0) return;
          const next = moveBossTo(work, from, ptOf(s.node));
          if (next === work) return;
          push();
          note = '';
          sel = -1;
          picked.clear();
          apply(next, true);
        };
      }
      li.onmouseenter = () => {
        hl = s.n;
        dirty = true;
        applyView();
      };
      li.onmouseleave = () => {
        hl = -1;
        dirty = true;
        applyView();
      };
      li.onclick = () => {
        hl = hl === s.n ? -1 : s.n;
        if (editing) {
          select(ptOf(s.node));
          showFloor(s.f);
        }
        dirty = true;
        applyView();
        if (!editing) panels[s.f].scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      };
      side.appendChild(li);
      return li;
    });
    sideBox.replaceChildren();
    const pat = patrols.find((x) => x.leader === selPatrol);
    if (pat) {
      const box = el('div', 'dg-step');
      box.appendChild(el('h3', undefined, `Patroller: ${pat.name}`));
      const list = el('ul', 'dg-stairs');
      const rank = rankName(pat.rank);
      list.appendChild(el('li', undefined, `Level ${pat.level}${rank ? ` · ${rank}` : ''}${pat.guids.length > 1 ? ` · group of ${pat.guids.length}` : ''}`));
      list.appendChild(el('li', undefined, `Path: ${pat.path.length} points`));
      list.appendChild(el('li', undefined, 'Out of the steps: yes'));
      const reach = CONFIG.dungeon.incidents.patrol.reach;
      const joins = pat.near
        .filter((n) => n.yd <= reach)
        .map((n) => {
          const nd = L.route.findIndex((r) => r.t === n.t && r.ref === n.ref);
          const stop = stops.find((x) => x.node === nd);
          return `${stop ? `stop ${stop.n}: ${stopLabel(L, defv, stop)}` : `${n.t} ${n.ref}`} (${n.yd} yd)`;
        });
      list.appendChild(el('li', undefined, `Joins: ${joins.length ? joins.join(', ') : `no fight within ${reach} yd`}`));
      box.appendChild(list);
      const close = el('button', undefined, 'Clear');
      close.type = 'button';
      close.onclick = () => {
        selPatrol = -1;
        dirty = true;
        renderSide();
      };
      box.appendChild(close);
      sideBox.appendChild(box);
    }
    if (editing && work && picked.size > 1) {
      // The box selection's panel: what it holds, and the floor buttons that move it all at once.
      const w = work;
      const pts = [...picked].sort((a, b) => a - b).map((i) => w.route[i]);
      const nb = pts.filter((p) => p.k === 'boss').length;
      const floorsOf = [...new Set(pts.map((p) => p.f))].map((f) => L.floors[f]?.name ?? `floor ${f + 1}`);
      const box = el('div', 'dg-step');
      box.appendChild(el('h3', undefined, `${picked.size} points selected`));
      box.appendChild(el('p', undefined, `${nb} boss${nb === 1 ? '' : 'es'}, ${pts.length - nb} step${pts.length - nb === 1 ? '' : 's'} · on ${floorsOf.join(', ')}`));
      if (L.floors.length > 1) {
        const fr = el('div', 'dg-steprow');
        fr.appendChild(el('span', 'dg-glabel', 'Floor'));
        L.floors.forEach((x, f) => {
          const all = pts.every((p) => p.f === f);
          const b = el('button', all ? 'on' : undefined, `${f + 1}: ${x.name}`);
          b.type = 'button';
          b.disabled = all;
          b.title = `Moves the ${picked.size} selected points to floor ${f + 1}, each at the same place: put a stair where the route changes floor`;
          b.onclick = () => {
            if (!work) return;
            push();
            note = `Moved ${picked.size} points to ${x.name}: put a stair where the route changes floor.`;
            apply(setFloors(work, picked, f));
            showFloor(f);
            refreshEdit();
          };
          fr.appendChild(b);
        });
        box.appendChild(fr);
      }
      const clear = el('button', undefined, 'Clear the selection');
      clear.type = 'button';
      clear.onclick = () => {
        picked.clear();
        note = '';
        dirty = true;
        renderSide();
        refreshEdit();
      };
      box.append(clear, el('p', 'dg-hint', 'Drag one of them to move them all on this floor. Shift+click a boss or a step adds it or takes it out; Shift+drag a box adds the ones inside; a click off them (or Esc) clears.'));
      sideBox.appendChild(box);
    }
    const step = editing && work && sel >= 0 && (work.route[sel]?.k === 'step' || work.route[sel]?.k === 'boss') ? work.route[sel] : null;
    if (step && work) {
      const isBoss = step.k === 'boss';
      const box = el('div', 'dg-step');
      box.appendChild(el('h3', undefined, isBoss ? `Boss: ${kindName(npcId(step.entry ?? 0))}` : `Step ${sel + 1}`));
      const row = el('div', 'dg-steprow');
      const inp = el('input');
      inp.type = 'number';
      inp.min = isBoss ? '0' : '1';
      inp.max = '100';
      inp.value = String(step.assist ?? (isBoss ? 0 : dungeonAssist()));
      inp.onchange = () => {
        if (!work) return;
        const v = Number(inp.value);
        push();
        apply(setStepAssist(work, sel, isBoss ? (v >= 0 ? v : undefined) : v > 0 ? v : undefined));
      };
      const use = el('button', undefined, isBoss ? 'Use 0 yd (linked and clicked adds only)' : `Use the dungeon’s ${dungeonAssist()} yd`);
      use.type = 'button';
      use.disabled = step.assist === undefined;
      use.onclick = () => {
        if (!work) return;
        push();
        apply(setStepAssist(work, sel, undefined));
      };
      row.append(el('span', 'dg-glabel', 'Radius'), inp, el('span', 'dg-glabel', 'yd'), use);
      box.appendChild(row);
      if (L.floors.length > 1) {
        const fr = el('div', 'dg-steprow');
        fr.appendChild(el('span', 'dg-glabel', 'Floor'));
        L.floors.forEach((x, f) => {
          const b = el('button', f === step.f ? 'on' : undefined, `${f + 1}: ${x.name}`);
          b.type = 'button';
          b.disabled = f === step.f;
          b.title = `Moves this ${isBoss ? 'boss' : 'step'} to floor ${f + 1} at the same place: drag it where it stands, and put a stair before and after it`;
          b.onclick = () => {
            if (!work) return;
            const at = sel;
            push();
            note = `Moved to ${x.name}: put a stair before it and after it if the route changes floor there.`;
            apply(setFloor(work, at, f));
            select(at);
            showFloor(f);
          };
          fr.appendChild(b);
        });
        box.appendChild(fr);
      }
      const mine = [...owner].filter(([, i]) => i === sel).map(([g]) => g);
      const byName = new Map<string, number>();
      for (const g of mine) byName.set(dotByGuid.get(g)?.name ?? `spawn ${g}`, (byName.get(dotByGuid.get(g)?.name ?? `spawn ${g}`) ?? 0) + 1);
      const list = el('ul', 'dg-stairs');
      for (const [n, c] of byName) list.appendChild(el('li', undefined, `${n} × ${c}`));
      if (!byName.size) list.appendChild(el('li', undefined, isBoss ? 'No add: the boss fights alone.' : 'No monster: this step is a bend of the walk.'));
      box.append(list, el('p', 'dg-hint', isBoss ? 'Click a monster on the map to add it to this boss as an add, or take it out (0 yd: linked and clicked adds only).' : 'Click a monster on the map to add it to this step or take it out.'));
      sideBox.appendChild(box);
    }
    const stair = editing && work && sel >= 0 && work.route[sel]?.k === 'stair' ? work.route[sel] : null;
    if (stair?.to && work) {
      const box = el('div', 'dg-step');
      box.appendChild(el('h3', undefined, `Stair (point ${sel + 1})`));
      for (const end of ['from', 'to'] as const) {
        const on = end === 'from' ? stair.f : stair.to.f;
        const other = end === 'from' ? stair.to.f : stair.f;
        const fr = el('div', 'dg-steprow');
        fr.appendChild(el('span', 'dg-glabel', end === 'from' ? 'From ↧' : 'To ↥'));
        L.floors.forEach((x, f) => {
          const b = el('button', f === on ? 'on' : undefined, `${f + 1}: ${x.name}`);
          b.type = 'button';
          b.disabled = f === on;
          b.title =
            f === other
              ? `Swaps the stair’s two ends: it then goes from ${L.floors[other].name} to ${L.floors[on].name}`
              : `Puts the stair’s ${end === 'from' ? 'exit' : 'arrival'} on floor ${f + 1}, at the same place: drag it where the stairs are`;
          b.onclick = () => {
            if (!work) return;
            const at = sel;
            const next = setStairFloor(work, at, end, f);
            if (next === work) return;
            push();
            note =
              f === other
                ? `Stair reversed: from ${L.floors[next.route[at].f].name} to ${L.floors[next.route[at].to!.f].name}. The stops around it may now need their own floors.`
                : `The stair’s ${end === 'from' ? 'exit' : 'arrival'} is on ${x.name}: drag it where the stairs are.`;
            apply(next);
            select(at);
            showFloor(next.route[at].f);
          };
          fr.appendChild(b);
        });
        const show = el('button', undefined, 'Show');
        show.type = 'button';
        show.title = `Shows the floor of the stair’s ${end === 'from' ? 'exit' : 'arrival'}`;
        show.onclick = () => showFloor(on);
        fr.appendChild(show);
        box.appendChild(fr);
      }
      box.appendChild(el('p', 'dg-hint', 'The route walks to the exit on the « From » floor and goes on from the arrival on the « To » floor. Each end drags on its own floor.'));
      sideBox.appendChild(box);
    }
    sideBox.append(el('h3', undefined, 'Stops in route order'), side);
    if (editing) sideBox.insertBefore(el('p', 'dg-hint', 'Drag a boss onto another to change the order the bosses are fought in (or its ↑ ↓).'), side);
    if (stairs.length) {
      sideBox.appendChild(el('h3', undefined, 'Stairs'));
      const sl = el('ul', 'dg-stairs');
      for (const st of stairs) {
        const li = el('li', editing && work && ptOf(st.from.node) === sel ? 'on' : undefined, `Stair ${st.n}: ${L.floors[st.from.f].name} ↧ → ↥ ${L.floors[st.to.f].name}`);
        if (editing && work) {
          li.classList.add('dg-pick');
          li.title = 'Select this stair: its panel sets its From and To floors';
          li.onclick = () => {
            select(ptOf(st.from.node));
            showFloor(st.from.f);
            requestAnimationFrame(() => sideBox.querySelector('.dg-step')?.scrollIntoView({ block: 'nearest' }));
          };
        }
        sl.appendChild(li);
      }
      sideBox.appendChild(sl);
    }
    if (gaps.length) {
      sideBox.appendChild(el('h3', 'dg-gaps', `${gaps.length} missing stair${gaps.length === 1 ? '' : 's'} (Save refuses the route until each has one)`));
      const gl = el('ul', 'dg-stairs dg-gapl');
      const nameAt = (node: number) => {
        const st = stops.find((x) => x.node === node);
        if (st) return stopLabel(L, defv, st);
        const i = ptOf(node);
        const real = stairs.find((x) => ptOf(x.from.node) === i);
        if (real) return `Stair ${real.n}’s ${node === real.from.node ? 'exit' : 'arrival'}`;
        return work?.route[i]?.k === 'step' ? `step ${i + 1}` : `point ${i + 1}`;
      };
      for (const g of gaps) {
        const li = el('li', undefined, `${nameAt(g.from.node)} (${L.floors[g.from.f].name}) → ${nameAt(g.to.node)} (${L.floors[g.to.f].name})`);
        if (editing && work) {
          li.classList.add('dg-pick');
          li.title = 'Select the point after the gap: « Stair before it » in the bar puts the stair';
          li.onclick = () => {
            select(ptOf(g.to.node));
            showFloor(g.from.f);
            requestAnimationFrame(() => sideBox.querySelector('.dg-step')?.scrollIntoView({ block: 'nearest' }));
          };
        }
        gl.appendChild(li);
      }
      sideBox.appendChild(gl);
    }
    if (editing && work && leftOut.length) {
      sideBox.appendChild(el('h3', undefined, `${leftOut.length} monsters left out (not fought)`));
      const byEntry = new Map<number, { name: string; n: number }>();
      for (const g of leftOut) {
        const d = dotByGuid.get(g);
        if (!d) continue;
        const e = byEntry.get(d.entry) ?? { name: d.name, n: 0 };
        e.n++;
        byEntry.set(d.entry, e);
      }
      const ul = el('ul', 'dg-left');
      for (const [entry, e] of [...byEntry].sort((a, b) => b[1].n - a[1].n)) {
        const li = el('li', undefined, `${e.name} × ${e.n}`);
        li.onmouseenter = () => {
          litEntry = entry;
          dirty = true;
        };
        li.onmouseleave = () => {
          litEntry = -1;
          dirty = true;
        };
        ul.appendChild(li);
      }
      sideBox.appendChild(ul);
    }
    refreshEdit();
  }

  /** The stairs drawn are the route's stair points only; a floor change with none is a gap, listed for the author to fill. */
  function setStairs(): void {
    const found = stairsOf(cur);
    const route = work?.route;
    if (!route) {
      stairs = found;
      gaps = [];
      return;
    }
    // A stair point is two nodes, its exit then its arrival: a jump between nodes of two different points (a stair's arrival, then a stop on a third floor) is a gap.
    const real = (st: Stair) => ptOf(st.from.node) === ptOf(st.to.node) && route[ptOf(st.from.node)]?.k === 'stair';
    stairs = found.filter(real).map((st, k) => ({ ...st, n: k + 1 }));
    gaps = found.filter((st) => !real(st));
  }

  /**
   * « Simulate » (the owner, 2026-11-24: « a way to run a simulation of a specific dungeon through the dungeons workshop, this way I
   * can tweak the route to see the results »): the route played headless by the balance report's group (tools/dungeon-routes/
   * simulate.ts, POST /api/dungeon-sim), the route being edited when editing (saved or not), else the world's.
   */
  function simControls(): HTMLElement {
    const g = el('span', 'dg-group dg-simbar');
    const runs = el('select');
    for (const n of [5, 10, 20, 50]) {
      const o = el('option', undefined, `${n} runs`);
      o.value = String(n);
      runs.appendChild(o);
    }
    runs.value = '10';
    const raid = def.id.startsWith('raid:');
    const level = el('input');
    level.type = 'number';
    level.min = '1';
    level.max = String(CONFIG.levels.max);
    level.placeholder = String(simLevelOf(def));
    level.disabled = raid;
    level.title = raid ? 'A raid plays at 60, its guild of 40' : `The group's level (empty: ${simLevelOf(def)}, the middle of the dungeon's levels)`;
    const btn = el('button', undefined, 'Simulate');
    btn.type = 'button';
    btn.title = 'Plays the route headless: a group of the level (the default hero as DPS in greens, a tank, a healer and two DPS at mastery 50), no incident; while editing, the route as it is now, saved or not';
    btn.onclick = () => void simulate(Number(runs.value), level.value ? Number(level.value) : undefined, btn);
    g.append(el('span', 'dg-glabel', 'Simulate'), runs, el('span', 'dg-glabel', 'level'), level, btn);
    return g;
  }

  async function simulate(runs: number, level: number | undefined, btn: HTMLButtonElement): Promise<void> {
    const id = def.id;
    const edited = editing && !!work;
    btn.disabled = true;
    simBox.hidden = false;
    simBox.replaceChildren(el('div', 'dg-simhead', `Simulating ${runs} runs of ${def.name}${edited ? ' (the route being edited)' : ''}…`));
    try {
      const entry = (await call('POST', { id, runs, level, entry: edited ? work : undefined }, '/api/dungeon-sim')) as unknown as SimEntry;
      // (The list's score follows the run just played, whichever instance is on screen now.)
      loadScores();
      if (def.id !== id) return;
      simHist = [entry, ...simHist];
      simShown = 0;
      simOpen = true;
      renderSims();
    } catch (e) {
      if (def.id === id) simBox.replaceChildren(el('div', 'dg-simerr', `Simulation failed: ${(e as Error).message}`));
    } finally {
      btn.disabled = false;
    }
  }

  /** The instance's runs kept and main's run of its route, from the dev server: the newest run shows, else main's. */
  function loadSims(): void {
    const id = def.id;
    simHist = [];
    simMain = null;
    simShown = -1;
    fetch(`/api/dungeon-sim?id=${encodeURIComponent(id)}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ history: SimEntry[]; main: MainRun | null }>) : null))
      .then((j) => {
        if (!j || def.id !== id) return;
        simHist = j.history;
        simMain = j.main;
        simShown = simHist.length ? 0 : -1;
        renderSims();
      })
      .catch(() => undefined);
  }

  /** A run's outcome in one line: the runs cleared and given up, the wipes and minutes a run. */
  function outcome(r: SimRun): string {
    const pct = (n: number) => `${Math.round((100 * n) / r.runs)} %`;
    return `${r.done} cleared (${pct(r.done)}), ${r.gaveUp} given up${r.kicked ? `, ${r.kicked} kicked` : ''}${r.unfinished ? `, ${r.unfinished} unfinished` : ''} · ${r.wipes.toFixed(1)} wipes and ${Math.round(r.minutes)} min a run`;
  }

  /**
   * The run shown (the newest kept, one picked in the list, or main's) beside main's run of the route: the outcomes, the stops
   * where either wiped (wipes a run, the runs given up there), and the runs kept to pick another.
   */
  function renderSims(): void {
    const shown = simShown >= 0 ? simHist[simShown] : null;
    const r = shown?.result ?? simMain?.result;
    if (!r) {
      simBox.hidden = true;
      return;
    }
    simBox.hidden = false;
    const main = shown ? simMain : null;
    const head = el('div', 'dg-simhead');
    const fold = el('button', 'dg-simclose', simOpen ? '▾' : '▸');
    fold.type = 'button';
    fold.title = simOpen ? 'Fold the simulations to this line' : 'Unfold the simulations';
    fold.onclick = () => {
      simOpen = !simOpen;
      renderSims();
    };
    head.append(
      fold,
      el(
        'span',
        undefined,
        shown
          ? `${r.name}, level ${r.level}, ${r.runs} runs of ${shown.edited ? 'the route being edited' : 'the world’s route'} (${whenText(shown.at)}): ${outcome(r)}`
          : `${r.name} on main v${simMain!.version} (npm run balance:main, ${whenText(simMain!.date)}), level ${r.level}, ${r.runs} runs: ${outcome(r)}`,
      ),
    );
    if (!simOpen) {
      simBox.replaceChildren(head);
      return;
    }
    const parts: HTMLElement[] = [head];
    if (main) {
      const m = main.result;
      parts.push(el('div', 'dg-simmain', `Main v${main.version}${m.level !== r.level ? ` (at level ${m.level})` : ''}, ${m.runs} runs of the world’s route: ${outcome(m)}`));
    } else if (shown) parts.push(el('div', 'dg-simnote', 'No run of main to compare with: npm run balance:main plays every route on main (local/workflow/main-v<version>@<commit>-routes.json).'));

    // The stops where either wiped, matched by their place in the route and their name.
    const key = (s: SimStop) => `${s.i}|${s.name}`;
    const rows = new Map<string, { s: SimStop; cur?: SimStop; main?: SimStop }>();
    for (const s of r.stops) if (s.wipes > 0) rows.set(key(s), { s, cur: s });
    if (main) for (const s of main.result.stops) if (s.wipes > 0) rows.set(key(s), { ...(rows.get(key(s)) ?? { s }), main: s });
    const list = [...rows.values()].sort((a, b) => (b.cur?.gaveUp ?? 0) - (a.cur?.gaveUp ?? 0) || (b.cur?.wipes ?? 0) - (a.cur?.wipes ?? 0) || (b.main?.gaveUp ?? 0) - (a.main?.gaveUp ?? 0) || a.s.i - b.s.i);
    if (!list.length) parts.push(el('div', 'dg-simok', 'No wipe: every stop is within this group’s reach.'));
    else {
      parts.push(el('div', 'dg-simnote', 'The stops where the groups wiped, the ones they gave up on first (CONFIG.dungeon.tries wipes in a row): take monsters out of them, then simulate again.'));
      const table = el('table', 'dg-simtable');
      const top = el('tr');
      for (const h of ['Stop', 'Wipes a run', 'Given up', 'A fight', ...(main ? [`Main: wipes a run`, 'Main: given up'] : [])]) top.appendChild(el('th', undefined, h));
      table.appendChild(top);
      const per = (s: SimStop | undefined, runs: number) => (s ? (s.wipes / runs).toFixed(2) : '–');
      const gave = (s: SimStop | undefined, runs: number) => (s?.gaveUp ? `${s.gaveUp} (${Math.round((100 * s.gaveUp) / runs)} %)` : '');
      for (const { s, cur, main: ms } of list) {
        const tr = el('tr', cur?.gaveUp ? 'lock' : undefined);
        tr.append(
          el('td', undefined, `${s.t === 'boss' ? 'Boss' : 'Pack'} ${s.name} (floor ${s.f + 1})`),
          el('td', undefined, per(cur, r.runs)),
          el('td', undefined, gave(cur, r.runs)),
          el('td', undefined, cur ? `${cur.fightS} s` : ''),
        );
        if (main) tr.append(el('td', 'main', per(ms, main.result.runs)), el('td', 'main', gave(ms, main.result.runs)));
        tr.title = editing ? 'Select this stop (take monsters out of a pack: click them to drop them from its step, or lower its radius)' : 'Edit route to select it';
        tr.onclick = () => {
          if (!editing || !work) return;
          // The route point the stop stands for: the step or the boss at its place.
          const k = work.route.findIndex((p) => (p.k === 'step' || p.k === 'boss') && (p.k === 'boss') === (s.t === 'boss') && p.f === s.f && Math.abs(p.x - s.x) < 0.05 && Math.abs(p.y - s.y) < 0.05);
          if (k < 0) return;
          showFloor(s.f);
          select(k);
        };
        table.appendChild(tr);
      }
      parts.push(table);
    }

    // The runs kept, and main's: one click shows it.
    if (simHist.length || simMain) {
      const kept = el('div', 'dg-simruns');
      kept.appendChild(el('span', 'dg-glabel', 'Runs'));
      const pick = (label: string, tip: string, at: number) => {
        const b = el('button', at === simShown ? 'on' : undefined, label);
        b.type = 'button';
        b.title = tip;
        b.onclick = () => {
          simShown = at;
          renderSims();
        };
        kept.appendChild(b);
      };
      const pct = (x: SimRun) => `${Math.round((100 * x.done) / x.runs)} %`;
      if (simMain) pick(`main v${simMain.version} · ${pct(simMain.result)}`, `Main's run of the world's route, ${whenText(simMain.date)} (${simMain.result.runs} runs, level ${simMain.result.level})`, -1);
      simHist.forEach((h, k) =>
        pick(`${whenText(h.at)} · L${h.result.level} · ${h.result.runs} · ${h.edited ? 'edited' : 'world'} · ${pct(h.result)}`, `${h.edited ? 'The route being edited' : 'The world’s route'}: ${outcome(h.result)}`, k),
      );
      parts.push(kept);
    }
    simBox.replaceChildren(...parts);
  }

  function build(): void {
    const L = cur;
    stops = stopsOf(L);
    setStairs();
    tl = timelineOf(L, CONFIG.dungeon.speed.move);
    playing = false;
    t = 0;
    hl = -1;
    marker = null;
    drag = null;
    hover = null;
    stage.replaceChildren();
    const title = el('h2', 'dg-title', def.name);
    subEl = el('p', 'dg-sub', subText());
    const ctl = el('div', 'dg-controls');
    playBtn = el('button', 'dg-play', 'Play');
    playBtn.type = 'button';
    playBtn.onclick = () => {
      if (!playing && t >= tl.total) t = 0;
      playing = !playing;
      last = performance.now();
      playBtn.textContent = playing ? 'Pause' : 'Play';
      setMarker();
      applyView();
    };
    const rewind = el('button', undefined, 'Rewind');
    rewind.type = 'button';
    rewind.onclick = () => {
      t = 0;
      stop();
      setMarker();
      applyView();
    };
    const speeds = el('span', 'dg-group');
    speeds.appendChild(el('span', 'dg-glabel', 'Speed'));
    const sbtns = SPEEDS.map((k) => {
      const b = el('button', k === speedK ? 'on' : undefined, `×${k}`);
      b.type = 'button';
      b.onclick = () => {
        speedK = k;
        sbtns.forEach((x, i) => x.classList.toggle('on', SPEEDS[i] === k));
      };
      return b;
    });
    speeds.append(...sbtns);
    const gv = el('label', 'dg-gv');
    const gvBox = el('input');
    gvBox.type = 'checkbox';
    gvBox.checked = gameView;
    gvBox.onchange = () => {
      gameView = gvBox.checked;
      applyView();
    };
    gv.append(gvBox, document.createTextNode(' Game view (current floor only)'));
    scrub = el('input', 'dg-scrub');
    scrub.type = 'range';
    scrub.min = '0';
    scrub.max = String(Math.round(tl.total));
    scrub.value = '0';
    scrub.oninput = () => {
      t = Number(scrub.value);
      stop();
      setMarker();
      applyView();
    };
    readout = el('span', 'dg-readout');
    editBtn = el('button', 'dg-editbtn', 'Edit route');
    editBtn.type = 'button';
    editBtn.title = 'Author the route: the bosses in order, steps between them, each pulling the trash around it';
    editBtn.onclick = () => {
      editing = !editing;
      if (editing && !unsaved()) {
        // A draft opens first, then an authored entry; else the start, the bosses and the chest linked, as the import places them.
        base = drafts?.[def.id] ?? overrides?.[def.id] ?? startRoute();
        work = base;
        undoStack = [];
        sel = -1;
        picked.clear();
        note = drafted(def.id) ? 'Your draft is open: Save checks it and gives it to the game.' : authored(def.id) ? '' : 'Start from the bosses: put the steps and the stairs between them (Save draft keeps a route half drawn).';
      } else if (!editing && !unsaved() && !unpatched.has(def.id)) {
        work = viewStart();
        base = work;
        sel = -1;
        picked.clear();
        note = '';
      }
      // The floor the marker was on, else the highlighted stop's, else the first.
      editFloor = marker?.f ?? stops.find((s) => s.n === hl)?.f ?? 0;
      stop();
      hover = null;
      drag = null;
      dirty = true;
      showNames = !editing;
      namesBox.checked = showNames;
      if (work) apply(work, true, true);
      else {
        derive();
        stops = stopsOf(cur);
        setStairs();
        tl = timelineOf(cur, CONFIG.dungeon.speed.move);
        ensureBases();
        renderSide();
        subEl.textContent = subText();
      }
      window.scrollTo(0, 0);
      applyView();
    };
    const mv = el('label', 'dg-gv');
    const mvBox = el('input');
    mvBox.type = 'checkbox';
    mvBox.checked = showMobs;
    mvBox.onchange = () => {
      showMobs = mvBox.checked;
      hideTip();
      dirty = true;
    };
    mv.append(mvBox, document.createTextNode(' Monsters'));
    mobsEl = el('span', 'dg-mobs');
    mobsStatus();
    const nm = el('label', 'dg-gv');
    namesBox = el('input');
    namesBox.type = 'checkbox';
    namesBox.checked = showNames;
    namesBox.onchange = () => {
      showNames = namesBox.checked;
      ensureBases();
    };
    nm.append(namesBox, document.createTextNode(' Names'));
    nm.title = 'The stops’, stairs’ and graveyard’s names on the map (off while editing: hover a stop or a dot for its name)';
    ctl.append(playBtn, rewind, speeds, gv, mv, mobsEl, nm, scrub, readout, editBtn, simControls());

    const mk = (text: string, tip: string, fn: () => void): HTMLButtonElement => {
      const b = el('button', undefined, text);
      b.type = 'button';
      b.title = tip;
      b.onclick = fn;
      return b;
    };
    editBar = el('div', 'dg-edit');
    const assist = el('input');
    assist.type = 'number';
    assist.min = '1';
    assist.max = '100';
    const slider = el('input');
    slider.type = 'range';
    slider.min = '3';
    slider.max = '40';
    const setRadius = (v: number) => {
      if (!work || !(v >= 1)) return;
      push();
      apply(setAssist(work, v));
    };
    assist.onchange = () => setRadius(Number(assist.value));
    slider.oninput = () => setRadius(Number(slider.value));
    ed = {
      undo: mk('Undo', 'Ctrl+Z', undo),
      save: mk('Save', 'Writes tools/import-cmangos/routes.json and patches the world', () => void save()),
      draft: mk('Save draft', 'Keeps this route as it is, unchecked, to finish later (local/dungeon-routes/drafts.json): the game doesn’t play it until you Save', () => void saveDraftNow()),
      discard: mk('Discard draft', 'Drops the draft: back to the last saved route (or the bosses linked)', () => void discardDraft()),
      revert: mk('Revert', 'Back to the last saved route', () => {
        if (!base) return;
        push();
        note = '';
        sel = -1;
        picked.clear();
        apply(base, true);
      }),
      reset: mk('Reset to bosses only', 'Drop the authored route: the editor starts again from the bosses linked; the import refuses it until you save again', () => void resetToAutomatic()),
      mark: el('span', 'dg-mark'),
      walk: el('span', 'dg-walk'),
      status: el('span', 'dg-status'),
      left: el('span', 'dg-leftcount'),
      stairs: el('span', 'dg-group dg-stairbar'),
      assist,
      slider,
    };
    const radius = el('span', 'dg-group');
    radius.append(el('span', 'dg-glabel', 'Radius'), assist, el('span', 'dg-glabel', 'yd'), slider);
    radius.title = 'How far a step pulls trash from its point (each step can override it)';
    const hint = el('span', 'dg-hint', 'Click a line to add a step (it is selected), drag a step, a stop or the graveyard (green); Shift+click on the map adds a step after the selected point (on this floor; to change floor, select a point and use « Stair before it » or « Stair after it »); right-click or Alt+click a step or a stair deletes it. Drag a box on the map to select the bosses and steps inside (Shift+drag adds to the selection, Shift+click one adds it or takes it out): the side panel moves them to another floor, and dragging one moves them all. Where handles share a spot (a stair end on a boss), the selected one drags and a second click selects the next. A step pulls the monsters within its radius (its circle); click a monster to add it to the selected step or take it out. Hover a stop or a dot for its name.');
    editBar.append(ed.undo, ed.save, ed.draft, ed.discard, ed.revert, ed.reset, radius, ed.stairs, ed.mark, ed.walk, ed.left, ed.status);
    // One floor at a time while editing: its buttons (a stop's row in the list also opens its floor).
    floorBtns = [];
    if (L.floors.length > 1) {
      const fl = el('span', 'dg-group dg-floorpick');
      fl.appendChild(el('span', 'dg-glabel', 'Floor'));
      floorBtns = L.floors.map((x, f) => {
        const b = mk(`${f + 1}: ${x.name}`, `Edit floor ${f + 1} (map ${x.map})`, () => showFloor(f));
        fl.appendChild(b);
        return b;
      });
      editBar.appendChild(fl);
    }
    editBar.appendChild(hint);

    const body = el('div', 'dg-body');
    const grid = el('div', 'dg-floors');
    bases = [];
    views = [];
    panels = [];
    L.floors.forEach((fl, f) => {
      const b = document.createElement('canvas');
      b.width = FLOOR_W;
      b.height = FLOOR_H;
      bases.push(b);
      const v = el('canvas', 'dg-cv');
      v.width = FLOOR_W;
      v.height = FLOOR_H;
      wire(v, f);
      views.push(v);
      const p = el('figure', 'dg-floor');
      p.dataset.floor = String(f);
      p.append(v, el('figcaption', undefined, `Floor ${f + 1}: ${fl.name} (map ${fl.map})`));
      panels.push(p);
      grid.appendChild(p);
    });
    sideBox = el('div', 'dg-side');
    renderSide();
    body.append(grid, sideBox);
    simBox = el('div', 'dg-sim');
    simBox.hidden = true;
    stage.append(title, subEl, ctl, editBar, simBox, body);
    loadSims();
    loadSpawns();
    readout.textContent = '';
    ensureBases();
    applyView();
  }

  /** Paints each floor's base; a picture still loading is retried by `frame` until every floor has its own. */
  let pending = false;
  function ensureBases(): void {
    pending = false;
    const L = cur;
    for (let f = 0; f < L.floors.length; f++) {
      if (!dungeonMapImage(L.floors[f].map)) pending = true;
      paintBase(f);
    }
    dirty = true;
  }

  document.addEventListener('keydown', (ev) => {
    if (shown && editing && ev.key === 'Escape' && picked.size && !(ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement)) {
      picked.clear();
      note = '';
      dirty = true;
      renderSide();
      refreshEdit();
      return;
    }
    if (!shown || !editing || !(ev.ctrlKey || ev.metaKey) || ev.key.toLowerCase() !== 'z' || ev.shiftKey) return;
    if (ev.target instanceof HTMLInputElement || ev.target instanceof HTMLTextAreaElement) return;
    ev.preventDefault();
    undo();
  });
  loadScores();
  fetch('/api/dungeon-routes')
    .then((r) => (r.ok ? (r.json() as Promise<Record<string, RouteEntry>>) : null))
    .then((o) => {
      overrides = o;
      // The instance first shown before the routes came: an undrawn one is its bosses linked.
      const start = started && !editing && work === null && !unpatched.has(def.id) ? viewStart() : null;
      if (start) {
        base = start;
        apply(start, true, true);
      }
      if (started) {
        rows();
        refreshEdit();
        subEl.textContent = subText();
      }
    })
    .catch(() => undefined);
  fetch('/api/dungeon-routes/drafts')
    .then((r) => (r.ok ? (r.json() as Promise<Record<string, RouteEntry>>) : null))
    .then((o) => {
      drafts = o;
      if (started) {
        rows();
        refreshEdit();
        subEl.textContent = subText();
      }
    })
    .catch(() => undefined);

  let lastRetry = 0;
  return {
    show(path) {
      const d = (path[0] && byId.get(path[0])) || def;
      const changed = d !== def || !started;
      if (changed && started && unsaved() && !confirm(`${def.name} has unsaved route edits: discard them?`)) {
        ws.replace(hashOf('dungeons', [def.id]));
        shown = true;
        return;
      }
      def = d;
      started = true;
      shown = true;
      rows();
      if (changed) {
        cur = def.layout;
        defv = def;
        work = null;
        base = null;
        sel = -1;
        picked.clear();
        owner = new Map();
        leftOut = [];
        undoStack = [];
        editing = false;
        editFloor = 0;
        showNames = true;
        note = '';
        // A route saved here whose world patch was refused still plays its saved entry until the import's reload.
        if (unpatched.has(def.id) && overrides?.[def.id]) {
          work = overrides[def.id];
          base = work;
          setSpawns(spawnCache.get(def.id) ?? null);
          derive();
          note = 'The saved route is shown: the game gets it after the import.';
        } else if (viewStart()) {
          setSpawns(spawnCache.get(def.id) ?? null);
          work = viewStart();
          base = work;
          derive();
        }
        build();
      }
    },
    hide() {
      shown = false;
      hideTip();
      stop();
    },
    frame(now) {
      if (pending && now - lastRetry > 250) {
        lastRetry = now;
        ensureBases();
      }
      if (playing) {
        const dt = now - last;
        last = now;
        t = Math.min(tl.total, t + dt * speedK);
        if (t >= tl.total) stop();
        setMarker();
        applyView();
      }
      if (dirty) {
        dirty = false;
        views.forEach((_, f) => paintView(f));
      }
    },
  };
}

export const dungeonsTab: Tab = (() => {
  let impl: ReturnType<typeof mount> | null = null;
  return {
    id: 'dungeons',
    title: 'Dungeons',
    mount(root, ws) {
      impl = mount(root, ws);
    },
    show(path, query) {
      impl?.show(path, query);
    },
    hide() {
      impl?.hide();
    },
    frame(now) {
      impl?.frame(now);
    },
  };
})();
